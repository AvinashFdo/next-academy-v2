'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, X, LogIn, UserPlus } from 'lucide-react';
import { getToken, getUser } from '@/lib/auth';
import { apiGet, apiPost } from '@/lib/api';
import { toast } from 'sonner';

interface EnrollButtonProps {
  courseId: string;
  courseSlug: string;
  courseType: 'FREE' | 'PAID';
  price: number;
}

type EnrollState =
  | 'loading'
  | 'guest'
  | 'not-enrolled'
  | 'enrolled'
  | 'staff';

export default function EnrollButton({
  courseId,
  courseSlug,
  courseType,
  price,
}: EnrollButtonProps) {
  const router = useRouter();
  const [state, setState] = useState<EnrollState>('loading');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const token = getToken();
      const user = getUser();

      if (!token || !user) {
        if (active) setState('guest');
        return;
      }

      if (user.role === 'ADMIN' || user.role === 'FINANCE') {
        if (active) setState('staff');
        return;
      }

      try {
        const res = await apiGet<{ isEnrolled: boolean }>(
          `/api/enrollments/check/${courseId}`
        );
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
      setShowGuestModal(true);
      return;
    }

    if (state === 'enrolled') {
      router.push(`/learner/courses/${courseId}/learn`);
      return;
    }

    if (courseType === 'PAID') {
      toast.info('Payment checkout coming soon', { duration: 4000 });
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

  if (state === 'staff') {
    return (
      <p className="text-sm text-slate-400 text-center py-3">
        Staff accounts cannot enroll in courses
      </p>
    );
  }

  return (
    <>
      <button
        onClick={handleEnroll}
        disabled={isEnrolling}
        className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-base transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          state === 'enrolled'
            ? 'border-2 border-[#2563EB] text-[#2563EB] hover:bg-blue-50'
            : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
        }`}
      >
        {isEnrolling && <Loader2 className="h-4 w-4 animate-spin" />}
        {isEnrolling
          ? 'Enrolling...'
          : state === 'enrolled'
          ? 'Continue learning'
          : state === 'guest'
          ? 'Enroll now'
          : courseType === 'PAID'
          ? `Buy now - $${price}`
          : 'Enroll for free'}
      </button>

      {/* Guest enrollment modal */}
      {showGuestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowGuestModal(false)}
          />

          {/* Modal card - relative so it sits above backdrop */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full">
            <button
              onClick={() => setShowGuestModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Icon */}
            <div className="h-14 w-14 rounded-full bg-blue-50 flex items-center justify-center mx-auto mb-5">
              <LogIn className="h-7 w-7 text-[#2563EB]" />
            </div>

            {/* Content */}
            <h3 className="text-xl font-bold text-[#0D0F1F] text-center mb-2">
              Sign in to enroll
            </h3>
            <p className="text-sm text-slate-400 text-center mb-6">
              Create a free account or sign in to enroll in this course and start learning today.
            </p>

            {/* Buttons */}
            <div className="space-y-3">
              <Link
                href={`/register?redirect=/courses/${courseSlug}`}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#2563EB] text-white font-semibold text-sm hover:bg-[#1D4ED8] transition-colors"
                onClick={() => setShowGuestModal(false)}
              >
                <UserPlus className="h-4 w-4" />
                Create free account
              </Link>
              <Link
                href={`/login?redirect=/courses/${courseSlug}`}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl border border-[#E2E8F0] text-[#0D0F1F] font-semibold text-sm hover:border-slate-300 hover:bg-slate-50 transition-colors"
                onClick={() => setShowGuestModal(false)}
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
            </div>

            <p className="text-xs text-slate-400 text-center mt-4">
              Free to join. No credit card required.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
