import db from '../config/db.js';
import {
  addSystemMessage,
  getPlaybackReadiness,
  getPlaybackState,
  getRoomById,
  getRoomMembersWithStatus,
  getRoomVideosByUploadSequence,
} from './roomService.js';
import { createNotificationsForUsers } from './notificationService.js';

const pollTimers = new Map(); // pollId -> Timeout
let sweepInterval = null;

const clearPollTimer = (pollId) => {
  const key = Number(pollId);
  const t = pollTimers.get(key);
  if (t) {
    clearTimeout(t);
    pollTimers.delete(key);
  }
};

export const getPollById = async (pollId, viewerUserId = null) => {
  const [pollRows] = await db.query(
    `SELECT p.*, u.name AS creator_name, u.avatar AS creator_avatar,
            UNIX_TIMESTAMP(p.ends_at) * 1000 AS ends_at_ms
     FROM room_polls p
     JOIN users u ON u.id = p.created_by
     WHERE p.id = ?
     LIMIT 1`,
    [Number(pollId)]
  );
  const poll = pollRows[0];
  if (!poll) return null;

  const [optionRows] = await db.query(
    `SELECT o.id, o.poll_id, o.label, o.video_id, o.source_type,
            o.external_video_id, o.external_url, o.external_title, o.sort_order,
            v.title AS video_title, v.duration_seconds AS video_duration_seconds,
            v.thumbnail_url AS video_thumbnail_url, v.playlist_order AS video_playlist_order,
            COUNT(pv.id) AS vote_count
     FROM room_poll_options o
     LEFT JOIN videos v ON v.id = o.video_id AND v.status = 'available'
     LEFT JOIN room_poll_votes pv ON pv.option_id = o.id
     WHERE o.poll_id = ?
     GROUP BY o.id, o.poll_id, o.label, o.video_id, o.source_type,
              o.external_video_id, o.external_url, o.external_title, o.sort_order,
              v.title, v.duration_seconds, v.thumbnail_url, v.playlist_order
     ORDER BY o.sort_order ASC, o.id ASC`,
    [Number(pollId)]
  );

  let myVoteOptionId = null;
  if (viewerUserId) {
    const [voteRows] = await db.query(
      `SELECT option_id FROM room_poll_votes WHERE poll_id = ? AND user_id = ? LIMIT 1`,
      [Number(pollId), Number(viewerUserId)]
    );
    if (voteRows[0]) myVoteOptionId = Number(voteRows[0].option_id);
  }

  const totalVotes = optionRows.reduce((sum, o) => sum + Number(o.vote_count || 0), 0);
  const options = optionRows.map((o) => {
    const count = Number(o.vote_count || 0);
    const isYoutube = o.source_type === 'youtube' || Boolean(o.external_video_id);
    const ytThumb = o.external_video_id
      ? `https://img.youtube.com/vi/${o.external_video_id}/hqdefault.jpg`
      : null;
    return {
      id: Number(o.id),
      poll_id: Number(o.poll_id),
      label: o.label,
      video_id: o.video_id ? Number(o.video_id) : null,
      source_type: isYoutube ? 'youtube' : o.video_id ? 'uploaded' : null,
      external_video_id: o.external_video_id || null,
      external_url: o.external_url || null,
      external_title: o.external_title || null,
      video_title: o.video_title || o.external_title || null,
      video_duration_seconds: o.video_duration_seconds ? Number(o.video_duration_seconds) : null,
      video_thumbnail_url: o.video_thumbnail_url || ytThumb || null,
      video_playlist_order: o.video_playlist_order ? Number(o.video_playlist_order) : null,
      sort_order: Number(o.sort_order || 0),
      vote_count: count,
      percentage: totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0,
    };
  });

  const winningOption = poll.winning_option_id
    ? options.find((o) => o.id === Number(poll.winning_option_id)) || null
    : null;

  return {
    id: Number(poll.id),
    room_id: Number(poll.room_id),
    created_by: Number(poll.created_by),
    creator_name: poll.creator_name,
    creator_avatar: poll.creator_avatar || null,
    question: poll.question,
    poll_type: poll.poll_type,
    parent_poll_id: poll.parent_poll_id ? Number(poll.parent_poll_id) : null,
    duration_seconds: Number(poll.duration_seconds || 60),
    status: poll.status,
    ends_at: poll.ends_at,
    ends_at_ms: Number(poll.ends_at_ms || new Date(poll.ends_at).getTime()),
    closed_at: poll.closed_at || null,
    winning_option_id: poll.winning_option_id ? Number(poll.winning_option_id) : null,
    winning_option: winningOption,
    auto_play_winner: Boolean(poll.auto_play_winner),
    winner_started_at: poll.winner_started_at || null,
    total_votes: totalVotes,
    my_vote_option_id: myVoteOptionId,
    options,
    created_at: poll.created_at,
    server_timestamp: Date.now(),
  };
};

export const getRoomPolls = async (roomId, viewerUserId = null, limit = 15) => {
  try {
    const [rows] = await db.query(
      `SELECT id FROM room_polls
       WHERE room_id = ?
       ORDER BY (status = 'active') DESC, created_at DESC, id DESC
       LIMIT ?`,
      [Number(roomId), Number(limit)]
    );
    const polls = [];
    for (const r of rows) {
      const p = await getPollById(r.id, viewerUserId);
      if (p) polls.push(p);
    }
    return polls;
  } catch {
    return [];
  }
};

export const schedulePollAutoClose = (io, pollId, endsAtMs) => {
  clearPollTimer(pollId);
  const delay = Math.max(250, Number(endsAtMs) - Date.now());
  // Cap single timeout to avoid Node's 32-bit overflow (24 days)
  if (delay > 2_000_000_000) return;

  const timer = setTimeout(() => {
    pollTimers.delete(Number(pollId));
    finalizePoll(io, Number(pollId), { reason: 'timeout' }).catch((err) => {
      console.error('[Polls] Auto-close failed:', err.message);
    });
  }, delay);
  timer.unref?.();
  pollTimers.set(Number(pollId), timer);
};

export const createRoomPoll = async (
  io,
  {
    roomId,
    userId,
    userName,
    question,
    options,
    durationSeconds = 60,
    pollType = 'general',
    autoPlayWinner = true,
    parentPollId = null,
  }
) => {
  const parsedRoomId = Number(roomId);
  const cleanQuestion = String(question || '').trim().slice(0, 300);
  if (!cleanQuestion) {
    throw Object.assign(new Error('Poll question is required.'), { status: 400 });
  }

  const dur = Math.max(15, Math.min(3600, Math.round(Number(durationSeconds) || 60)));
  if (!Array.isArray(options) || options.length < 2) {
    throw Object.assign(new Error('Provide at least 2 poll options.'), { status: 400 });
  }

  const room = await getRoomById(parsedRoomId);
  const isPublicRoom = room?.visibility === 'public';

  const cleanOptions = [];
  for (let i = 0; i < Math.min(10, options.length); i += 1) {
    const raw = options[i];
    const label = String(typeof raw === 'string' ? raw : raw?.label || '').trim().slice(0, 180);
    if (!label) continue;

    let videoId =
      typeof raw === 'object' && raw?.videoId ? Number(raw.videoId) : null;
    let sourceType = null;
    let externalVideoId = null;
    let externalUrl = null;
    let externalTitle = null;

    if (typeof raw === 'object' && raw?.externalVideoId) {
      externalVideoId = String(raw.externalVideoId).trim().slice(0, 120) || null;
      externalUrl = String(raw.externalUrl || '').trim().slice(0, 1000) || (externalVideoId ? `https://www.youtube.com/watch?v=${externalVideoId}` : null);
      externalTitle = String(raw.externalTitle || label).trim().slice(0, 255) || label;
      if (externalVideoId) {
        sourceType = 'youtube';
        videoId = null;
      }
    } else if (videoId && !isPublicRoom) {
      const [vCheck] = await db.query(
        `SELECT id FROM videos WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
        [videoId, parsedRoomId]
      );
      if (vCheck.length === 0) {
        videoId = null;
      } else {
        sourceType = 'uploaded';
      }
    } else {
      videoId = null;
    }

    cleanOptions.push({
      label,
      videoId,
      sourceType,
      externalVideoId,
      externalUrl,
      externalTitle,
      sortOrder: i,
    });
  }

  if (cleanOptions.length < 2) {
    throw Object.assign(new Error('At least 2 non-empty poll options are required.'), { status: 400 });
  }

  const hasVideoLink = cleanOptions.some((o) => Boolean(o.videoId) || Boolean(o.externalVideoId));
  const resolvedType =
    pollType === 'tiebreaker'
      ? 'tiebreaker'
      : hasVideoLink || pollType === 'video'
        ? 'video'
        : 'general';

  const endsAt = new Date(Date.now() + dur * 1000);

  const [insertRes] = await db.query(
    `INSERT INTO room_polls (
       room_id, created_by, question, poll_type, parent_poll_id,
       duration_seconds, status, ends_at, auto_play_winner
     ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    [
      parsedRoomId,
      Number(userId),
      cleanQuestion,
      resolvedType,
      parentPollId ? Number(parentPollId) : null,
      dur,
      endsAt,
      Boolean(autoPlayWinner),
    ]
  );

  const pollId = insertRes.insertId;
  for (const opt of cleanOptions) {
    await db.query(
      `INSERT INTO room_poll_options (
         poll_id, label, video_id, source_type, external_video_id, external_url, external_title, sort_order
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pollId,
        opt.label,
        opt.videoId,
        opt.sourceType,
        opt.externalVideoId,
        opt.externalUrl,
        opt.externalTitle,
        opt.sortOrder,
      ]
    );
  }

  const poll = await getPollById(pollId, null);
  schedulePollAutoClose(io, pollId, poll.ends_at_ms);

  const systemMsg = await addSystemMessage(
    parsedRoomId,
    resolvedType === 'tiebreaker'
      ? `Tie-breaker poll started: "${cleanQuestion}" (${dur}s)`
      : `${userName || 'Someone'} started a live poll: "${cleanQuestion}"`
  );

  if (io) {
    io.to(`room:${parsedRoomId}`).emit('poll:created', { roomId: parsedRoomId, poll });
    io.to(`room:${parsedRoomId}`).emit('chat:message', systemMsg);

    // Notify room members (capped for huge rooms) about the new live poll
    getRoomMembersWithStatus(parsedRoomId)
      .then((members) => {
        if (members.length > 50) return;
        const recipients = members
          .map((m) => Number(m.user_id))
          .filter((uid) => uid !== Number(userId));
        if (recipients.length === 0) return;
        createNotificationsForUsers(
          recipients,
          {
            type: 'poll_created',
            title: resolvedType === 'tiebreaker' ? 'Tie-Breaker Poll Live!' : 'New Live Poll',
            message: `${userName || 'Host'} asked: "${cleanQuestion}"`,
            link: `/room/${parsedRoomId}?tab=polls`,
            roomId: parsedRoomId,
            actorId: Number(userId),
            entityId: pollId,
          },
          { io }
        ).catch(() => {});
      })
      .catch(() => {});
  }

  return poll;
};

export const castPollVote = async (io, { roomId, pollId, optionId, userId }) => {
  const parsedPollId = Number(pollId);
  const parsedOptionId = Number(optionId);
  const parsedRoomId = Number(roomId);
  const parsedUserId = Number(userId);

  if (!parsedPollId || !parsedRoomId || !parsedOptionId || parsedOptionId <= 0) {
    throw Object.assign(new Error('Valid room, poll, and option IDs are required.'), { status: 400 });
  }

  const conn = await db.getConnection();
  let voteAction = 'voted';
  let previousOptionId = null;
  let shouldFinalizeExpired = false;

  try {
    await conn.beginTransaction();

    // Lock poll row so vote changes and poll closure serialize cleanly
    const [pollRows] = await conn.query(
      `SELECT *, UNIX_TIMESTAMP(ends_at) * 1000 AS ends_at_ms
       FROM room_polls
       WHERE id = ? AND room_id = ?
       LIMIT 1
       FOR UPDATE`,
      [parsedPollId, parsedRoomId]
    );
    const poll = pollRows[0];
    if (!poll) {
      await conn.rollback();
      throw Object.assign(new Error('Poll not found.'), { status: 404 });
    }
    if (poll.status !== 'active') {
      await conn.rollback();
      throw Object.assign(new Error('This poll has already closed. Votes can no longer be changed.'), {
        status: 409,
      });
    }
    if (Number(poll.ends_at_ms) <= Date.now()) {
      await conn.rollback();
      shouldFinalizeExpired = true;
    } else {
      const [optRows] = await conn.query(
        `SELECT id FROM room_poll_options WHERE id = ? AND poll_id = ? LIMIT 1`,
        [parsedOptionId, parsedPollId]
      );
      if (optRows.length === 0) {
        await conn.rollback();
        throw Object.assign(new Error('Invalid poll option.'), { status: 400 });
      }

      // Lock user's existing vote (if any) to update in place instead of inserting a duplicate
      const [existingVotes] = await conn.query(
        `SELECT id, option_id
         FROM room_poll_votes
         WHERE poll_id = ? AND user_id = ?
         LIMIT 1
         FOR UPDATE`,
        [parsedPollId, parsedUserId]
      );

      if (existingVotes[0]) {
        previousOptionId = Number(existingVotes[0].option_id);
        if (previousOptionId === parsedOptionId) {
          voteAction = 'unchanged';
        } else {
          await conn.query(
            `UPDATE room_poll_votes SET option_id = ?, created_at = NOW() WHERE id = ?`,
            [parsedOptionId, existingVotes[0].id]
          );
          voteAction = 'changed';
        }
      } else {
        await conn.query(
          `INSERT INTO room_poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)`,
          [parsedPollId, parsedOptionId, parsedUserId]
        );
        voteAction = 'voted';
      }

      await conn.commit();
    }
  } catch (err) {
    await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY') {
      // Concurrent first-vote race: retry cleanly as an update
      const [retryPoll] = await db.query(
        `SELECT status, UNIX_TIMESTAMP(ends_at) * 1000 AS ends_at_ms FROM room_polls WHERE id = ? AND room_id = ? LIMIT 1`,
        [parsedPollId, parsedRoomId]
      );
      if (!retryPoll[0] || retryPoll[0].status !== 'active' || Number(retryPoll[0].ends_at_ms) <= Date.now()) {
        throw Object.assign(new Error('This poll has already closed.'), { status: 409 });
      }
      await db.query(
        `UPDATE room_poll_votes SET option_id = ?, created_at = NOW() WHERE poll_id = ? AND user_id = ?`,
        [parsedOptionId, parsedPollId, parsedUserId]
      );
      voteAction = 'changed';
    } else {
      throw err;
    }
  } finally {
    conn.release();
  }

  if (shouldFinalizeExpired) {
    await finalizePoll(io, parsedPollId, { reason: 'timeout' });
    throw Object.assign(new Error('Voting time has ended for this poll.'), { status: 409 });
  }

  const [publicPoll, viewerPoll] = await Promise.all([
    getPollById(parsedPollId, null),
    getPollById(parsedPollId, parsedUserId),
  ]);

  if (io && voteAction !== 'unchanged') {
    io.to(`room:${parsedRoomId}`).emit('poll:updated', {
      roomId: parsedRoomId,
      poll: publicPoll,
      voteAction,
    });
    // Keep the voter's other browser tabs/devices highlighted on their latest choice
    io.to(`user:${parsedUserId}`).emit('poll:my_vote_updated', {
      roomId: parsedRoomId,
      pollId: parsedPollId,
      myVoteOptionId: parsedOptionId,
      voteAction,
    });
  }

  return {
    ...viewerPoll,
    vote_action: voteAction,
    previous_option_id: previousOptionId,
  };
};

/**
 * Authoritatively closes a poll, detects winner or tie, handles 0-vote safety,
 * triggers automatic video playback for linked winning video, or launches a
 * quick tie-breaker poll on a tie!
 */
export const finalizePoll = async (io, pollId, { reason = 'timeout', actorName = null } = {}) => {
  const parsedPollId = Number(pollId);
  clearPollTimer(parsedPollId);

  const conn = await db.getConnection();
  let pollRow = null;
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT * FROM room_polls WHERE id = ? LIMIT 1 FOR UPDATE`,
      [parsedPollId]
    );
    pollRow = rows[0];
    if (!pollRow || pollRow.status !== 'active') {
      await conn.rollback();
      return null;
    }

    const [optionRows] = await conn.query(
      `SELECT o.id, o.label, o.video_id, COUNT(pv.id) AS vote_count
       FROM room_poll_options o
       LEFT JOIN room_poll_votes pv ON pv.option_id = o.id
       WHERE o.poll_id = ?
       GROUP BY o.id, o.label, o.video_id
       ORDER BY vote_count DESC, o.sort_order ASC`,
      [parsedPollId]
    );

    const totalVotes = optionRows.reduce((sum, o) => sum + Number(o.vote_count || 0), 0);
    const topVotes = optionRows.length > 0 ? Number(optionRows[0].vote_count || 0) : 0;
    const leaders = topVotes > 0 ? optionRows.filter((o) => Number(o.vote_count || 0) === topVotes) : [];

    // Case 1: Zero votes
    // For video polls with auto-play enabled, fall back to upload sequence (Case 3).
    // For general text polls, never pick a random option.
    if (totalVotes === 0) {
      let fallbackVideo = null;
      let fallbackQueue = [];
      if (pollRow.poll_type === 'video' && pollRow.auto_play_winner) {
        const orderedVideos = await getRoomVideosByUploadSequence(pollRow.room_id, conn);
        if (orderedVideos.length > 0) {
          fallbackVideo = orderedVideos[0];
          fallbackQueue = orderedVideos.map((v) => Number(v.id));
          await conn.query(
            `UPDATE playback_states
             SET video_id = ?,
                 source_type = 'uploaded',
                 platform_id = NULL,
                 platform_name = NULL,
                 external_url = NULL,
                 external_video_id = NULL,
                 external_title = NULL,
                 embed_supported = FALSE,
                 is_playing = TRUE,
                 position_seconds = 0,
                 updated_by = ?,
                 version = version + 1
             WHERE room_id = ?`,
            [fallbackVideo.id, pollRow.created_by, pollRow.room_id]
          );
          await conn
            .query(
              `UPDATE rooms SET playlist_completed = FALSE, auto_queue_json = ? WHERE id = ?`,
              [JSON.stringify(fallbackQueue), pollRow.room_id]
            )
            .catch(() => {});
        }
      }

      await conn.query(
        `UPDATE room_polls
         SET status = 'closed',
             closed_at = NOW(),
             winning_option_id = NULL,
             winner_started_at = IF(? IS NOT NULL, NOW(), NULL)
         WHERE id = ?`,
        [fallbackVideo ? fallbackVideo.id : null, parsedPollId]
      );
      await conn.commit();

      const closedPoll = await getPollById(parsedPollId, null);
      const sysMsg = await addSystemMessage(
        pollRow.room_id,
        fallbackVideo
          ? `Poll "${pollRow.question}" ended with no votes. Playing uploaded videos in upload sequence starting with "${fallbackVideo.title}".`
          : `Poll "${pollRow.question}" ended with no votes. No video was auto-selected.`
      );
      if (io) {
        io.to(`room:${pollRow.room_id}`).emit('poll:closed', {
          roomId: Number(pollRow.room_id),
          poll: closedPoll,
          noVotes: true,
          fallbackToUploadSequence: Boolean(fallbackVideo),
          autoStartedVideo: fallbackVideo,
          autoQueue: fallbackQueue,
          reason,
        });
        io.to(`room:${pollRow.room_id}`).emit('chat:message', sysMsg);

        if (fallbackVideo) {
          const [playbackState, readiness] = await Promise.all([
            getPlaybackState(pollRow.room_id),
            getPlaybackReadiness(pollRow.room_id, fallbackVideo.id),
          ]);
          io.to(`room:${pollRow.room_id}`).emit('playback:sync', {
            ...playbackState,
            action: 'auto_sequence_start',
            actorName: 'Upload Sequence',
          });
          io.to(`room:${pollRow.room_id}`).emit('readiness:updated', {
            roomId: Number(pollRow.room_id),
            videoId: fallbackVideo.id,
            readiness,
          });
          io.to(`room:${pollRow.room_id}`).emit('room:playlist_state', {
            roomId: Number(pollRow.room_id),
            playlistCompleted: false,
            autoQueue: fallbackQueue,
          });
        }
      }
      return {
        status: 'closed',
        noVotes: true,
        autoStartedVideo: fallbackVideo,
        autoQueue: fallbackQueue,
        poll: closedPoll,
      };
    }

    // Case 2: Tie between 2+ options
    // If tied options link to uploaded videos and auto_play_winner is enabled,
    // immediately resolve the tie by upload sequence (earliest uploaded plays first).
    if (leaders.length > 1) {
      const tiedVideoIds = [
        ...new Set(leaders.map((l) => (l.video_id ? Number(l.video_id) : null)).filter(Boolean)),
      ];

      let tieOrderedVideos = [];
      if (tiedVideoIds.length >= 2 && pollRow.auto_play_winner) {
        const ph = tiedVideoIds.map(() => '?').join(',');
        const [vRows] = await conn.query(
          `SELECT id, title, duration_seconds, thumbnail_url, uploaded_at
           FROM videos
           WHERE room_id = ? AND status = 'available' AND id IN (${ph})
           ORDER BY uploaded_at ASC, id ASC`,
          [pollRow.room_id, ...tiedVideoIds]
        );
        tieOrderedVideos = vRows;
      }

      if (tieOrderedVideos.length >= 2) {
        const firstVideo = tieOrderedVideos[0];
        const tieQueue = tieOrderedVideos.map((v) => Number(v.id));
        const firstOpt =
          leaders.find((l) => Number(l.video_id) === Number(firstVideo.id)) || leaders[0];

        await conn.query(
          `UPDATE playback_states
           SET video_id = ?,
               source_type = 'uploaded',
               platform_id = NULL,
               platform_name = NULL,
               external_url = NULL,
               external_video_id = NULL,
               external_title = NULL,
               embed_supported = FALSE,
               is_playing = TRUE,
               position_seconds = 0,
               updated_by = ?,
               version = version + 1
           WHERE room_id = ?`,
          [firstVideo.id, pollRow.created_by, pollRow.room_id]
        );
        await conn
          .query(
            `UPDATE rooms SET playlist_completed = FALSE, auto_queue_json = ? WHERE id = ?`,
            [JSON.stringify(tieQueue), pollRow.room_id]
          )
          .catch(() => {});

        await conn.query(
          `UPDATE room_polls
           SET status = 'tied',
               closed_at = NOW(),
               winning_option_id = ?,
               winner_started_at = NOW()
           WHERE id = ?`,
          [firstOpt.id, parsedPollId]
        );
        await conn.commit();

        const tiedPoll = await getPollById(parsedPollId, null);
        const orderNames = tieOrderedVideos.map((v) => `"${v.title}"`).join(' → ');
        const sysMsg = await addSystemMessage(
          pollRow.room_id,
          `Poll "${pollRow.question}" ended in a tie (${topVotes} votes each). Playing tied videos in upload sequence: ${orderNames}.`
        );

        if (io) {
          io.to(`room:${pollRow.room_id}`).emit('poll:closed', {
            roomId: Number(pollRow.room_id),
            poll: tiedPoll,
            isTie: true,
            resolvedByUploadOrder: true,
            tieQueue: tieOrderedVideos.map((v) => ({
              id: Number(v.id),
              title: v.title,
            })),
            autoQueue: tieQueue,
            autoStartedVideo: firstVideo,
            tiedOptions: leaders.map((l) => ({
              id: Number(l.id),
              label: l.label,
              video_id: l.video_id ? Number(l.video_id) : null,
              vote_count: Number(l.vote_count),
            })),
            reason,
          });
          io.to(`room:${pollRow.room_id}`).emit('poll:winner_announcement', {
            roomId: Number(pollRow.room_id),
            pollId: parsedPollId,
            question: pollRow.question,
            winner: tiedPoll.winning_option,
            totalVotes,
            isTie: true,
            resolvedByUploadOrder: true,
            tieQueue: tieOrderedVideos.map((v) => ({
              id: Number(v.id),
              title: v.title,
            })),
            autoStartedVideo: firstVideo,
          });
          io.to(`room:${pollRow.room_id}`).emit('chat:message', sysMsg);

          const [playbackState, readiness] = await Promise.all([
            getPlaybackState(pollRow.room_id),
            getPlaybackReadiness(pollRow.room_id, firstVideo.id),
          ]);
          io.to(`room:${pollRow.room_id}`).emit('playback:sync', {
            ...playbackState,
            action: 'poll_tie_autoplay',
            actorName: 'Poll Tie (Upload Order)',
          });
          io.to(`room:${pollRow.room_id}`).emit('readiness:updated', {
            roomId: Number(pollRow.room_id),
            videoId: firstVideo.id,
            readiness,
          });
          io.to(`room:${pollRow.room_id}`).emit('room:playlist_state', {
            roomId: Number(pollRow.room_id),
            playlistCompleted: false,
            autoQueue: tieQueue,
          });
        }

        return {
          status: 'tied',
          isTie: true,
          resolvedByUploadOrder: true,
          autoQueue: tieQueue,
          autoStartedVideo: firstVideo,
          poll: tiedPoll,
        };
      }

      // Non-video (general text) poll tie -> preserve existing tie-breaker behavior
      await conn.query(
        `UPDATE room_polls SET status = 'tied', closed_at = NOW(), winning_option_id = NULL WHERE id = ?`,
        [parsedPollId]
      );
      await conn.commit();

      const tiedPoll = await getPollById(parsedPollId, null);
      const tiedNames = leaders.map((l) => l.label).join(' vs ');
      const sysMsg = await addSystemMessage(
        pollRow.room_id,
        `Poll "${pollRow.question}" ended in a tie (${tiedNames} — ${topVotes} votes each)!`
      );
      if (io) {
        io.to(`room:${pollRow.room_id}`).emit('poll:closed', {
          roomId: Number(pollRow.room_id),
          poll: tiedPoll,
          isTie: true,
          tiedOptions: leaders.map((l) => ({
            id: Number(l.id),
            label: l.label,
            video_id: l.video_id ? Number(l.video_id) : null,
            vote_count: Number(l.vote_count),
          })),
          reason,
        });
        io.to(`room:${pollRow.room_id}`).emit('chat:message', sysMsg);
      }

      let tiebreakerPoll = null;
      if (pollRow.poll_type !== 'tiebreaker') {
        try {
          tiebreakerPoll = await createRoomPoll(io, {
            roomId: pollRow.room_id,
            userId: pollRow.created_by,
            userName: 'CINOVA Auto Tie-Breaker',
            question: `Tie-Breaker: ${pollRow.question}`,
            options: leaders.map((l) => ({ label: l.label, videoId: l.video_id || null })),
            durationSeconds: 30,
            pollType: 'tiebreaker',
            autoPlayWinner: Boolean(pollRow.auto_play_winner),
            parentPollId: parsedPollId,
          });
        } catch (tbErr) {
          console.warn('[Polls] Could not create auto tie-breaker:', tbErr.message);
        }
      }

      return { status: 'tied', isTie: true, poll: tiedPoll, tiebreakerPoll };
    }

    // Case 3: Clear single winner!
    const winner = leaders[0];
    let startedVideo = null;
    let startedYouTube = null;
    let winnerQueue = [];
    if (winner.video_id && pollRow.auto_play_winner) {
      const [vRows] = await conn.query(
        `SELECT id, title, duration_seconds, thumbnail_url FROM videos WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
        [winner.video_id, pollRow.room_id]
      );
      if (vRows[0]) {
        startedVideo = vRows[0];
        const allOrdered = await getRoomVideosByUploadSequence(pollRow.room_id, conn);
        winnerQueue = [
          Number(startedVideo.id),
          ...allOrdered
            .map((v) => Number(v.id))
            .filter((vid) => vid !== Number(startedVideo.id)),
        ];

        await conn.query(
          `UPDATE playback_states
           SET video_id = ?,
               source_type = 'uploaded',
               platform_id = NULL,
               platform_name = NULL,
               external_url = NULL,
               external_video_id = NULL,
               external_title = NULL,
               embed_supported = FALSE,
               is_playing = TRUE,
               position_seconds = 0,
               updated_by = ?,
               updated_at = CURRENT_TIMESTAMP,
               version = version + 1
           WHERE room_id = ?`,
          [startedVideo.id, pollRow.created_by, pollRow.room_id]
        );
        await conn
          .query(
            `UPDATE rooms SET playlist_completed = FALSE, auto_queue_json = ? WHERE id = ?`,
            [JSON.stringify(winnerQueue), pollRow.room_id]
          )
          .catch(() => {});
      }
    } else if (pollRow.auto_play_winner) {
      // Check if the winning option links to a YouTube video
      const [ytOptRows] = await conn.query(
        `SELECT external_video_id, external_url, external_title, label
         FROM room_poll_options WHERE id = ? LIMIT 1`,
        [winner.id]
      );
      const ytOpt = ytOptRows[0];
      if (ytOpt?.external_video_id) {
        const ytTitle = ytOpt.external_title || ytOpt.label || `YouTube Video (${ytOpt.external_video_id})`;
        const ytUrl = ytOpt.external_url || `https://www.youtube.com/watch?v=${ytOpt.external_video_id}`;
        startedYouTube = {
          external_video_id: ytOpt.external_video_id,
          external_url: ytUrl,
          title: ytTitle,
          source_type: 'youtube',
        };
        await conn.query(
          `UPDATE playback_states
           SET video_id = NULL,
               source_type = 'external',
               platform_id = 'youtube',
               platform_name = 'YouTube',
               external_url = ?,
               external_video_id = ?,
               external_title = ?,
               embed_supported = TRUE,
               is_playing = TRUE,
               position_seconds = 0,
               updated_by = ?,
               updated_at = CURRENT_TIMESTAMP,
               version = version + 1
           WHERE room_id = ?`,
          [ytUrl, ytOpt.external_video_id, ytTitle, pollRow.created_by, pollRow.room_id]
        );
      }
    }

    await conn.query(
      `UPDATE room_polls
       SET status = 'closed',
           closed_at = NOW(),
           winning_option_id = ?,
           winner_started_at = IF(? IS NOT NULL, NOW(), NULL)
       WHERE id = ?`,
      [winner.id, startedVideo ? startedVideo.id : startedYouTube ? 1 : null, parsedPollId]
    );
    await conn.commit();

    const closedPoll = await getPollById(parsedPollId, null);
    const sysMsg = await addSystemMessage(
      pollRow.room_id,
      startedVideo
        ? `Poll winner: "${winner.label}" (${topVotes} votes)! Automatically starting "${startedVideo.title}" for everyone.`
        : startedYouTube
          ? `Poll winner: "${winner.label}" (${topVotes} votes)! Automatically starting YouTube video "${startedYouTube.title}" for everyone.`
          : `Poll winner: "${winner.label}" (${topVotes} votes)${actorName ? ` — closed by ${actorName}` : ''}!`
    );

    if (io) {
      io.to(`room:${pollRow.room_id}`).emit('poll:closed', {
        roomId: Number(pollRow.room_id),
        poll: closedPoll,
        winner: closedPoll.winning_option,
        autoStartedVideo: startedVideo || startedYouTube,
        autoQueue: winnerQueue,
        reason,
      });
      io.to(`room:${pollRow.room_id}`).emit('poll:winner_announcement', {
        roomId: Number(pollRow.room_id),
        pollId: parsedPollId,
        question: pollRow.question,
        winner: closedPoll.winning_option,
        totalVotes,
        autoStartedVideo: startedVideo || startedYouTube,
      });
      io.to(`room:${pollRow.room_id}`).emit('chat:message', sysMsg);

      if (startedVideo) {
        const [playbackState, readiness] = await Promise.all([
          getPlaybackState(pollRow.room_id),
          getPlaybackReadiness(pollRow.room_id, startedVideo.id),
        ]);
        io.to(`room:${pollRow.room_id}`).emit('playback:sync', {
          ...playbackState,
          computed_position_seconds: 0,
          action: 'poll_winner_autoplay',
          actorName: 'Poll Winner',
        });
        io.to(`room:${pollRow.room_id}`).emit('readiness:updated', {
          roomId: Number(pollRow.room_id),
          videoId: startedVideo.id,
          readiness,
        });
        io.to(`room:${pollRow.room_id}`).emit('room:playlist_state', {
          roomId: Number(pollRow.room_id),
          playlistCompleted: false,
          autoQueue: winnerQueue,
        });
      } else if (startedYouTube) {
        const playbackState = await getPlaybackState(pollRow.room_id);
        io.to(`room:${pollRow.room_id}`).emit('playback:sync', {
          ...playbackState,
          computed_position_seconds: 0,
          action: 'poll_winner_autoplay',
          actorName: 'Poll Winner',
        });
      }
    }

    return {
      status: 'closed',
      winner: closedPoll.winning_option,
      autoStartedVideo: startedVideo || startedYouTube,
      autoQueue: winnerQueue,
      poll: closedPoll,
    };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
};

export const updateRoomPollOptions = async (
  io,
  { roomId, pollId, question = null, options = [], autoPlayWinner = null }
) => {
  const parsedRoomId = Number(roomId);
  const parsedPollId = Number(pollId);

  const [pollRows] = await db.query(
    `SELECT * FROM room_polls WHERE id = ? AND room_id = ? LIMIT 1`,
    [parsedPollId, parsedRoomId]
  );
  const poll = pollRows[0];
  if (!poll) {
    throw Object.assign(new Error('Poll not found.'), { status: 404 });
  }
  if (poll.status !== 'active') {
    throw Object.assign(new Error('Only active polls can be edited.'), { status: 409 });
  }

  const room = await getRoomById(parsedRoomId);
  const isPublicRoom = room?.visibility === 'public';

  if (!Array.isArray(options) || options.length < 2) {
    throw Object.assign(new Error('Provide at least 2 poll options.'), { status: 400 });
  }

  const cleanOptions = [];
  for (let i = 0; i < Math.min(10, options.length); i += 1) {
    const raw = options[i];
    const label = String(typeof raw === 'string' ? raw : raw?.label || '').trim().slice(0, 180);
    if (!label) continue;
    const optionId = typeof raw === 'object' && raw?.id ? Number(raw.id) : null;
    let videoId = typeof raw === 'object' && raw?.videoId ? Number(raw.videoId) : null;
    let sourceType = null;
    let externalVideoId = null;
    let externalUrl = null;
    let externalTitle = null;

    if (typeof raw === 'object' && raw?.externalVideoId) {
      externalVideoId = String(raw.externalVideoId).trim().slice(0, 120) || null;
      externalUrl = String(raw.externalUrl || '').trim().slice(0, 1000) || (externalVideoId ? `https://www.youtube.com/watch?v=${externalVideoId}` : null);
      externalTitle = String(raw.externalTitle || label).trim().slice(0, 255) || label;
      if (externalVideoId) {
        sourceType = 'youtube';
        videoId = null;
      }
    } else if (videoId && !isPublicRoom) {
      const [vCheck] = await db.query(
        `SELECT id FROM videos WHERE id = ? AND room_id = ? AND status = 'available' LIMIT 1`,
        [videoId, parsedRoomId]
      );
      if (vCheck.length === 0) {
        videoId = null;
      } else {
        sourceType = 'uploaded';
      }
    } else {
      videoId = null;
    }

    cleanOptions.push({ id: optionId, label, videoId, sourceType, externalVideoId, externalUrl, externalTitle, sortOrder: i });
  }

  if (cleanOptions.length < 2) {
    throw Object.assign(new Error('At least 2 non-empty poll options are required.'), { status: 400 });
  }

  const [existingRows] = await db.query(
    `SELECT id FROM room_poll_options WHERE poll_id = ?`,
    [parsedPollId]
  );
  const existingIds = new Set(existingRows.map((r) => Number(r.id)));
  const keptIds = new Set();

  for (const opt of cleanOptions) {
    if (opt.id && existingIds.has(opt.id)) {
      keptIds.add(opt.id);
      await db.query(
        `UPDATE room_poll_options
         SET label = ?, video_id = ?, source_type = ?, external_video_id = ?,
             external_url = ?, external_title = ?, sort_order = ?
         WHERE id = ? AND poll_id = ?`,
        [
          opt.label,
          opt.videoId,
          opt.sourceType,
          opt.externalVideoId,
          opt.externalUrl,
          opt.externalTitle,
          opt.sortOrder,
          opt.id,
          parsedPollId,
        ]
      );
    } else {
      await db.query(
        `INSERT INTO room_poll_options (
           poll_id, label, video_id, source_type, external_video_id, external_url, external_title, sort_order
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsedPollId,
          opt.label,
          opt.videoId,
          opt.sourceType,
          opt.externalVideoId,
          opt.externalUrl,
          opt.externalTitle,
          opt.sortOrder,
        ]
      );
    }
  }

  for (const oldId of existingIds) {
    if (!keptIds.has(oldId)) {
      await db.query(`DELETE FROM room_poll_options WHERE id = ? AND poll_id = ?`, [
        oldId,
        parsedPollId,
      ]);
    }
  }

  const nextQuestion =
    question !== null && String(question).trim()
      ? String(question).trim().slice(0, 300)
      : poll.question;
  const hasVideoLink = cleanOptions.some((o) => Boolean(o.videoId) || Boolean(o.externalVideoId));
  const nextType = poll.poll_type === 'tiebreaker' ? 'tiebreaker' : hasVideoLink ? 'video' : 'general';
  const nextAutoPlay = autoPlayWinner !== null ? Boolean(autoPlayWinner) : Boolean(poll.auto_play_winner);

  await db.query(
    `UPDATE room_polls SET question = ?, poll_type = ?, auto_play_winner = ? WHERE id = ?`,
    [nextQuestion, nextType, nextAutoPlay, parsedPollId]
  );

  const updatedPoll = await getPollById(parsedPollId, null);
  if (io) {
    io.to(`room:${parsedRoomId}`).emit('poll:updated', {
      roomId: parsedRoomId,
      poll: updatedPoll,
      edited: true,
    });
  }
  return updatedPoll;
};

export const startPollSweep = (io) => {
  if (sweepInterval) clearInterval(sweepInterval);
  sweepInterval = setInterval(async () => {
    try {
      const [expired] = await db.query(
        `SELECT id FROM room_polls WHERE status = 'active' AND ends_at <= NOW() LIMIT 20`
      );
      for (const row of expired) {
        await finalizePoll(io, row.id, { reason: 'timeout' }).catch(() => {});
      }
    } catch {
      // Ignore transient DB errors
    }
  }, 3000);
  sweepInterval.unref?.();
  return sweepInterval;
};
