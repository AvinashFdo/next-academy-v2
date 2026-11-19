'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { cn, formatPrice, getImageUrl } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import type { CourseDetail } from '@/app/(public)/courses/[slug]/page';

import PageSkeleton from '@/components/common/PageSkeleton';
// Calm, not an error page: no red, no warning icons. Nothing here changes any
// data — a cancelled checkout simply leaves the (unpaid) attempt to expire.

function CancelledContent() {
  const slug = useSearchParams().get('course');
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [resolved, setResolved] = useState(!slug);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    apiGet<{ course: CourseDetail }>(`/api/courses/slug/${encodeURIComponent(slug)}`)
      .then((res) => { if (active) setCourse(res.data.course); })
      .catch(() => { /* missing / invalid course → fall back to the generic buttons */ })
      .finally(() => { if (active) setResolved(true); });
    return () => { active = false; };
  }, [slug]);

  if (!resolved) return <PageSkeleton variant="focus" />;

  const thumb = getImageUrl(course?.thumbnail ?? null);
  const hasDiscount = !!course && !!course.compareAtPrice && course.compareAtPrice > course.price;

  return (
    <main className="max-w-[560px] mx-auto px-4 sm:px-7 pt-[clamp(40px,6vw,72px)] pb-20 text-center">
      <div className="size-[84px] rounded-full bg-tint grid place-items-center mx-auto">
        <RotateCcw className="h-[34px] w-[34px] text-accent" strokeWidth={2.2} />
      </div>
      <h1 className="mt-[22px] text-[clamp(26px,3.8vw,34px)] tracking-[-0.03em] font-extrabold leading-[1.15] text-balance">
        Your payment wasn&apos;t completed
      </h1>
      <p className="mt-2.5 mx-auto text-base leading-relaxed text-muted max-w-[420px] text-pretty">
        You haven&apos;t been charged. Your course is still here whenever you&apos;re ready.
      </p>

      {course && (
        <div className="mt-[26px] flex gap-3.5 items-center bg-white border border-border rounded-[20px] p-2.5 text-left">
          <div className="relative w-[76px] h-[58px] rounded-xl overflow-hidden bg-tint-strong shrink-0">
            {thumb && <Image src={thumb} alt="" fill sizes="76px" className="object-cover" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold tracking-[.1em] text-accent uppercase truncate">{course.category}</div>
            <div className="font-extrabold text-base mt-0.5 truncate">{course.title}</div>
            <div className="text-[13px] text-subtle mt-0.5 truncate">
              {course.instructorDetail ? `${course.instructorDetail.name} · ` : ''}
              {course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''}
            </div>
          </div>
          <div className="shrink-0 text-right pr-1.5">
            <div className="text-lg font-extrabold">{formatPrice(course.price)}</div>
            {hasDiscount && <div className="text-[13px] text-faint line-through">{formatPrice(course.compareAtPrice!)}</div>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 mt-[22px]">
        {course ? (
          <>
            <Link
              href={`/checkout/${course.slug}`}
              className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'flex-[1_1_200px]')}
            >
              Try again
            </Link>
            <Link
              href={`/courses/${course.slug}`}
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'flex-[1_1_200px] bg-white hover:bg-header')}
            >
              Back to course
            </Link>
          </>
        ) : (
          <Link
            href="/catalog"
            className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'flex-1')}
          >
            Browse courses
          </Link>
        )}
      </div>

      <p className="mt-5 text-sm text-subtle">
        Having trouble paying?{' '}
        <Link href="/contact" className="font-bold text-accent hover:text-accent-hover">Contact support</Link>{' '}
        and we&apos;ll help you enrol.
      </p>
    </main>
  );
}

export default function CheckoutCancelledPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="focus" />}>
      <CancelledContent />
    </Suspense>
  );
}
