import db from '../config/db.js';
import { env } from '../config/env.js';
import { getUserPresenceSnapshot } from './presenceService.js';

export const getRoomById = async (roomId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT r.*, u.name AS creator_name, u.avatar AS creator_avatar
     FROM rooms r
     JOIN users u ON u.id = r.creator_id
     WHERE r.id = ?
     LIMIT 1`,
    [roomId]
  );
  return rows[0] || null;
};

export const getRoomMember = async (roomId, userId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT * FROM room_members WHERE room_id = ? AND user_id = ? LIMIT 1`,
    [roomId, userId]
  );
  return rows[0] || null;
};

export const getActiveMemberCount = async (roomId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS count FROM room_members WHERE room_id = ? AND status = 'active'`,
    [roomId]
  );
  return Number(rows[0]?.count || 0);
};

export const getRoomMembersWithStatus = async (roomId, conn = db) => {
  let rows;
  try {
    [rows] = await conn.query(
      `SELECT
         rm.id AS room_member_id,
         rm.room_id,
         rm.user_id,
         rm.role,
         rm.status,
         rm.joined_at,
         u.name,
         u.username,
         u.email,
         u.avatar,
         u.presence_status,
         u.last_seen_at,
         CASE
           WHEN EXISTS (
             SELECT 1
             FROM room_member_connections rmc
             WHERE rmc.room_member_id = rm.id
               AND rmc.connection_status = 'connected'
           ) THEN 1
           ELSE 0
         END AS is_connected
       FROM room_members rm
       JOIN users u ON u.id = rm.user_id
       WHERE rm.room_id = ? AND rm.status = 'active'
       ORDER BY (rm.role = 'host') DESC, rm.joined_at ASC`,
      [roomId]
    );
  } catch {
    [rows] = await conn.query(
      `SELECT
         rm.id AS room_member_id,
         rm.room_id,
         rm.user_id,
         rm.role,
         rm.status,
         rm.joined_at,
         u.name,
         u.username,
         u.email,
         u.avatar,
         u.last_seen_at,
         CASE
           WHEN EXISTS (
             SELECT 1
             FROM room_member_connections rmc
             WHERE rmc.room_member_id = rm.id
               AND rmc.connection_status = 'connected'
           ) THEN 1
           ELSE 0
         END AS is_connected
       FROM room_members rm
       JOIN users u ON u.id = rm.user_id
       WHERE rm.room_id = ? AND rm.status = 'active'
       ORDER BY (rm.role = 'host') DESC, rm.joined_at ASC`,
      [roomId]
    );
  }

  return rows.map((r) => {
    const snap = getUserPresenceSnapshot(r.user_id, r.presence_status);
    const connected = Boolean(r.is_connected);
    const effective = !connected
      ? snap.isOnline
        ? snap.effectiveStatus
        : 'offline'
      : snap.manualStatus === 'busy'
        ? 'busy'
        : snap.effectiveStatus === 'watching'
          ? 'watching'
          : 'online';
    return {
      ...r,
      is_connected: connected,
      presence_status: effective,
      manual_status: snap.manualStatus,
      activity:
        effective === 'watching'
          ? snap.activity
          : effective === 'busy'
            ? 'Busy'
            : effective === 'online'
              ? connected
                ? 'In room'
                : 'Online'
              : 'Offline',
      last_seen_at: r.last_seen_at || null,
    };
  });
};

export const getPendingRejoinRequests = async (roomId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       rr.id,
       rr.room_id,
       rr.user_id,
       rr.status,
       rr.requested_at,
       u.name,
       u.email,
       u.avatar
     FROM room_member_rejoin_requests rr
     JOIN users u ON u.id = rr.user_id
     WHERE rr.room_id = ? AND rr.status = 'pending'
     ORDER BY rr.requested_at ASC`,
    [roomId]
  );
  return rows;
};

export const addSystemMessage = async (roomId, message, conn = db) => {
  const [result] = await conn.query(
    `INSERT INTO chat_messages (room_id, sender_id, message, message_type)
     VALUES (?, NULL, ?, 'system')`,
    [roomId, message]
  );
  const [rows] = await conn.query(
    `SELECT id, room_id, sender_id, message, message_type, created_at
     FROM chat_messages WHERE id = ?`,
    [result.insertId]
  );
  return rows[0];
};

export const getChatReactionsMap = async (messageIds, conn = db) => {
  const map = new Map();
  if (!messageIds || messageIds.length === 0) return map;

  try {
    const placeholders = messageIds.map(() => '?').join(',');
    const [rows] = await conn.query(
      `SELECT r.message_id, r.user_id, r.emoji, u.name AS user_name
       FROM chat_message_reactions r
       JOIN users u ON u.id = r.user_id
       WHERE r.message_id IN (${placeholders})
       ORDER BY r.created_at ASC`,
      messageIds
    );

    for (const row of rows) {
      const mid = Number(row.message_id);
      if (!map.has(mid)) map.set(mid, []);
      map.get(mid).push({
        user_id: Number(row.user_id),
        user_name: row.user_name,
        emoji: row.emoji,
      });
    }
  } catch {
    // Table may not exist yet during very first boot before migration
  }
  return map;
};

export const groupReactionsList = (rawList = []) => {
  const byEmoji = new Map();
  for (const item of rawList) {
    if (!byEmoji.has(item.emoji)) {
      byEmoji.set(item.emoji, { emoji: item.emoji, count: 0, users: [] });
    }
    const entry = byEmoji.get(item.emoji);
    entry.count += 1;
    entry.users.push({ id: Number(item.user_id), name: item.user_name });
  }
  return Array.from(byEmoji.values());
};

export const getChatMessageById = async (messageId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       cm.id,
       cm.room_id,
       cm.sender_id,
       cm.reply_to_message_id,
       cm.message,
       cm.message_type,
       cm.created_at,
       u.name AS sender_name,
       u.avatar AS sender_avatar,
       rm.sender_id AS reply_sender_id,
       rm.message AS reply_message,
       rm.message_type AS reply_message_type,
       ru.name AS reply_sender_name
     FROM chat_messages cm
     LEFT JOIN users u ON u.id = cm.sender_id
     LEFT JOIN chat_messages rm ON rm.id = cm.reply_to_message_id
     LEFT JOIN users ru ON ru.id = rm.sender_id
     WHERE cm.id = ?
     LIMIT 1`,
    [Number(messageId)]
  );
  const row = rows[0];
  if (!row) return null;

  const reactionsMap = await getChatReactionsMap([Number(row.id)], conn);
  return {
    id: Number(row.id),
    room_id: Number(row.room_id),
    sender_id: row.sender_id ? Number(row.sender_id) : null,
    sender_name: row.sender_name || null,
    sender_avatar: row.sender_avatar || null,
    reply_to_message_id: row.reply_to_message_id ? Number(row.reply_to_message_id) : null,
    reply_to: row.reply_to_message_id
      ? {
          id: Number(row.reply_to_message_id),
          sender_id: row.reply_sender_id ? Number(row.reply_sender_id) : null,
          sender_name: row.reply_sender_name || (row.reply_message_type === 'system' ? 'System' : 'Member'),
          message: row.reply_message || '[Message unavailable]',
          message_type: row.reply_message_type || 'text',
        }
      : null,
    message: row.message,
    message_type: row.message_type,
    created_at: row.created_at,
    reactions: groupReactionsList(reactionsMap.get(Number(row.id)) || []),
  };
};

export const getChatReadWatermarks = async (roomId, conn = db) => {
  try {
    const [rows] = await conn.query(
      `SELECT user_id, last_read_message_id FROM chat_message_reads WHERE room_id = ?`,
      [Number(roomId)]
    );
    const watermarks = {};
    for (const r of rows) {
      watermarks[Number(r.user_id)] = Number(r.last_read_message_id || 0);
    }
    return watermarks;
  } catch {
    return {};
  }
};

export const getChatDeliveryWatermarks = async (roomId, conn = db) => {
  try {
    const [rows] = await conn.query(
      `SELECT user_id, GREATEST(COALESCE(last_delivered_message_id, 0), COALESCE(last_read_message_id, 0)) AS delivered_id
       FROM chat_message_reads WHERE room_id = ?`,
      [Number(roomId)]
    );
    const watermarks = {};
    for (const r of rows) {
      watermarks[Number(r.user_id)] = Number(r.delivered_id || 0);
    }
    return watermarks;
  } catch {
    return {};
  }
};

export const upsertRoomExternalVideo = async (
  { roomId, userId = null, platformId = 'youtube', externalVideoId, externalUrl, title },
  conn = db
) => {
  if (!roomId || !externalVideoId || !externalUrl) return null;
  const cleanTitle = String(title || '').trim().slice(0, 255) || `YouTube Video (${externalVideoId})`;
  const thumbUrl =
    platformId === 'youtube'
      ? `https://img.youtube.com/vi/${externalVideoId}/hqdefault.jpg`
      : null;

  try {
    await conn.query(
      `INSERT INTO room_external_videos (
         room_id, added_by, platform_id, external_video_id, external_url, title, thumbnail_url
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         external_url = VALUES(external_url),
         title = IF(VALUES(title) != '' AND VALUES(title) NOT LIKE 'YouTube Video (%', VALUES(title), title),
         thumbnail_url = COALESCE(VALUES(thumbnail_url), thumbnail_url)`,
      [
        Number(roomId),
        userId ? Number(userId) : null,
        String(platformId || 'youtube'),
        String(externalVideoId),
        String(externalUrl),
        cleanTitle,
        thumbUrl,
      ]
    );
  } catch (err) {
    console.warn('[RoomService] Could not upsert room_external_videos:', err.message);
  }
  return getRoomExternalVideos(roomId, conn);
};

export const getRoomExternalVideos = async (roomId, conn = db) => {
  const parsedRoomId = Number(roomId);
  const results = [];
  const seen = new Set();

  try {
    const [rows] = await conn.query(
      `SELECT rev.id, rev.room_id, rev.added_by, rev.platform_id,
              rev.external_video_id, rev.external_url, rev.title, rev.thumbnail_url,
              rev.created_at, u.name AS added_by_name
       FROM room_external_videos rev
       LEFT JOIN users u ON u.id = rev.added_by
       WHERE rev.room_id = ? AND rev.platform_id = 'youtube'
       ORDER BY rev.created_at ASC, rev.id ASC`,
      [parsedRoomId]
    );
    for (const r of rows) {
      const key = `${r.platform_id}:${r.external_video_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        id: Number(r.id),
        room_id: Number(r.room_id),
        added_by: r.added_by ? Number(r.added_by) : null,
        added_by_name: r.added_by_name || null,
        source_type: 'youtube',
        platform_id: r.platform_id,
        external_video_id: r.external_video_id,
        external_url: r.external_url,
        title: r.title || `YouTube Video (${r.external_video_id})`,
        thumbnail_url:
          r.thumbnail_url || `https://img.youtube.com/vi/${r.external_video_id}/hqdefault.jpg`,
        created_at: r.created_at,
      });
    }
  } catch {
    // Table may not exist yet before first migration
  }

  // Fallback: ensure the currently active YouTube video in playback_states is always included
  try {
    const [psRows] = await conn.query(
      `SELECT platform_id, external_video_id, external_url, external_title, updated_by, updated_at
       FROM playback_states
       WHERE room_id = ? AND source_type = 'external' AND platform_id = 'youtube' AND external_video_id IS NOT NULL
       LIMIT 1`,
      [parsedRoomId]
    );
    const ps = psRows[0];
    if (ps) {
      const key = `youtube:${ps.external_video_id}`;
      if (!seen.has(key)) {
        results.push({
          id: null,
          room_id: parsedRoomId,
          added_by: ps.updated_by ? Number(ps.updated_by) : null,
          added_by_name: null,
          source_type: 'youtube',
          platform_id: 'youtube',
          external_video_id: ps.external_video_id,
          external_url: ps.external_url || `https://www.youtube.com/watch?v=${ps.external_video_id}`,
          title: ps.external_title || `YouTube Video (${ps.external_video_id})`,
          thumbnail_url: `https://img.youtube.com/vi/${ps.external_video_id}/hqdefault.jpg`,
          created_at: ps.updated_at,
        });
      }
    }
  } catch {
    // non-blocking
  }

  return results;
};

export const getChatMessages = async (roomId, limit = 150, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       cm.id,
       cm.room_id,
       cm.sender_id,
       cm.reply_to_message_id,
       cm.message,
       cm.message_type,
       cm.created_at,
       u.name AS sender_name,
       u.avatar AS sender_avatar,
       rm.sender_id AS reply_sender_id,
       rm.message AS reply_message,
       rm.message_type AS reply_message_type,
       ru.name AS reply_sender_name
     FROM chat_messages cm
     LEFT JOIN users u ON u.id = cm.sender_id
     LEFT JOIN chat_messages rm ON rm.id = cm.reply_to_message_id
     LEFT JOIN users ru ON ru.id = rm.sender_id
     WHERE cm.room_id = ?
     ORDER BY cm.created_at DESC, cm.id DESC
     LIMIT ?`,
    [roomId, limit]
  );

  const ordered = rows.reverse();
  const ids = ordered.map((r) => Number(r.id));
  const reactionsMap = await getChatReactionsMap(ids, conn);

  return ordered.map((row) => ({
    id: Number(row.id),
    room_id: Number(row.room_id),
    sender_id: row.sender_id ? Number(row.sender_id) : null,
    sender_name: row.sender_name || null,
    sender_avatar: row.sender_avatar || null,
    reply_to_message_id: row.reply_to_message_id ? Number(row.reply_to_message_id) : null,
    reply_to: row.reply_to_message_id
      ? {
          id: Number(row.reply_to_message_id),
          sender_id: row.reply_sender_id ? Number(row.reply_sender_id) : null,
          sender_name: row.reply_sender_name || (row.reply_message_type === 'system' ? 'System' : 'Member'),
          message: row.reply_message || '[Message unavailable]',
          message_type: row.reply_message_type || 'text',
        }
      : null,
    message: row.message,
    message_type: row.message_type,
    created_at: row.created_at,
    reactions: groupReactionsList(reactionsMap.get(Number(row.id)) || []),
  }));
};

export const parseAutoQueue = (roomOrJson) => {
  const raw = typeof roomOrJson === 'string' ? roomOrJson : roomOrJson?.auto_queue_json;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((id) => Number(id))
      .filter((id, idx, arr) => Number.isInteger(id) && id > 0 && arr.indexOf(id) === idx);
  } catch {
    return [];
  }
};

export const getRoomVideosByUploadSequence = async (roomId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       v.id,
       v.room_id,
       v.uploaded_by,
       v.title,
       v.original_filename,
       v.mime_type,
       v.extension,
       v.file_size,
       v.duration_seconds,
       COALESCE(v.playlist_order, 1) AS playlist_order,
       v.thumbnail_url,
       v.status,
       v.uploaded_at,
       u.name AS uploader_name,
       u.avatar AS uploader_avatar
     FROM videos v
     JOIN users u ON u.id = v.uploaded_by
     WHERE v.room_id = ? AND v.status = 'available'
     ORDER BY v.uploaded_at ASC, v.id ASC`,
    [roomId]
  );
  return rows.map((r, idx) => ({
    ...r,
    playlist_order: Number(r.playlist_order || idx + 1),
    thumbnail_url: r.thumbnail_url || null,
  }));
};

export const getRoomVideos = async (roomId, conn = db) => {
  let rows;
  try {
    [rows] = await conn.query(
      `SELECT
         v.id,
         v.room_id,
         v.uploaded_by,
         v.title,
         v.original_filename,
         v.mime_type,
         v.extension,
         v.file_size,
         v.duration_seconds,
         COALESCE(v.playlist_order, 1) AS playlist_order,
         v.thumbnail_url,
         v.status,
         v.uploaded_at,
         u.name AS uploader_name,
         u.avatar AS uploader_avatar
       FROM videos v
       JOIN users u ON u.id = v.uploaded_by
       WHERE v.room_id = ? AND v.status = 'available'
       ORDER BY COALESCE(v.playlist_order, 999) ASC, v.uploaded_at ASC, v.id ASC`,
      [roomId]
    );
  } catch {
    [rows] = await conn.query(
      `SELECT
         v.id,
         v.room_id,
         v.uploaded_by,
         v.title,
         v.original_filename,
         v.mime_type,
         v.extension,
         v.file_size,
         v.duration_seconds,
         v.status,
         v.uploaded_at,
         u.name AS uploader_name
       FROM videos v
       JOIN users u ON u.id = v.uploaded_by
       WHERE v.room_id = ? AND v.status = 'available'
       ORDER BY v.uploaded_at ASC, v.id ASC`,
      [roomId]
    );
  }
  return rows.map((r, idx) => ({
    ...r,
    playlist_order: Number(r.playlist_order || idx + 1),
    thumbnail_url: r.thumbnail_url || null,
  }));
};

export const getPlaybackState = async (roomId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       ps.*,
       GREATEST(0, TIMESTAMPDIFF(MICROSECOND, ps.updated_at, NOW(3)) / 1000000) AS elapsed_seconds
     FROM playback_states ps
     WHERE ps.room_id = ?
     LIMIT 1`,
    [roomId]
  );

  const state = rows[0];
  if (!state) return null;

  const basePos = Number(state.position_seconds || 0);
  const isPlaying = Boolean(state.is_playing);
  const nowMs = Date.now();
  const elapsedSec = isPlaying ? Math.max(0, Number(state.elapsed_seconds || 0)) : 0;

  return {
    room_id: state.room_id,
    video_id: state.video_id,
    source_type: state.source_type || 'uploaded',
    platform_id: state.platform_id || null,
    platform_name: state.platform_name || null,
    external_url: state.external_url || null,
    external_video_id: state.external_video_id || null,
    external_title: state.external_title || null,
    embed_supported: Boolean(state.embed_supported),
    is_playing: isPlaying,
    position_seconds: basePos,
    computed_position_seconds: Number((basePos + elapsedSec).toFixed(2)),
    updated_by: state.updated_by,
    version: Number(state.version),
    updated_at: state.updated_at,
    server_timestamp: nowMs,
  };
};

export const getPlaybackReadiness = async (roomId, videoId, conn = db) => {
  if (!videoId) return [];
  const [rows] = await conn.query(
    `SELECT
       rm.id AS room_member_id,
       rm.user_id,
       rm.role,
       u.name,
       u.avatar,
       COALESCE(pr.is_ready, FALSE) AS is_ready,
       pr.ready_at
     FROM room_members rm
     JOIN users u ON u.id = rm.user_id
     LEFT JOIN playback_readiness pr
       ON pr.room_member_id = rm.id AND pr.video_id = ?
     WHERE rm.room_id = ? AND rm.status = 'active'
     ORDER BY (rm.role = 'host') DESC, rm.joined_at ASC`,
    [videoId, roomId]
  );
  return rows.map((r) => ({
    ...r,
    is_ready: Boolean(r.is_ready),
  }));
};

export const getFullRoomPayload = async (roomId, userId, conn = db) => {
  const room = await getRoomById(roomId, conn);
  if (!room) return null;

  const [
    members,
    rawVideos,
    externalVideos,
    playbackState,
    chatMessages,
    chatReadWatermarks,
    chatDeliveryWatermarks,
  ] = await Promise.all([
    getRoomMembersWithStatus(roomId, conn),
    room.visibility === 'public' ? Promise.resolve([]) : getRoomVideos(roomId, conn),
    getRoomExternalVideos(roomId, conn),
    getPlaybackState(roomId, conn),
    getChatMessages(roomId, 150, conn),
    getChatReadWatermarks(roomId, conn),
    getChatDeliveryWatermarks(roomId, conn),
  ]);

  const videos = room.visibility === 'public' ? [] : rawVideos;

  const readiness = playbackState?.video_id
    ? await getPlaybackReadiness(roomId, playbackState.video_id, conn)
    : [];

  const isCreator = Number(room.creator_id) === Number(userId);
  const rejoinRequests = isCreator ? await getPendingRejoinRequests(roomId, conn) : [];

  return {
    room: {
      ...room,
      max_members: room.max_members ? Number(room.max_members) : null,
      auto_play_next: room.auto_play_next !== undefined ? Boolean(room.auto_play_next) : true,
      playlist_completed: Boolean(room.playlist_completed),
      auto_queue: parseAutoQueue(room),
      max_videos_per_group: env.maxVideosPerGroup,
    },
    members,
    connectedCount: members.filter((m) => m.is_connected).length,
    videos,
    externalVideos,
    playbackState,
    readiness,
    chatMessages,
    chatReadWatermarks,
    chatDeliveryWatermarks,
    rejoinRequests,
    isCreator,
  };
};
