import db from '../config/db.js';
import { fileExists } from '../utils/helpers.js';
import { getRoomById, getRoomMember } from '../services/roomService.js';
import { getIstDateKey } from '../services/analyticsService.js';

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const computeUploadedAvailability = async (row) => {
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
         COALESCE(wh.source_type, IF(wh.external_video_id IS NOT NULL, 'youtube', 'uploaded')) AS source_type,
         wh.external_video_id,
         wh.external_url,
         wh.thumbnail_url,
         wh.last_room_id,
         wh.first_watched_at,
         wh.last_watched_at,
         COALESCE(wh.duration_seconds, v.duration_seconds) AS duration_seconds,
         wh.last_position_seconds,
         wh.total_watch_seconds,
         wh.is_completed,
         COALESCE(v.title, wh.video_title_snapshot, IF(wh.external_video_id IS NOT NULL, 'YouTube Video', 'Removed Video')) AS video_title,
         v.original_filename,
         v.file_path,
         v.file_size,
         v.extension,
         COALESCE(v.status, IF(wh.external_video_id IS NOT NULL, 'available', 'deleted')) AS video_status,
         v.uploaded_at,
         v.deleted_at,
         COALESCE(r.title, wh.room_title_snapshot, 'Deleted Room') AS room_title,
         r.room_code,
         COALESCE(r.visibility, wh.room_visibility_snapshot) AS room_visibility,
         COALESCE(r.status, IF(wh.last_room_id IS NULL, 'deleted', 'closed')) AS room_status,
         r.closed_at,
         r.retention_expires_at,
         rm.status AS membership_status
       FROM watch_history wh
       LEFT JOIN videos v ON v.id = wh.video_id
       LEFT JOIN rooms r ON r.id = COALESCE(wh.last_room_id, v.room_id)
       LEFT JOIN room_members rm ON rm.room_id = COALESCE(v.room_id, wh.last_room_id) AND rm.user_id = wh.user_id
       WHERE wh.user_id = ?
       ORDER BY wh.last_watched_at DESC`,
      [req.user.id]
    );

    const history = await Promise.all(
      rows.map(async (row) => {
        const isYouTube = row.source_type === 'youtube' && Boolean(row.external_video_id);
        const isAvailable = isYouTube ? true : await computeUploadedAvailability(row);
        const { file_path, ...rest } = row;
        return {
          ...rest,
          source_type: isYouTube ? 'youtube' : 'uploaded',
          thumbnail_url: isYouTube
            ? row.thumbnail_url || `https://img.youtube.com/vi/${row.external_video_id}/hqdefault.jpg`
            : row.thumbnail_url || null,
          external_url: isYouTube
            ? row.external_url || `https://www.youtube.com/watch?v=${row.external_video_id}`
            : null,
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

export const getYouTubeHistoryItem = async (req, res) => {
  try {
    const externalVideoId = String(req.params.externalVideoId || '').trim();
    if (!YOUTUBE_ID_RE.test(externalVideoId)) {
      return res.status(400).json({ success: false, message: 'Invalid YouTube video ID.' });
    }

    const [rows] = await db.query(
      `SELECT
         wh.id,
         wh.external_video_id,
         wh.external_url,
         wh.thumbnail_url,
         wh.video_title_snapshot AS title,
         wh.room_title_snapshot AS room_title,
         wh.room_visibility_snapshot AS room_visibility,
         wh.last_room_id,
         wh.duration_seconds,
         wh.last_position_seconds,
         wh.total_watch_seconds,
         wh.is_completed,
         wh.last_watched_at
       FROM watch_history wh
       WHERE wh.user_id = ? AND wh.external_video_id = ?
       LIMIT 1`,
      [req.user.id, externalVideoId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'This YouTube video is not in your watch history.',
      });
    }

    const item = rows[0];
    return res.json({
      success: true,
      video: {
        source_type: 'youtube',
        external_video_id: item.external_video_id,
        external_url:
          item.external_url || `https://www.youtube.com/watch?v=${item.external_video_id}`,
        thumbnail_url:
          item.thumbnail_url || `https://img.youtube.com/vi/${item.external_video_id}/hqdefault.jpg`,
        title: item.title || 'YouTube Video',
        room_title: item.room_title || 'Watch Room',
        room_visibility: item.room_visibility || null,
        last_room_id: item.last_room_id || null,
        duration_seconds: item.duration_seconds ? Number(item.duration_seconds) : null,
      },
      progress: {
        last_position_seconds: Number(item.last_position_seconds || 0),
        duration_seconds: item.duration_seconds ? Number(item.duration_seconds) : null,
        is_completed: Boolean(item.is_completed),
      },
    });
  } catch (error) {
    console.error('[History] Get YouTube history item error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load video progress.' });
  }
};

export const getContinueWatching = async (req, res) => {
  try {
    // 1. Unfinished uploaded videos (strictly authorized via room_members)
    const [uploadedRows] = await db.query(
      `SELECT
         wp.id,
         wp.user_id,
         wp.video_id,
         'uploaded' AS source_type,
         NULL AS external_video_id,
         NULL AS thumbnail_url,
         wp.last_position_seconds,
         COALESCE(wp.duration_seconds, v.duration_seconds) AS duration_seconds,
         wp.is_completed,
         wp.updated_at AS last_watched_at,
         v.title AS video_title,
         v.room_id,
         v.file_path,
         v.extension,
         v.status AS video_status,
         r.title AS room_title,
         r.visibility AS room_visibility,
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
    for (const row of uploadedRows) {
      const isAvailable = await computeUploadedAvailability(row);
      if (!isAvailable) continue;
      const { file_path, ...rest } = row;
      items.push({
        ...rest,
        source_type: 'uploaded',
        last_position_seconds: Number(row.last_position_seconds || 0),
        duration_seconds: row.duration_seconds ? Number(row.duration_seconds) : null,
        is_completed: false,
        is_available: true,
      });
    }

    // 2. Unfinished YouTube videos from personal watch_history
    const [ytRows] = await db.query(
      `SELECT
         wh.id,
         wh.user_id,
         NULL AS video_id,
         'youtube' AS source_type,
         wh.external_video_id,
         wh.thumbnail_url,
         wh.last_position_seconds,
         wh.duration_seconds,
         wh.is_completed,
         wh.last_watched_at,
         COALESCE(wh.video_title_snapshot, 'YouTube Video') AS video_title,
         wh.last_room_id AS room_id,
         COALESCE(r.title, wh.room_title_snapshot, 'Watch Room') AS room_title,
         COALESCE(r.visibility, wh.room_visibility_snapshot) AS room_visibility,
         COALESCE(r.status, 'closed') AS room_status
       FROM watch_history wh
       LEFT JOIN rooms r ON r.id = wh.last_room_id
       WHERE wh.user_id = ?
         AND wh.source_type = 'youtube'
         AND wh.external_video_id IS NOT NULL
         AND wh.is_completed = FALSE
         AND wh.last_position_seconds > 0
       ORDER BY wh.last_watched_at DESC
       LIMIT 20`,
      [req.user.id]
    );

    for (const row of ytRows) {
      items.push({
        ...row,
        id: `yt-${row.id}`,
        source_type: 'youtube',
        thumbnail_url:
          row.thumbnail_url || `https://img.youtube.com/vi/${row.external_video_id}/hqdefault.jpg`,
        last_position_seconds: Number(row.last_position_seconds || 0),
        duration_seconds: row.duration_seconds ? Number(row.duration_seconds) : null,
        is_completed: false,
        is_available: true,
      });
    }

    items.sort(
      (a, b) => new Date(b.last_watched_at || 0).getTime() - new Date(a.last_watched_at || 0).getTime()
    );

    return res.json({ success: true, items: items.slice(0, 24) });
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
      sourceType,
      videoId,
      externalVideoId,
      videoTitle,
      roomId,
      positionSeconds,
      durationSeconds,
      watchedDeltaSeconds = 0,
      isCompleted,
    } = req.body || {};

    const pos = Math.max(0, Math.min(86400, Number(positionSeconds) || 0));
    const dur =
      durationSeconds && Number(durationSeconds) > 0 && Number(durationSeconds) <= 86400
        ? Number(durationSeconds)
        : null;
    const delta = Math.max(0, Math.min(120, Math.round(Number(watchedDeltaSeconds) || 0)));

    const isYouTube =
      sourceType === 'youtube' || (Boolean(externalVideoId) && !videoId);

    // -----------------------------------------
    // BRANCH A: YouTube Video Watch History
    // -----------------------------------------
    if (isYouTube) {
      const cleanYtId = String(externalVideoId || '').trim();
      if (!YOUTUBE_ID_RE.test(cleanYtId)) {
        return res.status(400).json({
          success: false,
          message: 'A valid YouTube video identifier is required.',
        });
      }

      let effectiveRoomId = null;
      let roomTitleSnapshot = null;
      let roomVisibilitySnapshot = null;

      if (roomId) {
        const parsedRoomId = Number(roomId);
        const room = await getRoomById(parsedRoomId);
        if (!room) {
          return res.status(404).json({ success: false, message: 'Room not found.' });
        }
        const member = await getRoomMember(parsedRoomId, req.user.id);
        if (!member || member.status === 'removed') {
          return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        if (room.status === 'active' && member.status !== 'active') {
          return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        effectiveRoomId = parsedRoomId;
        roomTitleSnapshot = String(room.title || '').slice(0, 150) || null;
        roomVisibilitySnapshot = room.visibility === 'public' ? 'public' : 'private';
      } else {
        // Solo Watch resume: verify this YouTube video is already in the caller's own watch history
        const [existing] = await db.query(
          `SELECT id, last_room_id, room_title_snapshot, room_visibility_snapshot
           FROM watch_history
           WHERE user_id = ? AND external_video_id = ?
           LIMIT 1`,
          [req.user.id, cleanYtId]
        );
        if (existing.length === 0) {
          return res.status(403).json({
            success: false,
            message: 'You can only update progress for videos watched in your rooms.',
          });
        }
        effectiveRoomId = existing[0].last_room_id || null;
        roomTitleSnapshot = existing[0].room_title_snapshot || null;
        roomVisibilitySnapshot = existing[0].room_visibility_snapshot || null;
      }

      const canonicalUrl = `https://www.youtube.com/watch?v=${cleanYtId}`;
      const thumbnailUrl = `https://img.youtube.com/vi/${cleanYtId}/hqdefault.jpg`;
      const cleanTitle = String(videoTitle || '').trim().slice(0, 255) || null;

      const completedFlag =
        typeof isCompleted === 'boolean'
          ? isCompleted
          : Boolean(dur && dur > 5 && pos / dur >= 0.95);

      await db.query(
        `INSERT INTO watch_history (
           user_id, video_id, source_type, external_video_id, external_url, thumbnail_url,
           last_room_id, video_title_snapshot, room_title_snapshot, room_visibility_snapshot,
           first_watched_at, last_watched_at, duration_seconds, last_position_seconds,
           total_watch_seconds, is_completed
         ) VALUES (?, NULL, 'youtube', ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           external_url = VALUES(external_url),
           thumbnail_url = VALUES(thumbnail_url),
           last_room_id = COALESCE(VALUES(last_room_id), last_room_id),
           video_title_snapshot = COALESCE(VALUES(video_title_snapshot), video_title_snapshot),
           room_title_snapshot = COALESCE(VALUES(room_title_snapshot), room_title_snapshot),
           room_visibility_snapshot = COALESCE(VALUES(room_visibility_snapshot), room_visibility_snapshot),
           last_watched_at = NOW(),
           duration_seconds = COALESCE(VALUES(duration_seconds), duration_seconds),
           last_position_seconds = VALUES(last_position_seconds),
           total_watch_seconds = total_watch_seconds + VALUES(total_watch_seconds),
           is_completed = IF(VALUES(is_completed) = TRUE, TRUE, IF(VALUES(last_position_seconds) < 5 AND is_completed = TRUE, FALSE, is_completed))`,
        [
          req.user.id,
          cleanYtId,
          canonicalUrl,
          thumbnailUrl,
          effectiveRoomId,
          cleanTitle,
          roomTitleSnapshot,
          roomVisibilitySnapshot,
          dur ? dur.toFixed(2) : null,
          pos.toFixed(2),
          delta,
          completedFlag,
        ]
      );

      // Track actual playback seconds inside watch_sessions for analytics dashboard (Asia/Kolkata date)
      if (delta > 0) {
        try {
          const istDate = getIstDateKey();
          const [existingSession] = await db.query(
            `SELECT id FROM watch_sessions
             WHERE user_id = ? AND source_type = 'youtube' AND external_video_id = ? AND session_date = ?
               AND last_activity_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
             ORDER BY id DESC LIMIT 1`,
            [req.user.id, cleanYtId, istDate]
          );
          if (existingSession[0]) {
            await db.query(
              `UPDATE watch_sessions
               SET watched_seconds = watched_seconds + ?, last_activity_at = NOW(), completed = IF(? = TRUE, TRUE, completed)
               WHERE id = ?`,
              [delta, completedFlag, existingSession[0].id]
            );
          } else {
            await db.query(
              `INSERT INTO watch_sessions (
                 user_id, room_id, video_id, source_type, external_video_id,
                 video_title_snapshot, room_title_snapshot, watched_seconds, session_date, completed
               ) VALUES (?, ?, NULL, 'youtube', ?, ?, ?, ?, ?, ?)`,
              [req.user.id, effectiveRoomId, cleanYtId, cleanTitle, roomTitleSnapshot, delta, istDate, completedFlag]
            );
          }
        } catch {
          // Non-blocking analytics write
        }
      }

      return res.json({
        success: true,
        progress: {
          source_type: 'youtube',
          external_video_id: cleanYtId,
          last_position_seconds: pos,
          duration_seconds: dur,
          is_completed: completedFlag,
        },
      });
    }

    // -----------------------------------------
    // BRANCH B: Uploaded Video Watch History
    // -----------------------------------------
    const parsedVideoId = Number(videoId);
    if (!parsedVideoId) {
      return res.status(400).json({ success: false, message: 'A valid video ID is required.' });
    }

    const [videoRows] = await db.query(
      `SELECT v.id, v.room_id, v.title, v.duration_seconds, v.status,
              r.title AS room_title, r.visibility AS room_visibility,
              r.status AS room_status, r.retention_expires_at
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       WHERE v.id = ? LIMIT 1`,
      [parsedVideoId]
    );
    const video = videoRows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    // Strict authorization: caller must be an actual room member
    const member = await getRoomMember(video.room_id, req.user.id);
    if (!member || member.status === 'removed') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (video.room_status === 'active' && member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const effectiveDuration = dur || (video.duration_seconds ? Number(video.duration_seconds) : null);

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

    const effectiveRoomId = video.room_id;

    await db.query(
      `INSERT INTO watch_history (
         user_id, video_id, source_type, last_room_id, video_title_snapshot,
         room_title_snapshot, room_visibility_snapshot,
         first_watched_at, last_watched_at, duration_seconds, last_position_seconds,
         total_watch_seconds, is_completed
       ) VALUES (?, ?, 'uploaded', ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         last_room_id = VALUES(last_room_id),
         video_title_snapshot = COALESCE(VALUES(video_title_snapshot), video_title_snapshot),
         room_title_snapshot = COALESCE(VALUES(room_title_snapshot), room_title_snapshot),
         room_visibility_snapshot = COALESCE(VALUES(room_visibility_snapshot), room_visibility_snapshot),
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
        video.room_visibility === 'public' ? 'public' : 'private',
        effectiveDuration ? effectiveDuration.toFixed(2) : null,
        pos.toFixed(2),
        delta,
        completedFlag,
      ]
    );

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

    // Track actual playback seconds inside watch_sessions for analytics dashboard (Asia/Kolkata date)
    if (delta > 0) {
      try {
        const istDate = getIstDateKey();
        const [existingSession] = await db.query(
          `SELECT id FROM watch_sessions
           WHERE user_id = ? AND video_id = ? AND session_date = ?
             AND last_activity_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
           ORDER BY id DESC LIMIT 1`,
          [req.user.id, parsedVideoId, istDate]
        );
        if (existingSession[0]) {
          await db.query(
            `UPDATE watch_sessions
             SET watched_seconds = watched_seconds + ?, last_activity_at = NOW(), completed = IF(? = TRUE, TRUE, completed)
             WHERE id = ?`,
            [delta, completedFlag, existingSession[0].id]
          );
        } else {
          await db.query(
            `INSERT INTO watch_sessions (
               user_id, room_id, video_id, source_type, external_video_id,
               video_title_snapshot, room_title_snapshot, watched_seconds, session_date, completed
             ) VALUES (?, ?, ?, 'uploaded', NULL, ?, ?, ?, ?, ?)`,
            [
              req.user.id,
              effectiveRoomId,
              parsedVideoId,
              String(video.title || '').slice(0, 255) || null,
              String(video.room_title || '').slice(0, 150) || null,
              delta,
              istDate,
              completedFlag,
            ]
          );
        }
      } catch {
        // Non-blocking analytics write
      }
    }

    return res.json({
      success: true,
      progress: {
        source_type: 'uploaded',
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
