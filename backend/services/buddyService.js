import db from '../config/db.js';
import { isUserTrulyOnline } from './presenceService.js';

const maskEmail = (email) => {
  const value = String(email || '').trim();
  const atIdx = value.indexOf('@');
  if (atIdx <= 0) return '';
  const local = value.slice(0, atIdx);
  const domain = value.slice(atIdx + 1);
  if (!domain) return '';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
};

export const getPairIds = (userA, userB) => {
  const a = Number(userA);
  const b = Number(userB);
  return a < b
    ? { userLowId: a, userHighId: b }
    : { userLowId: b, userHighId: a };
};

export const isUserOnline = (io, userId) => isUserTrulyOnline(io, userId);

export const ensureBuddySchema = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS friendships (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_low_id INT UNSIGNED NOT NULL,
      user_high_id INT UNSIGNED NOT NULL,
      requester_id INT UNSIGNED NOT NULL,
      addressee_id INT UNSIGNED NOT NULL,
      status ENUM('pending', 'accepted', 'rejected') NOT NULL DEFAULT 'pending',
      accepted_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_friendships_pair (user_low_id, user_high_id),
      INDEX idx_friendships_requester (requester_id, status),
      INDEX idx_friendships_addressee (addressee_id, status),
      CONSTRAINT fk_friendships_low FOREIGN KEY (user_low_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_friendships_high FOREIGN KEY (user_high_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_friendships_requester FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_friendships_addressee FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS room_invites (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      room_id INT UNSIGNED NOT NULL,
      sender_id INT UNSIGNED NOT NULL,
      receiver_id INT UNSIGNED NOT NULL,
      status ENUM('pending', 'accepted', 'declined', 'expired') NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME DEFAULT NULL,
      INDEX idx_room_invites_receiver (receiver_id, status, created_at),
      INDEX idx_room_invites_room (room_id, receiver_id, status),
      CONSTRAINT fk_room_invites_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      CONSTRAINT fk_room_invites_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_room_invites_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);
};

export const getAcceptedBuddyIds = async (userId, conn = db) => {
  const uid = Number(userId);
  const [rows] = await conn.query(
    `SELECT
       CASE WHEN user_low_id = ? THEN user_high_id ELSE user_low_id END AS buddy_id
     FROM friendships
     WHERE status = 'accepted' AND (user_low_id = ? OR user_high_id = ?)`,
    [uid, uid, uid]
  );
  return rows.map((r) => Number(r.buddy_id));
};

export const areBuddies = async (userA, userB, conn = db) => {
  const { userLowId, userHighId } = getPairIds(userA, userB);
  const [rows] = await conn.query(
    `SELECT id FROM friendships
     WHERE user_low_id = ? AND user_high_id = ? AND status = 'accepted'
     LIMIT 1`,
    [userLowId, userHighId]
  );
  return rows.length > 0;
};

export const getPendingRoomInvites = async (userId, conn = db) => {
  const [rows] = await conn.query(
    `SELECT
       ri.id,
       ri.room_id,
       ri.sender_id,
       ri.receiver_id,
       ri.status,
       ri.created_at,
       r.title AS room_title,
       r.room_code,
       r.max_members,
       r.status AS room_status,
       (
         SELECT COUNT(*)
         FROM room_members rm
         WHERE rm.room_id = r.id AND rm.status = 'active'
       ) AS active_member_count,
       u.name AS sender_name,
       u.avatar AS sender_avatar
     FROM room_invites ri
     JOIN rooms r ON r.id = ri.room_id
     JOIN users u ON u.id = ri.sender_id
     WHERE ri.receiver_id = ?
       AND ri.status = 'pending'
       AND r.status = 'active'
     ORDER BY ri.created_at DESC`,
    [Number(userId)]
  );
  return rows;
};

export const getBuddyOverview = async (userId, io = null, conn = db) => {
  const uid = Number(userId);

  const [buddyRows] = await conn.query(
    `SELECT
       f.id AS friendship_id,
       f.accepted_at,
       u.id AS user_id,
       u.name,
       u.username,
       u.email,
       u.avatar,
       u.last_seen_at
     FROM friendships f
     JOIN users u
       ON u.id = CASE WHEN f.user_low_id = ? THEN f.user_high_id ELSE f.user_low_id END
     WHERE f.status = 'accepted'
       AND (f.user_low_id = ? OR f.user_high_id = ?)
       AND u.is_active = TRUE
     ORDER BY u.name ASC`,
    [uid, uid, uid]
  );

  const buddies = buddyRows.map((b) => ({
    ...b,
    is_online: isUserOnline(io, b.user_id),
    last_seen_at: b.last_seen_at || null,
  }));

  // Sort online buddies first, then alphabetically
  buddies.sort((a, b) => {
    if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
    return String(a.name).localeCompare(String(b.name));
  });

  const [incomingRequestRows] = await conn.query(
    `SELECT
       f.id AS friendship_id,
       f.created_at,
       u.id AS user_id,
       u.name,
       u.email,
       u.avatar
     FROM friendships f
     JOIN users u ON u.id = f.requester_id
     WHERE f.addressee_id = ?
       AND f.status = 'pending'
       AND u.is_active = TRUE
     ORDER BY f.created_at DESC`,
    [uid]
  );

  const incomingRequests = incomingRequestRows.map((row) => ({
    ...row,
    email: maskEmail(row.email),
  }));

  const [outgoingRequestRows] = await conn.query(
    `SELECT
       f.id AS friendship_id,
       f.created_at,
       u.id AS user_id,
       u.name,
       u.email,
       u.avatar
     FROM friendships f
     JOIN users u ON u.id = f.addressee_id
     WHERE f.requester_id = ?
       AND f.status = 'pending'
       AND u.is_active = TRUE
     ORDER BY f.created_at DESC`,
    [uid]
  );

  const outgoingRequests = outgoingRequestRows.map((row) => ({
    ...row,
    email: maskEmail(row.email),
  }));

  const roomInvites = await getPendingRoomInvites(uid, conn);

  return {
    buddies,
    incomingRequests,
    outgoingRequests,
    roomInvites,
  };
};

export const searchUsersForBuddy = async (currentUserId, query, io = null, conn = db) => {
  const uid = Number(currentUserId);
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const idMatch = trimmed.match(/^#?(\d+)$/);
  const likeTerm = `%${trimmed}%`;

  let sql = `
    SELECT
      u.id,
      u.name,
      u.username,
      u.email,
      u.avatar,
      u.last_seen_at,
      f.id AS friendship_id,
      f.status AS raw_status,
      f.requester_id,
      f.addressee_id
    FROM users u
    LEFT JOIN friendships f
      ON f.user_low_id = LEAST(?, u.id)
     AND f.user_high_id = GREATEST(?, u.id)
    WHERE u.id != ?
      AND u.is_active = TRUE
      AND (u.name LIKE ? OR u.email LIKE ? OR u.username LIKE ?`;

  const params = [uid, uid, uid, likeTerm, likeTerm, likeTerm];

  if (idMatch) {
    sql += ` OR u.id = ?`;
    params.push(Number(idMatch[1]));
  }

  sql += `)
    ORDER BY u.name ASC
    LIMIT 20`;

  const [rows] = await conn.query(sql, params);

  return rows.map((row) => {
    let relationship = 'none';
    if (row.raw_status === 'accepted') {
      relationship = 'accepted';
    } else if (row.raw_status === 'pending') {
      relationship =
        Number(row.requester_id) === uid ? 'pending_outgoing' : 'pending_incoming';
    }

    return {
      id: row.id,
      name: row.name,
      username: row.username || null,
      email: relationship === 'accepted' ? row.email : maskEmail(row.email),
      avatar: row.avatar,
      is_online: isUserOnline(io, row.id),
      last_seen_at: row.last_seen_at || null,
      friendship_id: row.friendship_id || null,
      relationship,
    };
  });
};

export const expireUserRoomInvite = async (roomId, receiverId, io = null, conn = db) => {
  const [pending] = await conn.query(
    `SELECT id, receiver_id FROM room_invites
     WHERE room_id = ? AND receiver_id = ? AND status = 'pending'`,
    [Number(roomId), Number(receiverId)]
  );
  if (pending.length === 0) return;

  await conn.query(
    `UPDATE room_invites
     SET status = 'expired', responded_at = NOW()
     WHERE room_id = ? AND receiver_id = ? AND status = 'pending'`,
    [Number(roomId), Number(receiverId)]
  );

  if (io) {
    for (const inv of pending) {
      io.to(`user:${inv.receiver_id}`).emit('room:buddy_invite_expired', {
        inviteId: inv.id,
        roomId: Number(roomId),
      });
    }
  }
};

export const expireRoomInvites = async (roomId, io = null, conn = db) => {
  const [pending] = await conn.query(
    `SELECT id, receiver_id FROM room_invites WHERE room_id = ? AND status = 'pending'`,
    [Number(roomId)]
  );

  if (pending.length === 0) return;

  await conn.query(
    `UPDATE room_invites
     SET status = 'expired', responded_at = NOW()
     WHERE room_id = ? AND status = 'pending'`,
    [Number(roomId)]
  );

  if (io) {
    for (const inv of pending) {
      io.to(`user:${inv.receiver_id}`).emit('room:buddy_invite_expired', {
        inviteId: inv.id,
        roomId: Number(roomId),
      });
    }
  }
};
