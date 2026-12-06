import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { api } from '../services/api';

interface DeliveryRegisterPayload {
  name: string;
  email: string;
  password: string;
  phone: string;
  vehicleType?: string;
  vehicleNumber?: string;
  serviceArea?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { name: string; email: string; password: string; neighbourhood?: string; address?: string; bio?: string }) => Promise<void>;
  deliveryLogin: (email: string, password: string) => Promise<User>;
  deliveryRegister: (payload: DeliveryRegisterPayload) => Promise<User>;
  updateProfile: (data: Partial<User>) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('needloop_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadUser() {
      const storedToken = localStorage.getItem('needloop_token');
      if (!storedToken) {
        // New visitors start logged out
        setToken(null);
        setUser(null);
        setIsLoading(false);
        return;
      }

      try {
        const res = await api.get<{ user: User }>('/auth/me');
        setUser(res.user);
      } catch {
        // Token expired or invalid
        localStorage.removeItem('needloop_token');
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }

    loadUser();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>('/auth/login', { email, password });
    localStorage.setItem('needloop_token', res.token);
    setToken(res.token);
    setUser(res.user);
  };

  const register = async (payload: { name: string; email: string; password: string; neighbourhood?: string; address?: string; bio?: string }) => {
    const res = await api.post<{ token: string; user: User }>('/auth/register', payload);
    localStorage.setItem('needloop_token', res.token);
    setToken(res.token);
    setUser(res.user);
  };

  const deliveryLogin = async (email: string, password: string): Promise<User> => {
    const res = await api.post<{ token: string; user: User }>('/delivery/login', { email, password });
    localStorage.setItem('needloop_token', res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const deliveryRegister = async (payload: DeliveryRegisterPayload): Promise<User> => {
    const res = await api.post<{ token: string; user: User }>('/delivery/register', payload);
    localStorage.setItem('needloop_token', res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const updateProfile = async (data: Partial<User>) => {
    const res = await api.put<{ user: User }>('/auth/profile', data);
    setUser(res.user);
  };

  const logout = () => {
    localStorage.removeItem('needloop_token');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        deliveryLogin,
        deliveryRegister,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
