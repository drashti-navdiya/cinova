import express from 'express';
import { getPersonalAnalytics, getRoomAnalytics } from '../controllers/analyticsController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/me', getPersonalAnalytics);
router.get('/rooms/:roomId', getRoomAnalytics);

export default router;
