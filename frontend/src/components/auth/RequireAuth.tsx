'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import LoadingSpinner from '@/components/common/LoadingSpinner';

interface RequireAuthProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

export default function RequireAuth({ children, allowedRoles }: RequireAuthProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!user) {
        router.push('/login');
        return;
      }
      if (allowedRoles && !allowedRoles.includes(user.role)) {
        if (user.role === 'ADMIN') router.push('/admin/dashboard');
        else if (user.role === 'FINANCE') router.push('/finance/dashboard');
        else router.push('/learner/dashboard');
      }
    }
  }, [user, isLoading, allowedRoles, router]);

  if (isLoading) return <LoadingSpinner fullPage />;
  if (!user) return null;
  if (allowedRoles && !allowedRoles.includes(user.role)) return null;

  return <>{children}</>;
}
