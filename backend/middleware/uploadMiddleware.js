import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import {
  env,
  ALLOWED_VIDEO_EXTENSIONS,
  ALLOWED_VIDEO_MIMES,
} from '../config/env.js';

if (!fs.existsSync(env.uploadDir)) {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(env.uploadDir, { recursive: true });
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_VIDEO_EXTENSIONS.has(ext) ? ext : '.mp4';
    const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    return cb(
      new Error(
        `Unsupported video format "${ext || 'unknown'}". Allowed formats: MP4, WebM, MOV, MKV, M4V, OGV.`
      )
    );
  }

  if (mime && !ALLOWED_VIDEO_MIMES.has(mime) && !mime.startsWith('video/')) {
    return cb(new Error(`Unsupported MIME type "${mime}". Please upload a valid video file.`));
  }

  return cb(null, true);
};

export const videoUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.maxVideoSizeBytes,
  },
});

const AVATAR_DIR = path.resolve(path.dirname(env.uploadDir), 'avatars');
if (!fs.existsSync(AVATAR_DIR)) {
  fs.mkdirSync(AVATAR_DIR, { recursive: true });
}

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(AVATAR_DIR, { recursive: true });
    cb(null, AVATAR_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : '.png';
    const uniqueName = `avatar-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    cb(null, uniqueName);
  },
});

const avatarFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || !ALLOWED_IMAGE_MIMES.has(mime)) {
    return cb(new Error('Unsupported image format. Please upload a valid JPG, PNG, WebP, or GIF image.'));
  }
  return cb(null, true);
};

export const avatarUpload = multer({
  storage: avatarStorage,
  fileFilter: avatarFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max avatar
  },
});
