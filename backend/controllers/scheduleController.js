import db from '../config/db.js';
import { generateInviteToken, generateRoomCode } from '../utils/helpers.js';
import { createNotificationsForUsers } from '../services/notificationService.js';
import { addSystemMessage } from '../services/roomService.js';

const createRoomForParty = async (conn, { creatorId, creatorName, title, description, category, visibility }) => {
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
    `INSERT INTO rooms (room_code, invite_token, title, category, description, creator_id, max_members, status, visibility, auto_play_next)
     VALUES (?, ?, ?, ?, ?, ?, NULL, 'active', ?, TRUE)`,
    [roomCode, inviteToken, title, category || 'Movies', description || null, creatorId, visibility]
  );
  const roomId = res.insertId;

  await conn.query(
    `INSERT INTO room_members (room_id, user_id, role, status) VALUES (?, ?, 'host', 'active')`,
    [roomId, creatorId]
  );
  await conn.query(
    `INSERT INTO playback_states (room_id, video_id, is_playing, position_seconds, updated_by, version)
     VALUES (?, NULL, FALSE, 0, ?, 1)`,
    [roomId, creatorId]
  );
  await addSystemMessage(roomId, `${creatorName} scheduled this watch party room.`, conn);
  return { roomId, roomCode, inviteToken };
};

export const listScheduledParties = async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const [rows] = await db.query(
      `SELECT
         sp.*,
         UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms,
         u.name AS creator_name,
         u.avatar AS creator_avatar,
         r.room_code,
         r.status AS room_status,
         (
           SELECT spi.rsvp_status
           FROM scheduled_party_invites spi
           WHERE spi.party_id = sp.id AND spi.user_id = ?
           LIMIT 1
         ) AS my_rsvp_status,
         (
           SELECT COUNT(*)
           FROM scheduled_party_invites spi2
           WHERE spi2.party_id = sp.id
         ) AS invite_count,
         (
           SELECT COUNT(*)
           FROM scheduled_party_invites spi3
           WHERE spi3.party_id = sp.id AND spi3.rsvp_status = 'accepted'
         ) AS accepted_count
       FROM scheduled_parties sp
       JOIN users u ON u.id = sp.creator_id
       LEFT JOIN rooms r ON r.id = sp.room_id
       WHERE sp.status IN ('scheduled', 'live')
         AND sp.scheduled_at >= DATE_SUB(NOW(), INTERVAL 6 HOUR)
         AND (
           sp.creator_id = ?
           OR sp.visibility = 'public'
           OR EXISTS (
             SELECT 1 FROM scheduled_party_invites s
             WHERE s.party_id = sp.id AND s.user_id = ?
           )
         )
       ORDER BY sp.scheduled_at ASC
       LIMIT 50`,
      [userId, userId, userId]
    );

    const partyIds = rows.map((r) => r.id);
    const invitesByParty = new Map();
    if (partyIds.length > 0) {
      const ph = partyIds.map(() => '?').join(',');
      const [invRows] = await db.query(
        `SELECT spi.party_id, spi.user_id, spi.rsvp_status, u.name, u.avatar
         FROM scheduled_party_invites spi
         JOIN users u ON u.id = spi.user_id
         WHERE spi.party_id IN (${ph})`,
        partyIds
      );
      for (const inv of invRows) {
        if (!invitesByParty.has(inv.party_id)) invitesByParty.set(inv.party_id, []);
        invitesByParty.get(inv.party_id).push({
          user_id: Number(inv.user_id),
          name: inv.name,
          avatar: inv.avatar || null,
          rsvp_status: inv.rsvp_status,
        });
      }
    }

    const parties = rows.map((r) => ({
      ...r,
      id: Number(r.id),
      creator_id: Number(r.creator_id),
      room_id: r.room_id ? Number(r.room_id) : null,
      scheduled_at_ms: Number(r.scheduled_at_ms),
      invite_count: Number(r.invite_count || 0),
      accepted_count: Number(r.accepted_count || 0),
      invites: invitesByParty.get(r.id) || [],
      is_creator: Number(r.creator_id) === userId,
    }));

    return res.json({ success: true, parties, serverTimeMs: Date.now() });
  } catch (error) {
    console.error('[Schedule] List error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load scheduled watch parties.' });
  }
};

export const createScheduledParty = async (req, res) => {
  const conn = await db.getConnection();
  try {
    const {
      title,
      description = '',
      category = 'Movies',
      visibility = 'private',
      scheduledAt,
      reminderMinutes = 15,
      invitedUserIds = [],
    } = req.body || {};

    const cleanTitle = String(title || '').trim().slice(0, 150);
    if (!cleanTitle) {
      return res.status(400).json({ success: false, message: 'Party room name is required.' });
    }

    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() < Date.now() - 60000) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid future date and time.',
      });
    }

    const cleanDesc = String(description || '').trim().slice(0, 500) || null;
    const cleanCat = String(category || 'Movies').trim().slice(0, 50) || 'Movies';
    const normVis = String(visibility).toLowerCase() === 'public' ? 'public' : 'private';
    const remMins = Math.max(1, Math.min(1440, Number(reminderMinutes) || 15));

    await conn.beginTransaction();

    const { roomId, roomCode, inviteToken } = await createRoomForParty(conn, {
      creatorId: req.user.id,
      creatorName: req.user.name,
      title: cleanTitle,
      description: cleanDesc,
      category: cleanCat,
      visibility: normVis,
    });

    const [insertRes] = await conn.query(
      `INSERT INTO scheduled_parties (
         creator_id, room_id, title, description, category, visibility,
         scheduled_at, reminder_minutes, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
      [req.user.id, roomId, cleanTitle, cleanDesc, cleanCat, normVis, parsedDate, remMins]
    );
    const partyId = insertRes.insertId;

    const cleanInviteIds = Array.isArray(invitedUserIds)
      ? Array.from(
          new Set(
            invitedUserIds
              .map((id) => Number(id))
              .filter((id) => id > 0 && id !== Number(req.user.id))
          )
        )
      : [];

    for (const uid of cleanInviteIds) {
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
    if (cleanInviteIds.length > 0) {
      await createNotificationsForUsers(
        cleanInviteIds,
        {
          type: 'scheduled_party_invite',
          title: 'Scheduled Watch Party Invite',
          message: `${req.user.name} invited you to "${cleanTitle}" on ${parsedDate.toLocaleString()}.`,
          link: `/room/${roomId}`,
          roomId,
          actorId: req.user.id,
          entityId: partyId,
          metadata: { partyId, roomId, roomCode, inviteToken },
        },
        { io }
      );
      if (io) {
        for (const uid of cleanInviteIds) {
          io.to(`user:${uid}`).emit('schedule:updated', { partyId });
        }
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Watch party scheduled successfully!',
      party: {
        id: partyId,
        room_id: roomId,
        room_code: roomCode,
        title: cleanTitle,
        description: cleanDesc,
        category: cleanCat,
        visibility: normVis,
        scheduled_at: parsedDate.toISOString(),
        scheduled_at_ms: parsedDate.getTime(),
        reminder_minutes: remMins,
        status: 'scheduled',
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

export const respondPartyRsvp = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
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

    await db.query(
      `INSERT INTO scheduled_party_invites (party_id, user_id, rsvp_status)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE rsvp_status = VALUES(rsvp_status)`,
      [partyId, req.user.id, decision]
    );

    if (decision === 'accepted' && party.room_id) {
      await db.query(
        `INSERT IGNORE INTO room_members (room_id, user_id, role, status)
         VALUES (?, ?, 'member', 'active')`,
        [party.room_id, req.user.id]
      );
    }

    return res.json({ success: true, rsvp_status: decision });
  } catch (error) {
    console.error('[Schedule] RSVP error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update RSVP.' });
  }
};

export const joinScheduledParty = async (req, res) => {
  try {
    const partyId = Number(req.params.partyId);
    const [partyRows] = await db.query(
      `SELECT * FROM scheduled_parties WHERE id = ? LIMIT 1`,
      [partyId]
    );
    const party = partyRows[0];
    if (!party || party.status === 'cancelled') {
      return res.status(404).json({ success: false, message: 'Scheduled party not found or cancelled.' });
    }

    if (!party.room_id) {
      return res.status(400).json({ success: false, message: 'Room is not ready for this watch party yet.' });
    }

    const isAllowed =
      party.visibility === 'public' ||
      Number(party.creator_id) === Number(req.user.id);

    if (!isAllowed) {
      const [inv] = await db.query(
        `SELECT id FROM scheduled_party_invites WHERE party_id = ? AND user_id = ? LIMIT 1`,
        [partyId, req.user.id]
      );
      if (inv.length === 0) {
        return res.status(403).json({ success: false, message: 'You are not invited to this private watch party.' });
      }
    }

    await db.query(
      `INSERT INTO room_members (room_id, user_id, role, status)
       VALUES (?, ?, ?, 'active')
       ON DUPLICATE KEY UPDATE status = IF(status = 'removed', status, 'active'), left_at = NULL`,
      [party.room_id, req.user.id, Number(party.creator_id) === Number(req.user.id) ? 'host' : 'member']
    );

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
      return res.status(403).json({ success: false, message: 'Only the creator can cancel this party.' });
    }

    await db.query(`UPDATE scheduled_parties SET status = 'cancelled' WHERE id = ?`, [partyId]);
    return res.json({ success: true, message: 'Scheduled watch party cancelled.' });
  } catch (error) {
    console.error('[Schedule] Cancel error:', error);
    return res.status(500).json({ success: false, message: 'Failed to cancel scheduled party.' });
  }
};
