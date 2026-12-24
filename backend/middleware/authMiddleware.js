import jwt from 'jsonwebtoken';
import db from '../config/db.js';
import { env } from '../config/env.js';
import { verifyStreamToken } from '../utils/helpers.js';
import { trackDailyActiveUser } from '../services/analyticsService.js';

/**
 * Extracts API authentication token strictly from the Authorization Bearer header.
 * Query-string tokens are intentionally NOT accepted on general API endpoints.
 */
export const extractTokenFromRequest = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
};

const fetchActiveUserById = async (userId, tokenVersion = null) => {
  let rows;
  try {
    [rows] = await db.query(
      'SELECT id, name, username, email, avatar, bio, is_active, token_version, presence_status, last_seen_at, created_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
  } catch {
    // Graceful fallback before column migrations complete
    [rows] = await db.query(
      'SELECT id, name, username, email, avatar, bio, is_active, last_seen_at, created_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
  }
  const user = rows[0];
  if (!user || !user.is_active) {
    return null;
  }
  if (tokenVersion !== null && user.token_version !== undefined) {
    if (Number(tokenVersion || 0) !== Number(user.token_version || 0)) {
      return null;
    }
  }
  return user;
};

export const verifyUserFromToken = async (token) => {
  if (!token) return null;
  const decoded = jwt.verify(token, env.jwtSecret);
  const user = await fetchActiveUserById(decoded.id, decoded.tv ?? 0);
  if (!user) return null;
  return {
    ...user,
    tokenExpMs: decoded.exp ? decoded.exp * 1000 : null,
  };
};

export const protect = async (req, res, next) => {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Please sign in to continue.',
      });
    }

    const user = await verifyUserFromToken(token);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Your session has expired. Please sign in again.',
      });
    }

    req.user = user;
    trackDailyActiveUser(user.id);
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Your session is invalid or has expired. Please sign in again.',
    });
  }
};

/**
 * Dedicated authentication middleware for GET /api/videos/:videoId/stream.
 * Accepts either a standard Authorization: Bearer <jwt> header OR a short-lived
 * video-scoped stream token passed via ?st=<streamToken>.
 */
export const protectVideoStream = async (req, res, next) => {
  try {
    const bearer = extractTokenFromRequest(req);
    if (bearer) {
      const user = await verifyUserFromToken(bearer);
      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'Your session has expired. Please sign in again.',
        });
      }
      req.user = user;
      return next();
    }

    const streamToken = typeof req.query?.st === 'string' ? req.query.st.trim() : '';
    if (!streamToken) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required to stream this video.',
      });
    }

    const decoded = verifyStreamToken(streamToken);
    const requestedVideoId = Number(req.params.videoId);
    if (!requestedVideoId || Number(decoded.vid) !== requestedVideoId) {
      return res.status(403).json({
        success: false,
        message: 'This stream link is not valid for the requested video.',
      });
    }

    const user = await fetchActiveUserById(decoded.id, decoded.tv ?? 0);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Your session has expired. Please sign in again.',
      });
    }

    req.user = user;
    trackDailyActiveUser(user.id);
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Your stream link has expired. Please refresh the page and try again.',
    });
  }
};

export const optionalAuth = async (req, _res, next) => {
  try {
    const token = extractTokenFromRequest(req);
    if (token) {
      req.user = await verifyUserFromToken(token);
    }
  } catch {
    req.user = null;
  }
  return next();
};

export const socketAuthMiddleware = async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return next(new Error('Authentication required'));
    }

    const user = await verifyUserFromToken(token);
    if (!user) {
      return next(new Error('Invalid or inactive user'));
    }

    socket.user = user;
    socket.data.tokenExpMs = user.tokenExpMs || null;
    return next();
  } catch {
    return next(new Error('Authentication failed'));
  }
};
