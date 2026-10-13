'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { BookOpen, Check, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPost } from '@/lib/api';
import { clearAuth, getToken, getUser, type StoredUser } from '@/lib/auth';
import { cn, formatPrice, getImageUrl } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import TestModeBanner from '@/components/checkout/TestModeBanner';
import { useCheckoutBackLink } from '@/components/checkout/CheckoutChrome';
import type { CourseDetail } from '@/app/(public)/courses/[slug]/page';

const LEVEL_LABELS: Record<CourseDetail['level'], string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

type Phase = 'loading' | 'idle' | 'redirecting';

const CARD = 'bg-white border border-[#E4EAF2] rounded-[24px] shadow-[0_20px_50px_-34px_rgba(20,35,70,.35)]';

const apiError = (err: unknown) =>
  (err as { response?: { status?: number; data?: { error?: string; code?: string } } })?.response;

export default function CheckoutReviewPage() {
  const { courseSlug } = useParams<{ courseSlug: string }>();
  const router = useRouter();

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [user, setUser] = useState<StoredUser | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [phase, setPhase] = useState<Phase>('loading');

  useCheckoutBackLink(`/courses/${courseSlug}`);

  // ── Guards ──────────────────────────────────────────────────────────────────
  // guest → sign in (and come back here) · staff, free or unavailable course →
  // the course page · already enrolled → straight into the course.
  useEffect(() => {
    let active = true;

    (async () => {
      const token = getToken();
      const storedUser = getUser();

      if (!token || !storedUser) {
        router.replace(`/login?redirect=${encodeURIComponent(`/checkout/${courseSlug}`)}`);
        return;
      }
      if (storedUser.role !== 'LEARNER') {
        router.replace(`/courses/${courseSlug}`);
        return;
      }

      try {
        const courseRes = await apiGet<{ course: CourseDetail }>(`/api/courses/slug/${courseSlug}`);
        if (!active) return;
        const loaded = courseRes.data.course;

        if (loaded.type !== 'PAID') {
          router.replace(`/courses/${courseSlug}`);
          return;
        }

        const check = await apiGet<{ isEnrolled: boolean }>(`/api/enrollments/check/${loaded.id}`);
        if (!active) return;
        if (check.data.isEnrolled) {
          router.replace(`/learner/courses/${loaded.id}/learn`);
          return;
        }

        setCourse(loaded);
        setUser(storedUser);
        setPhase('idle');
      } catch (err) {
        if (!active) return;
        // Unknown / unpublished course → nothing to buy.
        if (apiError(err)?.status === 404) {
          router.replace('/catalog');
        } else {
          toast.error('Could not load this checkout. Please try again.', { duration: 6000 });
          router.replace(`/courses/${courseSlug}`);
        }
      }
    })();

    return () => { active = false; };
  }, [courseSlug, router]);

  // Back from Stripe's hosted page via the browser's back button can restore this
  // page from the back/forward cache with the button still stuck on
  // "Redirecting…". Re-enable it.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setPhase((p) => (p === 'redirecting' ? 'idle' : p));
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const handlePay = useCallback(async () => {
    if (!course || !agreed || phase !== 'idle') return;
    setPhase('redirecting');
    try {
      // Only the course id is sent — the price is decided on the server.
      const res = await apiPost<{ url: string }>('/api/payments/checkout-session', { courseId: course.id });
      window.location.assign(res.data.url);
    } catch (err) {
      const response = apiError(err);
      if (response?.status === 409 && response.data?.code === 'ALREADY_ENROLLED') {
        router.replace(`/learner/courses/${course.id}/learn`);
        return;
      }
      toast.error(response?.data?.error ?? 'Something went wrong starting checkout. Please try again.', { duration: 6000 });
      setPhase('idle');
    }
  }, [course, agreed, phase, router]);

  const handleNotYou = () => {
    clearAuth();
    router.push(`/login?redirect=${encodeURIComponent(`/checkout/${courseSlug}`)}`);
  };

  if (phase === 'loading' || !course || !user) {
    return <LoadingSpinner fullPage />;
  }

  const thumbnailUrl = getImageUrl(course.thumbnail);
  const hasDiscount = !!course.compareAtPrice && course.compareAtPrice > course.price;
  const originalPrice = hasDiscount ? course.compareAtPrice! : course.price;
  const discount = hasDiscount ? course.compareAtPrice! - course.price : 0;
  const discountPercent = hasDiscount ? Math.round((discount / course.compareAtPrice!) * 100) : 0;

  const includes =
    course.courseIncludes.length > 0
      ? course.courseIncludes
      : [
          `${course.totals.lessons} lesson${course.totals.lessons !== 1 ? 's' : ''}`,
          `${course.duration} of content`,
          ...(course.instructorDetail ? [`Taught by ${course.instructor}`] : []),
          `${LEVEL_LABELS[course.level]} level`,
          'Certificate of completion',
        ];

  const redirecting = phase === 'redirecting';
  const locked = redirecting;

  return (
    <>
      <TestModeBanner />

      <main className="max-w-[1120px] mx-auto px-4 sm:px-7 pt-[22px] pb-16">
        <h1 className="text-[clamp(28px,4vw,38px)] tracking-[-0.03em] font-extrabold leading-[1.1]">Review your order</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted text-pretty">
          Check the details below, then continue to secure payment.
        </p>

        <div className="flex flex-wrap gap-6 items-start mt-[22px]">
          {/* ── Course summary ── */}
          <section className={cn(CARD, 'flex-[1.35_1_440px] min-w-0 overflow-hidden')}>
            <div className="relative aspect-[16/7] bg-tint-strong">
              {thumbnailUrl ? (
                <Image src={thumbnailUrl} alt="" fill className="object-cover" priority sizes="(max-width: 1024px) 100vw, 640px" />
              ) : (
                <div className="absolute inset-0 grid place-items-center">
                  <BookOpen className="h-10 w-10 text-accent-soft" />
                </div>
              )}
              <div className="absolute left-3.5 bottom-3.5 flex gap-1.5 flex-wrap">
                <span className="bg-accent text-white rounded-full px-3 py-[5px] text-[11px] font-extrabold tracking-[.06em] uppercase">
                  {course.category}
                </span>
                <span className="bg-white rounded-full px-3 py-[5px] text-xs font-bold">{LEVEL_LABELS[course.level]}</span>
              </div>
            </div>

            <div className="p-[clamp(18px,2.6vw,28px)]">
              <h2 className="text-[clamp(22px,2.6vw,26px)] tracking-[-0.02em] font-extrabold leading-[1.2]">{course.title}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{course.shortDescription}</p>

              <div
                className="grid gap-0.5 mt-[18px] bg-[#EEF2F8] rounded-2xl overflow-hidden"
                style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))' }}
              >
                {course.instructorDetail && (
                  <div className="bg-off px-3.5 py-3 flex gap-2.5 items-center">
                    <Avatar name={course.instructorDetail.name} profileImage={course.instructorDetail.photo} className="!size-[34px]" />
                    <div className="min-w-0">
                      <div className="text-xs text-subtle">Instructor</div>
                      <div className="text-sm font-bold truncate">{course.instructorDetail.name}</div>
                    </div>
                  </div>
                )}
                <div className="bg-off px-3.5 py-3">
                  <div className="text-xs text-subtle">Level</div>
                  <div className="text-sm font-bold">{LEVEL_LABELS[course.level]}</div>
                </div>
                <div className="bg-off px-3.5 py-3">
                  <div className="text-xs text-subtle">Content</div>
                  <div className="text-sm font-bold">
                    {course.totals.modules} module{course.totals.modules !== 1 ? 's' : ''} · {course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''}
                  </div>
                </div>
              </div>

              <h3 className="mt-[22px] text-base font-extrabold">What&apos;s included</h3>
              <div
                className="grid gap-x-5 gap-y-2.5 mt-3"
                style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' }}
              >
                {includes.map((item, i) => (
                  <div key={i} className="flex gap-2.5 text-sm leading-[1.45] text-body">
                    <span className="shrink-0 size-[22px] rounded-full bg-mint text-success-text grid place-items-center">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── Order summary ── */}
          <section className={cn(CARD, 'flex-[1_1_340px] min-w-0 p-[clamp(18px,2.4vw,26px)] lg:sticky lg:top-5')}>
            <h2 className="text-xl tracking-[-0.02em] font-extrabold">Order summary</h2>

            <div className="flex flex-col gap-3 mt-4 text-[15px] text-body">
              <div className="flex justify-between gap-3">
                <span>Original price</span>
                <span className="tabular-nums">{formatPrice(originalPrice, { cents: true })}</span>
              </div>
              {hasDiscount && (
                <div className="flex justify-between gap-3 items-center">
                  <span className="flex gap-2 items-center">
                    Discount
                    <span className="bg-sun text-[#3D2C08] rounded-md px-[7px] py-0.5 text-[11px] font-extrabold">{discountPercent}% OFF</span>
                  </span>
                  <span className="text-success-text font-bold tabular-nums">−{formatPrice(discount, { cents: true })}</span>
                </div>
              )}
            </div>

            <div className="border-t-[1.5px] border-dashed border-border-strong my-4" />

            <div className="flex justify-between items-end gap-3">
              <div>
                <div className="text-base font-extrabold">Total</div>
                <div className="text-xs text-subtle mt-0.5">One-time payment · USD</div>
              </div>
              <div className="text-[32px] font-extrabold tracking-[-0.02em] leading-none tabular-nums">
                {formatPrice(course.price, { cents: true })}
              </div>
            </div>

            <div className="mt-5 bg-off border border-[#EEF2F8] rounded-2xl px-3.5 py-3">
              <div className="text-[11px] font-bold tracking-[.1em] text-subtle">ENROLLING AS</div>
              <div className="flex items-center gap-3 mt-2">
                <Avatar name={user.name} profileImage={user.profileImage} className="!size-[38px]" />
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-bold truncate">{user.name}</div>
                  <div className="text-[13px] text-muted truncate">{user.email}</div>
                </div>
                <button type="button" onClick={handleNotYou} className="shrink-0 text-[13px] font-bold text-accent hover:text-accent-hover">
                  Not you?
                </button>
              </div>
            </div>

            {/* Terms — unchecked by default; the whole row toggles it. */}
            <div
              role="checkbox"
              aria-checked={agreed}
              aria-disabled={locked}
              tabIndex={locked ? -1 : 0}
              onClick={() => !locked && setAgreed((a) => !a)}
              onKeyDown={(e) => {
                if (!locked && (e.key === ' ' || e.key === 'Enter')) {
                  e.preventDefault();
                  setAgreed((a) => !a);
                }
              }}
              className={cn('flex gap-3 items-start mt-[18px] min-h-11 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent/40', locked ? 'cursor-default' : 'cursor-pointer')}
            >
              <span
                className={cn(
                  'shrink-0 size-6 rounded-[7px] mt-px grid place-items-center',
                  agreed ? 'bg-accent text-white' : 'bg-white border-[1.5px] border-[#AEB9CA]',
                )}
              >
                {agreed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span className="text-sm leading-relaxed text-body">
                I agree to the{' '}
                <Link href="/terms" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent hover:text-accent-hover">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link href="/terms#payments-and-refunds" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent hover:text-accent-hover">
                  Refund Policy
                </Link>
                , and understand I&apos;ll get immediate access to the course.
              </span>
            </div>

            {redirecting ? (
              <>
                <button
                  type="button"
                  disabled
                  aria-busy="true"
                  className="mt-4 w-full min-h-[54px] rounded-xl bg-accent-hover text-white text-base font-bold cursor-progress flex items-center justify-center gap-3"
                >
                  <span className="pf-spinner size-[18px] border-[2.5px] border-white/35 border-t-white" aria-hidden="true" />
                  Redirecting to secure payment…
                </button>
                <p className="text-[13px] text-muted mt-2 text-center">Please don&apos;t close or refresh this tab.</p>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePay}
                  disabled={!agreed}
                  className={cn(
                    'mt-4 w-full min-h-[54px] rounded-xl text-white text-base font-bold transition-colors',
                    agreed
                      ? 'bg-accent hover:bg-accent-hover shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)]'
                      : 'bg-[#B7CBEE] cursor-not-allowed',
                  )}
                >
                  Continue to secure payment
                </button>
                {!agreed && <p className="text-[13px] text-muted mt-2 text-center">Please accept the terms to continue.</p>}
              </>
            )}

            <div className="flex gap-2.5 items-start mt-4 text-[13px] leading-normal text-muted">
              <Lock className="h-4 w-4 shrink-0 mt-0.5 text-body" strokeWidth={2.2} />
              <span>Payments are processed securely by Stripe. We never see or store your card details.</span>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
