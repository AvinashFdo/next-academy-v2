'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import LoadingSpinner from '@/components/common/LoadingSpinner';

export default function RedirectIfAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && user) {
      if (user.role === 'ADMIN') router.push('/admin/dashboard');
      else if (user.role === 'FINANCE') router.push('/finance/dashboard');
      else router.push('/learner/dashboard');
    }
  }, [user, isLoading, router]);

  if (isLoading) return <LoadingSpinner fullPage />;
  if (user) return null;

  return <>{children}</>;
}
