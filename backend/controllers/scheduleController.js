import db from '../config/db.js';
import { generateInviteToken, generateRoomCode } from '../utils/helpers.js';
import { parseAndValidatePlatformUrl } from '../utils/platformValidator.js';
import { createNotificationsForUsers } from '../services/notificationService.js';
import { addSystemMessage } from '../services/roomService.js';
import { getAcceptedBuddyIds } from '../services/buddyService.js';
import {
  formatPartyDateForZone,
  formatPartyTimeForZone,
  MAX_PARTY_CAPACITY,
  runScheduledPartySweep,
  WAITING_ROOM_WINDOW_MINUTES,
} from '../services/scheduleService.js';

const createRoomForParty = async (
  conn,
  {
    creatorId,
    creatorName,
    title,
    description,
    category,
    visibility,
    maxParticipants = MAX_PARTY_CAPACITY,
    videoSource = null,
    videoTitle = null,
  }
) => {
  let roomCode = generateRoomCode(8);
  let inviteToken = generateInviteToken();
  for (let i = 0; i < 6; i += 1) {
    const [exists] = await conn.query(
      `SELECT id FROM rooms WHERE room_code = ? OR invite_token = ? LIMIT 1`,
      [roomCode, inviteToken]
    );
    if (exists.length === 0) break;
    roomCode = generateRoomCode(8);
    inviteToken = generateInviteToken();
  }

  const [res] = await conn.query(
    `INSERT INTO rooms (
       room_code, invite_token, title, category, description, creator_id,
       max_members, status, visibility, auto_play_next
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, TRUE)`,
    [
      roomCode,
      inviteToken,
      title,
      category || 'Movies',
      description || null,
      creatorId,
      maxParticipants,
      visibility,
    ]
  );
  const roomId = res.insertId;

  await conn.query(
    `INSERT INTO room_members (room_id, user_id, role, status) VALUES (?, ?, 'host', 'active')`,
    [roomId, creatorId]
  );

  // Attach initial video source if validated, ALWAYS paused (is_playing = FALSE)
  // so the host retains full control over starting synchronized playback.
  if (videoSource?.platform) {
    await conn.query(
      `INSERT INTO playback_states (
         room_id, video_id, source_type, platform_id, platform_name,
         external_url, external_video_id, external_title, embed_supported,
         is_playing, position_seconds, updated_by, version
       ) VALUES (?, NULL, 'external', ?, ?, ?, ?, ?, ?, FALSE, 0, ?, 1)`,
      [
        roomId,
        videoSource.platform.id,
        videoSource.platform.name,
        videoSource.normalizedUrl,
        videoSource.externalVideoId || null,
        videoTitle || null,
        Boolean(videoSource.platform.embedSupported),
        creatorId,
      ]
    );
  } else {
    await conn.query(
      `INSERT INTO playback_states (room_id, video_id, is_playing, position_seconds, updated_by, version)
       VALUES (?, NULL, FALSE, 0, ?, 1)`,
      [roomId, creatorId]
    );
  }

  await addSystemMessage(
    roomId,
    `${creatorName} scheduled this watch party${videoTitle ? ` for "${videoTitle}"` : ''}.`,
    conn
  );

  return { roomId, roomCode, inviteToken };
};

const emitScheduleUpdate = (io, userIds, payload) => {
  if (!io) return;
  const unique = new Set((userIds || []).map((id) => Number(id)).filter((id) => id > 0));
  for (const uid of unique) {
    io.to(`user:${uid}`).emit('schedule:updated', payload);
  }
};

const getPartyAllRelatedUserIds = async (party) => {
  const [invites] = await db.query(
    `SELECT user_id FROM scheduled_party_invites WHERE party_id = ?`,
    [party.id]
  );
  return Array.from(
    new Set([Number(party.creator_id), ...invites.map((i) => Number(i.user_id))])
  );
};

const getPartyAcceptedUserIds = async (party) => {
  const [invites] = await db.query(
    `SELECT user_id FROM scheduled_party_invites WHERE party_id = ? AND rsvp_status = 'accepted'`,
    [party.id]
  );
  return Array.from(
    new Set([Number(party.creator_id), ...invites.map((i) => Number(i.user_id))])
  );
};

const sanitizeTimezone = (tz) => {
  const candidate = String(tz || 'UTC').trim().slice(0, 80);
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
};

const hydrateParties = async (rows, userId) => {
  const partyIds = rows.map((r) => r.id);
  const invitesByParty = new Map();
  if (partyIds.length > 0) {
    const ph = partyIds.map(() => '?').join(',');
    const [invRows] = await db.query(
      `SELECT spi.party_id, spi.user_id, spi.rsvp_status, spi.responded_at,
              u.name, u.avatar, u.username
       FROM scheduled_party_invites spi
       JOIN users u ON u.id = spi.user_id
       WHERE spi.party_id IN (${ph})
       ORDER BY FIELD(spi.rsvp_status, 'accepted', 'invited', 'declined'), u.name ASC`,
      partyIds
    );
    for (const inv of invRows) {
      if (!invitesByParty.has(inv.party_id)) invitesByParty.set(inv.party_id, []);
      invitesByParty.get(inv.party_id).push({
        user_id: Number(inv.user_id),
        name: inv.name,
        username: inv.username || null,
        avatar: inv.avatar || null,
        rsvp_status: inv.rsvp_status,
        responded_at: inv.responded_at || null,
      });
    }
  }

  return rows.map((r) => {
    const invites = invitesByParty.get(r.id) || [];
    const acceptedCount = invites.filter((i) => i.rsvp_status === 'accepted').length;
    const declinedCount = invites.filter((i) => i.rsvp_status === 'declined').length;
    const pendingCount = invites.filter((i) => i.rsvp_status === 'invited').length;
    const schedMs = Number(r.scheduled_at_ms);
    const waitingRoomOpensAtMs = schedMs - WAITING_ROOM_WINDOW_MINUTES * 60 * 1000;

    return {
      ...r,
      id: Number(r.id),
      creator_id: Number(r.creator_id),
      room_id: r.room_id ? Number(r.room_id) : null,
      max_participants: Number(r.max_participants || MAX_PARTY_CAPACITY),
      scheduled_at_ms: schedMs,
      waiting_room_opens_at_ms: waitingRoomOpensAtMs,
      remind_24h: Boolean(r.remind_24h),
      remind_15m: Boolean(r.remind_15m),
      remind_at_start: Boolean(r.remind_at_start),
      embed_supported: Boolean(r.embed_supported),
      invite_count: invites.length,
      accepted_count: acceptedCount,
      declined_count: declinedCount,
      pending_count: pendingCount,
      confirmed_participants: acceptedCount + 1, // Host + accepted friends
      invites,
      is_creator: Number(r.creator_id) === userId,
    };
  });
};

export const listScheduledParties = async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const scope = String(req.query.scope || 'upcoming').toLowerCase();

    const statusFilter =
      scope === 'all'
        ? `sp.status IN ('scheduled', 'invitations_sent', 'waiting_room', 'live', 'completed', 'cancelled', 'expired')`
        : scope === 'past'
          ? `sp.status IN ('completed', 'cancelled', 'expired')`
          : `sp.status IN ('scheduled', 'invitations_sent', 'waiting_room', 'live')`;

    const orderDir = scope === 'past' ? 'DESC' : 'ASC';

    const [rows] = await db.query(
      `SELECT
         sp.*,
         UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms,
         u.name AS creator_name,
         u.username AS creator_username,
         u.avatar AS creator_avatar,
         r.room_code,
         r.status AS room_status,
         (
           SELECT spi.rsvp_status
           FROM scheduled_party_invites spi
           WHERE spi.party_id = sp.id AND spi.user_id = ?
           LIMIT 1
         ) AS my_rsvp_status
       FROM scheduled_parties sp
       JOIN users u ON u.id = sp.creator_id
       LEFT JOIN rooms r ON r.id = sp.room_id
       WHERE ${statusFilter}
         AND (
           sp.creator_id = ?
           OR sp.visibility = 'public'
           OR EXISTS (
             SELECT 1 FROM scheduled_party_invites s
             WHERE s.party_id = sp.id AND s.user_id = ?
           )
         )
       ORDER BY sp.scheduled_at ${orderDir}
       LIMIT 60`,
      [userId, userId, userId]
    );

    const parties = await hydrateParties(rows, userId);

    return res.json({
      success: true,
      parties,
      maxCapacity: MAX_PARTY_CAPACITY,
      waitingRoomMinutes: WAITING_ROOM_WINDOW_MINUTES,
      serverTimeMs: Date.now(),
    });
  } catch (error) {
    console.error('[Schedule] List error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load scheduled watch parties.' });
  }
};

export const getScheduledPartyById = async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const partyId = Number(req.params.partyId);
    const [rows] = await db.query(
      `SELECT
         sp.*,
         UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms,
         u.name AS creator_name,
         u.username AS creator_username,
         u.avatar AS creator_avatar,
         r.room_code,
         r.status AS room_status,
         (
           SELECT spi.rsvp_status
           FROM scheduled_party_invites spi
           WHERE spi.party_id = sp.id AND spi.user_id = ?
           LIMIT 1
         ) AS my_rsvp_status
       FROM scheduled_parties sp
       JOIN users u ON u.id = sp.creator_id
       LEFT JOIN rooms r ON r.id = sp.room_id
       WHERE sp.id = ?
       LIMIT 1`,
      [userId, partyId]
    );

    const raw = rows[0];
    if (!raw) {
      return res.status(404).json({ success: false, message: 'Scheduled watch party not found.' });
    }

    const isAllowed =
      Number(raw.creator_id) === userId ||
      raw.visibility === 'public' ||
      Boolean(raw.my_rsvp_status);
    if (!isAllowed) {
      return res.status(403).json({ success: false, message: 'You do not have access to this watch party.' });
    }

    const [party] = await hydrateParties([raw], userId);
    return res.json({ success: true, party, serverTimeMs: Date.now() });
  } catch (error) {
    console.error('[Schedule] Detail error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load party details.' });
  }
};

export const createScheduledParty = async (req, res) => {
  const conn = await db.getConnection();
  try {
    const {
      title,
      videoTitle = '',
      videoUrl = '',
      description = '',
      category = 'Movies',
      visibility = 'private',
      scheduledAt,
      timezone = 'UTC',
      remind24h = true,
      remind15m = true,
      remindAtStart = true,
      reminderMinutes = 15,
      invitedUserIds = [],
    } = req.body || {};

    const cleanTitle = String(title || '').trim().slice(0, 150);
    if (!cleanTitle) {
      return res.status(400).json({ success: false, message: 'Watch party title is required.' });
    }

    const cleanVideoTitle = String(videoTitle || '').trim().slice(0, 255);
    if (!cleanVideoTitle) {
      return res.status(400).json({ success: false, message: 'Video title is required.' });
    }

    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() + 30 * 1000) {
      return res.status(400).json({
        success: false,
        message: 'Please select a future date and time.',
      });
    }
    const scheduledEpochSec = Math.floor(parsedDate.getTime() / 1000);
    const cleanTz = sanitizeTimezone(timezone);

    // Optional video URL compatibility validation using existing Cinova validator
    let validatedVideoSource = null;
    const rawVideoUrl = String(videoUrl || '').trim();
    if (rawVideoUrl) {
      const check = parseAndValidatePlatformUrl(rawVideoUrl);
      if (!check.valid) {
        return res.status(400).json({ success: false, message: check.error });
      }
      validatedVideoSource = check;
    }

    const normVis = String(visibility).toLowerCase() === 'public' ? 'public' : 'private';
    if (normVis === 'public' && validatedVideoSource && !validatedVideoSource.platform.embedSupported) {
      return res.status(400).json({
        success: false,
        message: 'Public scheduled watch parties only support synchronized YouTube links.',
      });
    }

    // Validate invited users: must be unique, not host, max capacity 5 incl host (<= 4 invites), and accepted friends
    const requestedIds = Array.isArray(invitedUserIds)
      ? Array.from(
          new Set(
            invitedUserIds
              .map((id) => Number(id))
              .filter((id) => Number.isInteger(id) && id > 0 && id !== Number(req.user.id))
          )
        )
      : [];

    if (requestedIds.length > MAX_PARTY_CAPACITY - 1) {
      return res.status(400).json({
        success: false,
        message: `Maximum room capacity is ${MAX_PARTY_CAPACITY} participants (including the host). You can invite up to ${MAX_PARTY_CAPACITY - 1} friends.`,
      });
    }

    let validInviteIds = [];
    if (requestedIds.length > 0) {
      const acceptedBuddyIds = new Set(await getAcceptedBuddyIds(req.user.id));
      const ineligible = requestedIds.filter((id) => !acceptedBuddyIds.has(id));
      if (ineligible.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'You can only invite accepted friends to a scheduled watch party.',
        });
      }
      const ph = requestedIds.map(() => '?').join(',');
      const [activeUsers] = await db.query(
        `SELECT id FROM users WHERE id IN (${ph}) AND is_active = TRUE`,
        requestedIds
      );
      validInviteIds = activeUsers.map((u) => Number(u.id));
    }

    // Duplicate scheduling prevention: same host, same title, within +/- 60s
    const [dupes] = await db.query(
      `SELECT id FROM scheduled_parties
       WHERE creator_id = ?
         AND LOWER(TRIM(title)) = LOWER(?)
         AND status IN ('scheduled', 'invitations_sent', 'waiting_room', 'live')
         AND ABS(UNIX_TIMESTAMP(scheduled_at) - ?) <= 60
       LIMIT 1`,
      [req.user.id, cleanTitle, scheduledEpochSec]
    );
    if (dupes.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'A watch party with the same title is already scheduled for that time.',
      });
    }

    const cleanDesc = String(description || '').trim().slice(0, 500) || null;
    const cleanCat = String(category || 'Movies').trim().slice(0, 50) || 'Movies';
    const remMins = Math.max(1, Math.min(1440, Number(reminderMinutes) || 15));
    const initialStatus = validInviteIds.length > 0 ? 'invitations_sent' : 'scheduled';

    await conn.beginTransaction();

    const { roomId, roomCode, inviteToken } = await createRoomForParty(conn, {
      creatorId: req.user.id,
      creatorName: req.user.name,
      title: cleanTitle,
      description: cleanDesc,
      category: cleanCat,
      visibility: normVis,
      maxParticipants: MAX_PARTY_CAPACITY,
      videoSource: validatedVideoSource,
      videoTitle: cleanVideoTitle,
    });

    const [insertRes] = await conn.query(
      `INSERT INTO scheduled_parties (
         creator_id, room_id, title, video_title, video_url,
         platform_id, platform_name, external_video_id, embed_supported,
         description, category, visibility, max_participants,
         scheduled_at, timezone, reminder_minutes,
         remind_24h, remind_15m, remind_at_start, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        roomId,
        cleanTitle,
        cleanVideoTitle,
        validatedVideoSource ? validatedVideoSource.normalizedUrl : null,
        validatedVideoSource ? validatedVideoSource.platform.id : null,
        validatedVideoSource ? validatedVideoSource.platform.name : null,
        validatedVideoSource ? validatedVideoSource.externalVideoId || null : null,
        validatedVideoSource ? Boolean(validatedVideoSource.platform.embedSupported) : false,
        cleanDesc,
        cleanCat,
        normVis,
        MAX_PARTY_CAPACITY,
        scheduledEpochSec,
        cleanTz,
        remMins,
        Boolean(remind24h),
        Boolean(remind15m),
        Boolean(remindAtStart),
        initialStatus,
      ]
    );
    const partyId = insertRes.insertId;

    for (const uid of validInviteIds) {
      await conn.query(
        `INSERT IGNORE INTO scheduled_party_invites (party_id, user_id, rsvp_status)
         VALUES (?, ?, 'invited')`,
        [partyId, uid]
      );
      await conn.query(
        `INSERT IGNORE INTO room_members (room_id, user_id, role, status)
         VALUES (?, ?, 'member', 'active')`,
        [roomId, uid]
      );
    }

    await conn.commit();

    const io = req.app.get('io');
    const dateStr = formatPartyDateForZone(parsedDate.getTime(), cleanTz);
    const timeStr = formatPartyTimeForZone(parsedDate.getTime(), cleanTz);

    if (validInviteIds.length > 0) {
      await createNotificationsForUsers(
        validInviteIds,
        {
          type: 'scheduled_party_invite',
          title: 'Watch Party Invitation',
          message: `${req.user.name} invited you to "${cleanTitle}" on ${dateStr} at ${timeStr}. Open to view details and RSVP.`,
          link: '/dashboard#scheduled-parties',
          roomId,
          actorId: req.user.id,
          entityId: partyId,
          dedupeAll: true,
          metadata: {
            partyId,
            roomId,
            roomCode,
            inviteToken,
            partyTitle: cleanTitle,
            videoTitle: cleanVideoTitle,
            hostName: req.user.name,
            scheduledDate: dateStr,
            scheduledTime: timeStr,
            scheduledAtMs: parsedDate.getTime(),
            timezone: cleanTz,
          },
        },
        { io }
      );
    }

    // Check immediately in case the party starts within 15 minutes
    runScheduledPartySweep(io).catch(() => {});

    emitScheduleUpdate(io, [req.user.id, ...validInviteIds], { partyId, status: initialStatus });

    return res.status(201).json({
      success: true,
      message:
        validInviteIds.length > 0
          ? `Watch party scheduled and ${validInviteIds.length} invitation${validInviteIds.length === 1 ? '' : 's'} sent!`
          : 'Watch party scheduled successfully!',
      party: {
        id: partyId,
        room_id: roomId,
        room_code: roomCode,
        title: cleanTitle,
        video_title: cleanVideoTitle,
        video_url: validatedVideoSource ? validatedVideoSource.normalizedUrl : null,
        platform_name: validatedVideoSource ? validatedVideoSource.platform.name : null,
        description: cleanDesc,
        category: cleanCat,
        visibility: normVis,
        max_participants: MAX_PARTY_CAPACITY,
        scheduled_at: parsedDate.toISOString(),
        scheduled_at_ms: parsedDate.getTime(),
        timezone: cleanTz,
        remind_24h: Boolean(remind24h),
        remind_15m: Boolean(remind15m),
        remind_at_start: Boolean(remindAtStart),
        status: initialStatus,
      },
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[Schedule] Create error:', error);
    return res.status(500).json({ success: false, message: 'Failed to schedule watch party.' });
  } finally {
    conn.release();
  }
};

export const rescheduleParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const {
      scheduledAt,
      timezone,
      title,
      videoTitle,
      description,
      remind24h,
      remind15m,
      remindAtStart,
    } = req.body || {};

    const [rows] = await db.query(
      `SELECT *, UNIX_TIMESTAMP(scheduled_at) * 1000 AS scheduled_at_ms
       FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = rows[0];
    if (!party) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found.' });
    }
    if (Number(party.creator_id) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Only the host can reschedule this watch party.' });
    }
    if (['completed', 'cancelled', 'expired'].includes(party.status)) {
      return res.status(400).json({ success: false, message: `Cannot reschedule a ${party.status} watch party.` });
    }

    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() + 30 * 1000) {
      return res.status(400).json({ success: false, message: 'Please select a valid future date and time.' });
    }
    const scheduledEpochSec = Math.floor(parsedDate.getTime() / 1000);
    const cleanTz = sanitizeTimezone(timezone || party.timezone);
    const cleanTitle = title !== undefined ? String(title).trim().slice(0, 150) || party.title : party.title;
    const cleanVideoTitle = videoTitle !== undefined ? String(videoTitle).trim().slice(0, 255) : party.video_title;
    const cleanDesc = description !== undefined ? String(description).trim().slice(0, 500) || null : party.description;
    const nextRemind24h = remind24h !== undefined ? Boolean(remind24h) : Boolean(party.remind_24h);
    const nextRemind15m = remind15m !== undefined ? Boolean(remind15m) : Boolean(party.remind_15m);
    const nextRemindStart = remindAtStart !== undefined ? Boolean(remindAtStart) : Boolean(party.remind_at_start);

    const [invCountRows] = await db.query(
      `SELECT COUNT(*) AS cnt FROM scheduled_party_invites WHERE party_id = ?`,
      [partyId]
    );
    const nextStatus = Number(invCountRows[0]?.cnt || 0) > 0 ? 'invitations_sent' : 'scheduled';

    await db.query(
      `UPDATE scheduled_parties
       SET title = ?,
           video_title = ?,
           description = ?,
           scheduled_at = FROM_UNIXTIME(?),
           timezone = ?,
           remind_24h = ?,
           remind_15m = ?,
           remind_at_start = ?,
           reminder_sent = FALSE,
           status = ?,
           host_joined_at = NULL
       WHERE id = ?`,
      [
        cleanTitle,
        cleanVideoTitle,
        cleanDesc,
        scheduledEpochSec,
        cleanTz,
        nextRemind24h,
        nextRemind15m,
        nextRemindStart,
        nextStatus,
        partyId,
      ]
    );

    if (party.room_id) {
      await db.query(`UPDATE rooms SET title = ? WHERE id = ?`, [cleanTitle, party.room_id]).catch(() => {});
    }

    const io = req.app.get('io');
    const [invites] = await db.query(
      `SELECT user_id FROM scheduled_party_invites WHERE party_id = ? AND rsvp_status != 'declined'`,
      [partyId]
    );
    const recipientIds = invites.map((i) => Number(i.user_id));
    const dateStr = formatPartyDateForZone(parsedDate.getTime(), cleanTz);
    const timeStr = formatPartyTimeForZone(parsedDate.getTime(), cleanTz);

    if (recipientIds.length > 0) {
      await createNotificationsForUsers(
        recipientIds,
        {
          type: 'scheduled_party_rescheduled',
          title: 'Watch Party Rescheduled',
          message: `${req.user.name} rescheduled "${cleanTitle}" to ${dateStr} at ${timeStr}.`,
          link: '/dashboard#scheduled-parties',
          roomId: party.room_id || null,
          actorId: req.user.id,
          metadata: {
            partyId,
            partyTitle: cleanTitle,
            scheduledDate: dateStr,
            scheduledTime: timeStr,
            scheduledAtMs: parsedDate.getTime(),
            timezone: cleanTz,
          },
        },
        { io }
      );
    }

    runScheduledPartySweep(io).catch(() => {});

    emitScheduleUpdate(io, [req.user.id, ...recipientIds], {
      partyId,
      status: nextStatus,
      scheduledAtMs: parsedDate.getTime(),
    });

    return res.json({
      success: true,
      message: 'Watch party rescheduled and participants notified.',
    });
  } catch (error) {
    console.error('[Schedule] Reschedule error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reschedule watch party.' });
  }
};

export const respondPartyRsvp = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const userId = Number(req.user.id);
    const decision = String(req.body?.status || '').toLowerCase();
    if (!['accepted', 'declined'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Status must be "accepted" or "declined".' });
    }

    const [partyRows] = await db.query(
      `SELECT * FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = partyRows[0];
    if (!party) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found.' });
    }
    if (['cancelled', 'completed', 'expired'].includes(party.status)) {
      return res.status(400).json({ success: false, message: `This watch party is already ${party.status}.` });
    }
    if (Number(party.creator_id) === userId) {
      return res.status(400).json({ success: false, message: 'As the host, you are automatically attending.' });
    }

    const [existingInv] = await db.query(
      `SELECT id, rsvp_status FROM scheduled_party_invites WHERE party_id = ? AND user_id = ? LIMIT 1`,
      [partyId, userId]
    );

    // Only authorized invited users may respond to private parties
    if (party.visibility !== 'public' && existingInv.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Only invited users can respond to this private watch party.',
      });
    }

    // Enforce room capacity on accept (including host)
    if (decision === 'accepted' && existingInv[0]?.rsvp_status !== 'accepted') {
      const [acceptedRows] = await db.query(
        `SELECT COUNT(*) AS cnt FROM scheduled_party_invites WHERE party_id = ? AND rsvp_status = 'accepted'`,
        [partyId]
      );
      const maxCap = Number(party.max_participants || MAX_PARTY_CAPACITY);
      if (Number(acceptedRows[0]?.cnt || 0) + 1 >= maxCap) {
        return res.status(409).json({
          success: false,
          message: `This watch party has reached its maximum capacity of ${maxCap} participants.`,
        });
      }
    }

    await db.query(
      `INSERT INTO scheduled_party_invites (party_id, user_id, rsvp_status, responded_at)
       VALUES (?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE rsvp_status = VALUES(rsvp_status), responded_at = NOW()`,
      [partyId, userId, decision]
    );

    if (party.room_id) {
      if (decision === 'accepted') {
        await db.query(
          `INSERT INTO room_members (room_id, user_id, role, status)
           VALUES (?, ?, 'member', 'active')
           ON DUPLICATE KEY UPDATE status = IF(status = 'removed', status, 'active'), left_at = NULL`,
          [party.room_id, userId]
        );
      } else {
        await db.query(
          `UPDATE room_members SET status = 'left', left_at = NOW()
           WHERE room_id = ? AND user_id = ? AND role != 'host'`,
          [party.room_id, userId]
        );
      }
    }

    // Update the original invite notification metadata so NotificationBell shows the resolved status
    await db.query(
      `SELECT id, metadata_json FROM notifications
       WHERE user_id = ? AND type = 'scheduled_party_invite' AND entity_id = ?
       ORDER BY id DESC LIMIT 1`,
      [userId, partyId]
    ).then(async ([notifRows]) => {
      if (notifRows[0]) {
        let meta = {};
        try {
          meta = JSON.parse(notifRows[0].metadata_json || '{}') || {};
        } catch {
          meta = {};
        }
        meta.resolvedRsvp = decision;
        await db.query(
          `UPDATE notifications SET metadata_json = ?, is_read = TRUE, read_at = COALESCE(read_at, NOW()) WHERE id = ?`,
          [JSON.stringify(meta), notifRows[0].id]
        );
      }
    }).catch(() => {});

    const io = req.app.get('io');
    await createNotificationsForUsers(
      [Number(party.creator_id)],
      {
        type: 'scheduled_party_rsvp',
        title: decision === 'accepted' ? 'Invitation Accepted' : 'Invitation Declined',
        message: `${req.user.name} ${decision} your invitation to "${party.title}".`,
        link: '/dashboard#scheduled-parties',
        roomId: party.room_id || null,
        actorId: userId,
        metadata: { partyId, rsvpStatus: decision },
      },
      { io }
    );

    emitScheduleUpdate(io, [userId, Number(party.creator_id)], {
      partyId,
      userId,
      rsvpStatus: decision,
    });

    return res.json({
      success: true,
      rsvp_status: decision,
      message:
        decision === 'accepted'
          ? 'Invitation accepted! You will receive reminders before the party starts.'
          : 'Invitation declined.',
    });
  } catch (error) {
    console.error('[Schedule] RSVP error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update RSVP.' });
  }
};

export const startScheduledParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const userId = Number(req.user.id);
    const [rows] = await db.query(
      `SELECT * FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = rows[0];
    if (!party) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found.' });
    }
    if (Number(party.creator_id) !== userId) {
      return res.status(403).json({ success: false, message: 'Only the host can start this watch party.' });
    }
    if (['cancelled', 'completed', 'expired'].includes(party.status)) {
      return res.status(400).json({ success: false, message: `Cannot start a ${party.status} watch party.` });
    }

    await db.query(
      `UPDATE scheduled_parties
       SET status = 'live',
           started_at = COALESCE(started_at, NOW()),
           host_joined_at = COALESCE(host_joined_at, NOW())
       WHERE id = ?`,
      [partyId]
    );

    if (party.room_id) {
      await addSystemMessage(
        party.room_id,
        `${req.user.name} started the watch party! Click play when everyone is ready.`
      );
    }

    const io = req.app.get('io');
    const recipients = (await getPartyAcceptedUserIds(party)).filter((id) => id !== userId);
    if (recipients.length > 0) {
      await createNotificationsForUsers(
        recipients,
        {
          type: 'scheduled_party_live',
          title: 'Watch Party is Live!',
          message: `${req.user.name} started "${party.title}". Join the room now!`,
          link: party.room_id ? `/room/${party.room_id}` : '/dashboard#scheduled-parties',
          roomId: party.room_id || null,
          actorId: userId,
          metadata: { partyId, roomId: party.room_id, status: 'live' },
        },
        { io }
      );
    }

    emitScheduleUpdate(io, [userId, ...recipients], { partyId, status: 'live' });

    return res.json({
      success: true,
      roomId: party.room_id ? Number(party.room_id) : null,
      status: 'live',
      message: 'Watch party is now live! Playback remains paused until you hit Play.',
    });
  } catch (error) {
    console.error('[Schedule] Start error:', error);
    return res.status(500).json({ success: false, message: 'Failed to start watch party.' });
  }
};

export const completeScheduledParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const userId = Number(req.user.id);
    const [rows] = await db.query(
      `SELECT * FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = rows[0];
    if (!party) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found.' });
    }
    if (Number(party.creator_id) !== userId) {
      return res.status(403).json({ success: false, message: 'Only the host can complete this watch party.' });
    }

    await db.query(
      `UPDATE scheduled_parties SET status = 'completed', completed_at = COALESCE(completed_at, NOW()) WHERE id = ?`,
      [partyId]
    );

    const io = req.app.get('io');
    const related = await getPartyAllRelatedUserIds(party);
    emitScheduleUpdate(io, related, { partyId, status: 'completed' });

    return res.json({ success: true, status: 'completed', message: 'Watch party marked as completed.' });
  } catch (error) {
    console.error('[Schedule] Complete error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete watch party.' });
  }
};

export const joinScheduledParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const userId = Number(req.user.id);
    const [partyRows] = await db.query(
      `SELECT *, UNIX_TIMESTAMP(scheduled_at) * 1000 AS scheduled_at_ms
       FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = partyRows[0];
    if (!party || ['cancelled', 'expired'].includes(party.status)) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found, cancelled, or expired.' });
    }

    if (!party.room_id) {
      return res.status(400).json({ success: false, message: 'Room is not ready for this watch party yet.' });
    }

    const isHost = Number(party.creator_id) === userId;
    if (!isHost && party.visibility !== 'public') {
      const [inv] = await db.query(
        `SELECT rsvp_status FROM scheduled_party_invites WHERE party_id = ? AND user_id = ? LIMIT 1`,
        [partyId, userId]
      );
      if (inv.length === 0) {
        return res.status(403).json({ success: false, message: 'You are not invited to this private watch party.' });
      }
      if (inv[0].rsvp_status === 'declined') {
        return res.status(403).json({ success: false, message: 'You declined this invitation. Accept it first to join.' });
      }
    }

    // Participants can enter waiting room starting 15 min before scheduled time (host can enter anytime to prep)
    const waitingOpensAt = Number(party.scheduled_at_ms) - WAITING_ROOM_WINDOW_MINUTES * 60 * 1000;
    if (!isHost && party.status !== 'live' && Date.now() < waitingOpensAt) {
      return res.status(403).json({
        success: false,
        code: 'WAITING_ROOM_NOT_OPEN',
        message: `The waiting room opens ${WAITING_ROOM_WINDOW_MINUTES} minutes before the scheduled start time.`,
      });
    }

    // Respect capacity on join
    const [memberCountRows] = await db.query(
      `SELECT COUNT(*) AS cnt FROM room_members WHERE room_id = ? AND status = 'active' AND user_id != ?`,
      [party.room_id, userId]
    );
    const maxCap = Number(party.max_participants || MAX_PARTY_CAPACITY);
    if (!isHost && Number(memberCountRows[0]?.cnt || 0) >= maxCap) {
      return res.status(409).json({
        success: false,
        message: `Room is full (maximum ${maxCap} participants).`,
      });
    }

    await db.query(
      `INSERT INTO room_members (room_id, user_id, role, status)
       VALUES (?, ?, ?, 'active')
       ON DUPLICATE KEY UPDATE status = IF(status = 'removed', status, 'active'), left_at = NULL`,
      [party.room_id, userId, isHost ? 'host' : 'member']
    );

    if (isHost && !party.host_joined_at) {
      await db.query(`UPDATE scheduled_parties SET host_joined_at = NOW() WHERE id = ?`, [partyId]);
    }

    return res.json({ success: true, roomId: Number(party.room_id) });
  } catch (error) {
    console.error('[Schedule] Join error:', error);
    return res.status(500).json({ success: false, message: 'Failed to join scheduled watch party.' });
  }
};

export const cancelScheduledParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const [rows] = await db.query(`SELECT * FROM scheduled_parties WHERE id = ? LIMIT 1`, [partyId]);
    const party = rows[0];
    if (!party) {
      return res.status(404).json({ success: false, message: 'Scheduled party not found.' });
    }
    if (Number(party.creator_id) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Only the host can cancel this party.' });
    }

    await db.query(
      `UPDATE scheduled_parties SET status = 'cancelled', cancelled_at = NOW() WHERE id = ?`,
      [partyId]
    );

    const io = req.app.get('io');
    const [invites] = await db.query(
      `SELECT user_id FROM scheduled_party_invites WHERE party_id = ? AND rsvp_status != 'declined'`,
      [partyId]
    );
    const recipientIds = invites.map((i) => Number(i.user_id));

    if (recipientIds.length > 0) {
      await createNotificationsForUsers(
        recipientIds,
        {
          type: 'scheduled_party_cancelled',
          title: 'Watch Party Cancelled',
          message: `${req.user.name} cancelled the watch party "${party.title}".`,
          link: '/dashboard#scheduled-parties',
          roomId: null,
          actorId: req.user.id,
          metadata: { partyId, partyTitle: party.title, status: 'cancelled' },
        },
        { io }
      );
    }

    emitScheduleUpdate(io, [req.user.id, ...recipientIds], { partyId, status: 'cancelled' });

    return res.json({ success: true, message: 'Scheduled watch party cancelled and participants notified.' });
  } catch (error) {
    console.error('[Schedule] Cancel error:', error);
    return res.status(500).json({ success: false, message: 'Failed to cancel scheduled party.' });
  }
};
