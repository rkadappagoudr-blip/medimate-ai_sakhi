import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';
import type { User, UserRole } from '../../../shared/types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, role?: UserRole) => Promise<void>;
  register: (data: any) => Promise<void>;
  logout: () => void;
  switchRole: (role: UserRole) => Promise<void>;
  refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUserData = async () => {
    try {
      const token = localStorage.getItem('medimate_access_token');
      if (!token) {
        setUser(null);
        setIsLoading(false);
        return;
      }
      const res = await api.getMe();
      if (res.success && res.data) {
        setUser(res.data);
      } else {
        setUser(null);
      }
    } catch {
      localStorage.removeItem('medimate_access_token');
      localStorage.removeItem('medimate_refresh_token');
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUserData();
  }, []);

  const login = async (email: string, password: string, role?: UserRole) => {
    setIsLoading(true);
    try {
      const res = await api.login({ email, password, role });
      if (res.success && res.data) {
        localStorage.setItem('medimate_access_token', res.data.accessToken);
        localStorage.setItem('medimate_refresh_token', res.data.refreshToken);
        setUser(res.data.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: any) => {
    setIsLoading(true);
    try {
      const res = await api.register(data);
      if (res.success && res.data) {
        localStorage.setItem('medimate_access_token', res.data.accessToken);
        localStorage.setItem('medimate_refresh_token', res.data.refreshToken);
        setUser(res.data.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('medimate_access_token');
    localStorage.removeItem('medimate_refresh_token');
    setUser(null);
  };

  const switchRole = async (role: UserRole) => {
    const res = await api.switchRole(role);
    if (res.success && res.data) {
      if (res.data.accessToken) {
        localStorage.setItem('medimate_access_token', res.data.accessToken);
      }
      setUser(prev => (prev ? { ...prev, activeRole: role, roles: res.data.roles || prev.roles } : null));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        switchRole,
        refreshUserData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

