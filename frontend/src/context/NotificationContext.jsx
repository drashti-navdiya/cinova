import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from './AuthContext';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [liveAlert, setLiveAlert] = useState(null);
  const alertTimerRef = useRef(null);

  const showLiveAlert = useCallback((item) => {
    if (!item) return;
    setLiveAlert(item);
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    alertTimerRef.current = setTimeout(() => {
      setLiveAlert((prev) => (prev?.id === item.id ? null : prev));
    }, 5500);
  }, []);

  const dismissLiveAlert = useCallback(() => {
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    setLiveAlert(null);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/notifications', { params: { limit: 60 } });
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setLiveAlert(null);
      return undefined;
    }

    refreshNotifications();
    const socket = getSocket();
    if (!socket) return undefined;

    // Heartbeat every 25s so online/offline presence stays rock-solid across devices
    const sendHeartbeat = () => {
      if (socket.connected) {
        socket.emit('presence:heartbeat', (ack) => {
          if (ack?.expired) {
            logout();
          }
        });
      }
    };
    const heartbeatInterval = setInterval(sendHeartbeat, 25000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleNewNotification = (notification) => {
      if (!notification?.id) return;
      setNotifications((prev) => {
        if (prev.some((n) => Number(n.id) === Number(notification.id))) return prev;
        return [notification, ...prev].slice(0, 80);
      });
      setUnreadCount((c) => c + (notification.is_read ? 0 : 1));
      showLiveAlert(notification);
    };

    const handleUnreadCount = ({ unreadCount: count }) => {
      if (typeof count === 'number') {
        setUnreadCount(Math.max(0, count));
      }
    };

    const handleSessionExpired = () => {
      logout();
    };

    const handleConnect = () => {
      sendHeartbeat();
      refreshNotifications();
    };

    socket.on('connect', handleConnect);
    socket.on('notification:new', handleNewNotification);
    socket.on('notification:unread_count', handleUnreadCount);
    socket.on('auth:session_expired', handleSessionExpired);

    return () => {
      clearInterval(heartbeatInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
      socket.off('connect', handleConnect);
      socket.off('notification:new', handleNewNotification);
      socket.off('notification:unread_count', handleUnreadCount);
      socket.off('auth:session_expired', handleSessionExpired);
    };
  }, [user, logout, refreshNotifications, showLiveAlert]);

  const markAsRead = useCallback(async (notificationId) => {
    let wasUnread = false;
    setNotifications((prev) =>
      prev.map((n) => {
        if (Number(n.id) === Number(notificationId)) {
          if (!n.is_read) wasUnread = true;
          return { ...n, is_read: true };
        }
        return n;
      })
    );
    if (wasUnread) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      const { data } = await api.patch(`/notifications/${notificationId}/read`);
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await api.patch('/notifications/read-all');
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const deleteNotification = useCallback(async (notificationId) => {
    setNotifications((prev) => prev.filter((n) => Number(n.id) !== Number(notificationId)));
    try {
      const { data } = await api.delete(`/notifications/${notificationId}`);
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const clearRead = useCallback(async () => {
    setNotifications((prev) => prev.filter((n) => !n.is_read));
    try {
      const { data } = await api.delete('/notifications/clear-read');
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const openNotification = useCallback(
    async (notification) => {
      if (!notification) return;
      if (!notification.is_read) {
        await markAsRead(notification.id);
      }
      if (notification.link) {
        navigate(notification.link);
      } else if (notification.room_id) {
        navigate(`/room/${notification.room_id}`);
      } else if (notification.type?.startsWith('buddy')) {
        navigate('/buddies');
      }
    },
    [markAsRead, navigate]
  );

  const reviewRejoinFromNotification = useCallback(
    async (notification, decision) => {
      const roomId = notification?.metadata?.roomId || notification?.room_id;
      const requestId = notification?.metadata?.requestId || notification?.entity_id;
      if (!roomId || !requestId) return { success: false, message: 'Missing request metadata.' };

      const { data } = await api.post(`/rooms/${roomId}/rejoin-requests/${requestId}/review`, {
        decision,
      });
      await markAsRead(notification.id);
      setNotifications((prev) =>
        prev.map((n) =>
          Number(n.id) === Number(notification.id)
            ? {
                ...n,
                is_read: true,
                metadata: { ...(n.metadata || {}), resolvedDecision: decision },
              }
            : n
        )
      );
      return data;
    },
    [markAsRead]
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        liveAlert,
        dismissLiveAlert,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearRead,
        openNotification,
        reviewRejoinFromNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
};
