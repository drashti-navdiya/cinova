import express from 'express';
import {
  checkGroupVideoLimit,
  deleteRoomVideo,
  getSignedStreamUrl,
  getVideoDetails,
  listRoomVideos,
  reorderRoomVideos,
  streamVideo,
  updateVideoDuration,
  uploadRoomVideo,
  uploadVideoThumbnail,
} from '../controllers/videoController.js';
import { protect, protectVideoStream } from '../middleware/authMiddleware.js';
import { videoUpload } from '../middleware/uploadMiddleware.js';
import { uploadLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

const handleVideoMulter = (req, res, next) => {
  videoUpload.single('video')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Video file exceeds the maximum allowed size limit.',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Invalid video file upload.',
      });
    }
    return next();
  });
};

router.post(
  '/rooms/:roomId/videos',
  protect,
  uploadLimiter,
  checkGroupVideoLimit,
  handleVideoMulter,
  uploadRoomVideo
);
router.get('/rooms/:roomId/videos', protect, listRoomVideos);
router.put('/rooms/:roomId/videos/reorder', protect, reorderRoomVideos);
router.delete('/rooms/:roomId/videos/:videoId', protect, deleteRoomVideo);
router.get('/videos/:videoId', protect, getVideoDetails);
router.get('/videos/:videoId/stream-url', protect, getSignedStreamUrl);
router.patch('/videos/:videoId/duration', protect, updateVideoDuration);
router.post('/videos/:videoId/thumbnail', protect, uploadVideoThumbnail);
router.get('/videos/:videoId/stream', protectVideoStream, streamVideo);

export default router;
