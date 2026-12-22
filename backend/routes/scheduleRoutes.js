import express from 'express';
import {
  cancelScheduledParty,
  completeScheduledParty,
  createScheduledParty,
  getScheduledPartyById,
  joinScheduledParty,
  listScheduledParties,
  rescheduleParty,
  respondPartyRsvp,
  startScheduledParty,
} from '../controllers/scheduleController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/', listScheduledParties);
router.get('/:partyId', getScheduledPartyById);
router.post('/', createScheduledParty);
router.patch('/:partyId', rescheduleParty);
router.post('/:partyId/rsvp', respondPartyRsvp);
router.post('/:partyId/start', startScheduledParty);
router.post('/:partyId/complete', completeScheduledParty);
router.post('/:partyId/join', joinScheduledParty);
router.delete('/:partyId', cancelScheduledParty);

export default router;
