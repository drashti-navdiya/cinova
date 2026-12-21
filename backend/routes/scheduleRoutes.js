import express from 'express';
import {
  cancelScheduledParty,
  createScheduledParty,
  joinScheduledParty,
  listScheduledParties,
  respondPartyRsvp,
} from '../controllers/scheduleController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/', listScheduledParties);
router.post('/', createScheduledParty);
router.post('/:partyId/rsvp', respondPartyRsvp);
router.post('/:partyId/join', joinScheduledParty);
router.delete('/:partyId', cancelScheduledParty);

export default router;
