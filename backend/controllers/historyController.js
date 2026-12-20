import db from '../config/db.js';
import { fileExists } from '../utils/helpers.js';
import { getRoomMember } from '../services/roomService.js';

const computeAvailability = async (row) => {
  if (!row.video_id || row.video_status !== 'available' || !row.file_path) {
    return false;
  }
  if (!row.membership_status || row.membership_status === 'removed') {
    return false;
  }
  if (row.room_status === 'active' && row.membership_status !== 'active') {
    return false;
  }
  if (
    row.room_status !== 'active' &&
    row.retention_expires_at &&
    new Date(row.retention_expires_at).getTime() <= Date.now()
  ) {
    return false;
  }
  return fileExists(row.file_path);
};

export const getWatchHistory = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         wh.id,
         wh.user_id,
         wh.video_id,
         wh.last_room_id,
         wh.first_watched_at,
         wh.last_watched_at,
         COALESCE(wh.duration_seconds, v.duration_seconds) AS duration_seconds,
         wh.last_position_seconds,
         wh.total_watch_seconds,
         wh.is_completed,
         COALESCE(v.title, wh.video_title_snapshot, 'Removed Video') AS video_title,
         v.original_filename,
         v.file_path,
         v.file_size,
         v.extension,
         COALESCE(v.status, 'deleted') AS video_status,
         v.uploaded_at,
         v.deleted_at,
         COALESCE(r.title, wh.room_title_snapshot, 'Deleted Room') AS room_title,
         r.room_code,
         COALESCE(r.status, 'deleted') AS room_status,
         r.closed_at,
         r.retention_expires_at,
         rm.status AS membership_status
       FROM watch_history wh
       LEFT JOIN videos v ON v.id = wh.video_id
       LEFT JOIN rooms r ON r.id = COALESCE(wh.last_room_id, v.room_id)
       LEFT JOIN room_members rm ON rm.room_id = v.room_id AND rm.user_id = wh.user_id
       WHERE wh.user_id = ?
       ORDER BY wh.last_watched_at DESC`,
      [req.user.id]
    );

    const history = await Promise.all(
      rows.map(async (row) => {
        const isAvailable = await computeAvailability(row);
        const { file_path, ...rest } = row;
        return {
          ...rest,
          duration_seconds: row.duration_seconds ? Number(row.duration_seconds) : null,
          last_position_seconds: Number(row.last_position_seconds || 0),
          total_watch_seconds: Number(row.total_watch_seconds || 0),
          is_completed: Boolean(row.is_completed),
          is_available: isAvailable,
          can_watch_again: isAvailable,
        };
      })
    );

    return res.json({ success: true, history });
  } catch (error) {
    console.error('[History] Get watch history error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load watch history.' });
  }
};

export const getContinueWatching = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         wp.id,
         wp.user_id,
         wp.video_id,
         wp.last_position_seconds,
         COALESCE(wp.duration_seconds, v.duration_seconds) AS duration_seconds,
         wp.is_completed,
         wp.updated_at,
         v.title AS video_title,
         v.room_id,
         v.file_path,
         v.extension,
         v.status AS video_status,
         r.title AS room_title,
         r.status AS room_status,
         r.retention_expires_at,
         rm.status AS membership_status
       FROM watch_progress wp
       JOIN videos v ON v.id = wp.video_id
       JOIN rooms r ON r.id = v.room_id
       INNER JOIN room_members rm ON rm.room_id = v.room_id AND rm.user_id = wp.user_id
       WHERE wp.user_id = ?
         AND wp.is_completed = FALSE
         AND wp.last_position_seconds > 0
         AND v.status = 'available'
         AND rm.status IN ('active', 'left')
       ORDER BY wp.updated_at DESC`,
      [req.user.id]
    );

    const items = [];
    for (const row of rows) {
      const isAvailable = await computeAvailability(row);
      if (!isAvailable) {
        continue;
      }
      const { file_path, ...rest } = row;
      items.push({
        ...rest,
        last_position_seconds: Number(row.last_position_seconds || 0),
        duration_seconds: row.duration_seconds ? Number(row.duration_seconds) : null,
        is_completed: Boolean(row.is_completed),
        is_available: true,
      });
    }

    return res.json({ success: true, items });
  } catch (error) {
    console.error('[History] Continue watching error:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Failed to load continue watching list.' });
  }
};

export const saveWatchProgress = async (req, res) => {
  try {
    const {
      videoId,
      positionSeconds,
      durationSeconds,
      watchedDeltaSeconds = 0,
      isCompleted,
    } = req.body || {};

    const parsedVideoId = Number(videoId);
    const pos = Math.max(0, Number(positionSeconds) || 0);
    const dur =
      durationSeconds && Number(durationSeconds) > 0 && Number(durationSeconds) <= 86400
        ? Number(durationSeconds)
        : null;
    const delta = Math.max(0, Math.min(120, Math.round(Number(watchedDeltaSeconds) || 0)));

    if (!parsedVideoId) {
      return res.status(400).json({ success: false, message: 'A valid video ID is required.' });
    }

    const [videoRows] = await db.query(
      `SELECT v.id, v.room_id, v.title, v.duration_seconds, v.status,
              r.title AS room_title, r.status AS room_status, r.retention_expires_at
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       WHERE v.id = ? LIMIT 1`,
      [parsedVideoId]
    );
    const video = videoRows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    // Strict authorization: caller must be an actual room member (active for active rooms,
    // active/left for closed or expired rooms within retention). Never allow non-members or removed users!
    const member = await getRoomMember(video.room_id, req.user.id);
    if (!member || member.status === 'removed') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (video.room_status === 'active' && member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const effectiveDuration = dur || (video.duration_seconds ? Number(video.duration_seconds) : null);

    // Update video duration if we learned it from the player and it is not yet recorded
    if (dur && !video.duration_seconds) {
      await db.query('UPDATE videos SET duration_seconds = ? WHERE id = ?', [
        dur.toFixed(2),
        parsedVideoId,
      ]);
    }

    const completedFlag =
      typeof isCompleted === 'boolean'
        ? isCompleted
        : Boolean(effectiveDuration && effectiveDuration > 5 && pos / effectiveDuration >= 0.95);

    // Always bind to the authoritative video.room_id — never trust client-supplied roomId
    const effectiveRoomId = video.room_id;

    // Upsert personal watch_history with title snapshots so history survives room deletion
    await db.query(
      `INSERT INTO watch_history (
         user_id, video_id, last_room_id, video_title_snapshot, room_title_snapshot,
         first_watched_at, last_watched_at, duration_seconds, last_position_seconds,
         total_watch_seconds, is_completed
       ) VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         last_room_id = VALUES(last_room_id),
         video_title_snapshot = COALESCE(VALUES(video_title_snapshot), video_title_snapshot),
         room_title_snapshot = COALESCE(VALUES(room_title_snapshot), room_title_snapshot),
         last_watched_at = NOW(),
         duration_seconds = COALESCE(VALUES(duration_seconds), duration_seconds),
         last_position_seconds = VALUES(last_position_seconds),
         total_watch_seconds = total_watch_seconds + VALUES(total_watch_seconds),
         is_completed = IF(VALUES(is_completed) = TRUE, TRUE, IF(VALUES(last_position_seconds) < 5 AND is_completed = TRUE, FALSE, is_completed))`,
      [
        req.user.id,
        parsedVideoId,
        effectiveRoomId,
        String(video.title || '').slice(0, 255) || null,
        String(video.room_title || '').slice(0, 150) || null,
        effectiveDuration ? effectiveDuration.toFixed(2) : null,
        pos.toFixed(2),
        delta,
        completedFlag,
      ]
    );

    // Upsert personal watch_progress (for Continue Watching)
    if (video.status === 'available') {
      await db.query(
        `INSERT INTO watch_progress (
           user_id, video_id, last_position_seconds, duration_seconds, is_completed
         ) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           last_position_seconds = VALUES(last_position_seconds),
           duration_seconds = COALESCE(VALUES(duration_seconds), duration_seconds),
           is_completed = VALUES(is_completed)`,
        [
          req.user.id,
          parsedVideoId,
          pos.toFixed(2),
          effectiveDuration ? effectiveDuration.toFixed(2) : null,
          completedFlag,
        ]
      );
    }

    return res.json({
      success: true,
      progress: {
        video_id: parsedVideoId,
        last_position_seconds: pos,
        duration_seconds: effectiveDuration,
        is_completed: completedFlag,
      },
    });
  } catch (error) {
    console.error('[History] Save progress error:', error);
    return res.status(500).json({ success: false, message: 'Failed to save watch progress.' });
  }
};

export const deleteHistoryItem = async (req, res) => {
  try {
    const historyId = Number(req.params.historyId);
    const [rows] = await db.query(
      'SELECT id, video_id FROM watch_history WHERE id = ? AND user_id = ? LIMIT 1',
      [historyId, req.user.id]
    );
    const item = rows[0];
    if (!item) {
      return res.status(404).json({ success: false, message: 'History record not found.' });
    }

    await db.query('DELETE FROM watch_history WHERE id = ? AND user_id = ?', [
      historyId,
      req.user.id,
    ]);
    if (item.video_id) {
      await db.query('DELETE FROM watch_progress WHERE video_id = ? AND user_id = ?', [
        item.video_id,
        req.user.id,
      ]);
    }

    return res.json({ success: true, message: 'Removed from Watch History.' });
  } catch (error) {
    console.error('[History] Delete item error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete history item.' });
  }
};

export const clearWatchHistory = async (req, res) => {
  try {
    await db.query('DELETE FROM watch_history WHERE user_id = ?', [req.user.id]);
    await db.query('DELETE FROM watch_progress WHERE user_id = ?', [req.user.id]);

    return res.json({ success: true, message: 'Your Watch History has been cleared.' });
  } catch (error) {
    console.error('[History] Clear history error:', error);
    return res.status(500).json({ success: false, message: 'Failed to clear watch history.' });
  }
};
