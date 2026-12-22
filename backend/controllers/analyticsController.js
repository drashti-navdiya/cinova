import db from '../config/db.js';

const calcTrendPct = (current, previous) => {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (prev <= 0) return null; // Only return a trend indicator when historical data exists
  return Math.round(((cur - prev) / prev) * 100);
};

/**
 * Returns comprehensive personal & watch-party analytics derived strictly
 * from actual database records (watch_history, watch_sessions,
 * scheduled_parties, room_members, call_sessions).
 */
export const getPersonalAnalytics = async (req, res) => {
  try {
    const userId = Number(req.user.id);

    // 1. Watch History KPIs
    const [summaryRows] = await db.query(
      `SELECT
         COALESCE(SUM(total_watch_seconds), 0) AS total_watch_seconds,
         COUNT(*) AS videos_watched,
         SUM(CASE WHEN is_completed = TRUE THEN 1 ELSE 0 END) AS videos_completed,
         SUM(CASE WHEN source_type = 'youtube' OR external_video_id IS NOT NULL THEN 1 ELSE 0 END) AS youtube_videos,
         SUM(CASE WHEN source_type != 'youtube' AND external_video_id IS NULL THEN 1 ELSE 0 END) AS uploaded_videos
       FROM watch_history
       WHERE user_id = ?`,
      [userId]
    );
    const summary = summaryRows[0] || {};
    const totalWatchSeconds = Number(summary.total_watch_seconds || 0);
    const videosWatched = Number(summary.videos_watched || 0);
    const videosCompleted = Number(summary.videos_completed || 0);
    const youtubeVideos = Number(summary.youtube_videos || 0);
    const uploadedVideos = Number(summary.uploaded_videos || 0);

    // 2. Watch Sessions (daily / weekly / monthly + 14-day period-over-period trend)
    let totalSessions = videosWatched;
    let dailyActivity = [];
    let weeklyActivity = [];
    let watchTimeTrendPct = null;
    try {
      const [sessCountRows] = await db.query(
        `SELECT COUNT(*) AS cnt FROM watch_sessions WHERE user_id = ?`,
        [userId]
      );
      totalSessions = Math.max(Number(sessCountRows[0]?.cnt || 0), videosWatched);

      const [periodRows] = await db.query(
        `SELECT
           COALESCE(SUM(CASE WHEN session_date >= DATE_SUB(CURDATE(), INTERVAL 13 DAY) THEN watched_seconds ELSE 0 END), 0) AS cur_seconds,
           COALESCE(SUM(CASE WHEN session_date < DATE_SUB(CURDATE(), INTERVAL 13 DAY)
                              AND session_date >= DATE_SUB(CURDATE(), INTERVAL 27 DAY) THEN watched_seconds ELSE 0 END), 0) AS prev_seconds
         FROM watch_sessions
         WHERE user_id = ?`,
        [userId]
      );
      watchTimeTrendPct = calcTrendPct(periodRows[0]?.cur_seconds, periodRows[0]?.prev_seconds);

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
      const dailyMap = new Map(
        dailyRows.map((r) => [
          r.day,
          { seconds: Number(r.seconds || 0), sessions: Number(r.sessions || 0) },
        ])
      );
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const entry = dailyMap.get(key) || { seconds: 0, sessions: 0 };
        dailyActivity.push({
          date: key,
          label,
          seconds: entry.seconds,
          minutes: Math.round(entry.seconds / 60),
          sessions: entry.sessions,
        });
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

    // 3. Scheduled Watch Party Metrics (strictly from scheduled_parties & invites)
    let partyMetrics = {
      totalParties: 0,
      completedParties: 0,
      upcomingParties: 0,
      liveParties: 0,
      cancelledParties: 0,
      expiredParties: 0,
      avgDurationSeconds: 0,
      totalParticipants: 0,
      partiesTrendPct: null,
      statusBreakdown: [],
      dailyActivity: [],
      weeklyActivity: [],
      recentParties: [],
    };
    try {
      const partyScopeWhere = `(sp.creator_id = ? OR EXISTS (
        SELECT 1 FROM scheduled_party_invites spi WHERE spi.party_id = sp.id AND spi.user_id = ?
      ))`;

      const [partySummary] = await db.query(
        `SELECT
           COUNT(*) AS total_parties,
           SUM(CASE WHEN sp.status = 'completed' THEN 1 ELSE 0 END) AS completed_parties,
           SUM(CASE WHEN sp.status IN ('scheduled', 'invitations_sent', 'waiting_room') THEN 1 ELSE 0 END) AS upcoming_parties,
           SUM(CASE WHEN sp.status = 'live' THEN 1 ELSE 0 END) AS live_parties,
           SUM(CASE WHEN sp.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_parties,
           SUM(CASE WHEN sp.status = 'expired' THEN 1 ELSE 0 END) AS expired_parties,
           SUM(CASE WHEN sp.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS cur_30d,
           SUM(CASE WHEN sp.created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
                     AND sp.created_at >= DATE_SUB(NOW(), INTERVAL 60 DAY) THEN 1 ELSE 0 END) AS prev_30d,
           AVG(CASE WHEN sp.started_at IS NOT NULL AND sp.completed_at IS NOT NULL
                    AND TIMESTAMPDIFF(SECOND, sp.started_at, sp.completed_at) > 0
                    THEN TIMESTAMPDIFF(SECOND, sp.started_at, sp.completed_at) ELSE NULL END) AS avg_party_sec
         FROM scheduled_parties sp
         WHERE ${partyScopeWhere}`,
        [userId, userId]
      );
      const ps = partySummary[0] || {};
      const totalParties = Number(ps.total_parties || 0);
      const completedParties = Number(ps.completed_parties || 0);
      const upcomingParties = Number(ps.upcoming_parties || 0);
      const liveParties = Number(ps.live_parties || 0);
      const cancelledParties = Number(ps.cancelled_parties || 0);
      const expiredParties = Number(ps.expired_parties || 0);

      // Unique participants across user's rooms + scheduled parties
      const [participantRows] = await db.query(
        `SELECT COUNT(DISTINCT uid) AS total_participants FROM (
           SELECT rm2.user_id AS uid
           FROM room_members rm1
           JOIN room_members rm2 ON rm2.room_id = rm1.room_id
           WHERE rm1.user_id = ? AND rm1.status = 'active'
           UNION
           SELECT spi.user_id AS uid
           FROM scheduled_parties sp
           JOIN scheduled_party_invites spi ON spi.party_id = sp.id
           WHERE sp.creator_id = ? AND spi.rsvp_status = 'accepted'
         ) t`,
        [userId, userId]
      );

      // Daily watch party activity (last 14 days)
      const [pDailyRows] = await db.query(
        `SELECT DATE_FORMAT(sp.created_at, '%Y-%m-%d') AS day,
                COUNT(*) AS created_count,
                SUM(CASE WHEN sp.status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN sp.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count
         FROM scheduled_parties sp
         WHERE ${partyScopeWhere}
           AND sp.created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY day
         ORDER BY day ASC`,
        [userId, userId]
      );
      const pDailyMap = new Map(pDailyRows.map((r) => [r.day, r]));
      const pDaily = [];
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const row = pDailyMap.get(key);
        pDaily.push({
          date: key,
          label,
          created: Number(row?.created_count || 0),
          completed: Number(row?.completed_count || 0),
          cancelled: Number(row?.cancelled_count || 0),
        });
      }

      // Weekly watch party activity (last 8 weeks)
      const [pWeeklyRows] = await db.query(
        `SELECT YEARWEEK(sp.created_at, 1) AS yw,
                MIN(DATE_FORMAT(sp.created_at, '%b %d')) AS week_label,
                COUNT(*) AS created_count,
                SUM(CASE WHEN sp.status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN sp.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count
         FROM scheduled_parties sp
         WHERE ${partyScopeWhere}
           AND sp.created_at >= DATE_SUB(CURDATE(), INTERVAL 56 DAY)
         GROUP BY yw
         ORDER BY yw ASC`,
        [userId, userId]
      );
      const pWeekly = pWeeklyRows.map((r) => ({
        label: r.week_label,
        created: Number(r.created_count || 0),
        completed: Number(r.completed_count || 0),
        cancelled: Number(r.cancelled_count || 0),
      }));

      // Recent watch parties
      const [recentPartyRows] = await db.query(
        `SELECT sp.id, sp.title, sp.video_title, sp.status,
                UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms,
                sp.max_participants,
                u.name AS host_name,
                (SELECT COUNT(*) FROM scheduled_party_invites s2 WHERE s2.party_id = sp.id AND s2.rsvp_status = 'accepted') AS accepted_count
         FROM scheduled_parties sp
         JOIN users u ON u.id = sp.creator_id
         WHERE ${partyScopeWhere}
         ORDER BY sp.scheduled_at DESC
         LIMIT 8`,
        [userId, userId]
      );

      partyMetrics = {
        totalParties,
        completedParties,
        upcomingParties,
        liveParties,
        cancelledParties,
        expiredParties,
        avgDurationSeconds: Math.round(Number(ps.avg_party_sec || 0)),
        totalParticipants: Number(participantRows[0]?.total_participants || 0),
        partiesTrendPct: calcTrendPct(ps.cur_30d, ps.prev_30d),
        statusBreakdown: [
          { key: 'completed', label: 'Completed', count: completedParties, color: '#10b981' },
          { key: 'upcoming', label: 'Scheduled', count: upcomingParties, color: '#008CFF' },
          { key: 'live', label: 'Live', count: liveParties, color: '#00D4FF' },
          { key: 'cancelled', label: 'Cancelled', count: cancelledParties, color: '#f87171' },
          { key: 'expired', label: 'Expired', count: expiredParties, color: '#fb923c' },
        ].filter((item) => item.count > 0),
        dailyActivity: pDaily,
        weeklyActivity: pWeekly,
        recentParties: recentPartyRows.map((p) => ({
          id: Number(p.id),
          title: p.title,
          video_title: p.video_title || null,
          status: p.status,
          scheduled_at_ms: Number(p.scheduled_at_ms),
          host_name: p.host_name,
          participants: Number(p.accepted_count || 0) + 1,
          max_participants: Number(p.max_participants || 5),
        })),
      };
    } catch {
      // Tables may still be initializing
    }

    // 4. Voice & Video Call Usage (strictly from call_sessions & call_session_participants)
    let callMetrics = {
      voiceCalls: 0,
      voiceDurationSeconds: 0,
      videoCalls: 0,
      videoDurationSeconds: 0,
      totalCalls: 0,
      missedCalls: 0,
      avgCallDurationSeconds: 0,
    };
    try {
      const [callRows] = await db.query(
        `SELECT
           cs.call_type,
           COUNT(DISTINCT cs.id) AS call_count,
           SUM(CASE WHEN cs.status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
           SUM(CASE WHEN cs.status = 'missed' THEN 1 ELSE 0 END) AS missed_count,
           COALESCE(SUM(cs.duration_seconds), 0) AS total_seconds
         FROM call_sessions cs
         LEFT JOIN call_session_participants csp ON csp.call_session_id = cs.id
         WHERE cs.caller_id = ? OR csp.user_id = ?
         GROUP BY cs.call_type`,
        [userId, userId]
      );
      let completedAll = 0;
      let totalSecAll = 0;
      for (const r of callRows) {
        const count = Number(r.call_count || 0);
        const secs = Number(r.total_seconds || 0);
        const missed = Number(r.missed_count || 0);
        completedAll += Number(r.completed_count || 0);
        totalSecAll += secs;
        callMetrics.missedCalls += missed;
        callMetrics.totalCalls += count;
        if (r.call_type === 'video') {
          callMetrics.videoCalls = count;
          callMetrics.videoDurationSeconds = secs;
        } else {
          callMetrics.voiceCalls = count;
          callMetrics.voiceDurationSeconds = secs;
        }
      }
      callMetrics.avgCallDurationSeconds =
        completedAll > 0 ? Math.round(totalSecAll / completedAll) : 0;
    } catch {
      // call_sessions table may still be initializing
    }

    // 5. Most-watched & video-wise history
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

    // 6. Recently watched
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

    // 7. Group-wise watch stats (across user's rooms)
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
        watchTimeTrendPct,
        videosWatched,
        videosCompleted,
        youtubeVideos,
        uploadedVideos,
        totalSessions,
        averageWatchSeconds: avgWatchDuration,
        mostWatchedVideo,
      },
      partyMetrics,
      callMetrics,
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
