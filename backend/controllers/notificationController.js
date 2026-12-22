import {
  clearReadNotifications,
  deleteNotificationById,
  getNotificationsForUser,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService.js';

export const listNotifications = async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const unreadOnly = req.query.unreadOnly === 'true';
    const data = await getNotificationsForUser(req.user.id, { limit, unreadOnly });
    return res.json({ success: true, ...data });
  } catch (error) {
    console.error('[Notifications] List error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
};

export const getUnreadCount = async (req, res) => {
  try {
    const unreadCount = await getUnreadNotificationCount(req.user.id);
    return res.json({ success: true, unreadCount });
  } catch (error) {
    console.error('[Notifications] Unread count error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch unread count.' });
  }
};

export const markAsRead = async (req, res) => {
  try {
    const notificationId = Number(req.params.notificationId);
    if (!notificationId) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }
    const io = req.app.get('io');
    const result = await markNotificationRead(req.user.id, notificationId, io);
    if (!result.found) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    return res.json({
      success: true,
      notificationId: result.notificationId,
      readAt: result.readAt,
      unreadCount: result.unreadCount,
    });
  } catch (error) {
    console.error('[Notifications] Mark read error:', error);
    return res.status(500).json({ success: false, message: 'Failed to mark notification as read.' });
  }
};

export const markAllAsRead = async (req, res) => {
  try {
    const io = req.app.get('io');
    await markAllNotificationsRead(req.user.id, io);
    return res.json({ success: true, unreadCount: 0, message: 'All notifications marked as read.' });
  } catch (error) {
    console.error('[Notifications] Mark all read error:', error);
    return res.status(500).json({ success: false, message: 'Failed to mark all as read.' });
  }
};

export const removeNotification = async (req, res) => {
  try {
    const notificationId = Number(req.params.notificationId);
    if (!notificationId) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }
    const io = req.app.get('io');
    const result = await deleteNotificationById(req.user.id, notificationId, io);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('[Notifications] Delete error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete notification.' });
  }
};

export const clearRead = async (req, res) => {
  try {
    const io = req.app.get('io');
    const unreadCount = await clearReadNotifications(req.user.id, io);
    return res.json({ success: true, unreadCount, message: 'Read notifications cleared.' });
  } catch (error) {
    console.error('[Notifications] Clear read error:', error);
    return res.status(500).json({ success: false, message: 'Failed to clear notifications.' });
  }
};
