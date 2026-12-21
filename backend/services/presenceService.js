import db from '../config/db.js';
import { getAcceptedBuddyIds } from './buddyService.js';

/**
 * Accurate multi-device presence tracker.
 * Maps userId -> Map<socketId, { lastHeartbeat: number, tokenExpMs: number | null }>
 */
const activeUserSockets = new Map();
const lastDbTouchByUser = new Map();
// Tracks manual preference ('online' | 'busy') and current watching activity
const userManualStatus = new Map(); // userId -> 'online' | 'busy'
const userWatchingMap = new Map(); // userId -> { roomId, title, updatedAt }

const HEARTBEAT_TTL_MS = 75 * 1000; // Consider socket stale if no heartbeat for 75s
const SWEEP_INTERVAL_MS = 20 * 1000;
const DB_TOUCH_THROTTLE_MS = 45 * 1000;

let sweepTimer = null;

export const resolveEffectiveStatus = (userId, isOnline, dbManualStatus = null) => {
  if (!isOnline) return 'offline';
  const uid = Number(userId);
  const manual = userManualStatus.get(uid) || (dbManualStatus === 'busy' ? 'busy' : 'online');
  if (manual === 'busy') return 'busy';
  const watching = userWatchingMap.get(uid);
  if (watching && Date.now() - watching.updatedAt < 2 * 60 * 1000) return 'watching';
  return 'online';
};

export const getUserPresenceSnapshot = (userId, dbManualStatus = null) => {
  const uid = Number(userId);
  const isOnline = pruneStaleForUser(uid) > 0;
  const watching = userWatchingMap.get(uid);
  const isWatchingFresh = Boolean(watching && Date.now() - watching.updatedAt < 2 * 60 * 1000);
  const manualStatus = userManualStatus.get(uid) || (dbManualStatus === 'busy' ? 'busy' : 'online');
  return {
    isOnline,
    manualStatus,
    effectiveStatus: resolveEffectiveStatus(uid, isOnline, manualStatus),
    activity: isOnline && isWatchingFresh ? `Watching ${watching.title || 'a video'}` : isOnline ? (manualStatus === 'busy' ? 'Busy' : 'Online') : 'Offline',
    watchingRoomId: isWatchingFresh ? watching.roomId : null,
  };
};

export const setUserManualStatus = async (io, userId, status) => {
  const uid = Number(userId);
  const normalized = status === 'busy' ? 'busy' : 'online';
  userManualStatus.set(uid, normalized);
  try {
    await db.query(`UPDATE users SET presence_status = ?, last_seen_at = NOW() WHERE id = ?`, [normalized, uid]);
  } catch (err) {
    console.error('[Presence] Failed to persist presence_status:', err.message);
  }
  const snap = getUserPresenceSnapshot(uid, normalized);
  await emitPresenceToBuddies(io, uid, snap.isOnline, new Date().toISOString(), snap);
  return snap;
};

export const setUserWatchingActivity = async (io, userId, roomId, isWatching, title = '') => {
  const uid = Number(userId);
  if (isWatching) {
    userWatchingMap.set(uid, {
      roomId: Number(roomId) || null,
      title: String(title || '').slice(0, 120),
      updatedAt: Date.now(),
    });
  } else {
    const existing = userWatchingMap.get(uid);
    if (!existing || !roomId || existing.roomId === Number(roomId)) {
      userWatchingMap.delete(uid);
    }
  }
  const snap = getUserPresenceSnapshot(uid);
  await emitPresenceToBuddies(io, uid, snap.isOnline, new Date().toISOString(), snap);
  return snap;
};

const persistLastSeen = async (userId, { force = false } = {}) => {
  const uid = Number(userId);
  const now = Date.now();
  const prev = lastDbTouchByUser.get(uid) || 0;
  if (!force && now - prev < DB_TOUCH_THROTTLE_MS) return;
  lastDbTouchByUser.set(uid, now);
  try {
    await db.query(`UPDATE users SET last_seen_at = NOW() WHERE id = ?`, [uid]);
  } catch (err) {
    console.error('[Presence] Failed to update last_seen_at:', err.message);
  }
};

const emitPresenceToBuddies = async (io, userId, isOnline, lastSeenAt = null, snapshot = null) => {
  if (!io) return;
  try {
    const uid = Number(userId);
    const snap = snapshot || getUserPresenceSnapshot(uid);
    const buddyIds = await getAcceptedBuddyIds(uid);
    const payload = {
      userId: uid,
      isOnline: Boolean(isOnline),
      presenceStatus: isOnline ? snap.effectiveStatus : 'offline',
      manualStatus: snap.manualStatus,
      activity: isOnline ? snap.activity : 'Offline',
      watchingRoomId: isOnline ? snap.watchingRoomId : null,
      lastSeenAt: lastSeenAt || new Date().toISOString(),
    };
    for (const buddyId of buddyIds) {
      io.to(`user:${buddyId}`).emit('buddy:presence_updated', payload);
    }
    // Also notify the user's own other tabs/devices
    io.to(`user:${uid}`).emit('presence:self', payload);
    // Notify any rooms the user is currently in so participant lists update live
    if (snap.watchingRoomId) {
      io.to(`room:${snap.watchingRoomId}`).emit('room:presence_changed', payload);
    }
    const userSockets = await io.in(`user:${uid}`).fetchSockets().catch(() => []);
    const notifiedRooms = new Set(snap.watchingRoomId ? [snap.watchingRoomId] : []);
    for (const s of userSockets) {
      for (const rid of s.data?.joinedRooms || []) {
        if (!notifiedRooms.has(rid)) {
          notifiedRooms.add(rid);
          io.to(`room:${rid}`).emit('room:presence_changed', payload);
        }
      }
    }
  } catch {
    // Non-blocking
  }
};

const pruneStaleForUser = (userId, now = Date.now()) => {
  const uid = Number(userId);
  const socketMap = activeUserSockets.get(uid);
  if (!socketMap) return 0;

  for (const [sid, meta] of socketMap.entries()) {
    const expiredToken = meta.tokenExpMs && now >= meta.tokenExpMs;
    const staleHeartbeat = now - meta.lastHeartbeat > HEARTBEAT_TTL_MS;
    if (expiredToken || staleHeartbeat) {
      socketMap.delete(sid);
    }
  }

  if (socketMap.size === 0) {
    activeUserSockets.delete(uid);
    return 0;
  }
  return socketMap.size;
};

export const isUserTrulyOnline = (io, userId) => {
  const uid = Number(userId);
  const count = pruneStaleForUser(uid);
  if (count > 0) return true;
  if (!io) return false;
  // Secondary check if socket exists in adapter and was not explicitly expired
  return false;
};

export const getUserSocketCount = (userId) => pruneStaleForUser(Number(userId));

export const registerUserSocket = async (io, userId, socketId, tokenExpMs = null) => {
  const uid = Number(userId);
  const now = Date.now();
  const prevCount = pruneStaleForUser(uid, now);

  let socketMap = activeUserSockets.get(uid);
  if (!socketMap) {
    socketMap = new Map();
    activeUserSockets.set(uid, socketMap);
  }
  socketMap.set(socketId, {
    lastHeartbeat: now,
    tokenExpMs: tokenExpMs ? Number(tokenExpMs) : null,
  });

  await persistLastSeen(uid, { force: prevCount === 0 });

  if (prevCount === 0) {
    await emitPresenceToBuddies(io, uid, true, new Date(now).toISOString());
  }
};

export const recordUserHeartbeat = async (io, userId, socketId, tokenExpMs = null) => {
  const uid = Number(userId);
  const now = Date.now();

  if (tokenExpMs && now >= Number(tokenExpMs)) {
    await unregisterUserSocket(io, uid, socketId);
    return { alive: false, expired: true };
  }

  const prevCount = pruneStaleForUser(uid, now);
  let socketMap = activeUserSockets.get(uid);
  if (!socketMap) {
    socketMap = new Map();
    activeUserSockets.set(uid, socketMap);
  }
  socketMap.set(socketId, {
    lastHeartbeat: now,
    tokenExpMs: tokenExpMs ? Number(tokenExpMs) : null,
  });

  await persistLastSeen(uid, { force: false });

  if (prevCount === 0) {
    await emitPresenceToBuddies(io, uid, true, new Date(now).toISOString());
  }
  return { alive: true, expired: false };
};

export const unregisterUserSocket = async (io, userId, socketId) => {
  const uid = Number(userId);
  const socketMap = activeUserSockets.get(uid);
  if (socketMap) {
    socketMap.delete(socketId);
    if (socketMap.size === 0) {
      activeUserSockets.delete(uid);
    }
  }

  const remaining = pruneStaleForUser(uid);
  if (remaining === 0) {
    const seenAt = new Date().toISOString();
    await persistLastSeen(uid, { force: true });
    await emitPresenceToBuddies(io, uid, false, seenAt);
    return { remaining: 0, wentOffline: true, lastSeenAt: seenAt };
  }
  return { remaining, wentOffline: false, lastSeenAt: null };
};

export const forceDisconnectUserPresence = async (io, userId) => {
  const uid = Number(userId);
  activeUserSockets.delete(uid);
  const seenAt = new Date().toISOString();
  await persistLastSeen(uid, { force: true });
  await emitPresenceToBuddies(io, uid, false, seenAt);
};

export const startPresenceSweep = (io) => {
  if (sweepTimer) {
    clearInterval(sweepTimer);
  }
  sweepTimer = setInterval(async () => {
    const now = Date.now();
    const userIds = Array.from(activeUserSockets.keys());
    for (const uid of userIds) {
      const socketMap = activeUserSockets.get(uid);
      if (!socketMap) continue;
      let hadStale = false;
      for (const [sid, meta] of socketMap.entries()) {
        const expiredToken = meta.tokenExpMs && now >= meta.tokenExpMs;
        const staleHeartbeat = now - meta.lastHeartbeat > HEARTBEAT_TTL_MS;
        if (expiredToken || staleHeartbeat) {
          socketMap.delete(sid);
          hadStale = true;
          if (expiredToken && io) {
            const sock = io.sockets.sockets.get(sid);
            if (sock) {
              sock.emit('auth:session_expired', { message: 'Your session has expired. Please log in again.' });
              sock.disconnect(true);
            }
          }
        }
      }
      if (hadStale && socketMap.size === 0) {
        activeUserSockets.delete(uid);
        const seenAt = new Date(now).toISOString();
        await persistLastSeen(uid, { force: true });
        await emitPresenceToBuddies(io, uid, false, seenAt);
      }
    }
  }, SWEEP_INTERVAL_MS);

  return sweepTimer;
};
