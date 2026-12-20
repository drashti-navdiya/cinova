import { io } from 'socket.io-client';
import { API_BASE, getAuthToken } from './api';

const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL ||
  API_BASE ||
  window.location.origin
)
  .trim()
  .replace(/\/+$/, '');

let socketInstance = null;

export const getSocket = () => {
  const token = getAuthToken();
  if (!token) return null;

  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      auth: { token },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  } else if (socketInstance.auth?.token !== token) {
    socketInstance.auth = { token };
    socketInstance.disconnect().connect();
  }

  return socketInstance;
};

export const disconnectSocket = () => {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
};
