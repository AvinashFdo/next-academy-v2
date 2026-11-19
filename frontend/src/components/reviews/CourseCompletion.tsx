'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { toast } from 'sonner';
import { Award, Check, Download, Link2, Loader2, Share2, Star } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import ReviewModal from '@/components/reviews/ReviewModal';
import { StarInput } from '@/components/reviews/StarRating';
import { downloadFile } from '@/lib/download';
import { apiGet } from '@/lib/api';
import { cn, formatDateLong, getImageUrl } from '@/lib/utils';

interface Certificate {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  recipientName: string;
  courseTitleSnapshot: string;
  ready: boolean;
  course: { id: string };
}

// Shown once, when the last lesson or assessment is done. Certificate on the left, a prompt
// to review on the right (hidden if the learner already reviewed this course).
export default function CourseCompletion({
  course,
  firstName,
  onClose,
}: {
  course: { id: string; slug: string; title: string; thumbnail: string | null };
  firstName: string;
  onClose: () => void;
}) {
  const [cert, setCert] = useState<Certificate | null | undefined>(undefined); // undefined: loading
  const [hasReview, setHasReview] = useState<boolean | null>(null);
  const [stars, setStars] = useState(0);
  const [modal, setModal] = useState(false);
  const [later, setLater] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet<{ certificates: Certificate[] }>('/api/certificates/me')
      .then((res) => active && setCert(res.data.certificates.find((c) => c.course.id === course.id) ?? null))
      .catch(() => active && setCert(null));
    apiGet<{ review: unknown }>(`/api/courses/${course.id}/reviews/mine`)
      .then((res) => active && setHasReview(!!res.data.review))
      .catch(() => active && setHasReview(true)); // can't tell: don't nag
    return () => { active = false; };
  }, [course.id]);

  const verifyUrl = cert ? `${window.location.origin}/certificates/verify/${cert.certificateNumber}` : '';
  const thumb = cert ? getImageUrl(`/api/certificates/verify/${encodeURIComponent(cert.certificateNumber)}/thumbnail.png`) : null;

  const download = async () => {
    if (!cert) return;
    setDownloading(true);
    try {
      await downloadFile(`/api/certificates/${cert.id}/download`, `Certificate-${cert.certificateNumber}.pdf`);
    } catch {
      toast.error('Download failed. Please try again.', { duration: 6000 });
    } finally {
      setDownloading(false);
    }
  };
  const linkedIn = () => {
    if (!cert) return;
    const issued = new Date(cert.issuedAt);
    const params = new URLSearchParams({
      startTask: 'CERTIFICATION_NAME', name: cert.courseTitleSnapshot, certUrl: verifyUrl, certId: cert.certificateNumber,
      issueYear: String(issued.getFullYear()), issueMonth: String(issued.getMonth() + 1),
    });
    window.open(`https://www.linkedin.com/profile/add?${params.toString()}`, '_blank', 'noopener,noreferrer');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      toast.success('Verification link copied');
    } catch {
      toast.error('Could not copy link');
    }
  };

  const showReviewCard = hasReview === false || reviewed;

  return (
    <main className="min-h-[calc(100vh-64px)] bg-gradient-to-b from-white to-tint px-4 pb-16 pt-10 sm:px-7 sm:pt-14">
      <div className="mx-auto max-w-[1000px]">
        <div className="flex flex-col items-center text-center">
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-[20px] bg-mint text-success-text"><Check className="size-8" strokeWidth={3} /></span>
          <p className="eyebrow mt-5">Course complete</p>
          <h1 className="heading-title mt-2 !text-[clamp(30px,4vw,44px)]">You&rsquo;ve completed {course.title}</h1>
          <p className="mt-3 max-w-[520px] text-[17px] leading-relaxed text-body">
            Well done, {firstName}. Your certificate is ready to download and share.
          </p>
        </div>

        <div className={cn('mt-9 grid gap-5', showReviewCard && 'md:grid-cols-2')}>
          <section aria-label="Your certificate" className="rounded-frame border border-border bg-white p-3">
            <div className="grid place-items-center rounded-[20px] bg-off p-[18px]">
              {cert?.ready && thumb && !imageFailed ? (
                <Image src={thumb} alt={`Certificate of completion for ${cert.recipientName}`} width={400} height={283} unoptimized onError={() => setImageFailed(true)} className="block h-auto w-full max-w-[400px] rounded-md shadow-card" />
              ) : (
                <div className="grid aspect-[480/339] w-full max-w-[400px] place-items-center rounded-md border border-border bg-white px-6 text-center">
                  <div>
                    {cert === undefined || (cert && !cert.ready) ? <Loader2 className="mx-auto size-5 animate-spin text-accent" aria-hidden="true" /> : <Award className="mx-auto size-6 text-accent" aria-hidden="true" />}
                    <p className="mt-2 text-sm font-bold">{cert === null ? 'Your certificate will appear on your Certificates page' : 'Your certificate is being prepared'}</p>
                  </div>
                </div>
              )}
            </div>
            <div className="px-2 pb-1.5 pt-4">
              <div className="text-[17px] font-extrabold">Certificate of completion</div>
              <div className="mt-0.5 text-[13px] text-subtle">{cert ? `Issued ${formatDateLong(cert.issuedAt)} · ${cert.certificateNumber}` : 'Issued when your course is complete'}</div>
              <div className="mt-3.5 flex gap-2">
                <Button type="button" onClick={download} disabled={!cert?.ready || downloading} className="flex-1">
                  {downloading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}Download PDF
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" variant="outline" disabled={!cert} aria-label="Share this certificate" />}>
                    <Share2 aria-hidden="true" />Share
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={linkedIn}><Award />Add to LinkedIn</DropdownMenuItem>
                    <DropdownMenuItem onClick={copy}><Link2 />Copy verification link</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </section>

          {showReviewCard && (
            <section aria-label="Review this course" className="flex flex-col rounded-frame bg-butter p-7">
              {reviewed ? (
                <>
                  <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-white text-success-text"><Check className="size-6" strokeWidth={3} /></span>
                  <h2 className="mt-4 text-2xl font-extrabold tracking-[-0.02em]">Thanks for your review!</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-body">It helps other learners choose the right course. You can see, edit or delete it on the course page at any time.</p>
                  <Link href={`/courses/${course.slug}#reviews`} className={cn(buttonVariants({ variant: 'dark' }), 'mt-auto self-start')}>View your review</Link>
                </>
              ) : later ? (
                <>
                  <h2 className="text-2xl font-extrabold tracking-[-0.02em]">How was the course?</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-body">You can leave a review whenever you&rsquo;re ready from your dashboard or the course page.</p>
                </>
              ) : (
                <>
                  <h2 className="text-2xl font-extrabold tracking-[-0.02em]">How was the course?</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-body">Your review helps other learners choose the right course.</p>
                  <div className="mt-5">
                    <StarInput value={stars} size={48} showLabel={false} onChange={(n) => { setStars(n); setModal(true); }} />
                    <p className="mt-1 text-[13px] text-subtle">Tap a star to start your review</p>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2.5 pt-6">
                    <Button type="button" variant="dark" onClick={() => setModal(true)}><Star aria-hidden="true" />Write a review</Button>
                    <Button type="button" variant="ghost" onClick={() => setLater(true)}>Maybe later</Button>
                  </div>
                </>
              )}
            </section>
          )}
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/learner/dashboard" className={buttonVariants({ variant: 'outline-light' })}>Back to my dashboard</Link>
          <Link href="/catalog" className={buttonVariants({ variant: 'outline-light' })}>Browse more courses</Link>
          <Button type="button" variant="ghost" onClick={onClose}>Review the course content</Button>
        </div>
      </div>

      <ReviewModal
        open={modal}
        onOpenChange={setModal}
        course={course}
        initialRating={stars}
        onSaved={() => { setReviewed(true); window.dispatchEvent(new Event('reviews:mine-changed')); }}
      />
    </main>
  );
}
