import db from '../config/db.js';

/**
 * Returns personal watch analytics derived from actual playback seconds
 * stored in watch_history and watch_sessions (survives logouts/restarts).
 */
export const getPersonalAnalytics = async (req, res) => {
  try {
    const userId = Number(req.user.id);

    // 1. Summary KPIs from watch_history
    const [summaryRows] = await db.query(
      `SELECT
         COALESCE(SUM(total_watch_seconds), 0) AS total_watch_seconds,
         COUNT(*) AS videos_watched,
         SUM(CASE WHEN is_completed = TRUE THEN 1 ELSE 0 END) AS videos_completed
       FROM watch_history
       WHERE user_id = ?`,
      [userId]
    );
    const summary = summaryRows[0] || {};
    const totalWatchSeconds = Number(summary.total_watch_seconds || 0);
    const videosWatched = Number(summary.videos_watched || 0);
    const videosCompleted = Number(summary.videos_completed || 0);

    // 2. Session count from watch_sessions (fallback to videosWatched if sessions just started)
    let totalSessions = videosWatched;
    let dailyActivity = [];
    let weeklyActivity = [];
    try {
      const [sessCountRows] = await db.query(
        `SELECT COUNT(*) AS cnt FROM watch_sessions WHERE user_id = ?`,
        [userId]
      );
      totalSessions = Math.max(Number(sessCountRows[0]?.cnt || 0), videosWatched);

      const [dailyRows] = await db.query(
        `SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS day,
                COALESCE(SUM(watched_seconds), 0) AS seconds,
                COUNT(*) AS sessions
         FROM watch_sessions
         WHERE user_id = ? AND session_date >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY session_date
         ORDER BY session_date ASC`,
        [userId]
      );
      const dailyMap = new Map(dailyRows.map((r) => [r.day, { seconds: Number(r.seconds || 0), sessions: Number(r.sessions || 0) }]));
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const entry = dailyMap.get(key) || { seconds: 0, sessions: 0 };
        dailyActivity.push({ date: key, label, seconds: entry.seconds, minutes: Math.round(entry.seconds / 60), sessions: entry.sessions });
      }

      const [weeklyRows] = await db.query(
        `SELECT YEARWEEK(session_date, 1) AS yw,
                MIN(DATE_FORMAT(session_date, '%b %d')) AS week_label,
                COALESCE(SUM(watched_seconds), 0) AS seconds,
                COUNT(*) AS sessions
         FROM watch_sessions
         WHERE user_id = ? AND session_date >= DATE_SUB(CURDATE(), INTERVAL 56 DAY)
         GROUP BY YEARWEEK(session_date, 1)
         ORDER BY yw ASC`,
        [userId]
      );
      weeklyActivity = weeklyRows.map((r) => ({
        week: r.week_label,
        seconds: Number(r.seconds || 0),
        minutes: Math.round(Number(r.seconds || 0) / 60),
        sessions: Number(r.sessions || 0),
      }));
    } catch {
      // Table may still be initializing
    }

    // 3. Most-watched & video-wise history
    const [videoRows] = await db.query(
      `SELECT
         wh.id,
         wh.video_id,
         wh.source_type,
         wh.external_video_id,
         COALESCE(v.title, wh.video_title_snapshot, IF(wh.external_video_id IS NOT NULL, 'YouTube Video', 'Removed Video')) AS title,
         COALESCE(r.title, wh.room_title_snapshot, 'Watch Room') AS room_title,
         COALESCE(wh.duration_seconds, v.duration_seconds) AS duration_seconds,
         wh.total_watch_seconds,
         wh.last_position_seconds,
         wh.is_completed,
         wh.last_watched_at,
         COALESCE(v.thumbnail_url, wh.thumbnail_url) AS thumbnail_url
       FROM watch_history wh
       LEFT JOIN videos v ON v.id = wh.video_id
       LEFT JOIN rooms r ON r.id = wh.last_room_id
       WHERE wh.user_id = ?
       ORDER BY wh.total_watch_seconds DESC, wh.last_watched_at DESC
       LIMIT 25`,
      [userId]
    );

    const videoBreakdown = videoRows.map((r) => ({
      id: r.id,
      video_id: r.video_id,
      source_type: r.source_type || (r.external_video_id ? 'youtube' : 'uploaded'),
      title: r.title,
      room_title: r.room_title,
      duration_seconds: r.duration_seconds ? Number(r.duration_seconds) : null,
      total_watch_seconds: Number(r.total_watch_seconds || 0),
      last_position_seconds: Number(r.last_position_seconds || 0),
      is_completed: Boolean(r.is_completed),
      last_watched_at: r.last_watched_at,
      thumbnail_url: r.thumbnail_url || null,
    }));

    const mostWatchedVideo = videoBreakdown.length > 0 ? videoBreakdown[0] : null;
    const avgWatchDuration =
      totalSessions > 0 ? Math.round(totalWatchSeconds / totalSessions) : 0;

    // 4. Recently watched
    const [recentRows] = await db.query(
      `SELECT
         wh.id,
         wh.video_id,
         wh.source_type,
         wh.external_video_id,
         COALESCE(v.title, wh.video_title_snapshot, 'Video') AS title,
         COALESCE(r.title, wh.room_title_snapshot, 'Watch Room') AS room_title,
         wh.total_watch_seconds,
         wh.is_completed,
         wh.last_watched_at,
         COALESCE(v.thumbnail_url, wh.thumbnail_url) AS thumbnail_url
       FROM watch_history wh
       LEFT JOIN videos v ON v.id = wh.video_id
       LEFT JOIN rooms r ON r.id = wh.last_room_id
       WHERE wh.user_id = ?
       ORDER BY wh.last_watched_at DESC
       LIMIT 10`,
      [userId]
    );

    // 5. Group-wise watch stats (across user's rooms)
    const [groupRows] = await db.query(
      `SELECT
         r.id AS room_id,
         r.title AS room_title,
         r.visibility,
         r.status,
         COALESCE(SUM(wh.total_watch_seconds), 0) AS total_watch_seconds,
         COUNT(DISTINCT wh.video_id) + COUNT(DISTINCT wh.external_video_id) AS videos_watched,
         (SELECT COUNT(*) FROM room_members rm2 WHERE rm2.room_id = r.id AND rm2.status = 'active') AS member_count
       FROM rooms r
       JOIN room_members rm ON rm.room_id = r.id AND rm.user_id = ?
       LEFT JOIN watch_history wh ON wh.last_room_id = r.id AND wh.user_id = ?
       GROUP BY r.id, r.title, r.visibility, r.status
       ORDER BY total_watch_seconds DESC, r.updated_at DESC
       LIMIT 12`,
      [userId, userId]
    );

    return res.json({
      success: true,
      summary: {
        totalWatchSeconds,
        videosWatched,
        videosCompleted,
        totalSessions,
        averageWatchSeconds: avgWatchDuration,
        mostWatchedVideo,
      },
      dailyActivity,
      weeklyActivity,
      videoBreakdown,
      recentlyWatched: recentRows.map((r) => ({
        ...r,
        total_watch_seconds: Number(r.total_watch_seconds || 0),
        is_completed: Boolean(r.is_completed),
      })),
      groupStats: groupRows.map((g) => ({
        ...g,
        total_watch_seconds: Number(g.total_watch_seconds || 0),
        videos_watched: Number(g.videos_watched || 0),
        member_count: Number(g.member_count || 0),
      })),
    });
  } catch (error) {
    console.error('[Analytics] Personal error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load viewing analytics.' });
  }
};

/**
 * Returns group-level viewing analytics for a specific room (all members combined).
 */
export const getRoomAnalytics = async (req, res) => {
  try {
    const roomId = Number(req.params.roomId);
    const [memberCheck] = await db.query(
      `SELECT id FROM room_members WHERE room_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
      [roomId, req.user.id]
    );
    if (memberCheck.length === 0) {
      return res.status(403).json({ success: false, message: 'Only active room members can view room analytics.' });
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

    let dailyActivity = [];
    try {
      const [dailyRows] = await db.query(
        `SELECT DATE_FORMAT(session_date, '%Y-%m-%d') AS day,
                COALESCE(SUM(watched_seconds), 0) AS seconds,
                COUNT(DISTINCT user_id) AS viewers
         FROM watch_sessions
         WHERE room_id = ? AND session_date >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY session_date
         ORDER BY session_date ASC`,
        [roomId]
      );
      dailyActivity = dailyRows.map((r) => ({
        date: r.day,
        seconds: Number(r.seconds || 0),
        minutes: Math.round(Number(r.seconds || 0) / 60),
        viewers: Number(r.viewers || 0),
      }));
    } catch {
      // ignore
    }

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
      dailyActivity,
    });
  } catch (error) {
    console.error('[Analytics] Room error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load room analytics.' });
  }
};
