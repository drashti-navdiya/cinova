import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
const INSECURE_SECRETS = new Set([
  'cinecrew_dev_secret_change_me',
  'secret',
  'changeme',
  'your_jwt_secret',
  'jwt_secret',
]);

if (isProduction) {
  if (!rawJwtSecret || rawJwtSecret.length < 32 || INSECURE_SECRETS.has(rawJwtSecret.toLowerCase())) {
    throw new Error(
      'CRITICAL: A strong JWT_SECRET (minimum 32 characters) must be configured in production.'
    );
  }
}

const resolvedJwtSecret =
  rawJwtSecret && !INSECURE_SECRETS.has(rawJwtSecret.toLowerCase())
    ? rawJwtSecret
    : crypto.randomBytes(48).toString('hex');

if (!rawJwtSecret && !isProduction) {
  console.warn(
    '[Env] JWT_SECRET not set — using an ephemeral random secret for this development session. Set JWT_SECRET in backend/.env to keep sessions across restarts.'
  );
}

// Separate derived secret for short-lived video streaming tokens so they cannot be reused as API auth tokens
const streamTokenSecret = crypto
  .createHmac('sha256', resolvedJwtSecret)
  .update('cinova:video-stream-token:v1')
  .digest('hex');

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  apiPublicUrl: (process.env.API_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  jwtSecret: resolvedJwtSecret,
  streamTokenSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  streamTokenExpiresIn: process.env.STREAM_TOKEN_EXPIRES_IN || '15m',
  uploadDir: path.resolve(backendRoot, process.env.UPLOAD_DIR || 'uploads/videos'),
  maxVideoSizeBytes: (Number(process.env.MAX_VIDEO_SIZE_MB) || 2048) * 1024 * 1024,
  maxVideosPerGroup: Number(process.env.MAX_VIDEOS_PER_GROUP) || 5,
  retentionDays: Number(process.env.RETENTION_DAYS) || 7,
  emptyRoomExpiryHours: Number(process.env.EMPTY_ROOM_EXPIRY_HOURS) || 24,
  // Optional durable object storage (Cloudflare R2 / S3-compatible)
  storageDriver: (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase(),
  r2AccountId: (process.env.R2_ACCOUNT_ID || '').trim(),
  r2AccessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
  r2SecretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
  r2BucketName: (process.env.R2_BUCKET_NAME || '').trim(),
  r2PublicBaseUrl: (process.env.R2_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
  // Optional SMTP settings for password reset emails
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  smtpFrom: (process.env.SMTP_FROM || '').trim(),
};

export const ALLOWED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.mkv',
  '.m4v',
  '.ogv',
  '.ogg',
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-m4v',
  'video/ogg',
  'application/octet-stream', // fallback when browser sends generic mime for .mkv/.mov
]);
