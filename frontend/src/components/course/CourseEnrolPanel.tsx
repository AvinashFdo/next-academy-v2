'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import { toast } from 'sonner';
import { REFUNDED_ACCESS_MESSAGE } from '@/lib/courseAccess';
import { BookOpen, Check } from 'lucide-react';
import { getImageUrl, formatPrice } from '@/lib/utils';
import ProgressBar from '@/components/common/ProgressBar';
import EnrollButton from './EnrollButton';
import { useEnrolmentStatus } from './useEnrolmentStatus';

interface CourseEnrolPanelProps {
  course: {
    id: string;
    slug: string;
    title: string;
    type: 'FREE' | 'PAID';
    price: number;
    compareAtPrice: number | null;
    category: string;
    thumbnail: string | null;
    ratingAvg: number;
    lessons: { id: string; title: string }[];
    includes: string[];
  };
}

// The course page's enrol card (desktop/tablet) and sticky bottom bar (mobile,
// < 768px). The page itself is server-rendered and cacheable, so who the
// visitor is and whether they are enrolled is resolved here on the client —
// once, and shared by the card and the bar.
export default function CourseEnrolPanel({ course }: CourseEnrolPanelProps) {
  const status = useEnrolmentStatus(course.id);
  const { state, enrolment } = status;
  const isPaid = course.type === 'PAID';
  const hasDiscount = isPaid && !!course.compareAtPrice && course.compareAtPrice > course.price;
  const discountPercent = hasDiscount
    ? Math.round(((course.compareAtPrice! - course.price) / course.compareAtPrice!) * 100)
    : 0;
  const isEnrolled = state === 'enrolled';
  const wasRefunded = state === 'not-enrolled' && !!status.refunded;
  const thumbnailUrl = getImageUrl(course.thumbnail);

  // The player sends a refunded learner here with ?access=refunded: say why, once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('access') !== 'refunded') return;
    toast.info(REFUNDED_ACCESS_MESSAGE, { duration: 8000 });
    params.delete('access');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }, []);

  const totalLessons = course.lessons.length;
  const lessonsDone = Math.min(enrolment?.lessonsCompleted ?? 0, totalLessons);
  const lessonsToGo = Math.max(0, totalLessons - lessonsDone);
  const progress = Math.round(enrolment?.progress ?? 0);

  // "Continue with Lesson N · title" — the last lesson they opened, else lesson 1.
  const lastIndex = enrolment?.lastLessonId ? course.lessons.findIndex((l) => l.id === enrolment.lastLessonId) : -1;
  const resumeIndex = lastIndex >= 0 ? lastIndex : 0;
  const resumeLesson = course.lessons[resumeIndex];

  const helper =
    state === 'guest' && isPaid ? 'Opens sign-in, then straight to checkout'
    : state === 'not-enrolled' && isPaid ? 'Review your order before paying'
    : !isPaid && !isEnrolled ? 'No payment needed'
    : null;

  const commonButtonProps = {
    courseId: course.id,
    courseSlug: course.slug,
    courseType: course.type,
    price: course.price,
    compareAtPrice: course.compareAtPrice,
    title: course.title,
    category: course.category,
    thumbnail: course.thumbnail,
    rating: course.ratingAvg,
    lessonsCount: totalLessons,
    status,
  };

  return (
    <>
      {/* Price card — sticky on desktop only (lg+); from md up it's a normal block
          that sits above the tab content. `items-start` on the flex parent (not
          the default `stretch`) and no `overflow` on any ancestor are both
          required for `position: sticky` to take effect on a flex child.
          Hidden below 768px, where the bottom bar below replaces it. */}
      <aside className="hidden md:block flex-[0_1_360px] min-w-[300px] w-full lg:sticky lg:top-[84px] lg:self-start z-[5] bg-white rounded-[24px] shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)] border border-border overflow-hidden">
        <div className="relative h-[150px] lg:h-[190px] bg-tint-strong">
          {thumbnailUrl ? (
            <Image src={thumbnailUrl} alt={course.title} fill className="object-cover" priority sizes="360px" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <BookOpen className="h-10 w-10 text-accent-soft" />
            </div>
          )}
          {isEnrolled && (
            <span className="absolute left-3.5 top-3.5 bg-white text-success-text rounded-full px-3 py-1.5 text-xs font-extrabold">
              ✓ You&apos;re enrolled
            </span>
          )}
        </div>

        <div className="p-5">
          {isEnrolled ? (
            <div>
              <div className="text-[15px] font-bold">{progress}% complete</div>
              <ProgressBar value={progress} className="mt-2" />
              <div className="text-[13px] text-subtle mt-2">
                {lessonsToGo} of {totalLessons} lesson{totalLessons !== 1 ? 's' : ''} to go
              </div>
            </div>
          ) : (
            <div className="flex items-baseline gap-2.5 flex-wrap">
              {!isPaid ? (
                <span className="text-[34px] font-extrabold tracking-[-0.02em] text-ink">Free</span>
              ) : (
                <>
                  <span className="text-[34px] font-extrabold tracking-[-0.02em] text-ink">{formatPrice(course.price)}</span>
                  {hasDiscount && (
                    <>
                      <span className="text-base text-faint line-through">{formatPrice(course.compareAtPrice!)}</span>
                      <span className="bg-sun rounded-md px-[7px] py-0.5 text-[11px] font-extrabold">{discountPercent}% OFF</span>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {wasRefunded && (
            <p className="mt-3 rounded-[12px] bg-off px-3.5 py-2.5 text-[13px] leading-[1.5] text-muted">
              Your previous purchase was refunded. You can buy this course again at any time.
            </p>
          )}

          <EnrollButton {...commonButtonProps} layout="card" />

          {isEnrolled && resumeLesson ? (
            <p className="text-[13px] text-subtle text-center mt-2.5">
              {progress > 0 ? 'Continue with' : 'Start with'} Lesson {resumeIndex + 1} · {resumeLesson.title}
            </p>
          ) : helper ? (
            <p className="text-[13px] text-subtle text-center mt-2.5">{helper}</p>
          ) : null}

          {!isEnrolled && course.includes.length > 0 && (
            <div className="flex flex-col gap-2 mt-4 pt-4 border-t border-[#EEF2F8]">
              {course.includes.map((item, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-body">
                  <Check className="h-4 w-4 text-success shrink-0" strokeWidth={3} />
                  {item}
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile sticky bottom bar (< 768px). Not shown for staff or while the
          visitor's state is still resolving, so it never flashes the wrong CTA. */}
      {state !== 'loading' && state !== 'staff' && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-white border border-border rounded-t-[20px] shadow-[0_-12px_30px_-18px_rgba(20,35,70,.3)] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-center gap-3.5">
          <div className="flex-1 min-w-0">
            {isEnrolled ? (
              <>
                <div className="text-[15px] font-extrabold text-success-text">✓ Enrolled</div>
                <div className="text-xs text-subtle">{progress}% complete</div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[22px] font-extrabold">{isPaid ? formatPrice(course.price) : 'Free'}</span>
                  {hasDiscount && <span className="text-[13px] text-faint line-through">{formatPrice(course.compareAtPrice!)}</span>}
                </div>
                <div className="text-xs text-subtle">{wasRefunded ? 'Your previous purchase was refunded' : 'Lifetime access · Certificate'}</div>
              </>
            )}
          </div>
          <EnrollButton {...commonButtonProps} layout="bar" />
        </div>
      )}
    </>
  );
}
