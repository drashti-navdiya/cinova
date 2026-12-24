import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import db from '../config/db.js';
import { trackAnalyticsEvent } from '../services/analyticsService.js';
import { env } from '../config/env.js';
import { fileExists, safeDeleteFile, signStreamToken } from '../utils/helpers.js';
import {
  addSystemMessage,
  getPlaybackReadiness,
  getPlaybackState,
  getRoomById,
  getRoomMember,
  getRoomVideos,
  getRoomVideosByUploadSequence,
  parseAutoQueue,
} from '../services/roomService.js';

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.m4v': 'video/x-m4v',
  '.ogv': 'video/ogg',
  '.ogg': 'video/ogg',
};

/**
 * Strict video access check based solely on authoritative room_members state.
 * Never grants access from watch_history alone!
 */
const checkVideoAccess = async (video, userId) => {
  const member = await getRoomMember(video.room_id, userId);
  if (!member) {
    return { allowed: false, status: 403, message: 'Access denied. Join this room to watch its videos.' };
  }
  if (member.status === 'removed') {
    return { allowed: false, status: 403, message: 'Access denied. You were removed from this room.' };
  }
  if (video.room_status === 'active') {
    if (member.status !== 'active') {
      return { allowed: false, status: 403, message: 'Access denied. Rejoin the room to watch this video.' };
    }
    return { allowed: true, member };
  }
  // Closed or expired room: check 7-day retention window and former membership
  if (
    video.retention_expires_at &&
    new Date(video.retention_expires_at).getTime() <= Date.now()
  ) {
    return {
      allowed: false,
      status: 410,
      message: 'The 7-day replay retention period for this video has expired.',
    };
  }
  if (member.status !== 'active' && member.status !== 'left') {
    return { allowed: false, status: 403, message: 'Access denied to this video.' };
  }
  return { allowed: true, member };
};

export const uploadRoomVideo = async (req, res) => {
  const uploadedFile = req.file;
  try {
    const roomId = Number(req.params.roomId);
    const room = await getRoomById(roomId);

    if (!room) {
      if (uploadedFile) await safeDeleteFile(uploadedFile.path);
      return res.status(404).json({ success: false, message: 'Room not found.' });
    }

    if (room.status !== 'active') {
      if (uploadedFile) await safeDeleteFile(uploadedFile.path);
      return res.status(410).json({
        success: false,
        message: 'Cannot upload videos to a closed or expired room.',
      });
    }

    const member = await getRoomMember(roomId, req.user.id);
    if (!member || member.status !== 'active') {
      if (uploadedFile) await safeDeleteFile(uploadedFile.path);
      return res.status(403).json({
        success: false,
        message: 'Only active room members can upload videos.',
      });
    }

    // Safety policy: public rooms are YouTube-only to prevent unmoderated public uploads
    if (room.visibility === 'public') {
      if (uploadedFile) await safeDeleteFile(uploadedFile.path);
      return res.status(403).json({
        success: false,
        message: 'File uploads are available in Private Rooms only. Public Rooms support synchronized YouTube links.',
      });
    }

    if (!uploadedFile) {
      return res.status(400).json({ success: false, message: 'No video file was uploaded.' });
    }

    const ext = path.extname(uploadedFile.originalname || '').toLowerCase() || '.mp4';
    const rawTitle = req.body?.title?.trim();
    const fallbackTitle = path.basename(uploadedFile.originalname || 'Untitled Video', ext);
    const title = (rawTitle || fallbackTitle || 'Untitled Video').slice(0, 255);
    const mimeType =
      uploadedFile.mimetype && uploadedFile.mimetype !== 'application/octet-stream'
        ? uploadedFile.mimetype
        : MIME_BY_EXT[ext] || 'video/mp4';

    const durationSeconds =
      req.body?.durationSeconds &&
      Number(req.body.durationSeconds) > 0 &&
      Number(req.body.durationSeconds) <= 86400
        ? Number(req.body.durationSeconds)
        : null;

    // Optional thumbnail data URL captured client-side during upload
    let savedThumbnailUrl = null;
    let savedThumbnailPath = null;
    const rawThumb = typeof req.body?.thumbnailDataUrl === 'string' ? req.body.thumbnailDataUrl.trim() : '';
    if (rawThumb && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawThumb) && rawThumb.length <= 450000) {
      try {
        const thumbDir = path.resolve(path.dirname(env.uploadDir), 'thumbnails');
        await fsp.mkdir(thumbDir, { recursive: true });
        const extMatch = rawThumb.match(/^data:image\/(jpeg|jpg|png|webp);base64,/i);
        const thumbExt = extMatch?.[1]?.toLowerCase() === 'png' ? '.png' : extMatch?.[1]?.toLowerCase() === 'webp' ? '.webp' : '.jpg';
        const base64Data = rawThumb.replace(/^data:image\/(jpeg|jpg|png|webp);base64,/i, '');
        const thumbFilename = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${thumbExt}`;
        const thumbFullPath = path.join(thumbDir, thumbFilename);
        await fsp.writeFile(thumbFullPath, Buffer.from(base64Data, 'base64'));
        savedThumbnailPath = thumbFullPath;
        savedThumbnailUrl = `/uploads/thumbnails/${thumbFilename}`;
      } catch (thumbErr) {
        console.warn('[Videos] Could not save thumbnail:', thumbErr.message);
      }
    }

    // Strict group-wide cap: maximum 5 available videos per group (locked inside transaction)
    const conn = await db.getConnection();
    let videoId = null;
    try {
      await conn.beginTransaction();
      await conn.query(`SELECT id FROM rooms WHERE id = ? LIMIT 1 FOR UPDATE`, [roomId]);
      const [countRows] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM videos WHERE room_id = ? AND status = 'available'`,
        [roomId]
      );
      const currentCount = Number(countRows[0]?.cnt || 0);
      const maxPerGroup = env.maxVideosPerGroup || 5;
      if (currentCount >= maxPerGroup) {
        await conn.rollback();
        if (uploadedFile) await safeDeleteFile(uploadedFile.path).catch(() => {});
        if (savedThumbnailPath) await safeDeleteFile(savedThumbnailPath).catch(() => {});
        return res.status(409).json({
          success: false,
          code: 'VIDEO_LIMIT_REACHED',
          maxVideos: maxPerGroup,
          currentCount,
          message: `This group has reached the maximum limit of ${maxPerGroup} uploaded videos. Please remove an existing video before uploading a replacement.`,
        });
      }

      const [maxOrderRows] = await conn.query(
        `SELECT COALESCE(MAX(playlist_order), 0) AS max_order FROM videos WHERE room_id = ? AND status = 'available'`,
        [roomId]
      );
      const nextOrder = Number(maxOrderRows[0]?.max_order || 0) + 1;

      const [insertRes] = await conn.query(
        `INSERT INTO videos (
           room_id, uploaded_by, title, original_filename, stored_filename,
           file_path, mime_type, extension, file_size, duration_seconds,
           playlist_order, thumbnail_url, thumbnail_path, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
        [
          roomId,
          req.user.id,
          title,
          uploadedFile.originalname.slice(0, 255),
          uploadedFile.filename,
          uploadedFile.path,
          mimeType,
          ext,
          uploadedFile.size,
          durationSeconds,
          nextOrder,
          savedThumbnailUrl,
          savedThumbnailPath,
        ]
      );
      videoId = insertRes.insertId;
      // Uploading a new video clears playlist_completed so continuous playback can proceed
      await conn.query(`UPDATE rooms SET playlist_completed = FALSE WHERE id = ?`, [roomId]).catch(() => {});
      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      if (savedThumbnailPath) await safeDeleteFile(savedThumbnailPath).catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    const [videoRows] = await db.query(
      `SELECT v.id, v.room_id, v.uploaded_by, v.title, v.original_filename,
              v.mime_type, v.extension, v.file_size, v.duration_seconds,
              COALESCE(v.playlist_order, 1) AS playlist_order, v.thumbnail_url,
              v.status, v.uploaded_at, u.name AS uploader_name, u.avatar AS uploader_avatar
       FROM videos v
       JOIN users u ON u.id = v.uploaded_by
       WHERE v.id = ?`,
      [videoId]
    );
    const video = videoRows[0];

    // Auto-select this video if room doesn't have an active video yet.
    // Case 3 (no active poll): auto-start the first uploaded video in upload sequence!
    const currentPlayback = await getPlaybackState(roomId);
    let updatedPlayback = currentPlayback;
    let readiness = [];
    let autoStartedSequence = false;

    if (!currentPlayback || (!currentPlayback.video_id && currentPlayback.source_type !== 'external')) {
      let hasActivePoll = false;
      try {
        const [activePollRows] = await db.query(
          `SELECT id FROM room_polls WHERE room_id = ? AND status = 'active' LIMIT 1`,
          [roomId]
        );
        hasActivePoll = activePollRows.length > 0;
      } catch {
        hasActivePoll = false;
      }

      const uploadOrdered = await getRoomVideosByUploadSequence(roomId);
      const firstVideoId = uploadOrdered[0]?.id || videoId;
      const shouldAutoStart = !hasActivePoll && room.auto_play_next !== 0 && room.auto_play_next !== false;
      autoStartedSequence = shouldAutoStart;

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
             is_playing = ?,
             position_seconds = 0,
             updated_by = ?,
             version = version + 1
         WHERE room_id = ?`,
        [firstVideoId, shouldAutoStart, req.user.id, roomId]
      );
      await db.query(
        `DELETE pr FROM playback_readiness pr
         JOIN room_members rm ON rm.id = pr.room_member_id
         WHERE rm.room_id = ?`,
        [roomId]
      );
      updatedPlayback = await getPlaybackState(roomId);
      readiness = await getPlaybackReadiness(roomId, firstVideoId);
    }

    const systemMsg = await addSystemMessage(
      roomId,
      `${req.user.name} uploaded "${video.title}".`
    );

    const io = req.app.get('io');
    if (io) {
      const videos = await getRoomVideos(roomId);
      io.to(`room:${roomId}`).emit('room:videos_updated', { roomId, videos, newVideo: video });
      io.to(`room:${roomId}`).emit('chat:message', systemMsg);
      if (!currentPlayback?.video_id && currentPlayback?.source_type !== 'external' && updatedPlayback) {
        io.to(`room:${roomId}`).emit('playback:sync', {
          ...updatedPlayback,
          ...(autoStartedSequence ? { action: 'auto_sequence_start', actorName: 'Upload Sequence' } : {}),
        });
        io.to(`room:${roomId}`).emit('readiness:updated', {
          roomId,
          videoId: updatedPlayback.video_id,
          readiness,
        });
      }
    }

    trackAnalyticsEvent({
      eventType: 'playlist_add',
      userId: req.user.id,
      roomId,
      entityId: video?.id,
      dedupKey: video?.id ? `playlist_add:${video.id}` : null,
    });

    return res.status(201).json({
      success: true,
      message: 'Video uploaded successfully.',
      video,
      playbackState: updatedPlayback,
    });
  } catch (error) {
    if (uploadedFile) {
      await safeDeleteFile(uploadedFile.path).catch(() => {});
    }
    console.error('[Videos] Upload error:', error);
    return res.status(500).json({ success: false, message: 'Failed to upload video.' });
  }
};

export const listRoomVideos = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const member = await getRoomMember(roomId, req.user.id);
    if (!member || member.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Only active room members can view room videos.',
      });
    }

    const room = await getRoomById(roomId);
    if (room?.visibility === 'public') {
      return res.json({ success: true, videos: [] });
    }

    const videos = await getRoomVideos(roomId);
    return res.json({ success: true, videos });
  } catch (error) {
    console.error('[Videos] List error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load room videos.' });
  }
};

export const getVideoDetails = async (req, res) => {
  try {
    const videoId = Number(req.params.videoId);
    const [rows] = await db.query(
      `SELECT
         v.id, v.room_id, v.uploaded_by, v.title, v.original_filename,
         v.mime_type, v.extension, v.file_size, v.duration_seconds,
         v.status, v.uploaded_at, v.deleted_at,
         r.title AS room_title, r.status AS room_status, r.retention_expires_at,
         u.name AS uploader_name
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       JOIN users u ON u.id = v.uploaded_by
       WHERE v.id = ?
       LIMIT 1`,
      [videoId]
    );
    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    const access = await checkVideoAccess(video, req.user.id);
    if (!access.allowed) {
      return res.status(access.status).json({ success: false, message: access.message });
    }

    const [historyRows] = await db.query(
      `SELECT last_position_seconds, is_completed FROM watch_history WHERE user_id = ? AND video_id = ? LIMIT 1`,
      [req.user.id, videoId]
    );

    return res.json({
      success: true,
      video,
      progress: historyRows[0] || { last_position_seconds: 0, is_completed: false },
    });
  } catch (error) {
    console.error('[Videos] Details error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load video details.' });
  }
};

/**
 * Issues a short-lived, single-video signed stream URL so the client never passes
 * its long-lived account JWT inside a query string.
 */
export const getSignedStreamUrl = async (req, res) => {
  try {
    const videoId = Number(req.params.videoId);
    const [rows] = await db.query(
      `SELECT v.id, v.room_id, v.status, r.status AS room_status, r.retention_expires_at
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       WHERE v.id = ?
       LIMIT 1`,
      [videoId]
    );
    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }
    if (video.status !== 'available') {
      return res.status(410).json({
        success: false,
        message: 'This video is no longer available.',
      });
    }

    const access = await checkVideoAccess(video, req.user.id);
    if (!access.allowed) {
      return res.status(access.status).json({ success: false, message: access.message });
    }

    const streamToken = signStreamToken(req.user, video.id);
    const relativePath = `/api/videos/${video.id}/stream?st=${encodeURIComponent(streamToken)}`;
    const baseUrl = env.apiPublicUrl || '';

    return res.json({
      success: true,
      streamPath: relativePath,
      streamUrl: baseUrl ? `${baseUrl}${relativePath}` : relativePath,
      expiresIn: env.streamTokenExpiresIn,
    });
  } catch (error) {
    console.error('[Videos] Signed stream URL error:', error);
    return res.status(500).json({ success: false, message: 'Failed to prepare video stream.' });
  }
};

export const updateVideoDuration = async (req, res) => {
  try {
    const videoId = Number(req.params.videoId);
    const duration = Number(req.body?.durationSeconds);

    if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
      return res.status(400).json({ success: false, message: 'Valid duration is required.' });
    }

    const [rows] = await db.query(
      `SELECT v.id, v.room_id, v.duration_seconds, r.status AS room_status
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       WHERE v.id = ?`,
      [videoId]
    );
    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    const room = await getRoomById(video.room_id);
    if (room?.visibility === 'public') {
      return res.status(403).json({
        success: false,
        message: 'Uploaded videos are disabled in Public Rooms.',
      });
    }

    const member = await getRoomMember(video.room_id, req.user.id);
    if (!member || member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    // Do not overwrite an already-recorded duration unless empty
    if (!video.duration_seconds) {
      await db.query('UPDATE videos SET duration_seconds = ? WHERE id = ?', [
        duration.toFixed(2),
        videoId,
      ]);
    }

    return res.json({
      success: true,
      duration_seconds: Number((video.duration_seconds || duration).toFixed(2)),
    });
  } catch (error) {
    console.error('[Videos] Update duration error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update video duration.' });
  }
};

const parseRangeHeader = (rangeHeader, fileSize) => {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.replace(/^bytes=/, '').split(',')[0].trim();
  const dashIdx = spec.indexOf('-');
  if (dashIdx === -1) return null;

  const startStr = spec.slice(0, dashIdx).trim();
  const endStr = spec.slice(dashIdx + 1).trim();

  // Suffix byte range: bytes=-500
  if (!startStr && endStr) {
    const suffixLength = parseInt(endStr, 10);
    if (Number.isNaN(suffixLength) || suffixLength <= 0) return { invalid: true };
    const start = Math.max(0, fileSize - suffixLength);
    return { start, end: fileSize - 1 };
  }

  const start = parseInt(startStr, 10);
  const rawEnd = endStr ? parseInt(endStr, 10) : fileSize - 1;
  if (Number.isNaN(start) || Number.isNaN(rawEnd) || start < 0 || start >= fileSize) {
    return { invalid: true };
  }
  const end = Math.min(rawEnd, fileSize - 1);
  if (start > end) return { invalid: true };
  return { start, end };
};

export const streamVideo = async (req, res) => {
  try {
    const videoId = Number(req.params.videoId);
    const [rows] = await db.query(
      `SELECT v.*, r.status AS room_status, r.retention_expires_at
       FROM videos v
       JOIN rooms r ON r.id = v.room_id
       WHERE v.id = ?
       LIMIT 1`,
      [videoId]
    );

    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    if (video.status !== 'available' || !video.file_path) {
      return res.status(410).json({
        success: false,
        message: 'This video has expired and is no longer available.',
      });
    }

    const access = await checkVideoAccess(video, req.user.id);
    if (!access.allowed) {
      return res.status(access.status).json({ success: false, message: access.message });
    }

    const exists = await fileExists(video.file_path);
    if (!exists) {
      return res.status(410).json({
        success: false,
        message: 'Video file is no longer present on the server.',
      });
    }

    const stat = await fsp.stat(video.file_path);
    const fileSize = stat.size;
    const contentType = video.mime_type || MIME_BY_EXT[video.extension] || 'video/mp4';
    const parsedRange = parseRangeHeader(req.headers.range, fileSize);

    if (parsedRange?.invalid) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`);
      return res.end();
    }

    if (parsedRange) {
      const { start, end } = parsedRange;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(video.file_path, { start, end });
      stream.on('error', (err) => {
        console.error('[Videos] Read stream error:', err.message);
        if (!res.headersSent) res.status(500).end();
        else res.destroy(err);
      });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      });
      return stream.pipe(res);
    }

    const stream = fs.createReadStream(video.file_path);
    stream.on('error', (err) => {
      console.error('[Videos] Read stream error:', err.message);
      if (!res.headersSent) res.status(500).end();
      else res.destroy(err);
    });
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    return stream.pipe(res);
  } catch (error) {
    console.error('[Videos] Stream error:', error);
    return res.status(500).json({ success: false, message: 'Failed to stream video.' });
  }
};

/**
 * Early guard middleware before multer writes a 6th video file to disk.
 */
export const checkGroupVideoLimit = async (req, res, next) => {
  try {
    const roomId = Number(req.params.roomId);
    if (!roomId) return next();

    const room = await getRoomById(roomId);
    if (!room || room.status !== 'active') return next();

    const member = await getRoomMember(roomId, req.user.id);
    if (!member || member.status !== 'active') return next();

    if (room.visibility === 'public') {
      return res.status(403).json({
        success: false,
        message: 'File uploads are available in Private Rooms only. Public Rooms support synchronized YouTube links.',
      });
    }

    const [countRows] = await db.query(
      `SELECT COUNT(*) AS cnt FROM videos WHERE room_id = ? AND status = 'available'`,
      [roomId]
    );
    const currentCount = Number(countRows[0]?.cnt || 0);
    const maxPerGroup = env.maxVideosPerGroup || 5;
    if (currentCount >= maxPerGroup) {
      return res.status(409).json({
        success: false,
        code: 'VIDEO_LIMIT_REACHED',
        maxVideos: maxPerGroup,
        currentCount,
        message: `This group has reached the maximum limit of ${maxPerGroup} uploaded videos. Please remove an existing video before uploading a replacement.`,
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Deletes an uploaded video (allowed for room creator/host or uploader),
 * frees up a slot toward the 5-video group limit, and re-packs playlist order.
 */
export const deleteRoomVideo = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const videoId = Number(req.params.videoId);

    const room = await getRoomById(roomId);
    if (!room) {
      return res.status(404).json({ success: false, message: 'Room not found.' });
    }
    const member = await getRoomMember(roomId, req.user.id);
    if (!member || member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Only active room members can manage videos.' });
    }

    const [rows] = await db.query(
      `SELECT * FROM videos WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
      [videoId, roomId]
    );
    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found in this room.' });
    }

    const isAuthorized =
      Number(room.creator_id) === Number(req.user.id) ||
      member.role === 'host' ||
      Number(video.uploaded_by) === Number(req.user.id);
    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Only the room owner, host, or the user who uploaded this video can remove it.',
      });
    }

    await db.query(
      `UPDATE videos SET status = 'deleted', deleted_at = NOW() WHERE id = ?`,
      [videoId]
    );

    if (video.file_path) {
      await safeDeleteFile(video.file_path).catch(() => {});
    }
    if (video.thumbnail_path) {
      await safeDeleteFile(video.thumbnail_path).catch(() => {});
    }

    // Re-pack remaining videos sequentially 1..N
    const [remaining] = await db.query(
      `SELECT id FROM videos WHERE room_id = ? AND status = 'available' ORDER BY COALESCE(playlist_order, 999) ASC, uploaded_at ASC, id ASC`,
      [roomId]
    );
    for (let i = 0; i < remaining.length; i += 1) {
      await db.query(`UPDATE videos SET playlist_order = ? WHERE id = ?`, [i + 1, remaining[i].id]);
    }

    // Clean up deleted video from any stored auto_queue_json
    const currentAutoQueue = parseAutoQueue(room);
    if (currentAutoQueue.includes(videoId)) {
      const remainingIds = new Set(remaining.map((r) => Number(r.id)));
      const nextQueue = currentAutoQueue.filter((id) => id !== videoId && remainingIds.has(id));
      await db
        .query(`UPDATE rooms SET auto_queue_json = ? WHERE id = ?`, [
          nextQueue.length > 0 ? JSON.stringify(nextQueue) : null,
          roomId,
        ])
        .catch(() => {});
    }

    // If the deleted video was currently selected in playback_states, advance to next video or clear
    const currentPlayback = await getPlaybackState(roomId);
    let updatedPlayback = currentPlayback;
    if (currentPlayback && Number(currentPlayback.video_id) === videoId) {
      const nextVideoId = remaining[0]?.id || null;
      await db.query(
        `UPDATE playback_states
         SET video_id = ?, is_playing = FALSE, position_seconds = 0, updated_by = ?, version = version + 1
         WHERE room_id = ?`,
        [nextVideoId, req.user.id, roomId]
      );
      updatedPlayback = await getPlaybackState(roomId);
    }

    const videos = await getRoomVideos(roomId);
    const systemMsg = await addSystemMessage(
      roomId,
      `${req.user.name} removed "${video.title}" from the group playlist.`
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`room:${roomId}`).emit('room:videos_updated', { roomId, videos, removedVideoId: videoId });
      io.to(`room:${roomId}`).emit('chat:message', systemMsg);
      if (currentPlayback && Number(currentPlayback.video_id) === videoId && updatedPlayback) {
        io.to(`room:${roomId}`).emit('playback:sync', { ...updatedPlayback, action: 'video_removed' });
      }
    }

    trackAnalyticsEvent({
      eventType: 'playlist_remove',
      userId: req.user.id,
      roomId,
      entityId: videoId,
      dedupKey: `playlist_remove:${videoId}`,
    });

    return res.json({
      success: true,
      message: `"${video.title}" removed. You can now upload a replacement.`,
      videos,
      playbackState: updatedPlayback,
    });
  } catch (error) {
    console.error('[Videos] Delete error:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove video.' });
  }
};

/**
 * Reorders the group playlist (assigns numbers 1..N) and syncs across all participants.
 */
export const reorderRoomVideos = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const { orderedVideoIds } = req.body || {};

    if (!Array.isArray(orderedVideoIds) || orderedVideoIds.length === 0) {
      return res.status(400).json({ success: false, message: 'orderedVideoIds array is required.' });
    }

    const room = await getRoomById(roomId);
    if (!room || room.status !== 'active') {
      return res.status(404).json({ success: false, message: 'Active room not found.' });
    }
    const member = await getRoomMember(roomId, req.user.id);
    if (!member || member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Only active room members can arrange the playlist.' });
    }
    const isHost = Number(room.creator_id) === Number(req.user.id) || member.role === 'host';
    if (room.visibility === 'public' && !isHost) {
      return res.status(403).json({ success: false, message: 'Only the host can reorder the playlist in a Public Room.' });
    }

    const existing = await getRoomVideos(roomId);
    const existingIds = new Set(existing.map((v) => Number(v.id)));
    const cleaned = orderedVideoIds
      .map((id) => Number(id))
      .filter((id, idx, arr) => existingIds.has(id) && arr.indexOf(id) === idx);

    // Append any missing videos at the end preserving their current order
    for (const v of existing) {
      if (!cleaned.includes(Number(v.id))) {
        cleaned.push(Number(v.id));
      }
    }

    for (let i = 0; i < cleaned.length; i += 1) {
      await db.query(`UPDATE videos SET playlist_order = ? WHERE id = ? AND room_id = ?`, [
        i + 1,
        cleaned[i],
        roomId,
      ]);
    }
    await db.query(`UPDATE rooms SET playlist_completed = FALSE WHERE id = ?`, [roomId]).catch(() => {});

    const videos = await getRoomVideos(roomId);
    const io = req.app.get('io');
    if (io) {
      io.to(`room:${roomId}`).emit('room:videos_updated', { roomId, videos, reordered: true });
      io.to(`room:${roomId}`).emit('room:playlist_state', {
        roomId,
        playlistCompleted: false,
        autoPlayNext: room.auto_play_next !== undefined ? Boolean(room.auto_play_next) : true,
      });
    }

    trackAnalyticsEvent({
      eventType: 'playlist_reorder',
      userId: req.user.id,
      roomId,
      entityId: roomId,
      metadata: { count: cleaned.length },
    });

    return res.json({ success: true, message: 'Playlist order updated.', videos });
  } catch (error) {
    console.error('[Videos] Reorder error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reorder playlist.' });
  }
};

/**
 * Updates video thumbnail after upload (e.g. generated client-side from video frame).
 */
export const uploadVideoThumbnail = async (req, res) => {
  try {
    const videoId = Number(req.params.videoId);
    const rawThumb = typeof req.body?.thumbnailDataUrl === 'string' ? req.body.thumbnailDataUrl.trim() : '';
    if (!rawThumb || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawThumb) || rawThumb.length > 450000) {
      return res.status(400).json({ success: false, message: 'Valid image thumbnail data URL is required.' });
    }

    const [rows] = await db.query(
      `SELECT id, room_id, thumbnail_path FROM videos WHERE id = ? AND status = 'available' LIMIT 1`,
      [videoId]
    );
    const video = rows[0];
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found.' });
    }

    const room = await getRoomById(video.room_id);
    if (room?.visibility === 'public') {
      return res.status(403).json({
        success: false,
        message: 'Uploaded video thumbnails are disabled in Public Rooms.',
      });
    }

    const member = await getRoomMember(video.room_id, req.user.id);
    if (!member || member.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const thumbDir = path.resolve(path.dirname(env.uploadDir), 'thumbnails');
    await fsp.mkdir(thumbDir, { recursive: true });
    const extMatch = rawThumb.match(/^data:image\/(jpeg|jpg|png|webp);base64,/i);
    const thumbExt = extMatch?.[1]?.toLowerCase() === 'png' ? '.png' : extMatch?.[1]?.toLowerCase() === 'webp' ? '.webp' : '.jpg';
    const base64Data = rawThumb.replace(/^data:image\/(jpeg|jpg|png|webp);base64,/i, '');
    const thumbFilename = `thumb-${videoId}-${Date.now()}${thumbExt}`;
    const thumbFullPath = path.join(thumbDir, thumbFilename);
    await fsp.writeFile(thumbFullPath, Buffer.from(base64Data, 'base64'));
    const thumbnailUrl = `/uploads/thumbnails/${thumbFilename}`;

    if (video.thumbnail_path) {
      await safeDeleteFile(video.thumbnail_path).catch(() => {});
    }

    await db.query(`UPDATE videos SET thumbnail_url = ?, thumbnail_path = ? WHERE id = ?`, [
      thumbnailUrl,
      thumbFullPath,
      videoId,
    ]);

    const io = req.app.get('io');
    if (io) {
      const videos = await getRoomVideos(video.room_id);
      io.to(`room:${video.room_id}`).emit('room:videos_updated', { roomId: video.room_id, videos });
    }

    return res.json({ success: true, thumbnail_url: thumbnailUrl });
  } catch (error) {
    console.error('[Videos] Thumbnail error:', error);
    return res.status(500).json({ success: false, message: 'Failed to save thumbnail.' });
  }
};
