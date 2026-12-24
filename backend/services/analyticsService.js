import db from '../config/db.js';

export const ANALYTICS_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+05:30 (IST has no DST)
export const LIVE_DATA_START_DATE = '2026-12-24'; // Inclusive (IST)
export const DUMMY_BASELINE_START_DATE = '2026-12-17'; // Previous 7 days: Dec 17..Dec 23
export const DUMMY_BASELINE_END_DATE = '2026-12-23';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

// In-memory daily dedup cache so we don't hit the DB on every single authenticated API call.
// Entries reset naturally on IST day rollover; DB UNIQUE KEY guarantees cross-restart accuracy.
const seenActiveByUserDay = new Set();

/**
 * Formats a Date (or timestamp ms) as YYYY-MM-DD in Asia/Kolkata timezone.
 */
export function getIstDateKey(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  const istMs = date.getTime() + IST_OFFSET_MS;
  return new Date(istMs).toISOString().slice(0, 10);
}

/**
 * Validates YYYY-MM-DD calendar date format.
 */
export function isValidDateKey(value) {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Shifts a YYYY-MM-DD date key by `deltaDays`.
 */
export function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns inclusive array of YYYY-MM-DD keys between startKey and endKey.
 */
export function enumerateDateKeys(startKey, endKey, maxDays = 366) {
  const out = [];
  let cursor = startKey;
  while (cursor <= endKey && out.length < maxDays) {
    out.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
  }
  return out;
}

/**
 * Formats YYYY-MM-DD to a concise human label (e.g. "Dec 24").
 */
export function formatDateKeyLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Converts an IST inclusive date range [startKey, endKey] to UTC MySQL DATETIME bounds [startUtc, endUtc].
 * IST 00:00:00 on YYYY-MM-DD === previous day 18:30:00 UTC.
 */
export function istRangeToUtcBounds(startKey, endKey) {
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const startUtcMs = Date.UTC(sy, sm - 1, sd, 0, 0, 0) - IST_OFFSET_MS;
  const endUtcMs = Date.UTC(ey, em - 1, ed, 23, 59, 59, 999) - IST_OFFSET_MS;

  const toSql = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  return {
    startUtc: toSql(startUtcMs),
    endUtc: toSql(endUtcMs),
  };
}

/**
 * SQL expression converting a UTC timestamp/datetime column to an IST YYYY-MM-DD date string.
 * Uses fixed +05:30 offset (safe on MySQL & TiDB even when named TZ tables aren't loaded).
 */
export const sqlIstDate = (columnExpr) =>
  `DATE_FORMAT(CONVERT_TZ(${columnExpr}, '+00:00', '+05:30'), '%Y-%m-%d')`;

/**
 * Deterministic preview/baseline dummy dataset strictly for the 7 days BEFORE
 * 24 December 2026 (2026-12-17 through 2026-12-23, IST).
 * NEVER stored in the database and NEVER mixed with actual live database metrics.
 */
const DUMMY_PREVIOUS_7_DAYS = {
  '2026-12-17': {
    registrations: 14,
    activeUsers: 42,
    logins: 58,
    roomsCreated: 9,
    roomJoins: 31,
    roomLeaves: 24,
    watchSessions: 26,
    watchSeconds: 118800, // 33h
    messages: 310,
    calls: 7,
    voiceCalls: 4,
    videoCalls: 3,
    playlistActions: 12,
    pollActions: 5,
  },
  '2026-12-18': {
    registrations: 19,
    activeUsers: 51,
    logins: 72,
    roomsCreated: 12,
    roomJoins: 44,
    roomLeaves: 36,
    watchSessions: 34,
    watchSeconds: 162000, // 45h
    messages: 428,
    calls: 11,
    voiceCalls: 6,
    videoCalls: 5,
    playlistActions: 18,
    pollActions: 9,
  },
  '2026-12-19': {
    registrations: 24,
    activeUsers: 63,
    logins: 89,
    roomsCreated: 15,
    roomJoins: 57,
    roomLeaves: 49,
    watchSessions: 41,
    watchSeconds: 205200, // 57h
    messages: 562,
    calls: 14,
    voiceCalls: 7,
    videoCalls: 7,
    playlistActions: 23,
    pollActions: 12,
  },
  '2026-12-20': {
    registrations: 28,
    activeUsers: 71,
    logins: 104,
    roomsCreated: 18,
    roomJoins: 68,
    roomLeaves: 61,
    watchSessions: 49,
    watchSeconds: 248400, // 69h
    messages: 690,
    calls: 17,
    voiceCalls: 9,
    videoCalls: 8,
    playlistActions: 29,
    pollActions: 15,
  },
  '2026-12-21': {
    registrations: 21,
    activeUsers: 58,
    logins: 81,
    roomsCreated: 13,
    roomJoins: 49,
    roomLeaves: 42,
    watchSessions: 37,
    watchSeconds: 183600, // 51h
    messages: 495,
    calls: 12,
    voiceCalls: 6,
    videoCalls: 6,
    playlistActions: 20,
    pollActions: 10,
  },
  '2026-12-22': {
    registrations: 17,
    activeUsers: 49,
    logins: 69,
    roomsCreated: 11,
    roomJoins: 41,
    roomLeaves: 34,
    watchSessions: 31,
    watchSeconds: 151200, // 42h
    messages: 388,
    calls: 9,
    voiceCalls: 5,
    videoCalls: 4,
    playlistActions: 16,
    pollActions: 8,
  },
  '2026-12-23': {
    registrations: 26,
    activeUsers: 67,
    logins: 94,
    roomsCreated: 16,
    roomJoins: 62,
    roomLeaves: 53,
    watchSessions: 45,
    watchSeconds: 226800, // 63h
    messages: 614,
    calls: 15,
    voiceCalls: 8,
    videoCalls: 7,
    playlistActions: 25,
    pollActions: 13,
  },
};

export function getDummyDayMetrics(dateKey) {
  return DUMMY_PREVIOUS_7_DAYS[dateKey] || null;
}

/**
 * Non-blocking helper to record a discrete real analytics event in MySQL/TiDB.
 * Uses `dedupKey` with INSERT IGNORE to guarantee zero duplicate event counting.
 */
export async function trackAnalyticsEvent({
  eventType,
  userId = null,
  roomId = null,
  entityId = null,
  dedupKey = null,
  metadata = null,
  eventDate = null,
}) {
  if (!eventType) return;
  try {
    const safeDate = eventDate && isValidDateKey(eventDate) ? eventDate : getIstDateKey();
    const safeMeta = metadata ? JSON.stringify(metadata).slice(0, 2000) : null;
    const safeEntity = entityId !== null && entityId !== undefined ? String(entityId).slice(0, 100) : null;
    const safeDedup = dedupKey ? String(dedupKey).slice(0, 160) : null;

    if (safeDedup) {
      await db.query(
        `INSERT IGNORE INTO analytics_events (event_type, user_id, room_id, entity_id, dedup_key, metadata_json, event_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
        [eventType, userId ? Number(userId) : null, roomId ? Number(roomId) : null, safeEntity, safeDedup, safeMeta, safeDate]
      );
    } else {
      await db.query(
        `INSERT INTO analytics_events (event_type, user_id, room_id, entity_id, dedup_key, metadata_json, event_date, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, UTC_TIMESTAMP())`,
        [eventType, userId ? Number(userId) : null, roomId ? Number(roomId) : null, safeEntity, safeMeta, safeDate]
      );
    }
  } catch {
    // Non-blocking: analytics writes must never break core user actions
  }
}

/**
 * Tracks a daily active user once per user per IST calendar day.
 */
export function trackDailyActiveUser(userId) {
  const uid = Number(userId);
  if (!uid) return;
  const dateKey = getIstDateKey();
  const cacheKey = `${uid}:${dateKey}`;
  if (seenActiveByUserDay.has(cacheKey)) return;

  // Keep in-memory cache bounded
  if (seenActiveByUserDay.size > 10000) {
    seenActiveByUserDay.clear();
  }
  seenActiveByUserDay.add(cacheKey);

  // Fire-and-forget persistent upsert deduplicated by DB UNIQUE KEY
  trackAnalyticsEvent({
    eventType: 'user_active',
    userId: uid,
    dedupKey: `active:${uid}:${dateKey}`,
    eventDate: dateKey,
  });
}
