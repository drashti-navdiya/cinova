import express from 'express';
import {
  closePollEarly,
  createPoll,
  listRoomPolls,
  voteOnPoll,
} from '../controllers/pollController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/rooms/:roomId/polls', listRoomPolls);
router.post('/rooms/:roomId/polls', createPoll);
router.post('/rooms/:roomId/polls/:pollId/vote', voteOnPoll);
router.post('/rooms/:roomId/polls/:pollId/close', closePollEarly);

export default router;
