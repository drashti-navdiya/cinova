import crypto from 'crypto';
import fs from 'fs/promises';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const generateRoomCode = (length = 8) => {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
};

export const generateInviteToken = () => crypto.randomBytes(16).toString('hex');

export const generateResetToken = () => crypto.randomBytes(32).toString('hex');

export const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token || '')).digest('hex');

export const signAuthToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      tv: Number(user.token_version || 0),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

/**
 * Signs a short-lived, single-video stream token scoped to one user & videoId.
 * Uses a separate derived signing key so it can never be accepted as an API auth token.
 */
export const signStreamToken = (user, videoId) =>
  jwt.sign(
    {
      purpose: 'video_stream',
      id: Number(user.id),
      vid: Number(videoId),
      tv: Number(user.token_version || 0),
    },
    env.streamTokenSecret,
    { expiresIn: env.streamTokenExpiresIn }
  );

export const verifyStreamToken = (token) => {
  const decoded = jwt.verify(token, env.streamTokenSecret);
  if (decoded?.purpose !== 'video_stream' || !decoded.id || !decoded.vid) {
    throw new Error('Invalid stream token scope');
  }
  return decoded;
};

export const safeDeleteFile = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return false;
    }
    throw err;
  }
};

export const fileExists = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};

export const formatUserPublic = (user) => ({
  id: user.id,
  name: user.name,
  username: user.username || null,
  email: user.email,
  avatar: user.avatar || null,
  bio: user.bio || null,
  is_active: user.is_active !== undefined ? Boolean(user.is_active) : true,
  presence_status: user.presence_status === 'busy' ? 'busy' : 'online',
  last_seen_at: user.last_seen_at || null,
  created_at: user.created_at,
});
