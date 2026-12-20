import express from 'express';
import {
  closeRoom,
  createRoom,
  deleteRoom,
  getRoomByInvite,
  getRoomDetails,
  inviteBuddyToRoom,
  joinPublicRoom,
  joinRoom,
  leaveRoom,
  listMyRooms,
  listPublicRooms,
  removeMember,
  requestRejoin,
  reviewRejoinRequest,
  setRoomPlatformLink,
} from '../controllers/roomController.js';
import { optionalAuth, protect } from '../middleware/authMiddleware.js';
import { roomJoinLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

// Public discovery listing (safe public room metadata only, optionalAuth enriches membership state)
router.get('/public', optionalAuth, listPublicRooms);

// Invitation preview (long invite tokens work publicly; short room codes require auth; never returns invite_token)
router.get('/invite/:inviteToken', roomJoinLimiter, optionalAuth, getRoomByInvite);

router.use(protect);

router.post('/', createRoom);
router.get('/', listMyRooms);
router.post('/join', roomJoinLimiter, joinRoom);
router.post('/:roomId/join-public', roomJoinLimiter, joinPublicRoom);
router.get('/:roomId', getRoomDetails);
router.post('/:roomId/leave', leaveRoom);
router.post('/:roomId/close', closeRoom);
router.delete('/:roomId', deleteRoom);
router.delete('/:roomId/members/:userId', removeMember);
router.post('/:roomId/rejoin-request', requestRejoin);
router.post('/:roomId/rejoin-requests/:requestId/review', reviewRejoinRequest);
router.post('/:roomId/invite-buddy', inviteBuddyToRoom);
router.post('/:roomId/platform-link', setRoomPlatformLink);

export default router;
