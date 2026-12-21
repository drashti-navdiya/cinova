import db from '../config/db.js';
import {
  getBuddyOverview,
  getPairIds,
  searchUsersForBuddy,
} from '../services/buddyService.js';
import {
  addSystemMessage,
  getActiveMemberCount,
  getFullRoomPayload,
  getRoomMember,
  getRoomMembersWithStatus,
} from '../services/roomService.js';
import { formatUserPublic } from '../utils/helpers.js';
import { createNotification } from '../services/notificationService.js';

export const getBuddies = async (req, res) => {
  try {
    const io = req.app.get('io');
    const overview = await getBuddyOverview(req.user.id, io);
    return res.json({ success: true, ...overview });
  } catch (error) {
    console.error('[Buddies] Get overview error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load buddies.' });
  }
};

export const searchBuddies = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 1) {
      return res.json({ success: true, users: [] });
    }
    const io = req.app.get('io');
    const users = await searchUsersForBuddy(req.user.id, q, io);
    return res.json({ success: true, users });
  } catch (error) {
    console.error('[Buddies] Search error:', error);
    return res.status(500).json({ success: false, message: 'Failed to search users.' });
  }
};

export const sendBuddyRequest = async (req, res) => {
  try {
    const targetUserId = Number(req.body?.userId);
    if (!targetUserId || targetUserId <= 0) {
      return res.status(400).json({ success: false, message: 'Valid target user ID is required.' });
    }
    if (targetUserId === Number(req.user.id)) {
      return res.status(400).json({ success: false, message: 'You cannot add yourself as a buddy.' });
    }

    const [userRows] = await db.query(
      'SELECT id, name, email, avatar, is_active FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    );
    const targetUser = userRows[0];
    if (!targetUser || !targetUser.is_active) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const { userLowId, userHighId } = getPairIds(req.user.id, targetUserId);
    const [existingRows] = await db.query(
      'SELECT * FROM friendships WHERE user_low_id = ? AND user_high_id = ? LIMIT 1',
      [userLowId, userHighId]
    );
    const existing = existingRows[0];
    const io = req.app.get('io');

    if (existing) {
      if (existing.status === 'accepted') {
        return res.status(409).json({ success: false, message: 'You are already buddies.' });
      }
      if (existing.status === 'pending') {
        if (Number(existing.requester_id) === Number(req.user.id)) {
          return res.status(409).json({ success: false, message: 'Friend request already sent.' });
        }

        // Target already sent us a request — mutual request auto-accepts!
        await db.query(
          `UPDATE friendships
           SET status = 'accepted', accepted_at = NOW()
           WHERE id = ?`,
          [existing.id]
        );

        await createNotification(
          {
            userId: targetUserId,
            type: 'buddy_accepted',
            title: 'Buddy Request Accepted',
            message: `${req.user.name} accepted your buddy request. You are now friends!`,
            link: '/buddies',
            actorId: req.user.id,
            entityId: existing.id,
          },
          { io }
        );

        if (io) {
          io.to(`user:${targetUserId}`).emit('buddy:request_accepted', {
            friendshipId: existing.id,
            buddy: formatUserPublic(req.user),
          });
          io.to(`user:${req.user.id}`).emit('buddy:updated');
          io.to(`user:${targetUserId}`).emit('buddy:updated');
        }

        return res.json({
          success: true,
          autoAccepted: true,
          friendshipId: existing.id,
          message: `You and ${targetUser.name} are now buddies!`,
        });
      }

      // Previously rejected — reuse row as fresh pending request
      await db.query(
        `UPDATE friendships
         SET requester_id = ?, addressee_id = ?, status = 'pending', accepted_at = NULL, created_at = NOW()
         WHERE id = ?`,
        [req.user.id, targetUserId, existing.id]
      );

      await createNotification(
        {
          userId: targetUserId,
          type: 'buddy_request',
          title: 'New Buddy Request',
          message: `${req.user.name} sent you a buddy request.`,
          link: '/buddies',
          actorId: req.user.id,
          entityId: existing.id,
        },
        { io }
      );

      if (io) {
        io.to(`user:${targetUserId}`).emit('buddy:request_received', {
          friendshipId: existing.id,
          requester: formatUserPublic(req.user),
        });
        io.to(`user:${req.user.id}`).emit('buddy:updated');
        io.to(`user:${targetUserId}`).emit('buddy:updated');
      }

      return res.status(201).json({
        success: true,
        friendshipId: existing.id,
        message: `Friend request sent to ${targetUser.name}.`,
      });
    }

    const [insertRes] = await db.query(
      `INSERT INTO friendships (user_low_id, user_high_id, requester_id, addressee_id, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [userLowId, userHighId, req.user.id, targetUserId]
    );

    await createNotification(
      {
        userId: targetUserId,
        type: 'buddy_request',
        title: 'New Buddy Request',
        message: `${req.user.name} sent you a buddy request.`,
        link: '/buddies',
        actorId: req.user.id,
        entityId: insertRes.insertId,
      },
      { io }
    );

    if (io) {
      io.to(`user:${targetUserId}`).emit('buddy:request_received', {
        friendshipId: insertRes.insertId,
        requester: formatUserPublic(req.user),
      });
      io.to(`user:${req.user.id}`).emit('buddy:updated');
      io.to(`user:${targetUserId}`).emit('buddy:updated');
    }

    return res.status(201).json({
      success: true,
      friendshipId: insertRes.insertId,
      message: `Friend request sent to ${targetUser.name}.`,
    });
  } catch (error) {
    console.error('[Buddies] Send request error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send friend request.' });
  }
};

export const respondBuddyRequest = async (req, res) => {
  try {
    const friendshipId = Number(req.params.friendshipId);
    const { action } = req.body || {};

    if (!['accept', 'decline'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be "accept" or "decline".',
      });
    }

    const [rows] = await db.query(
      `SELECT * FROM friendships
       WHERE id = ? AND addressee_id = ? AND status = 'pending'
       LIMIT 1`,
      [friendshipId, req.user.id]
    );
    const friendship = rows[0];
    if (!friendship) {
      return res.status(404).json({ success: false, message: 'Pending friend request not found.' });
    }

    const io = req.app.get('io');

    if (action === 'accept') {
      await db.query(
        `UPDATE friendships SET status = 'accepted', accepted_at = NOW() WHERE id = ?`,
        [friendshipId]
      );
      await createNotification(
        {
          userId: friendship.requester_id,
          type: 'buddy_accepted',
          title: 'Buddy Request Accepted',
          message: `${req.user.name} accepted your buddy request. You are now friends!`,
          link: '/buddies',
          actorId: req.user.id,
          entityId: friendshipId,
        },
        { io }
      );
      if (io) {
        io.to(`user:${friendship.requester_id}`).emit('buddy:request_accepted', {
          friendshipId,
          buddy: formatUserPublic(req.user),
        });
        io.to(`user:${req.user.id}`).emit('buddy:updated');
        io.to(`user:${friendship.requester_id}`).emit('buddy:updated');
      }
      return res.json({
        success: true,
        message: 'Friend request accepted! You can now directly invite them to rooms.',
      });
    }

    await db.query(`UPDATE friendships SET status = 'rejected' WHERE id = ?`, [friendshipId]);
    if (io) {
      io.to(`user:${req.user.id}`).emit('buddy:updated');
      io.to(`user:${friendship.requester_id}`).emit('buddy:updated');
    }

    return res.json({ success: true, message: 'Friend request declined.' });
  } catch (error) {
    console.error('[Buddies] Respond request error:', error);
    return res.status(500).json({ success: false, message: 'Failed to respond to friend request.' });
  }
};

export const cancelBuddyRequest = async (req, res) => {
  try {
    const friendshipId = Number(req.params.friendshipId);
    const [rows] = await db.query(
      `SELECT * FROM friendships
       WHERE id = ? AND requester_id = ? AND status = 'pending'
       LIMIT 1`,
      [friendshipId, req.user.id]
    );
    const friendship = rows[0];
    if (!friendship) {
      return res.status(404).json({ success: false, message: 'Pending request not found.' });
    }

    await db.query('DELETE FROM friendships WHERE id = ?', [friendshipId]);

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('buddy:updated');
      io.to(`user:${friendship.addressee_id}`).emit('buddy:updated');
    }

    return res.json({ success: true, message: 'Friend request cancelled.' });
  } catch (error) {
    console.error('[Buddies] Cancel request error:', error);
    return res.status(500).json({ success: false, message: 'Failed to cancel friend request.' });
  }
};

export const removeBuddy = async (req, res) => {
  try {
    const buddyUserId = Number(req.params.buddyUserId);
    if (!buddyUserId || buddyUserId === Number(req.user.id)) {
      return res.status(400).json({ success: false, message: 'Invalid buddy ID.' });
    }

    const { userLowId, userHighId } = getPairIds(req.user.id, buddyUserId);
    const [result] = await db.query(
      `DELETE FROM friendships
       WHERE user_low_id = ? AND user_high_id = ? AND status = 'accepted'`,
      [userLowId, userHighId]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: 'Buddy connection not found.' });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('buddy:updated');
      io.to(`user:${buddyUserId}`).emit('buddy:updated');
    }

    return res.json({ success: true, message: 'Buddy removed.' });
  } catch (error) {
    console.error('[Buddies] Remove buddy error:', error);
    return res.status(500).json({ success: false, message: 'Failed to remove buddy.' });
  }
};

export const respondRoomInvite = async (req, res) => {
  const conn = await db.getConnection();
  try {
    const inviteId = Number(req.params.inviteId);
    const { action } = req.body || {};

    if (!['accept', 'decline'].includes(action)) {
      conn.release();
      return res.status(400).json({
        success: false,
        message: 'Action must be "accept" or "decline".',
      });
    }

    await conn.beginTransaction();

    const [inviteRows] = await conn.query(
      `SELECT * FROM room_invites
       WHERE id = ? AND receiver_id = ? AND status = 'pending'
       LIMIT 1
       FOR UPDATE`,
      [inviteId, req.user.id]
    );
    const invite = inviteRows[0];
    if (!invite) {
      await conn.rollback();
      return res.status(404).json({
        success: false,
        message: 'Room invitation not found or already handled.',
      });
    }

    const io = req.app.get('io');

    if (action === 'decline') {
      await conn.query(
        `UPDATE room_invites SET status = 'declined', responded_at = NOW() WHERE id = ?`,
        [inviteId]
      );
      await conn.commit();

      if (io) {
        io.to(`user:${invite.sender_id}`).emit('room:buddy_invite_responded', {
          inviteId,
          roomId: invite.room_id,
          action: 'decline',
          buddyName: req.user.name,
        });
        io.to(`user:${req.user.id}`).emit('buddy:updated');
      }

      return res.json({ success: true, message: 'Room invitation declined.' });
    }

    const [roomRows] = await conn.query(
      `SELECT * FROM rooms WHERE id = ? LIMIT 1 FOR UPDATE`,
      [invite.room_id]
    );
    const room = roomRows[0];

    if (!room || room.status !== 'active') {
      await conn.query(
        `UPDATE room_invites SET status = 'expired', responded_at = NOW() WHERE id = ?`,
        [inviteId]
      );
      await conn.commit();
      if (io) {
        io.to(`user:${req.user.id}`).emit('buddy:updated');
      }
      return res.status(410).json({
        success: false,
        message: 'This room is no longer active.',
      });
    }

    const existingMember = await getRoomMember(room.id, req.user.id, conn);

    if (existingMember?.status === 'removed') {
      const [approvedReqs] = await conn.query(
        `SELECT id FROM room_member_rejoin_requests
         WHERE room_id = ? AND user_id = ? AND status = 'approved'
         ORDER BY reviewed_at DESC LIMIT 1`,
        [room.id, req.user.id]
      );
      if (approvedReqs.length === 0) {
        await conn.rollback();
        return res.status(403).json({
          success: false,
          code: 'REMOVED_REQUIRES_APPROVAL',
          roomId: room.id,
          message:
            'You were removed from this room by the host and need host approval to rejoin.',
        });
      }
    }

    let joinedFreshly = false;

    if (!existingMember || existingMember.status !== 'active') {
      if (!existingMember) {
        const role = Number(room.creator_id) === Number(req.user.id) ? 'host' : 'member';
        await conn.query(
          `INSERT INTO room_members (room_id, user_id, role, status)
           VALUES (?, ?, ?, 'active')`,
          [room.id, req.user.id, role]
        );
      } else {
        await conn.query(
          `UPDATE room_members
           SET status = 'active', left_at = NULL, rejoined_at = NOW()
           WHERE id = ?`,
          [existingMember.id]
        );
      }
      joinedFreshly = true;
    }

    await conn.query(
      `UPDATE rooms SET empty_since = NULL, empty_expires_at = NULL WHERE id = ?`,
      [room.id]
    );

    await conn.query(
      `UPDATE room_invites
       SET status = 'accepted', responded_at = NOW()
       WHERE room_id = ? AND receiver_id = ? AND status = 'pending'`,
      [room.id, req.user.id]
    );

    let systemMsg = null;
    if (joinedFreshly) {
      systemMsg = await addSystemMessage(room.id, `${req.user.name} joined the room.`, conn);
    }

    await conn.commit();

    if (io) {
      if (joinedFreshly) {
        const members = await getRoomMembersWithStatus(room.id);
        io.to(`room:${room.id}`).emit('room:members_updated', { roomId: room.id, members });
        if (systemMsg) {
          io.to(`room:${room.id}`).emit('chat:message', systemMsg);
        }
      }
      io.to(`user:${invite.sender_id}`).emit('room:buddy_invite_responded', {
        inviteId,
        roomId: room.id,
        action: 'accept',
        buddyName: req.user.name,
      });
      io.to(`user:${req.user.id}`).emit('buddy:updated');
    }

    const payload = await getFullRoomPayload(room.id, req.user.id);
    return res.json({
      success: true,
      message: 'Joined room successfully.',
      roomId: room.id,
      ...payload,
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[Buddies] Respond room invite error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process room invite.' });
  } finally {
    conn.release();
  }
};
