import db from '../config/db.js';
import {
  ANALYTICS_TIMEZONE,
  addDaysToDateKey,
  enumerateDateKeys,
  formatDateKeyLabel,
  getIstDateKey,
  istRangeToUtcBounds,
  sqlIstDate,
} from '../services/analyticsService.js';

const safeQuery = async (sql, params) => {
  try {
    const [rows] = await db.query(sql, params);
    return rows;
  } catch (err) {
    console.warn('[PersonalAnalytics] Query skipped:', err.message);
    return [];
  }
};

/**
 * Returns strictly personal analytics for the currently authenticated user ONLY.
 * Uses Asia/Kolkata timezone consistently and never exposes other users' or
 * platform-wide statistics. No dummy values are ever returned.
 *
 * Query params:
 * - range: '7d' | '30d' | '90d' (default '7d')
 */
export const getPersonalAnalytics = async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const todayIst = getIstDateKey();

    const rawRange = String(req.query.range || '7d').toLowerCase();
    const rangeDaysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const range = rangeDaysMap[rawRange] ? rawRange : '7d';
    const dayCount = rangeDaysMap[range];

    const startDate = addDaysToDateKey(todayIst, -(dayCount - 1));
    const endDate = todayIst;
    const dateKeys = enumerateDateKeys(startDate, endDate, 92);
    const { startUtc, endUtc } = istRangeToUtcBounds(startDate, endDate);

    const istRoomCreated = sqlIstDate('created_at');
    const istMemberJoined = sqlIstDate('joined_at');
    const istChatCreated = sqlIstDate('created_at');
    const istCallStarted = sqlIstDate('started_at');
    const istHistoryWatched = sqlIstDate('last_watched_at');

    const [
      wsRows,
      uniqueVideoRows,
      roomsJoinedRows,
      roomsCreatedRows,
      activeDaysRows,
      recentWatchRows,
      recentJoinRows,
      recentCreatedRows,
      totalHistoryWatchRows,
    ] = await Promise.all([
      // 1. Daily actual watch duration (seconds) strictly from watch_sessions
      safeQuery(
        `SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS day,
                COALESCE(SUM(watched_seconds), 0) AS seconds,
                COUNT(*) AS sessions
         FROM watch_sessions
         WHERE user_id = ? AND session_date >= ? AND session_date <= ?
         GROUP BY session_date
         ORDER BY session_date ASC`,
        [userId, startDate, endDate]
      ),

      // 2. Unique videos watched in range (deduplicated across uploaded & YouTube)
      safeQuery(
        `SELECT COUNT(DISTINCT video_key) AS cnt FROM (
           SELECT IF(source_type = 'youtube' AND external_video_id IS NOT NULL,
                     CONCAT('yt:', external_video_id),
                     IF(video_id IS NOT NULL, CONCAT('up:', video_id), NULL)) AS video_key
           FROM watch_sessions
           WHERE user_id = ? AND session_date >= ? AND session_date <= ?
           UNION
           SELECT IF(source_type = 'youtube' AND external_video_id IS NOT NULL,
                     CONCAT('yt:', external_video_id),
                     IF(video_id IS NOT NULL, CONCAT('up:', video_id), NULL)) AS video_key
           FROM watch_history
           WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?
         ) v
         WHERE video_key IS NOT NULL`,
        [userId, startDate, endDate, userId, startUtc, endUtc]
      ),

      // 3. Unique rooms joined by this user in range
      safeQuery(
        `SELECT COUNT(DISTINCT room_id) AS cnt FROM (
           SELECT room_id FROM room_members
             WHERE user_id = ? AND joined_at >= ? AND joined_at <= ?
           UNION
           SELECT room_id FROM analytics_events
             WHERE user_id = ? AND event_type = 'room_join' AND room_id IS NOT NULL
               AND event_date >= ? AND event_date <= ?
         ) r`,
        [userId, startUtc, endUtc, userId, startDate, endDate]
      ),

      // 4. Rooms created (hosted) by this user in range
      safeQuery(
        `SELECT COUNT(*) AS cnt
         FROM rooms
         WHERE creator_id = ? AND created_at >= ? AND created_at <= ?`,
        [userId, startUtc, endUtc]
      ),

      // 5. Distinct IST days active by this user in range
      safeQuery(
        `SELECT DISTINCT day FROM (
           SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS day
             FROM watch_sessions
             WHERE user_id = ? AND session_date >= ? AND session_date <= ?
           UNION
           SELECT DATE_FORMAT(event_date, '%Y-%m-%d') AS day
             FROM analytics_events
             WHERE user_id = ? AND event_date >= ? AND event_date <= ?
           UNION
           SELECT ${istHistoryWatched} AS day
             FROM watch_history
             WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?
           UNION
           SELECT ${istMemberJoined} AS day
             FROM room_members
             WHERE user_id = ? AND joined_at >= ? AND joined_at <= ?
           UNION
           SELECT ${istRoomCreated} AS day
             FROM rooms
             WHERE creator_id = ? AND created_at >= ? AND created_at <= ?
           UNION
           SELECT ${istChatCreated} AS day
             FROM chat_messages
             WHERE sender_id = ? AND message_type = 'text' AND created_at >= ? AND created_at <= ?
           UNION
           SELECT ${istCallStarted} AS day
             FROM call_sessions
             WHERE caller_id = ? AND started_at >= ? AND started_at <= ?
         ) active_days
         WHERE day IS NOT NULL`,
        [
          userId, startDate, endDate,
          userId, startDate, endDate,
          userId, startUtc, endUtc,
          userId, startUtc, endUtc,
          userId, startUtc, endUtc,
          userId, startUtc, endUtc,
          userId, startUtc, endUtc,
        ]
      ),

      // 6. Recent activity — videos watched (actual watch duration)
      safeQuery(
        `SELECT
           wh.id,
           COALESCE(v.title, wh.video_title_snapshot, IF(wh.external_video_id IS NOT NULL, 'YouTube Video', 'Uploaded Video')) AS title,
           COALESCE(r.title, wh.room_title_snapshot, 'Watch Room') AS room_title,
           wh.total_watch_seconds,
           wh.last_watched_at AS occurred_at
         FROM watch_history wh
         LEFT JOIN videos v ON v.id = wh.video_id
         LEFT JOIN rooms r ON r.id = wh.last_room_id
         WHERE wh.user_id = ? AND wh.last_watched_at >= ? AND wh.last_watched_at <= ?
         ORDER BY wh.last_watched_at DESC
         LIMIT 8`,
        [userId, startUtc, endUtc]
      ),

      // 7. Recent activity — rooms joined
      safeQuery(
        `SELECT
           rm.id,
           rm.room_id,
           r.title AS room_title,
           rm.joined_at AS occurred_at
         FROM room_members rm
         JOIN rooms r ON r.id = rm.room_id
         WHERE rm.user_id = ? AND rm.joined_at >= ? AND rm.joined_at <= ?
         ORDER BY rm.joined_at DESC
         LIMIT 8`,
        [userId, startUtc, endUtc]
      ),

      // 8. Recent activity — rooms created (hosted)
      safeQuery(
        `SELECT
           id AS room_id,
           title AS room_title,
           visibility,
           created_at AS occurred_at
         FROM rooms
         WHERE creator_id = ? AND created_at >= ? AND created_at <= ?
         ORDER BY created_at DESC
         LIMIT 8`,
        [userId, startUtc, endUtc]
      ),

      // 9. Fallback actual watch time total from watch_history (only if watch_sessions has no rows in range)
      safeQuery(
        `SELECT COALESCE(SUM(total_watch_seconds), 0) AS total_seconds
         FROM watch_history
         WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?`,
        [userId, startUtc, endUtc]
      ),
    ]);

    // Build daily watch time series (all dates in range in Asia/Kolkata)
    const dailyMap = new Map(
      wsRows.map((r) => [
        r.day,
        { seconds: Number(r.seconds || 0), sessions: Number(r.sessions || 0) },
      ])
    );

    let sessionWatchSeconds = 0;
    const dailyWatch = dateKeys.map((dateKey) => {
      const entry = dailyMap.get(dateKey) || { seconds: 0, sessions: 0 };
      sessionWatchSeconds += entry.seconds;
      return {
        date: dateKey,
        label: formatDateKeyLabel(dateKey),
        seconds: entry.seconds,
        sessions: entry.sessions,
      };
    });

    const fallbackHistorySeconds = Number(totalHistoryWatchRows[0]?.total_seconds || 0);
    const totalWatchSeconds =
      sessionWatchSeconds > 0 ? sessionWatchSeconds : fallbackHistorySeconds;

    const videosWatched = Number(uniqueVideoRows[0]?.cnt || 0);
    const roomsJoined = Number(roomsJoinedRows[0]?.cnt || 0);
    const roomsCreated = Number(roomsCreatedRows[0]?.cnt || 0);
    const daysActive = activeDaysRows.length;

    // Combine & sort user's own latest activities cleanly (max 8 items)
    const activityItems = [];

    for (const w of recentWatchRows) {
      activityItems.push({
        id: `watch-${w.id}`,
        type: 'watch',
        title: w.title,
        subtitle: w.room_title,
        durationSeconds: Number(w.total_watch_seconds || 0),
        occurredAt: w.occurred_at,
      });
    }

    const createdRoomIds = new Set(recentCreatedRows.map((r) => Number(r.room_id)));
    for (const r of recentCreatedRows) {
      activityItems.push({
        id: `create-${r.room_id}`,
        type: 'room_create',
        title: r.room_title,
        subtitle: r.visibility === 'public' ? 'Created public room' : 'Created private room',
        occurredAt: r.occurred_at,
      });
    }

    for (const j of recentJoinRows) {
      // Avoid listing the host's own auto-join immediately alongside "Created room"
      if (createdRoomIds.has(Number(j.room_id))) continue;
      activityItems.push({
        id: `join-${j.id}`,
        type: 'room_join',
        title: j.room_title,
        subtitle: 'Joined watch room',
        occurredAt: j.occurred_at,
      });
    }

    activityItems.sort(
      (a, b) => new Date(b.occurredAt || 0).getTime() - new Date(a.occurredAt || 0).getTime()
    );

    return res.json({
      success: true,
      meta: {
        timezone: ANALYTICS_TIMEZONE,
        range,
        startDate,
        endDate,
        days: dayCount,
      },
      summary: {
        totalWatchSeconds,
        videosWatched,
        roomsJoined,
        roomsCreated,
        daysActive,
      },
      dailyWatch,
      recentActivity: activityItems.slice(0, 8),
    });
  } catch (error) {
    console.error('[Analytics] Personal error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load your personal analytics.',
    });
  }
};

/**
 * Returns group-level viewing analytics for a specific room (active members only).
 */
export const getRoomAnalytics = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const [memberCheck] = await db.query(
      `SELECT id FROM room_members WHERE room_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
      [roomId, req.user.id]
    );
    if (memberCheck.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Only active room members can view room analytics.',
      });
    }

    const [totals] = await db.query(
      `SELECT
         COALESCE(SUM(total_watch_seconds), 0) AS total_watch_seconds,
         COUNT(DISTINCT user_id) AS unique_viewers,
         COUNT(*) AS video_views
       FROM watch_history
       WHERE last_room_id = ?`,
      [roomId]
    );

    const [topVideos] = await db.query(
      `SELECT
         COALESCE(v.title, wh.video_title_snapshot, 'Video') AS title,
         wh.video_id,
         wh.source_type,
         COALESCE(SUM(wh.total_watch_seconds), 0) AS total_watch_seconds,
         COUNT(DISTINCT wh.user_id) AS viewer_count
       FROM watch_history wh
       LEFT JOIN videos v ON v.id = wh.video_id
       WHERE wh.last_room_id = ?
       GROUP BY wh.video_id, wh.source_type, title
       ORDER BY total_watch_seconds DESC
       LIMIT 10`,
      [roomId]
    );

    const [topViewers] = await db.query(
      `SELECT u.id, u.name, u.avatar,
              COALESCE(SUM(wh.total_watch_seconds), 0) AS total_watch_seconds,
              COUNT(*) AS videos_watched
       FROM watch_history wh
       JOIN users u ON u.id = wh.user_id
       WHERE wh.last_room_id = ?
       GROUP BY u.id, u.name, u.avatar
       ORDER BY total_watch_seconds DESC
       LIMIT 15`,
      [roomId]
    );

    const dailyRows = await safeQuery(
      `SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS day,
              COALESCE(SUM(watched_seconds), 0) AS seconds,
              COUNT(DISTINCT user_id) AS viewers
       FROM watch_sessions
       WHERE room_id = ? AND session_date >= ?
       GROUP BY session_date
       ORDER BY session_date ASC`,
      [roomId, addDaysToDateKey(getIstDateKey(), -13)]
    );

    return res.json({
      success: true,
      roomId,
      summary: {
        totalWatchSeconds: Number(totals[0]?.total_watch_seconds || 0),
        uniqueViewers: Number(totals[0]?.unique_viewers || 0),
        videoViews: Number(totals[0]?.video_views || 0),
      },
      topVideos: topVideos.map((v) => ({
        ...v,
        total_watch_seconds: Number(v.total_watch_seconds || 0),
        viewer_count: Number(v.viewer_count || 0),
      })),
      topViewers: topViewers.map((u) => ({
        ...u,
        total_watch_seconds: Number(u.total_watch_seconds || 0),
        videos_watched: Number(u.videos_watched || 0),
      })),
      dailyActivity: dailyRows.map((r) => ({
        date: r.day,
        seconds: Number(r.seconds || 0),
        minutes: Math.round(Number(r.seconds || 0) / 60),
        viewers: Number(r.viewers || 0),
      })),
    });
  } catch (error) {
    console.error('[Analytics] Room error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load room analytics.' });
  }
};
