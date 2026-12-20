import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import db from '../config/db.js';
import { env } from '../config/env.js';
import { fileExists, safeDeleteFile, signStreamToken } from '../utils/helpers.js';
import {
  addSystemMessage,
  getPlaybackReadiness,
  getPlaybackState,
  getRoomById,
  getRoomMember,
  getRoomVideos,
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

    const [insertRes] = await db.query(
      `INSERT INTO videos (
         room_id, uploaded_by, title, original_filename, stored_filename,
         file_path, mime_type, extension, file_size, duration_seconds, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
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
      ]
    );

    const videoId = insertRes.insertId;
    const [videoRows] = await db.query(
      `SELECT v.id, v.room_id, v.uploaded_by, v.title, v.original_filename,
              v.mime_type, v.extension, v.file_size, v.duration_seconds,
              v.status, v.uploaded_at, u.name AS uploader_name
       FROM videos v
       JOIN users u ON u.id = v.uploaded_by
       WHERE v.id = ?`,
      [videoId]
    );
    const video = videoRows[0];

    // Auto-select this video if room doesn't have an active video yet
    const currentPlayback = await getPlaybackState(roomId);
    let updatedPlayback = currentPlayback;
    let readiness = [];

    if (!currentPlayback || (!currentPlayback.video_id && currentPlayback.source_type !== 'external')) {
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
        [videoId, req.user.id, roomId]
      );
      await db.query(
        `DELETE pr FROM playback_readiness pr
         JOIN room_members rm ON rm.id = pr.room_member_id
         WHERE rm.room_id = ?`,
        [roomId]
      );
      updatedPlayback = await getPlaybackState(roomId);
      readiness = await getPlaybackReadiness(roomId, videoId);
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
        io.to(`room:${roomId}`).emit('playback:sync', updatedPlayback);
        io.to(`room:${roomId}`).emit('readiness:updated', {
          roomId,
          videoId,
          readiness,
        });
      }
    }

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
