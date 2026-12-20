import path from 'path';
import { env } from '../config/env.js';

/**
 * Storage configuration abstraction for durable media storage (e.g., Cloudflare R2 / S3).
 * Currently defaults to local filesystem (`STORAGE_DRIVER=local`).
 *
 * To enable Cloudflare R2 in production, set in backend/.env:
 *   STORAGE_DRIVER=r2
 *   R2_ACCOUNT_ID=...
 *   R2_ACCESS_KEY_ID=...
 *   R2_SECRET_ACCESS_KEY=...
 *   R2_BUCKET_NAME=...
 *   R2_PUBLIC_BASE_URL=https://... (optional, for avatars)
 * And install `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.
 */
export const isR2Configured = () =>
  env.storageDriver === 'r2' &&
  Boolean(env.r2AccountId && env.r2AccessKeyId && env.r2SecretAccessKey && env.r2BucketName);

export const getStorageInfo = () => ({
  driver: isR2Configured() ? 'r2' : 'local',
  configured: isR2Configured(),
  uploadDir: env.uploadDir,
  avatarsDir: path.resolve(path.dirname(env.uploadDir), 'avatars'),
});
