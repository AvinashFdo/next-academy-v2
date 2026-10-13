'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getUser, getToken, clearAuth, StoredUser } from '@/lib/auth';

export function useAuth() {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const storedUser = getUser();
    const token = getToken();
    // The session lives in localStorage, which only exists in the browser, so it
    // is read after mount (reading it during render would not match the server HTML).
    /* eslint-disable react-hooks/set-state-in-effect */
    if (storedUser && token) {
      setUser(storedUser);
    }
    setIsLoading(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const logout = () => {
    clearAuth();
    setUser(null);
    router.push('/login');
  };

  const redirectBasedOnRole = (role: string) => {
    if (role === 'ADMIN') router.push('/admin/dashboard');
    else if (role === 'FINANCE') router.push('/finance/dashboard');
    else router.push('/learner/dashboard');
  };

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    isLearner: user?.role === 'LEARNER',
    isAdmin: user?.role === 'ADMIN',
    isFinance: user?.role === 'FINANCE',
    logout,
    redirectBasedOnRole,
  };
}
