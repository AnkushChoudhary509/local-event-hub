import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('leh_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => localStorage.removeItem('leh_token'))
      .finally(() => setLoading(false));
  }, []);

  function login(token, userData) {
    localStorage.setItem('leh_token', token);
    setUser(userData);
  }

  function logout() {
    localStorage.removeItem('leh_token');
    setUser(null);
  }

  const role = user?.role;
  return (
    <AuthContext.Provider
      value={{ user, setUser, login, logout, loading, isAdmin: role === 'admin', isStaff: role === 'admin' || role === 'organizer' }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
