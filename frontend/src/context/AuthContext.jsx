import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { clearAuthToken, getAuthToken, onUnauthorized, setAuthToken } from '../services/api';
import { disconnectSocket, getSocket } from '../services/socket';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      clearAuthToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  useEffect(() => {
    return onUnauthorized(() => {
      clearAuthToken();
      disconnectSocket();
      setUser(null);
    });
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    if (!data?.token || !data?.user) {
      throw new Error(data?.message || 'Unable to sign in right now. Please try again.');
    }
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (name, email, password, avatar = null) => {
    const { data } = await api.post('/auth/register', { name, email, password, avatar });
    if (!data?.token || !data?.user) {
      throw new Error(data?.message || 'Unable to create your account right now. Please try again.');
    }
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Proceed with local cleanup even if request fails
    } finally {
      clearAuthToken();
      disconnectSocket();
      setUser(null);
    }
  };

  const updateUser = (updatedUser) => {
    setUser(updatedUser);
  };

  const refreshSessionToken = (newToken) => {
    if (!newToken) return;
    setAuthToken(newToken);
    // Reconnect socket smoothly with the refreshed token version
    getSocket();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        updateUser,
        refreshSessionToken,
        refreshUser: loadUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
};
