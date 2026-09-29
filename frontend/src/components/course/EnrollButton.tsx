'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Loader2, X } from 'lucide-react';
import { getToken, getUser } from '@/lib/auth';
import { apiGet, apiPost } from '@/lib/api';
import { getImageUrl, formatPrice } from '@/lib/utils';
import Logo from '@/components/common/Logo';
import { toast } from 'sonner';

interface EnrollButtonProps {
  courseId: string;
  courseSlug: string;
  courseType: 'FREE' | 'PAID';
  price: number;
  /** Shown on the guest-enrol modal's course card and thumbnail. */
  title: string;
  category: string;
  thumbnail?: string | null;
  rating: number;
  lessonsCount: number;
  /** `dark` matches the certificate-banner "Enrol and get started" CTA; `primary` (default) matches the price-card button. */
  variant?: 'primary' | 'dark';
  /** Overrides the button's idle-state label (guest / not-enrolled) — leaves `Continue learning` / staff copy untouched. */
  idleLabel?: string;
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
  title,
  category,
  thumbnail,
  rating,
  lessonsCount,
  variant = 'primary',
  idleLabel,
}: EnrollButtonProps) {
  const router = useRouter();
  const [state, setState] = useState<EnrollState>('loading');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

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

  // Guest modal: Esc to close, Tab trapped inside the dialog.
  useEffect(() => {
    if (!showGuestModal) return;

    const getFocusable = () =>
      Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);

    getFocusable()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuestModal(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showGuestModal]);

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
      <div className="w-full mt-[18px] h-[52px] rounded-xl bg-off animate-pulse" />
    );
  }

  if (state === 'staff') {
    return (
      <p className="text-sm text-faint text-center py-3">
        Staff accounts cannot enroll in courses
      </p>
    );
  }

  const thumbnailUrl = getImageUrl(thumbnail);

  return (
    <>
      <button
        onClick={handleEnroll}
        disabled={isEnrolling}
        className={`w-full mt-[18px] flex items-center justify-center gap-2 py-3.5 rounded-xl font-bold text-base transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          state === 'enrolled'
            ? 'border-[1.5px] border-accent text-accent hover:bg-tint'
            : variant === 'dark'
            ? 'bg-ink hover:bg-ink-soft text-white'
            : 'bg-accent hover:bg-accent-hover text-white'
        }`}
      >
        {isEnrolling && <Loader2 className="h-4 w-4 animate-spin" />}
        {isEnrolling
          ? 'Enrolling...'
          : state === 'enrolled'
          ? 'Continue learning'
          : state === 'guest' || state === 'not-enrolled'
          ? idleLabel ?? (courseType === 'PAID' ? `Buy now - ${formatPrice(price)}` : 'Enroll for free')
          : 'Enroll for free'}
      </button>

      {/* Guest enrol modal — split layout: course preview on the left,
          sign-in/create-account on the right. Backdrop click, Esc, and Tab
          are all handled above; focus starts on the first focusable element.
          Portaled straight to <body>: this button can render nested inside
          the sticky anchor-nav's ancestor tree (e.g. the certificate-banner
          CTA), and a `position: fixed` descendant only escapes to the real
          viewport-level stacking context when it isn't interleaved in DOM
          order with other z-indexed elements the way sibling subtrees are —
          portaling sidesteps that entirely instead of chasing z-index. */}
      {showGuestModal && createPortal(
        <div className="fixed inset-0 z-[100] grid place-items-center p-5">
          <div
            className="absolute inset-0"
            style={{ background: 'rgba(22,27,38,.55)', backdropFilter: 'blur(4px)' }}
            onClick={() => setShowGuestModal(false)}
          />

          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-enrol-title"
            className="relative w-full max-w-[820px] bg-white rounded-[28px] shadow-[0_40px_80px_-30px_rgba(10,20,45,.55)] flex flex-wrap overflow-hidden"
          >
            {/* Left — course preview */}
            <div className="flex-[1_1_300px] min-h-[220px] sm:min-h-[260px] p-3 bg-tint-strong relative">
              {thumbnailUrl ? (
                <Image
                  src={thumbnailUrl}
                  alt=""
                  fill
                  className="object-cover rounded-[20px]"
                  sizes="(max-width: 640px) 100vw, 340px"
                />
              ) : (
                <div className="w-full h-full min-h-[190px] rounded-[20px] bg-tint-mid" />
              )}
              <div className="absolute left-7 right-7 bottom-7 bg-white rounded-2xl px-4 py-3.5 shadow-[0_16px_30px_-16px_rgba(20,35,70,.45)]">
                <div className="text-[11px] font-bold tracking-[.1em] text-accent uppercase">{category}</div>
                <div className="font-extrabold text-base mt-0.5 leading-tight line-clamp-2">{title}</div>
                <div className="flex justify-between items-center mt-2 text-[13px] text-subtle">
                  <span>★ {rating.toFixed(1)} · {lessonsCount} lesson{lessonsCount !== 1 ? 's' : ''}</span>
                  <b className="text-base text-ink">{courseType === 'FREE' ? 'Free' : formatPrice(price)}</b>
                </div>
              </div>
            </div>

            {/* Right — sign in / create account */}
            <div className="flex-[1_1_340px] p-8 pb-7 relative">
              <button
                onClick={() => setShowGuestModal(false)}
                aria-label="Close"
                className="absolute top-4 right-4 size-9 rounded-full border border-border grid place-items-center text-muted hover:bg-off transition-colors"
              >
                <X className="h-4 w-4" />
              </button>

              <Logo variant="horizontal" className="h-[34px]" />

              <h2 id="guest-enrol-title" className="mt-[22px] text-[30px] leading-[1.1] tracking-[-0.03em] font-extrabold">
                Sign in to enrol
              </h2>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
                Create a free account or sign in to enrol in this course. You&apos;ll come straight back here afterwards.
              </p>

              {/* Google OAuth isn't wired to this flow yet — this button
                  reuses the exact "Create free account" redirect for now
                  (same destination, different label/icon) so the slot is
                  ready to swap in real Google sign-in later without
                  reshuffling the modal layout. */}
              <Link
                href={`/register?redirect=/courses/${courseSlug}`}
                className="mt-[22px] flex items-center justify-center gap-2.5 w-full py-3 rounded-xl border border-border-strong bg-white font-bold text-[15px] text-ink hover:bg-off transition-colors"
                onClick={() => setShowGuestModal(false)}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Continue with Google
              </Link>

              <div className="flex items-center gap-3 my-4 text-[13px] text-faint">
                <span className="flex-1 h-px bg-border" />
                or
                <span className="flex-1 h-px bg-border" />
              </div>

              <div className="flex flex-col gap-2.5">
                <Link
                  href={`/register?redirect=/courses/${courseSlug}`}
                  className="flex items-center justify-center w-full py-3.5 rounded-xl bg-accent text-white font-bold text-[15px] shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] hover:bg-accent-hover transition-colors"
                  onClick={() => setShowGuestModal(false)}
                >
                  Create free account
                </Link>
                <Link
                  href={`/login?redirect=/courses/${courseSlug}`}
                  className="flex items-center justify-center w-full py-3 rounded-xl border-[1.5px] border-ink text-ink font-bold text-[15px] hover:bg-off transition-colors"
                  onClick={() => setShowGuestModal(false)}
                >
                  Sign in
                </Link>
              </div>

              <div className="flex gap-2 flex-wrap mt-[18px]">
                {['Free to join', 'Learn at your own pace', 'Certificate on completion'].map((t) => (
                  <span key={t} className="bg-off rounded-full px-2.5 py-1.5 text-xs font-semibold text-body">
                    ✓ {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
