import express from 'express';
import {
  changePassword,
  forgotPassword,
  getMe,
  login,
  logout,
  register,
  resetPassword,
  updatePresenceStatus,
  updateProfile,
  uploadAvatar,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { avatarUpload } from '../middleware/uploadMiddleware.js';
import {
  authLimiter,
  passwordResetLimiter,
  uploadLimiter,
} from '../middleware/rateLimiters.js';

const router = express.Router();

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/forgot-password', passwordResetLimiter, forgotPassword);
router.post('/reset-password', passwordResetLimiter, resetPassword);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.patch('/presence', protect, updatePresenceStatus);
router.put('/change-password', protect, changePassword);
router.post('/avatar', protect, uploadLimiter, avatarUpload.single('avatar'), uploadAvatar);

export default router;
