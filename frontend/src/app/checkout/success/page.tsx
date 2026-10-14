'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { getToken, getUser } from '@/lib/auth';
import { cn, formatPrice, getImageUrl } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import LoadingSpinner from '@/components/common/LoadingSpinner';

// ─── What this page is allowed to believe ────────────────────────────────────
// Landing here (the Stripe success_url) proves NOTHING. Enrolment is created
// only by Stripe's signed webhook. This page polls our API and shows
// "You're enrolled!" only when the API reports `complete` — which it does only
// once the payment is recorded AND the enrolment exists.

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 20_000;

interface SessionCourse {
  title: string;
  thumbnail: string | null;
  category: string;
}

interface SessionResponse {
  status: 'pending' | 'complete' | 'expired' | 'refunded';
  courseSlug?: string;
  course?: SessionCourse;
  receipt?: {
    orderRef: string;
    courseId: string;
    courseTitle: string;
    courseSlug: string;
    courseThumbnail: string | null;
    courseCategory: string;
    lessonCount: number;
    amount: number;
    currency: string;
    paidAt: string | null;
    receiptEmail: string;
  };
  firstLessonId?: string;
  firstLesson?: { id: string; title: string; durationMinutes: number | null } | null;
}

type View = 'checking' | 'pending' | 'confirmed' | 'timedOut';

const longDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '—';

function SuccessContent() {
  const router = useRouter();
  const sessionId = useSearchParams().get('session_id');

  const [view, setView] = useState<View>('checking');
  const [session, setSession] = useState<SessionResponse | null>(null);

  useEffect(() => {
    if (!sessionId) {
      router.replace('/learner/dashboard');
      return;
    }
    if (!getToken() || !getUser()) {
      router.replace(
        `/login?redirect=${encodeURIComponent(`/checkout/success?session_id=${sessionId}`)}`
      );
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    const poll = async () => {
      try {
        const res = await apiGet<SessionResponse>(`/api/payments/session/${encodeURIComponent(sessionId)}`);
        if (!active) return;
        const data = res.data;
        setSession((prev) => ({ ...prev, ...data }));

        if (data.status === 'complete') {
          setView('confirmed');
          return;
        }
        if (data.status === 'refunded') {
          // Paid and then refunded: access has ended, so there is nothing to confirm.
          router.replace(data.courseSlug ? `/courses/${encodeURIComponent(data.courseSlug)}?access=refunded` : '/learner/dashboard');
          return;
        }
        if (data.status === 'expired') {
          router.replace(data.courseSlug ? `/checkout/cancelled?course=${encodeURIComponent(data.courseSlug)}` : '/checkout/cancelled');
          return;
        }
        setView('pending');
      } catch (err) {
        if (!active) return;
        // Unknown or someone else's session — nothing to confirm here.
        if ((err as { response?: { status?: number } })?.response?.status === 404) {
          router.replace('/learner/dashboard');
          return;
        }
        // A network blip shouldn't end the wait; keep trying until the timeout.
        setView((v) => (v === 'checking' ? 'pending' : v));
      }

      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
        setView('timedOut');
        return;
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    };

    poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, router]);

  if (!sessionId || view === 'checking') return <LoadingSpinner fullPage />;

  const user = getUser();
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? '';

  // ── Confirmed ──────────────────────────────────────────────────────────────
  if (view === 'confirmed' && session?.receipt) {
    const r = session.receipt;
    const thumb = getImageUrl(r.courseThumbnail);
    const rows: [string, string][] = [
      ['Amount paid', `${formatPrice(r.amount, { cents: true })} ${r.currency}`],
      ['Date', longDate(r.paidAt)],
      ['Order reference', r.orderRef],
      ['Billed to', r.receiptEmail],
    ];

    return (
      <div className="min-h-[calc(100vh-65px)]" style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #EEF4FC 100%)' }}>
        <main className="max-w-[600px] mx-auto px-4 sm:px-7 pt-[clamp(32px,5vw,56px)] pb-[72px] text-center">
          <div className="relative w-[200px] h-[120px] mx-auto">
            <span className="absolute left-[18px] top-[22px] size-2.5 rounded-[3px] bg-sun rotate-[20deg]" />
            <span className="absolute left-[42px] top-[78px] size-2 rounded-full bg-[#C9DBF7]" />
            <span className="absolute right-6 top-4 size-[9px] rounded-full bg-[#D6CCF6]" />
            <span className="absolute right-4 top-[70px] w-3 h-1.5 rounded-[3px] bg-[#A9DEC3] -rotate-[25deg]" />
            <span className="absolute left-1 top-14 size-1.5 rounded-full bg-star" />
            <span className="absolute right-12 top-[100px] size-[7px] rounded-[2px] bg-sun rotate-[40deg]" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <div className="pf-pop size-[92px] rounded-full bg-mint grid place-items-center">
                <div className="size-[62px] rounded-full bg-success grid place-items-center">
                  <Check className="h-8 w-8 text-white" strokeWidth={3.2} />
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs font-extrabold tracking-[.12em] text-success-text mt-2.5">PAYMENT SUCCESSFUL</div>
          <h1 className="mt-2 text-[clamp(30px,4.4vw,40px)] tracking-[-0.03em] font-extrabold leading-[1.1]">You&apos;re enrolled!</h1>
          <p className="mt-2.5 mx-auto text-base leading-relaxed text-muted max-w-[440px] text-pretty">
            Welcome to {r.courseTitle}{firstName ? `, ${firstName}` : ''}. Your course is ready whenever you are.
          </p>

          <div className="mt-7 bg-white border border-[#E4EAF2] rounded-[24px] p-2 text-left shadow-[0_24px_50px_-34px_rgba(20,35,70,.4)]">
            <div className="flex gap-3.5 items-center bg-tint-strong rounded-[18px] p-2.5">
              <div className="relative w-[76px] h-[58px] rounded-xl overflow-hidden bg-tint-mid shrink-0">
                {thumb && <Image src={thumb} alt="" fill sizes="76px" className="object-cover" />}
              </div>
              <div className="min-w-0">
                {r.courseCategory && <div className="text-[11px] font-bold tracking-[.1em] text-accent-deep uppercase">{r.courseCategory}</div>}
                <div className="font-extrabold text-base mt-0.5">{r.courseTitle}</div>
                <div className="text-[13px] text-body mt-0.5">
                  Lifetime access · {r.lessonCount} lesson{r.lessonCount !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
            <div className="px-3.5 pt-1.5 pb-2">
              {rows.map(([k, v], i) => (
                <div key={k} className={cn('flex justify-between gap-4 py-3 text-sm', i > 0 && 'border-t border-[#EEF2F8]')}>
                  <span className="text-subtle shrink-0">{k}</span>
                  <span className="font-bold text-right min-w-0 break-words tabular-nums">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 mt-[22px]">
            <Link
              href={`/learner/courses/${r.courseId}/learn`}
              className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'flex-[1_1_200px]')}
            >
              Start learning <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/learner/dashboard"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'flex-[1_1_200px] bg-white hover:bg-header')}
            >
              Go to dashboard
            </Link>
          </div>

          {session.firstLesson && (
            <div className="text-[13px] text-subtle mt-3.5">
              Up next: Lesson 1 · {session.firstLesson.title}
              {session.firstLesson.durationMinutes ? ` (${session.firstLesson.durationMinutes} min)` : ''}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ── Pending (and the timed-out fallback) ──────────────────────────────────
  const thumb = getImageUrl(session?.course?.thumbnail ?? null);
  const steps: { t: string; state: 'done' | 'active' | 'todo' }[] = [
    { t: 'Payment submitted', state: 'done' },
    { t: 'Confirming your enrolment', state: 'active' },
    { t: 'Preparing your course', state: 'todo' },
  ];

  return (
    <div className="min-h-[calc(100vh-65px)]" style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #EEF4FC 100%)' }}>
      <main className="max-w-[600px] mx-auto px-4 sm:px-7 pt-[clamp(32px,5vw,56px)] pb-[72px] text-center">
        <div className="flex justify-center pt-5">
          <span
            className="pf-spinner pf-spinner-lg size-14 border-[5px] border-tint-strong border-t-accent"
            role="status"
            aria-label="Confirming your payment"
          />
        </div>
        <h1 className="mt-[26px] text-[clamp(26px,3.8vw,34px)] tracking-[-0.03em] font-extrabold leading-[1.15]">
          Confirming your payment…
        </h1>
        <p className="mt-2.5 mx-auto text-base leading-relaxed text-muted max-w-[420px] text-pretty">
          This usually takes a few seconds. Please keep this page open.
        </p>

        <div className="mt-7 bg-white border border-[#E4EAF2] rounded-[24px] p-5 text-left">
          {steps.map((s) => (
            <div key={s.t} className="flex gap-3.5 items-center py-2">
              <span
                className={cn(
                  'shrink-0 size-7 rounded-full grid place-items-center text-[13px] font-extrabold',
                  s.state === 'done' && 'bg-success text-white',
                  s.state === 'active' && 'bg-tint-strong text-accent',
                  s.state === 'todo' && 'bg-white border-[1.5px] border-border-strong text-faint',
                )}
              >
                {s.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3.2} /> : s.state === 'active' ? '•' : ''}
              </span>
              <span className={cn('text-[15px]', s.state === 'todo' ? 'font-medium text-faint' : 'font-bold text-ink')}>{s.t}</span>
            </div>
          ))}
          <div className="border-t border-[#EEF2F8] mt-3 mb-1" />
          <div className="flex gap-3.5 items-center pt-2.5">
            <div className="relative w-16 h-12 rounded-[10px] overflow-hidden bg-tint-strong shrink-0 opacity-85">
              {thumb && <Image src={thumb} alt="" fill sizes="64px" className="object-cover" />}
            </div>
            <div className="flex-1 min-w-0">
              {session?.course?.title ? (
                <div className="font-bold text-[15px] truncate">{session.course.title}</div>
              ) : (
                <div className="h-3.5 w-3/5 rounded-md bg-[#EEF2F8]" />
              )}
              <div className="h-2.5 w-[55%] rounded-md bg-[#EEF2F8] mt-2" />
            </div>
            <div className="w-[60px] h-3.5 rounded-md bg-[#EEF2F8]" />
          </div>
        </div>

        <p className="mt-[18px] mx-auto text-[13px] leading-relaxed text-subtle max-w-[440px]">
          {view === 'timedOut'
            ? "This is taking longer than usual. You don't need to pay again — your course will appear in your dashboard as soon as your payment is confirmed, and your receipt will be in your purchase history."
            : "Taking longer than usual? Your course will appear in your dashboard as soon as it's confirmed, and your receipt will be in your purchase history."}
        </p>

        {view === 'timedOut' && (
          <Link
            href="/learner/dashboard"
            className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-5 bg-white hover:bg-header')}
          >
            Go to dashboard
          </Link>
        )}
      </main>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<LoadingSpinner fullPage />}>
      <SuccessContent />
    </Suspense>
  );
}
