'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { getUser, getToken } from '@/lib/auth';
import { apiGet, apiPost } from '@/lib/api';

interface EnrollButtonProps {
  courseId: string;
  courseSlug: string;
  courseType: 'FREE' | 'PAID';
  price?: number | null;
}

type EnrollState = 'loading' | 'guest' | 'admin' | 'enrolled' | 'not-enrolled';

export default function EnrollButton({ courseId, courseSlug, courseType, price }: EnrollButtonProps) {
  const router = useRouter();
  const [state, setState] = useState<EnrollState>('loading');
  const [isEnrolling, setIsEnrolling] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const user = getUser();
      const token = getToken();

      if (!user || !token) {
        if (active) setState('guest');
        return;
      }

      if (user.role === 'ADMIN' || user.role === 'FINANCE') {
        if (active) setState('admin');
        return;
      }

      // LEARNER - check enrollment status
      try {
        const res = await apiGet<{ isEnrolled: boolean }>(`/api/enrollments/check/${courseId}`);
        if (!active) return;
        setState(res.data.isEnrolled ? 'enrolled' : 'not-enrolled');
      } catch {
        if (active) setState('not-enrolled');
      }
    };

    load();
    return () => { active = false; };
  }, [courseId]);

  const handleEnroll = async () => {
    if (state === 'guest') {
      router.push(`/login?redirect=/courses/${courseSlug}`);
      return;
    }

    if (courseType === 'PAID') {
      toast.info('Payment checkout is coming soon');
      return;
    }

    setIsEnrolling(true);
    try {
      await apiPost('/api/enrollments', { courseId });
      toast.success('Enrolled successfully!');
      router.push(`/learner/courses/${courseId}/learn`);
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Enrollment failed. Please try again.'
      , { duration: 6000 });
    } finally {
      setIsEnrolling(false);
    }
  };

  if (state === 'loading') {
    return (
      <div className="w-full h-12 rounded-xl bg-slate-100 animate-pulse" />
    );
  }

  if (state === 'admin') {
    return (
      <p className="text-xs text-slate-400 text-center py-3">
        Admin and finance accounts cannot enroll in courses
      </p>
    );
  }

  if (state === 'enrolled') {
    return (
      <Link
        href={`/learner/courses/${courseId}/learn`}
        className="w-full flex items-center justify-center px-6 py-3.5 rounded-xl border border-[#2563EB] text-[#2563EB] font-semibold text-sm hover:bg-brand-blue-light transition-colors"
      >
        Continue learning
      </Link>
    );
  }

  const buttonLabel =
    state === 'guest'
      ? 'Enroll now'
      : courseType === 'FREE'
      ? 'Enroll for free'
      : `Buy now - $${price != null ? Math.round(price) : '--'}`;

  return (
    <button
      onClick={handleEnroll}
      disabled={isEnrolling}
      className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#2563EB] text-white font-semibold text-sm hover:bg-[#1D4ED8] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {isEnrolling && <Loader2 className="h-4 w-4 animate-spin" />}
      {buttonLabel}
    </button>
  );
}
