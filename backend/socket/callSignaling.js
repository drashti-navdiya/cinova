import db from '../config/db.js';
import { getRoomMembersWithStatus } from '../services/roomService.js';
import { createNotification } from '../services/notificationService.js';

const recordCallStart = async (call) => {
  try {
    const [res] = await db.query(
      `INSERT IGNORE INTO call_sessions (call_key, room_id, caller_id, call_type, status, participant_count, peak_participants, started_at)
       VALUES (?, ?, ?, ?, 'ringing', 1, 1, NOW())`,
      [call.callId, call.roomId, call.caller.id, call.callType]
    );
    const sessionId = res.insertId;
    if (sessionId) {
      call.dbSessionId = sessionId;
      await db.query(
        `INSERT IGNORE INTO call_session_participants (call_session_id, user_id, joined_at)
         VALUES (?, ?, NOW())`,
        [sessionId, call.caller.id]
      );
    }
  } catch {
    // Non-blocking analytics persistence
  }
};

const recordCallParticipantJoined = async (call, userId) => {
  try {
    let sessionId = call.dbSessionId;
    if (!sessionId) {
      const [rows] = await db.query(`SELECT id FROM call_sessions WHERE call_key = ? LIMIT 1`, [call.callId]);
      sessionId = rows[0]?.id;
      if (sessionId) call.dbSessionId = sessionId;
    }
    if (!sessionId) return;

    const currentCount = call.participants.size;
    await db.query(
      `UPDATE call_sessions
       SET status = 'connected',
           connected_at = COALESCE(connected_at, NOW()),
           participant_count = ?,
           peak_participants = GREATEST(peak_participants, ?)
       WHERE id = ?`,
      [currentCount, currentCount, sessionId]
    );
    await db.query(
      `INSERT IGNORE INTO call_session_participants (call_session_id, user_id, joined_at)
       VALUES (?, ?, NOW())`,
      [sessionId, Number(userId)]
    );
  } catch {
    // Non-blocking analytics persistence
  }
};

const recordCallParticipantLeft = async (call, userId) => {
  if (!call?.dbSessionId) return;
  try {
    await db.query(
      `UPDATE call_session_participants SET left_at = COALESCE(left_at, NOW())
       WHERE call_session_id = ? AND user_id = ?`,
      [call.dbSessionId, Number(userId)]
    );
  } catch {
    // Non-blocking
  }
};

const recordCallEnd = async (call, reason = 'ended') => {
  try {
    let sessionId = call.dbSessionId;
    if (!sessionId) {
      const [rows] = await db.query(`SELECT id FROM call_sessions WHERE call_key = ? LIMIT 1`, [call.callId]);
      sessionId = rows[0]?.id;
    }
    if (!sessionId) return;

    const finalStatus = call.hasConnected
      ? 'completed'
      : reason === 'no_answer'
        ? 'missed'
        : reason === 'declined' || reason === 'busy'
          ? 'declined'
          : 'failed';
    const durationSec = call.connectedAtMs
      ? Math.max(0, Math.round((Date.now() - call.connectedAtMs) / 1000))
      : 0;

    await db.query(
      `UPDATE call_sessions
       SET status = ?,
           ended_at = NOW(),
           duration_seconds = ?,
           end_reason = ?
       WHERE id = ?`,
      [finalStatus, durationSec, String(reason || 'ended').slice(0, 50), sessionId]
    );
    await db.query(
      `UPDATE call_session_participants SET left_at = COALESCE(left_at, NOW())
       WHERE call_session_id = ?`,
      [sessionId]
    );
  } catch {
    // Non-blocking analytics persistence
  }
};

const activeCallsById = new Map();
const roomActiveCallId = new Map();

const RING_TIMEOUT_MS = 45000;

const serializeParticipant = (p) => ({
  id: p.id,
  name: p.name,
  avatar: p.avatar || null,
  muted: Boolean(p.muted),
  videoOff: Boolean(p.videoOff),
  screenSharing: Boolean(p.screenSharing),
});

const serializeCallSummary = (call) => ({
  callId: call.callId,
  roomId: call.roomId,
  roomTitle: call.roomTitle,
  callType: call.callType,
  caller: call.caller,
  participants: Array.from(call.participants.values()).map(serializeParticipant),
  ringingUserIds: Array.from(call.ringingUserIds),
  hasConnected: Boolean(call.hasConnected),
  createdAt: call.createdAt,
});

const emitRoomCallStatus = (io, roomId) => {
  const callId = roomActiveCallId.get(Number(roomId));
  const call = callId ? activeCallsById.get(callId) : null;
  io.to(`room:${roomId}`).emit('call:room_status', {
    roomId: Number(roomId),
    activeCall: call ? serializeCallSummary(call) : null,
  });
};

const destroyCall = (io, call, reason = 'ended', endedBy = null) => {
  if (!call) return;
  if (call.ringTimer) {
    clearTimeout(call.ringTimer);
    call.ringTimer = null;
  }

  activeCallsById.delete(call.callId);
  if (roomActiveCallId.get(call.roomId) === call.callId) {
    roomActiveCallId.delete(call.roomId);
  }

  recordCallEnd(call, reason).catch(() => {});

  const recipientIds = new Set([
    ...call.participants.keys(),
    ...call.ringingUserIds.values(),
  ]);

  const payload = {
    callId: call.callId,
    roomId: call.roomId,
    reason,
    endedBy,
  };

  for (const uid of recipientIds) {
    io.to(`user:${uid}`).emit('call:ended', payload);
  }
  io.to(`room:${call.roomId}`).emit('call:ended', payload);
  emitRoomCallStatus(io, call.roomId);
};

export const getRoomActiveCallSummary = (roomId) => {
  const callId = roomActiveCallId.get(Number(roomId));
  const call = callId ? activeCallsById.get(callId) : null;
  return call ? serializeCallSummary(call) : null;
};

export const destroyRoomCall = (io, roomId, reason = 'room_closed') => {
  const callId = roomActiveCallId.get(Number(roomId));
  const call = callId ? activeCallsById.get(callId) : null;
  if (call) {
    destroyCall(io, call, reason, null);
  }
};

export const removeUserFromRoomCall = (io, roomId, userId, reason = 'removed') => {
  const parsedRoomId = Number(roomId);
  const uid = Number(userId);
  const callId = roomActiveCallId.get(parsedRoomId);
  const call = callId ? activeCallsById.get(callId) : null;
  if (!call) return;

  const existingP = call.participants.get(uid);
  const wasParticipant = Boolean(existingP);
  const wasRinging = call.ringingUserIds.has(uid);
  if (!wasParticipant && !wasRinging) return;

  call.participants.delete(uid);
  call.ringingUserIds.delete(uid);

  if (io) {
    io.to(`user:${uid}`).emit('call:ended', {
      callId: call.callId,
      roomId: parsedRoomId,
      reason,
      endedBy: null,
    });
  }

  const shouldDestroy =
    call.participants.size === 0 ||
    (call.participants.size === 1 && call.ringingUserIds.size === 0 && call.hasConnected);

  if (shouldDestroy) {
    destroyCall(io, call, reason, existingP ? { id: existingP.id, name: existingP.name } : null);
  } else if (wasParticipant && io) {
    const remaining = Array.from(call.participants.values()).map(serializeParticipant);
    for (const peerId of call.participants.keys()) {
      io.to(`user:${peerId}`).emit('call:participant_left', {
        callId: call.callId,
        roomId: parsedRoomId,
        userId: uid,
        userName: existingP?.name || 'Member',
        participants: remaining,
      });
    }
    emitRoomCallStatus(io, parsedRoomId);
  }
};

export const findUserActiveCall = (userId) => {
  const uid = Number(userId);
  for (const call of activeCallsById.values()) {
    if (call.participants.has(uid)) return call;
  }
  return null;
};

export const cleanupUserCalls = (io, userId, socketId = null) => {
  const uid = Number(userId);
  for (const call of activeCallsById.values()) {
    const existingP = call.participants.get(uid);
    const wasParticipant = Boolean(existingP);
    const wasRinging = call.ringingUserIds.has(uid);
    if (!wasParticipant && !wasRinging) continue;

    // If user disconnected one tab while still on the call via another socket, keep call alive
    if (wasParticipant && socketId && existingP.socketId && existingP.socketId !== socketId) {
      continue;
    }

    // If ringing user still has other active tabs/devices connected, keep ringing
    if (!wasParticipant && wasRinging && socketId) {
      const remainingSockets = io.sockets.adapter.rooms.get(`user:${uid}`)?.size || 0;
      if (remainingSockets > 0) continue;
    }

    const leaving = existingP;
    call.participants.delete(uid);
    call.ringingUserIds.delete(uid);
    if (wasParticipant) {
      recordCallParticipantLeft(call, uid).catch(() => {});
    }

    if (wasRinging && !wasParticipant) {
      io.to(`user:${call.caller.id}`).emit('call:rejected', {
        callId: call.callId,
        roomId: call.roomId,
        userId: uid,
        reason: 'disconnected',
      });
    }

    const shouldDestroy =
      call.participants.size === 0 ||
      (call.participants.size === 1 &&
        call.ringingUserIds.size === 0 &&
        (call.hasConnected || Number(call.caller.id) === uid || wasRinging));

    if (shouldDestroy) {
      destroyCall(io, call, 'disconnected', leaving ? { id: leaving.id, name: leaving.name } : null);
    } else if (wasParticipant) {
      for (const peerId of call.participants.keys()) {
        io.to(`user:${peerId}`).emit('call:participant_left', {
          callId: call.callId,
          roomId: call.roomId,
          userId: uid,
          userName: leaving?.name || 'Member',
          participants: Array.from(call.participants.values()).map(serializeParticipant),
        });
      }
      emitRoomCallStatus(io, call.roomId);
    }
  }
};

export const registerCallSignalingHandlers = (io, socket, user, verifyActiveRoomAccess) => {
  socket.on('call:start', async ({ roomId, callType = 'voice', targetUserId = null }, ack) => {
    try {
      const parsedRoomId = Number(roomId);
      const normalizedType = callType === 'video' ? 'video' : 'voice';

      const access = await verifyActiveRoomAccess(parsedRoomId, user.id);
      if (access.error) {
        if (typeof ack === 'function') ack({ success: false, message: access.error });
        return;
      }

      // Guard against caller already being in another active call (auto-evict stale/zombie calls)
      const callerBusyCall = findUserActiveCall(user.id);
      if (callerBusyCall) {
        const existingCaller = callerBusyCall.participants.get(Number(user.id));
        const liveSockets = await io.in(`user:${Number(user.id)}`).fetchSockets().catch(() => []);
        const socketStillAlive =
          existingCaller?.socketId && liveSockets.some((s) => s.id === existingCaller.socketId);

        if (!socketStillAlive && callerBusyCall.participants.size <= 1) {
          destroyCall(io, callerBusyCall, 'stale_replaced', null);
        } else {
          if (typeof ack === 'function') {
            ack({
              success: false,
              code: 'USER_ALREADY_IN_CALL',
              message: 'You are already in an active call. End it before starting a new one.',
            });
          }
          return;
        }
      }

      const existingCallId = roomActiveCallId.get(parsedRoomId);
      if (existingCallId && activeCallsById.has(existingCallId)) {
        const existingCall = activeCallsById.get(existingCallId);
        // Auto-evict dead calls where zero participants have a live socket
        let anyAlive = false;
        for (const p of existingCall.participants.values()) {
          const pSockets = await io.in(`user:${Number(p.id)}`).fetchSockets().catch(() => []);
          if (pSockets.length > 0) {
            anyAlive = true;
            break;
          }
        }
        if (!anyAlive) {
          destroyCall(io, existingCall, 'stale_replaced', null);
        } else {
          if (typeof ack === 'function') {
            ack({
              success: false,
              code: 'CALL_ALREADY_ACTIVE',
              activeCall: serializeCallSummary(existingCall),
              message: 'A call is already active in this room. Join the active call instead.',
            });
          }
          return;
        }
      }

      // Cross-check BOTH DB connection flags AND live Socket.IO rooms so calls never falsely report "no one online"
      const members = await getRoomMembersWithStatus(parsedRoomId);
      const roomLiveSockets = await io.in(`room:${parsedRoomId}`).fetchSockets().catch(() => []);
      const liveRoomUserIds = new Set(roomLiveSockets.map((s) => Number(s.user?.id)).filter(Boolean));

      const connectedPeers = [];
      for (const m of members) {
        const peerUid = Number(m.user_id);
        if (peerUid === Number(user.id)) continue;
        let isLive = Boolean(m.is_connected) || liveRoomUserIds.has(peerUid);
        if (!isLive) {
          const userSockets = await io.in(`user:${peerUid}`).fetchSockets().catch(() => []);
          isLive = userSockets.length > 0;
        }
        if (isLive) {
          connectedPeers.push(m);
        }
      }

      let targets = connectedPeers;
      if (targetUserId !== null && targetUserId !== undefined) {
        const targetUid = Number(targetUserId);
        targets = connectedPeers.filter((m) => Number(m.user_id) === targetUid);
        if (targets.length === 0) {
          if (typeof ack === 'function') {
            ack({
              success: false,
              message: 'That participant is not currently connected in the room.',
            });
          }
          return;
        }
      } else if (targets.length === 0) {
        if (typeof ack === 'function') {
          ack({
            success: false,
            message: 'No other connected room members are online to call right now.',
          });
        }
        return;
      }

      const callId = `${parsedRoomId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const callerInfo = { id: Number(user.id), name: user.name, avatar: user.avatar || null };
      const targetIds = targets.map((m) => Number(m.user_id));

      const call = {
        callId,
        roomId: parsedRoomId,
        roomTitle: access.room.title,
        callType: normalizedType,
        caller: callerInfo,
        participants: new Map([
          [
            Number(user.id),
            {
              ...callerInfo,
              socketId: socket.id,
              muted: false,
              videoOff: normalizedType !== 'video',
              screenSharing: false,
            },
          ],
        ]),
        ringingUserIds: new Set(targetIds),
        hasConnected: false,
        connectedAtMs: null,
        dbSessionId: null,
        createdAt: Date.now(),
        ringTimer: null,
      };

      recordCallStart(call).catch(() => {});

      call.ringTimer = setTimeout(async () => {
        const current = activeCallsById.get(callId);
        if (current && current.participants.size <= 1) {
          const missedIds = Array.from(current.ringingUserIds);
          destroyCall(io, current, 'no_answer');
          for (const mid of missedIds) {
            await createNotification(
              {
                userId: mid,
                type: current.callType === 'video' ? 'missed_video_call' : 'missed_voice_call',
                title: `Missed ${current.callType === 'video' ? 'Video' : 'Voice'} Call`,
                message: `You missed a ${current.callType} call from ${callerInfo.name} in "${current.roomTitle}".`,
                link: `/room/${current.roomId}`,
                roomId: current.roomId,
                actorId: callerInfo.id,
              },
              { io }
            );
          }
        }
      }, RING_TIMEOUT_MS);

      activeCallsById.set(callId, call);
      roomActiveCallId.set(parsedRoomId, callId);

      for (const targetUid of targetIds) {
        io.to(`user:${targetUid}`).emit('call:incoming', {
          callId,
          roomId: parsedRoomId,
          roomTitle: access.room.title,
          callType: normalizedType,
          caller: callerInfo,
          targetUserId: targetUserId ? Number(targetUserId) : null,
        });

        // Persistent real-time notification for incoming call
        createNotification(
          {
            userId: targetUid,
            type: normalizedType === 'video' ? 'video_call_incoming' : 'voice_call_incoming',
            title: `Incoming ${normalizedType === 'video' ? 'Video' : 'Voice'} Call`,
            message: `${callerInfo.name} started a ${normalizedType} call in "${access.room.title}".`,
            link: `/room/${parsedRoomId}`,
            roomId: parsedRoomId,
            actorId: callerInfo.id,
            metadata: { callId, roomId: parsedRoomId, callType: normalizedType },
          },
          { io }
        ).catch(() => {});
      }

      emitRoomCallStatus(io, parsedRoomId);

      if (typeof ack === 'function') {
        ack({
          success: true,
          call: serializeCallSummary(call),
        });
      }
    } catch (error) {
      console.error('[Socket] call:start error:', error);
      if (typeof ack === 'function') {
        ack({ success: false, message: 'Failed to initiate call.' });
      }
    }
  });

  socket.on('call:ringing', ({ callId }) => {
    const call = activeCallsById.get(String(callId || ''));
    if (!call || !call.ringingUserIds.has(Number(user.id))) return;

    io.to(`user:${call.caller.id}`).emit('call:ringing', {
      callId: call.callId,
      roomId: call.roomId,
      userId: Number(user.id),
      userName: user.name,
    });
  });

  socket.on('call:accept', async ({ callId, roomId }, ack) => {
    try {
      const call = activeCallsById.get(String(callId || ''));
      if (!call || (roomId && Number(roomId) !== call.roomId)) {
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Call is no longer active.' });
        }
        return;
      }

      const access = await verifyActiveRoomAccess(call.roomId, user.id);
      if (access.error) {
        if (typeof ack === 'function') ack({ success: false, message: access.error });
        return;
      }

      if (call.ringTimer) {
        clearTimeout(call.ringTimer);
        call.ringTimer = null;
      }

      const uid = Number(user.id);
      const existingParticipants = Array.from(call.participants.values())
        .filter((p) => p.id !== uid)
        .map(serializeParticipant);

      call.ringingUserIds.delete(uid);
      call.hasConnected = true;
      if (!call.connectedAtMs) {
        call.connectedAtMs = Date.now();
      }

      const participant = {
        id: uid,
        name: user.name,
        avatar: user.avatar || null,
        socketId: socket.id,
        muted: false,
        videoOff: call.callType !== 'video',
        screenSharing: false,
      };
      call.participants.set(uid, participant);
      recordCallParticipantJoined(call, uid).catch(() => {});

      const allParticipants = Array.from(call.participants.values()).map(serializeParticipant);

      for (const peer of existingParticipants) {
        io.to(`user:${peer.id}`).emit('call:participant_joined', {
          callId: call.callId,
          roomId: call.roomId,
          callType: call.callType,
          participant: serializeParticipant(participant),
          participants: allParticipants,
        });
      }

      emitRoomCallStatus(io, call.roomId);

      if (typeof ack === 'function') {
        ack({
          success: true,
          call: serializeCallSummary(call),
          existingParticipants,
        });
      }
    } catch (error) {
      console.error('[Socket] call:accept error:', error);
      if (typeof ack === 'function') {
        ack({ success: false, message: 'Failed to join call.' });
      }
    }
  });

  socket.on('call:reject', ({ callId, reason = 'declined' }, ack) => {
    const call = activeCallsById.get(String(callId || ''));
    if (!call) {
      if (typeof ack === 'function') ack({ success: true });
      return;
    }

    const uid = Number(user.id);
    call.ringingUserIds.delete(uid);

    io.to(`user:${call.caller.id}`).emit('call:rejected', {
      callId: call.callId,
      roomId: call.roomId,
      userId: uid,
      userName: user.name,
      reason,
    });

    if (call.participants.size <= 1 && call.ringingUserIds.size === 0) {
      destroyCall(io, call, reason || 'declined', { id: uid, name: user.name });
    } else {
      emitRoomCallStatus(io, call.roomId);
    }

    if (typeof ack === 'function') ack({ success: true });
  });

  socket.on('call:offer', ({ callId, targetUserId, sdp, iceRestart = false }) => {
    const call = activeCallsById.get(String(callId || ''));
    const uid = Number(user.id);
    const targetUid = Number(targetUserId);
    if (!call || !sdp || !call.participants.has(uid) || !call.participants.has(targetUid)) return;

    const fromParticipant = call.participants.get(uid);
    io.to(`user:${targetUid}`).emit('call:offer', {
      callId: call.callId,
      roomId: call.roomId,
      fromUserId: uid,
      fromUser: serializeParticipant(fromParticipant),
      sdp,
      iceRestart: Boolean(iceRestart),
    });
  });

  socket.on('call:answer', ({ callId, targetUserId, sdp }) => {
    const call = activeCallsById.get(String(callId || ''));
    const uid = Number(user.id);
    const targetUid = Number(targetUserId);
    if (!call || !sdp || !call.participants.has(uid) || !call.participants.has(targetUid)) return;

    io.to(`user:${targetUid}`).emit('call:answer', {
      callId: call.callId,
      roomId: call.roomId,
      fromUserId: uid,
      sdp,
    });
  });

  socket.on('call:ice_candidate', ({ callId, targetUserId, candidate }) => {
    const call = activeCallsById.get(String(callId || ''));
    const uid = Number(user.id);
    const targetUid = Number(targetUserId);
    if (!call || !candidate || !call.participants.has(uid) || !call.participants.has(targetUid)) {
      return;
    }

    io.to(`user:${targetUid}`).emit('call:ice_candidate', {
      callId: call.callId,
      roomId: call.roomId,
      fromUserId: uid,
      candidate,
    });
  });

  socket.on('call:media_state', ({ callId, muted, videoOff, screenSharing }) => {
    const call = activeCallsById.get(String(callId || ''));
    const uid = Number(user.id);
    if (!call || !call.participants.has(uid)) return;

    const p = call.participants.get(uid);
    if (muted !== undefined) p.muted = Boolean(muted);
    if (videoOff !== undefined) p.videoOff = Boolean(videoOff);
    if (screenSharing !== undefined) p.screenSharing = Boolean(screenSharing);

    for (const peerId of call.participants.keys()) {
      if (peerId === uid) continue;
      io.to(`user:${peerId}`).emit('call:media_state', {
        callId: call.callId,
        roomId: call.roomId,
        userId: uid,
        muted: p.muted,
        videoOff: p.videoOff,
        screenSharing: p.screenSharing,
      });
    }
  });

  socket.on('call:end', ({ callId }, ack) => {
    const call = activeCallsById.get(String(callId || ''));
    if (!call) {
      if (typeof ack === 'function') ack({ success: true });
      return;
    }

    const uid = Number(user.id);
    const wasParticipant = call.participants.has(uid);
    const unansweredTargets =
      !call.hasConnected && Number(call.caller.id) === uid
        ? Array.from(call.ringingUserIds)
        : [];
    call.participants.delete(uid);
    call.ringingUserIds.delete(uid);
    if (wasParticipant) {
      recordCallParticipantLeft(call, uid).catch(() => {});
    }

    const shouldEndAll =
      call.participants.size === 0 ||
      (!call.hasConnected && Number(call.caller.id) === uid) ||
      (call.participants.size <= 1 && call.ringingUserIds.size === 0);

    if (shouldEndAll) {
      destroyCall(io, call, 'ended', { id: uid, name: user.name });
      // Send missed call notifications if caller cancelled before anyone answered
      for (const mid of unansweredTargets) {
        createNotification(
          {
            userId: mid,
            type: call.callType === 'video' ? 'missed_video_call' : 'missed_voice_call',
            title: `Missed ${call.callType === 'video' ? 'Video' : 'Voice'} Call`,
            message: `You missed a ${call.callType} call from ${call.caller.name} in "${call.roomTitle}".`,
            link: `/room/${call.roomId}`,
            roomId: call.roomId,
            actorId: call.caller.id,
          },
          { io }
        ).catch(() => {});
      }
    } else if (wasParticipant) {
      const remaining = Array.from(call.participants.values()).map(serializeParticipant);
      for (const peerId of call.participants.keys()) {
        io.to(`user:${peerId}`).emit('call:participant_left', {
          callId: call.callId,
          roomId: call.roomId,
          userId: uid,
          userName: user.name,
          participants: remaining,
        });
      }
      emitRoomCallStatus(io, call.roomId);
    }

    if (typeof ack === 'function') ack({ success: true });
  });
};
