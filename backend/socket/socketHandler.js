import db from '../config/db.js';
import { env } from '../config/env.js';
import { socketAuthMiddleware } from '../middleware/authMiddleware.js';
import {
  addSystemMessage,
  getActiveMemberCount,
  getChatDeliveryWatermarks,
  getChatMessageById,
  getChatReactionsMap,
  getChatReadWatermarks,
  getPlaybackReadiness,
  getPlaybackState,
  getRoomById,
  getRoomExternalVideos,
  getRoomMember,
  getRoomMembersWithStatus,
  getRoomVideos,
  getRoomVideosByUploadSequence,
  groupReactionsList,
  parseAutoQueue,
} from '../services/roomService.js';
import { setRoomPlatformStream } from '../services/platformService.js';
import { parseAndValidatePlatformUrl } from '../utils/platformValidator.js';
import {
  recordUserHeartbeat,
  registerUserSocket,
  setUserManualStatus,
  setUserWatchingActivity,
  unregisterUserSocket,
} from '../services/presenceService.js';
import {
  castPollVote,
  createRoomPoll,
  finalizePoll,
  getRoomPolls,
} from '../services/pollService.js';
import { createNotification } from '../services/notificationService.js';
import {
  cleanupUserCalls,
  getRoomActiveCallSummary,
  registerCallSignalingHandlers,
} from './callSignaling.js';
import { markScheduledPartyHostJoined } from '../services/scheduleService.js';

const endedAdvanceCooldown = new Map();
const chatNotifyThrottle = new Map(); // key: `${roomId}:${recipientId}` -> timestamp
const CHAT_THROTTLE_TTL_MS = 5 * 60 * 1000;
const CHAT_THROTTLE_MAX_ENTRIES = 5000;
const pruneChatNotifyThrottle = (now = Date.now()) => {
  for (const [key, ts] of chatNotifyThrottle.entries()) {
    if (now - ts > CHAT_THROTTLE_TTL_MS) {
      chatNotifyThrottle.delete(key);
    }
  }
  if (chatNotifyThrottle.size > CHAT_THROTTLE_MAX_ENTRIES) {
    const excess = chatNotifyThrottle.size - CHAT_THROTTLE_MAX_ENTRIES;
    let removed = 0;
    for (const key of chatNotifyThrottle.keys()) {
      chatNotifyThrottle.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
};
setInterval(() => pruneChatNotifyThrottle(), 5 * 60 * 1000).unref?.();

const ALLOWED_REACTIONS = new Set(['❤️', '😂', '👍', '😮', '😢', '🔥', '👏', '🍿', '🎉']);

const verifyActiveRoomAccess = async (roomId, userId) => {
  const room = await getRoomById(roomId);
  if (!room || room.status !== 'active') {
    return { error: 'Room is not active.' };
  }
  const member = await getRoomMember(roomId, userId);
  if (!member || member.status !== 'active') {
    return { error: 'You are not an active member of this room.' };
  }
  return { room, member };
};

export const registerSocketHandlers = (io) => {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const user = socket.user;
    socket.join(`user:${user.id}`);
    socket.data.joinedRooms = new Set();
    socket.data.recentClientMsgIds = new Map();
    socket.data.chatTimestamps = [];

    // Register multi-device presence with token expiry
    registerUserSocket(io, user.id, socket.id, socket.data.tokenExpMs).catch(() => {});

    // Accurate heartbeat tracking + token expiry check
    socket.on('presence:heartbeat', async (ack) => {
      const result = await recordUserHeartbeat(io, user.id, socket.id, socket.data.tokenExpMs);
      if (result.expired) {
        socket.emit('auth:session_expired', {
          message: 'Your session has expired. Please log in again.',
        });
        socket.disconnect(true);
        if (typeof ack === 'function') ack({ ok: false, expired: true });
        return;
      }
      if (typeof ack === 'function') ack({ ok: true, serverTime: Date.now() });
    });

    // Manual Online / Busy status toggle
    socket.on('presence:set_status', async ({ status }, ack) => {
      try {
        const snap = await setUserManualStatus(io, user.id, status === 'busy' ? 'busy' : 'online');
        if (typeof ack === 'function') ack({ success: true, ...snap });
      } catch {
        if (typeof ack === 'function') ack({ success: false });
      }
    });

    // Automatic "Watching" (purple) activity updates
    socket.on('presence:watching', async ({ roomId, isWatching, title = '' }) => {
      try {
        await setUserWatchingActivity(io, user.id, Number(roomId) || null, Boolean(isWatching), title);
      } catch {
        // non-blocking
      }
    });

    socket.on('room:join', async ({ roomId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        const { member } = access;
        socket.join(`room:${parsedRoomId}`);
        socket.data.joinedRooms.add(parsedRoomId);

        // Record connection in room_member_connections
        await db.query(
          `INSERT INTO room_member_connections (room_member_id, socket_id, connection_status, connected_at)
           VALUES (?, ?, 'connected', NOW())
           ON DUPLICATE KEY UPDATE
             connection_status = 'connected',
             connected_at = NOW(),
             disconnected_at = NULL`,
          [member.id, socket.id]
        );

        // Clear empty timer if set
        await db.query(
          `UPDATE rooms SET empty_since = NULL, empty_expires_at = NULL WHERE id = ?`,
          [parsedRoomId]
        );

        // Track host arrival for scheduled watch party no-show protection
        markScheduledPartyHostJoined(parsedRoomId, user.id, io).catch(() => {});

        let [
          members,
          playbackState,
          chatReadWatermarks,
          chatDeliveryWatermarks,
          externalVideos,
          polls,
        ] = await Promise.all([
          getRoomMembersWithStatus(parsedRoomId),
          getPlaybackState(parsedRoomId),
          getChatReadWatermarks(parsedRoomId),
          getChatDeliveryWatermarks(parsedRoomId),
          getRoomExternalVideos(parsedRoomId),
          getRoomPolls(parsedRoomId, user.id, 15),
        ]);

        // Auto-mark existing messages as delivered to the joining user
        try {
          const [maxRows] = await db.query(
            `SELECT MAX(id) AS max_id FROM chat_messages WHERE room_id = ?`,
            [parsedRoomId]
          );
          const maxMsgId = Number(maxRows[0]?.max_id || 0);
          if (maxMsgId > 0) {
            await db.query(
              `INSERT INTO chat_message_reads (room_id, user_id, last_delivered_message_id, last_read_message_id)
               VALUES (?, ?, ?, 0)
               ON DUPLICATE KEY UPDATE
                 last_delivered_message_id = GREATEST(last_delivered_message_id, VALUES(last_delivered_message_id))`,
              [parsedRoomId, user.id, maxMsgId]
            );
            chatDeliveryWatermarks[Number(user.id)] = Math.max(
              Number(chatDeliveryWatermarks[Number(user.id)] || 0),
              maxMsgId
            );
            io.to(`room:${parsedRoomId}`).emit('chat:delivery_receipt', {
              roomId: parsedRoomId,
              userId: Number(user.id),
              lastDeliveredMessageId: maxMsgId,
            });
          }
        } catch {
          // non-blocking
        }

        // Case 3: No active poll & no selected video yet -> auto-select first uploaded video in sequence
        if (
          playbackState &&
          !playbackState.video_id &&
          playbackState.source_type !== 'external' &&
          !polls.some((p) => p.status === 'active') &&
          access.room.visibility !== 'public' &&
          access.room.auto_play_next !== 0 &&
          access.room.auto_play_next !== false
        ) {
          const uploadOrdered = await getRoomVideosByUploadSequence(parsedRoomId);
          if (uploadOrdered.length > 0) {
            const firstVid = uploadOrdered[0];
            const [upd] = await db.query(
              `UPDATE playback_states
               SET video_id = ?, source_type = 'uploaded', is_playing = TRUE,
                   position_seconds = 0, updated_by = ?, version = version + 1
               WHERE room_id = ? AND video_id IS NULL AND source_type != 'external'`,
              [firstVid.id, user.id, parsedRoomId]
            );
            if (upd.affectedRows > 0) {
              playbackState = await getPlaybackState(parsedRoomId);
              io.to(`room:${parsedRoomId}`).emit('playback:sync', {
                ...playbackState,
                action: 'auto_sequence_start',
                actorName: 'Upload Sequence',
              });
            }
          }
        }
        const readiness = playbackState?.video_id
          ? await getPlaybackReadiness(parsedRoomId, playbackState.video_id)
          : [];
        const connectedCount = members.filter((m) => m.is_connected).length;

        io.to(`room:${parsedRoomId}`).emit('room:members_updated', {
          roomId: parsedRoomId,
          members,
          connectedCount,
        });

        socket.emit('playback:sync', playbackState);
        socket.emit('readiness:updated', {
          roomId: parsedRoomId,
          videoId: playbackState?.video_id || null,
          readiness,
        });
        socket.emit('chat:read_watermarks', {
          roomId: parsedRoomId,
          watermarks: chatReadWatermarks,
        });
        socket.emit('chat:delivery_watermarks', {
          roomId: parsedRoomId,
          watermarks: chatDeliveryWatermarks,
        });
        socket.emit('room:external_videos_updated', {
          roomId: parsedRoomId,
          externalVideos,
        });
        socket.emit('poll:list', {
          roomId: parsedRoomId,
          polls,
        });

        const activeCall = getRoomActiveCallSummary(parsedRoomId);
        socket.emit('call:room_status', {
          roomId: parsedRoomId,
          activeCall,
        });

        if (typeof ack === 'function') {
          ack({
            success: true,
            members,
            connectedCount,
            playbackState,
            readiness,
            polls,
            externalVideos,
            activeCall,
            chatReadWatermarks,
            chatDeliveryWatermarks,
          });
        }
      } catch (error) {
        console.error('[Socket] room:join error:', error);
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Failed to join room socket channel.' });
        }
      }
    });

    socket.on('room:leave', async ({ roomId }) => {
      try {
        const parsedRoomId = Number(roomId);
        socket.leave(`room:${parsedRoomId}`);
        socket.data.joinedRooms.delete(parsedRoomId);

        const member = await getRoomMember(parsedRoomId, user.id);
        if (member) {
          await db.query(
            `UPDATE room_member_connections
             SET connection_status = 'disconnected', disconnected_at = NOW()
             WHERE socket_id = ?`,
            [socket.id]
          );
        }

        const members = await getRoomMembersWithStatus(parsedRoomId);
        io.to(`room:${parsedRoomId}`).emit('room:members_updated', {
          roomId: parsedRoomId,
          members,
        });
      } catch (error) {
        console.error('[Socket] room:leave error:', error);
      }
    });

    socket.on('room:select_video', async ({ roomId, videoId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const parsedVideoId = Number(videoId);

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        if (access.room.visibility === 'public') {
          if (typeof ack === 'function') {
            ack({
              success: false,
              message: 'Uploaded videos are disabled in Public Rooms. Use synchronized YouTube links instead.',
            });
          }
          return;
        }

        const [videoRows] = await db.query(
          `SELECT id, title FROM videos
           WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
          [parsedVideoId, parsedRoomId]
        );
        const video = videoRows[0];
        if (!video) {
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Selected video is not available in this room.' });
          }
          return;
        }

        await db.query(
          `UPDATE playback_states
           SET video_id = ?,
               source_type = 'uploaded',
               platform_id = NULL,
               platform_name = NULL,
               external_url = NULL,
               external_video_id = NULL,
               external_title = NULL,
               embed_supported = FALSE,
               is_playing = FALSE,
               position_seconds = 0,
               updated_by = ?,
               version = version + 1
           WHERE room_id = ?`,
          [parsedVideoId, user.id, parsedRoomId]
        );

        // Reset readiness for the newly selected video
        await db.query(
          `DELETE pr FROM playback_readiness pr
           JOIN room_members rm ON rm.id = pr.room_member_id
           WHERE rm.room_id = ? AND pr.video_id = ?`,
          [parsedRoomId, parsedVideoId]
        );

        await db.query(
          `UPDATE rooms SET playlist_completed = FALSE, auto_queue_json = NULL WHERE id = ?`,
          [parsedRoomId]
        ).catch(() => {});

        const [playbackState, readiness, systemMsg] = await Promise.all([
          getPlaybackState(parsedRoomId),
          getPlaybackReadiness(parsedRoomId, parsedVideoId),
          addSystemMessage(parsedRoomId, `${user.name} selected "${video.title}" for playback.`),
        ]);

        io.to(`room:${parsedRoomId}`).emit('playback:sync', {
          ...playbackState,
          action: 'select_video',
          actorName: user.name,
        });
        io.to(`room:${parsedRoomId}`).emit('readiness:updated', {
          roomId: parsedRoomId,
          videoId: parsedVideoId,
          readiness,
        });
        io.to(`room:${parsedRoomId}`).emit('chat:message', systemMsg);

        if (typeof ack === 'function') {
          ack({ success: true, playbackState, readiness });
        }
      } catch (error) {
        console.error('[Socket] room:select_video error:', error);
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Failed to select video.' });
        }
      }
    });

    socket.on('playback:ready', async ({ roomId, videoId, isReady = true }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const parsedVideoId = Number(videoId);

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        const { room, member } = access;
        if (!parsedVideoId) {
          if (typeof ack === 'function') ack({ success: false, message: 'No active video selected.' });
          return;
        }

        // Verify the video actually belongs to this room and is available
        const [videoCheck] = await db.query(
          `SELECT id FROM videos WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
          [parsedVideoId, parsedRoomId]
        );
        if (videoCheck.length === 0) {
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Selected video does not belong to this room.' });
          }
          return;
        }

        await db.query(
          `INSERT INTO playback_readiness (room_member_id, video_id, is_ready, ready_at)
           VALUES (?, ?, ?, IF(? = TRUE, NOW(), NULL))
           ON DUPLICATE KEY UPDATE
             is_ready = VALUES(is_ready),
             ready_at = IF(VALUES(is_ready) = TRUE, NOW(), NULL)`,
          [member.id, parsedVideoId, Boolean(isReady), Boolean(isReady)]
        );

        const readiness = await getPlaybackReadiness(parsedRoomId, parsedVideoId);
        io.to(`room:${parsedRoomId}`).emit('readiness:updated', {
          roomId: parsedRoomId,
          videoId: parsedVideoId,
          readiness,
        });

        if (typeof ack === 'function') ack({ success: true, readiness });
      } catch (error) {
        console.error('[Socket] playback:ready error:', error);
        if (typeof ack === 'function') ack({ success: false, message: 'Failed to update readiness.' });
      }
    });

    socket.on('playback:action', async ({ roomId, action, positionSeconds }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        if (!['play', 'pause', 'seek'].includes(action)) {
          if (typeof ack === 'function') ack({ success: false, message: 'Invalid playback action.' });
          return;
        }

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        // In PUBLIC rooms, enforce host-only playback controls so visitors cannot hijack playback
        const isHost =
          access.member.role === 'host' || Number(access.room.creator_id) === Number(user.id);
        if (access.room.visibility === 'public' && !isHost) {
          if (typeof ack === 'function') {
            ack({
              success: false,
              message: 'Only the host can control playback in a Public Room.',
            });
          }
          return;
        }

        const current = await getPlaybackState(parsedRoomId);
        const hasUploadedVideo = Boolean(current?.video_id);
        const hasEmbedExternal =
          current?.source_type === 'external' && Boolean(current?.embed_supported);

        if (!current || (!hasUploadedVideo && !hasEmbedExternal)) {
          if (current?.source_type === 'external' && !current?.embed_supported) {
            if (typeof ack === 'function') {
              ack({
                success: false,
                message: `Embedded synchronized playback is not supported by ${
                  current.platform_name || 'this platform'
                }. Open the official link to watch.`,
              });
            }
            return;
          }
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Select a video before controlling playback.' });
          }
          return;
        }

        const pos = Math.max(0, Number(positionSeconds) || 0);
        const nextIsPlaying =
          action === 'play' ? true : action === 'pause' ? false : current.is_playing;

        await db.query(
          `UPDATE playback_states
           SET is_playing = ?, position_seconds = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1
           WHERE room_id = ?`,
          [nextIsPlaying, pos.toFixed(2), user.id, parsedRoomId]
        );

        const updatedState = await getPlaybackState(parsedRoomId);
        const payload = {
          ...updatedState,
          position_seconds: Number(pos.toFixed(2)),
          computed_position_seconds: Number(pos.toFixed(2)),
          server_timestamp: Date.now(),
          action,
          actorId: user.id,
          actorName: user.name,
        };

        io.to(`room:${parsedRoomId}`).emit('playback:sync', payload);
        if (typeof ack === 'function') ack({ success: true, playbackState: payload });
      } catch (error) {
        console.error('[Socket] playback:action error:', error);
        if (typeof ack === 'function') ack({ success: false, message: 'Playback action failed.' });
      }
    });

    socket.on(
      'room:set_platform_link',
      async ({ roomId, platformId = null, url, title = '' }, ack) => {
        try {
          const parsedRoomId = Number(roomId);
          const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
          if (access.error) {
            if (typeof ack === 'function') ack({ success: false, message: access.error });
            return;
          }

          const { room, member } = access;
          const isHost =
            member.role === 'host' || Number(room.creator_id) === Number(user.id);
          if (!isHost) {
            if (typeof ack === 'function') {
              ack({
                success: false,
                message: 'Only the room host can share or change the streaming platform link.',
              });
            }
            return;
          }

          const validation = parseAndValidatePlatformUrl(url, platformId);
          if (!validation.valid) {
            if (typeof ack === 'function') {
              ack({ success: false, message: validation.error });
            }
            return;
          }

          if (
            room.visibility === 'public' &&
            (validation.platform.id !== 'youtube' || !validation.platform.embedSupported)
          ) {
            if (typeof ack === 'function') {
              ack({
                success: false,
                message: 'Public Rooms support YouTube videos only.',
              });
            }
            return;
          }

          const { playbackState, systemMsg, externalVideos } = await setRoomPlatformStream({
            roomId: parsedRoomId,
            userId: user.id,
            userName: user.name,
            platform: validation.platform,
            normalizedUrl: validation.normalizedUrl,
            externalVideoId: validation.externalVideoId,
            title,
          });

          io.to(`room:${parsedRoomId}`).emit('playback:sync', {
            ...playbackState,
            action: 'select_platform',
            actorId: user.id,
            actorName: user.name,
          });
          if (externalVideos) {
            io.to(`room:${parsedRoomId}`).emit('room:external_videos_updated', {
              roomId: parsedRoomId,
              externalVideos,
            });
          }
          await db.query(`UPDATE rooms SET auto_queue_json = NULL WHERE id = ?`, [parsedRoomId]).catch(() => {});
          io.to(`room:${parsedRoomId}`).emit('chat:message', systemMsg);

          if (typeof ack === 'function') {
            ack({
              success: true,
              playbackState,
              externalVideos: externalVideos || undefined,
              platform: validation.platform,
            });
          }
        } catch (error) {
          console.error('[Socket] room:set_platform_link error:', error);
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Failed to update streaming platform link.' });
          }
        }
      }
    );

    socket.on('playback:sync_request', async ({ roomId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        const playbackState = await getPlaybackState(parsedRoomId);
        socket.emit('playback:sync', { ...playbackState, action: 'sync' });
        if (typeof ack === 'function') ack({ success: true, playbackState });
      } catch (error) {
        console.error('[Socket] playback:sync_request error:', error);
      }
    });

    socket.on('chat:send', async ({ roomId, message, clientMessageId, replyToMessageId = null }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const trimmed = String(message || '').trim();
        if (!trimmed) {
          if (typeof ack === 'function') ack({ success: false, message: 'Message cannot be empty.' });
          return;
        }

        const dedupeKey = clientMessageId ? `${parsedRoomId}:${String(clientMessageId)}` : null;
        if (dedupeKey && socket.data.recentClientMsgIds.has(dedupeKey)) {
          const cachedMsg = socket.data.recentClientMsgIds.get(dedupeKey);
          if (typeof ack === 'function') ack({ success: true, chatMessage: cachedMsg, duplicate: true });
          return;
        }

        // Lightweight per-socket chat rate limit (max 12 messages per 5 seconds)
        const nowTs = Date.now();
        socket.data.chatTimestamps = (socket.data.chatTimestamps || []).filter(
          (t) => nowTs - t < 5000
        );
        if (socket.data.chatTimestamps.length >= 12) {
          if (typeof ack === 'function') {
            ack({ success: false, message: 'You are sending messages too fast. Please slow down.' });
          }
          return;
        }
        socket.data.chatTimestamps.push(nowTs);

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        let validReplyId = null;
        if (replyToMessageId) {
          const [replyRows] = await db.query(
            `SELECT id FROM chat_messages WHERE id = ? AND room_id = ? LIMIT 1`,
            [Number(replyToMessageId), parsedRoomId]
          );
          if (replyRows.length > 0) {
            validReplyId = Number(replyRows[0].id);
          }
        }

        const cleanMsg = trimmed.slice(0, 2000);
        const [result] = await db.query(
          `INSERT INTO chat_messages (room_id, sender_id, reply_to_message_id, message, message_type)
           VALUES (?, ?, ?, ?, 'text')`,
          [parsedRoomId, user.id, validReplyId, cleanMsg]
        );

        const chatMessage = await getChatMessageById(result.insertId);
        if (dedupeKey) {
          socket.data.recentClientMsgIds.set(dedupeKey, chatMessage);
          if (socket.data.recentClientMsgIds.size > 50) {
            const oldestKey = socket.data.recentClientMsgIds.keys().next().value;
            socket.data.recentClientMsgIds.delete(oldestKey);
          }
        }

        io.to(`room:${parsedRoomId}`).emit('chat:message', chatMessage);

        // Immediately mark message as delivered to every other connected user in this room
        io.in(`room:${parsedRoomId}`)
          .fetchSockets()
          .then(async (socketsInRoom) => {
            const deliveredUserIds = [
              ...new Set(
                socketsInRoom
                  .map((s) => Number(s.user?.id))
                  .filter((uid) => uid > 0 && uid !== Number(user.id))
              ),
            ];
            for (const uid of deliveredUserIds) {
              await db
                .query(
                  `INSERT INTO chat_message_reads (room_id, user_id, last_delivered_message_id, last_read_message_id)
                   VALUES (?, ?, ?, 0)
                   ON DUPLICATE KEY UPDATE
                     last_delivered_message_id = GREATEST(last_delivered_message_id, VALUES(last_delivered_message_id))`,
                  [parsedRoomId, uid, chatMessage.id]
                )
                .catch(() => {});
              io.to(`room:${parsedRoomId}`).emit('chat:delivery_receipt', {
                roomId: parsedRoomId,
                userId: uid,
                lastDeliveredMessageId: Number(chatMessage.id),
              });
            }
          })
          .catch(() => {});

        // Notify room members who are NOT currently inside this room socket channel (throttled & capped for large rooms)
        getRoomMembersWithStatus(parsedRoomId)
          .then(async (members) => {
            if (members.length > 50) return; // Optimize fan-out for very large watch rooms
            const socketsInRoom = await io.in(`room:${parsedRoomId}`).fetchSockets();
            const activeUserIdsInRoom = new Set(socketsInRoom.map((s) => Number(s.user?.id)));
            const now = Date.now();
            const snippet = cleanMsg.length > 90 ? `${cleanMsg.slice(0, 87)}...` : cleanMsg;

            for (const m of members) {
              const recipientId = Number(m.user_id);
              if (recipientId === Number(user.id)) continue;
              if (activeUserIdsInRoom.has(recipientId)) continue;

              const throttleKey = `${parsedRoomId}:${recipientId}`;
              const lastSent = chatNotifyThrottle.get(throttleKey) || 0;
              if (now - lastSent < 25 * 1000) continue;
              chatNotifyThrottle.set(throttleKey, now);
              if (chatNotifyThrottle.size > CHAT_THROTTLE_MAX_ENTRIES) {
                pruneChatNotifyThrottle(now);
              }

              await createNotification(
                {
                  userId: recipientId,
                  type: 'chat_message',
                  title: `${user.name} in ${access.room.title}`,
                  message: snippet,
                  link: `/room/${parsedRoomId}?tab=chat`,
                  roomId: parsedRoomId,
                  actorId: user.id,
                  entityId: chatMessage.id,
                },
                { io }
              );
            }
          })
          .catch(() => {});

        if (typeof ack === 'function') ack({ success: true, chatMessage });
      } catch (error) {
        console.error('[Socket] chat:send error:', error);
        if (typeof ack === 'function') ack({ success: false, message: 'Failed to send message.' });
      }
    });

    socket.on('chat:react', async ({ roomId, messageId, emoji }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const parsedMessageId = Number(messageId);
        const cleanEmoji = String(emoji || '').trim().slice(0, 16);

        if (!parsedRoomId || !parsedMessageId || !cleanEmoji) {
          if (typeof ack === 'function') ack({ success: false, message: 'Invalid reaction data.' });
          return;
        }
        if (!ALLOWED_REACTIONS.has(cleanEmoji)) {
          if (typeof ack === 'function') ack({ success: false, message: 'Unsupported reaction emoji.' });
          return;
        }

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        const [msgRows] = await db.query(
          `SELECT id, message_type FROM chat_messages WHERE id = ? AND room_id = ? LIMIT 1`,
          [parsedMessageId, parsedRoomId]
        );
        if (msgRows.length === 0 || msgRows[0].message_type === 'system') {
          if (typeof ack === 'function') ack({ success: false, message: 'Message not found.' });
          return;
        }

        const [existing] = await db.query(
          `SELECT id, emoji FROM chat_message_reactions WHERE message_id = ? AND user_id = ? LIMIT 1`,
          [parsedMessageId, user.id]
        );

        let action = 'added';
        if (existing.length > 0 && existing[0].emoji === cleanEmoji) {
          // Clicking same emoji toggles (removes) the reaction
          await db.query(`DELETE FROM chat_message_reactions WHERE id = ?`, [existing[0].id]);
          action = 'removed';
        } else if (existing.length > 0) {
          // Clicking different emoji changes the user's reaction
          await db.query(
            `UPDATE chat_message_reactions SET emoji = ? WHERE id = ?`,
            [cleanEmoji, existing[0].id]
          );
          action = 'changed';
        } else {
          await db.query(
            `INSERT INTO chat_message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)`,
            [parsedMessageId, user.id, cleanEmoji]
          );
        }

        const reactionsMap = await getChatReactionsMap([parsedMessageId]);
        const reactions = groupReactionsList(reactionsMap.get(parsedMessageId) || []);

        io.to(`room:${parsedRoomId}`).emit('chat:reaction_updated', {
          roomId: parsedRoomId,
          messageId: parsedMessageId,
          reactions,
        });

        if (typeof ack === 'function') ack({ success: true, action, reactions });
      } catch (error) {
        console.error('[Socket] chat:react error:', error);
        if (typeof ack === 'function') ack({ success: false, message: 'Failed to update reaction.' });
      }
    });

    socket.on('chat:mark_delivered', async ({ roomId, lastDeliveredMessageId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const parsedMsgId = Number(lastDeliveredMessageId);
        if (!parsedRoomId || !parsedMsgId) {
          if (typeof ack === 'function') ack({ success: false });
          return;
        }

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false });
          return;
        }

        await db.query(
          `INSERT INTO chat_message_reads (room_id, user_id, last_delivered_message_id, last_read_message_id)
           VALUES (?, ?, ?, 0)
           ON DUPLICATE KEY UPDATE
             last_delivered_message_id = GREATEST(last_delivered_message_id, VALUES(last_delivered_message_id))`,
          [parsedRoomId, user.id, parsedMsgId]
        );

        io.to(`room:${parsedRoomId}`).emit('chat:delivery_receipt', {
          roomId: parsedRoomId,
          userId: Number(user.id),
          lastDeliveredMessageId: parsedMsgId,
        });

        if (typeof ack === 'function') ack({ success: true });
      } catch (error) {
        console.error('[Socket] chat:mark_delivered error:', error);
        if (typeof ack === 'function') ack({ success: false });
      }
    });

    socket.on('chat:mark_read', async ({ roomId, lastReadMessageId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const parsedMsgId = Number(lastReadMessageId);
        if (!parsedRoomId || !parsedMsgId) {
          if (typeof ack === 'function') ack({ success: false });
          return;
        }

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false });
          return;
        }

        await db.query(
          `INSERT INTO chat_message_reads (room_id, user_id, last_delivered_message_id, last_read_message_id)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             last_delivered_message_id = GREATEST(last_delivered_message_id, VALUES(last_read_message_id)),
             last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))`,
          [parsedRoomId, user.id, parsedMsgId, parsedMsgId]
        );

        io.to(`room:${parsedRoomId}`).emit('chat:delivery_receipt', {
          roomId: parsedRoomId,
          userId: Number(user.id),
          lastDeliveredMessageId: parsedMsgId,
        });
        io.to(`room:${parsedRoomId}`).emit('chat:read_receipt', {
          roomId: parsedRoomId,
          userId: Number(user.id),
          lastReadMessageId: parsedMsgId,
        });

        if (typeof ack === 'function') ack({ success: true });
      } catch (error) {
        console.error('[Socket] chat:mark_read error:', error);
        if (typeof ack === 'function') ack({ success: false });
      }
    });

    registerCallSignalingHandlers(io, socket, user, verifyActiveRoomAccess);

    // =====================================================
    // AUTHORITATIVE CONTINUOUS PLAYLIST / POLL QUEUE AUTO-ADVANCE
    // =====================================================
    socket.on('playback:ended', async ({ roomId, videoId, version = null }, ack) => {
      let conn = null;
      try {
        const parsedRoomId = Number(roomId);
        const parsedVideoId = Number(videoId);
        if (!parsedRoomId || !parsedVideoId) {
          if (typeof ack === 'function') ack({ success: false });
          return;
        }

        // Fast in-memory dedupe so simultaneous viewer completions never stampede the DB
        const cooldownKey = `${parsedRoomId}:${parsedVideoId}`;
        const lastAdv = endedAdvanceCooldown.get(cooldownKey) || 0;
        if (Date.now() - lastAdv < 5000) {
          if (typeof ack === 'function') ack({ success: true, deduped: true });
          return;
        }
        endedAdvanceCooldown.set(cooldownKey, Date.now());

        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }

        // Lock playback_states + rooms row inside a transaction to strictly serialize transitions
        conn = await db.getConnection();
        await conn.beginTransaction();

        const [psRows] = await conn.query(
          `SELECT video_id, version, is_playing FROM playback_states WHERE room_id = ? LIMIT 1 FOR UPDATE`,
          [parsedRoomId]
        );
        const lockedPlayback = psRows[0];
        if (!lockedPlayback || Number(lockedPlayback.video_id) !== parsedVideoId) {
          await conn.rollback();
          if (typeof ack === 'function') ack({ success: true, stale: true });
          return;
        }
        if (version !== null && Number(lockedPlayback.version) !== Number(version)) {
          await conn.rollback();
          if (typeof ack === 'function') ack({ success: true, stale: true });
          return;
        }

        const [roomRows] = await conn.query(
          `SELECT auto_play_next, auto_queue_json FROM rooms WHERE id = ? LIMIT 1 FOR UPDATE`,
          [parsedRoomId]
        );
        const lockedRoom = roomRows[0] || access.room;
        const autoPlayNext =
          lockedRoom.auto_play_next !== undefined ? Boolean(lockedRoom.auto_play_next) : true;

        if (!autoPlayNext) {
          await conn.query(
            `UPDATE playback_states SET is_playing = FALSE, position_seconds = 0, version = version + 1 WHERE room_id = ?`,
            [parsedRoomId]
          );
          await conn.commit();
          const pausedState = await getPlaybackState(parsedRoomId);
          io.to(`room:${parsedRoomId}`).emit('playback:sync', { ...pausedState, action: 'ended_pause' });
          if (typeof ack === 'function') ack({ success: true, advanced: false });
          return;
        }

        const uploadVideos = await getRoomVideosByUploadSequence(parsedRoomId, conn);
        const regularVideos = await getRoomVideos(parsedRoomId, conn);
        const autoQueueIds = parseAutoQueue(lockedRoom);

        let nextVideo = null;
        let isFromQueue = false;
        let updatedQueue = autoQueueIds;

        // Priority 1: Active poll/tie deterministic queue (poll winner or tied videos in upload sequence)
        if (autoQueueIds.length > 0 && autoQueueIds.includes(parsedVideoId)) {
          isFromQueue = true;
          const qIdx = autoQueueIds.indexOf(parsedVideoId);
          for (let i = qIdx + 1; i < autoQueueIds.length; i += 1) {
            const candidate = uploadVideos.find((v) => Number(v.id) === Number(autoQueueIds[i]));
            if (candidate) {
              nextVideo = candidate;
              break;
            }
          }
          if (!nextVideo) {
            updatedQueue = [];
          }
        } else {
          // Priority 2: No active poll queue -> follow playlist / upload sequence
          const curIdx = regularVideos.findIndex((v) => Number(v.id) === parsedVideoId);
          if (curIdx >= 0 && curIdx + 1 < regularVideos.length) {
            nextVideo = regularVideos[curIdx + 1];
          }
        }

        if (nextVideo) {
          await conn.query(
            `UPDATE playback_states
             SET video_id = ?,
                 source_type = 'uploaded',
                 platform_id = NULL,
                 platform_name = NULL,
                 external_url = NULL,
                 external_video_id = NULL,
                 external_title = NULL,
                 embed_supported = FALSE,
                 is_playing = TRUE,
                 position_seconds = 0,
                 updated_by = ?,
                 version = version + 1
             WHERE room_id = ?`,
            [nextVideo.id, user.id, parsedRoomId]
          );
          await conn
            .query(`UPDATE rooms SET playlist_completed = FALSE WHERE id = ?`, [parsedRoomId])
            .catch(() => {});
          await conn.commit();

          const [nextState, sysMsg] = await Promise.all([
            getPlaybackState(parsedRoomId),
            addSystemMessage(
              parsedRoomId,
              isFromQueue
                ? `Auto-playing next video in sequence: "${nextVideo.title}".`
                : `Auto-playing next video (#${nextVideo.playlist_order}): "${nextVideo.title}".`
            ),
          ]);

          io.to(`room:${parsedRoomId}`).emit('playback:sync', {
            ...nextState,
            action: 'auto_next',
            actorName: isFromQueue ? 'Auto Queue' : 'Playlist',
          });
          io.to(`room:${parsedRoomId}`).emit('room:playlist_state', {
            roomId: parsedRoomId,
            playlistCompleted: false,
            autoPlayNext: true,
            autoQueue: updatedQueue,
          });
          io.to(`room:${parsedRoomId}`).emit('chat:message', sysMsg);
          if (typeof ack === 'function') ack({ success: true, advanced: true, nextVideo });
        } else {
          // Last video finished: pause cleanly and clear any completed poll/tie queue
          await conn.query(
            `UPDATE playback_states SET is_playing = FALSE, version = version + 1 WHERE room_id = ?`,
            [parsedRoomId]
          );
          await conn
            .query(
              `UPDATE rooms SET playlist_completed = TRUE, auto_queue_json = NULL WHERE id = ?`,
              [parsedRoomId]
            )
            .catch(() => {});
          await conn.commit();

          const [endedState, sysMsg] = await Promise.all([
            getPlaybackState(parsedRoomId),
            addSystemMessage(
              parsedRoomId,
              isFromQueue
                ? 'All queued poll videos have finished playing!'
                : 'Playlist completed! All videos in sequence have finished playing.'
            ),
          ]);
          io.to(`room:${parsedRoomId}`).emit('playback:sync', {
            ...endedState,
            action: 'playlist_completed',
          });
          io.to(`room:${parsedRoomId}`).emit('room:playlist_state', {
            roomId: parsedRoomId,
            playlistCompleted: true,
            autoPlayNext: true,
            autoQueue: [],
          });
          io.to(`room:${parsedRoomId}`).emit('room:playlist_completed', {
            roomId: parsedRoomId,
            totalVideos: isFromQueue ? autoQueueIds.length : regularVideos.length,
          });
          io.to(`room:${parsedRoomId}`).emit('chat:message', sysMsg);
          if (typeof ack === 'function') ack({ success: true, advanced: false, playlistCompleted: true });
        }
      } catch (err) {
        await conn?.rollback?.().catch(() => {});
        console.error('[Socket] playback:ended error:', err);
        if (typeof ack === 'function') ack({ success: false });
      } finally {
        conn?.release?.();
      }
    });

    socket.on('room:set_autoplay', async ({ roomId, autoPlayNext }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }
        const nextVal = Boolean(autoPlayNext);
        await db.query(`UPDATE rooms SET auto_play_next = ? WHERE id = ?`, [nextVal, parsedRoomId]);
        io.to(`room:${parsedRoomId}`).emit('room:playlist_state', {
          roomId: parsedRoomId,
          autoPlayNext: nextVal,
          playlistCompleted: Boolean(access.room.playlist_completed),
        });
        if (typeof ack === 'function') ack({ success: true, autoPlayNext: nextVal });
      } catch (err) {
        console.error('[Socket] room:set_autoplay error:', err);
        if (typeof ack === 'function') ack({ success: false });
      }
    });

    // Clear playlist_completed when user manually selects a video
    socket.on('room:reset_playlist_completed', async ({ roomId }) => {
      const parsedRoomId = Number(roomId);
      await db.query(`UPDATE rooms SET playlist_completed = FALSE WHERE id = ?`, [parsedRoomId]).catch(() => {});
      io.to(`room:${parsedRoomId}`).emit('room:playlist_state', {
        roomId: parsedRoomId,
        playlistCompleted: false,
      });
    });

    // =====================================================
    // LIVE POLL SOCKET EVENTS
    // =====================================================
    socket.on('poll:create', async (payload, ack) => {
      try {
        const parsedRoomId = Number(payload?.roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }
        const poll = await createRoomPoll(io, {
          roomId: parsedRoomId,
          userId: user.id,
          userName: user.name,
          question: payload?.question,
          options: payload?.options,
          durationSeconds: payload?.durationSeconds || 60,
          pollType: payload?.pollType || 'general',
          autoPlayWinner: payload?.autoPlayWinner !== false,
        });
        if (typeof ack === 'function') ack({ success: true, poll });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('poll:vote', async ({ roomId, pollId, optionId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }
        const poll = await castPollVote(io, {
          roomId: parsedRoomId,
          pollId,
          optionId,
          userId: user.id,
        });
        if (typeof ack === 'function') ack({ success: true, poll });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('poll:close', async ({ roomId, pollId }, ack) => {
      try {
        const parsedRoomId = Number(roomId);
        const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
        if (access.error) {
          if (typeof ack === 'function') ack({ success: false, message: access.error });
          return;
        }
        const result = await finalizePoll(io, pollId, {
          reason: 'closed_early',
          actorName: user.name,
        });
        if (typeof ack === 'function') ack({ success: true, ...result });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('disconnect', async () => {
      try {
        cleanupUserCalls(io, user.id, socket.id);
        await db.query(
          `UPDATE room_member_connections
           SET connection_status = 'disconnected', disconnected_at = NOW()
           WHERE socket_id = ?`,
          [socket.id]
        );

        for (const roomId of socket.data.joinedRooms) {
          const members = await getRoomMembersWithStatus(roomId);
          const connectedCount = members.filter((m) => m.is_connected).length;
          io.to(`room:${roomId}`).emit('room:members_updated', { roomId, members, connectedCount });

          // If no connected sockets remain in this room, start empty countdown
          const anyConnected = members.some((m) => m.is_connected);
          const activeCount = await getActiveMemberCount(roomId);
          if (!anyConnected || activeCount === 0) {
            await db.query(
              `UPDATE rooms
               SET empty_since = COALESCE(empty_since, NOW()),
                   empty_expires_at = COALESCE(empty_expires_at, DATE_ADD(NOW(), INTERVAL ? HOUR))
               WHERE id = ? AND status = 'active'`,
              [env.emptyRoomExpiryHours, roomId]
            );
          }
        }

        await unregisterUserSocket(io, user.id, socket.id);
      } catch (error) {
        console.error('[Socket] disconnect cleanup error:', error);
      }
    });
  });
};
