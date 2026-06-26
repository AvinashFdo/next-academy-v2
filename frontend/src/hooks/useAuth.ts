'use client';

import { useState, useEffect } from 'react';
import { getUser, getToken, clearAuth, StoredUser } from '@/lib/auth';

export function useAuth() {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedUser = getUser();
    const token = getToken();
    if (storedUser && token) {
      setUser(storedUser);
    }
    setIsLoading(false);
  }, []);

  const logout = () => {
    clearAuth();
    setUser(null);
    window.location.href = '/login';
  };

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    isLearner: user?.role === 'LEARNER',
    isAdmin: user?.role === 'ADMIN',
    isFinance: user?.role === 'FINANCE',
    logout,
  };
}
