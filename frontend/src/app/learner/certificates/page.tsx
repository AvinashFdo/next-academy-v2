'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Award, Download, Link2, Loader2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import ErrorMessage from '@/components/common/ErrorMessage';
import Navbar from '@/components/layout/Navbar';
import { apiGet } from '@/lib/api';
import { getImageUrl, cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Certificate {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  fileUrl: string | null;
  /** What the certificate says (fixed when it was issued). */
  recipientName: string;
  courseTitleSnapshot: string;
  /** False while the PDF is being prepared. */
  ready: boolean;
  course: { id: string; title: string; slug: string; thumbnail: string | null };
}

interface EnrollmentSummary {
  courseId: string;
  progress: number;
  lessonNumber: number;
  totalLessons: number;
  course: { title: string; thumbnail: string | null };
}

interface DashboardStatsSlice {
  enrollments: EnrollmentSummary[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

// ─── Certificate card ─────────────────────────────────────────────────────────

function CertificateCard({ cert }: { cert: Certificate }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const thumbnail = getImageUrl(`/api/certificates/verify/${encodeURIComponent(cert.certificateNumber)}/thumbnail.png`);

  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/certificates/verify/${cert.certificateNumber}`
      : `/certificates/verify/${cert.certificateNumber}`;

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const res = await apiGet<Blob>(`/api/certificates/${cert.id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `Certificate-${cert.certificateNumber}.pdf`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed. Please try again.', { duration: 6000 });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleLinkedIn = () => {
    const issued = new Date(cert.issuedAt);
    const params = new URLSearchParams({
      startTask: 'CERTIFICATION_NAME',
      name: cert.courseTitleSnapshot,
      certUrl: verifyUrl,
      certId: cert.certificateNumber,
      issueYear: String(issued.getFullYear()),
      issueMonth: String(issued.getMonth() + 1),
    });
    window.open(`https://www.linkedin.com/profile/add?${params.toString()}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      toast.success('Verification link copied');
    } catch {
      toast.error('Could not copy link');
    }
  };

  return (
    <article className="bg-white border border-border rounded-[26px] p-3">
      <div className="bg-header rounded-[20px] p-[18px] grid place-items-center">
        {cert.ready && !imageFailed && thumbnail ? (
          <Image
            src={thumbnail}
            alt={`Certificate of completion for ${cert.recipientName}, ${cert.courseTitleSnapshot}`}
            width={328}
            height={232}
            unoptimized
            className="block w-[328px] max-w-full h-auto rounded-[6px] shadow-[0_18px_36px_-20px_rgba(20,35,70,.45)]"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="w-[328px] max-w-full aspect-[480/339] rounded-[6px] bg-white border border-border grid place-items-center text-center px-6">
            <div>
              <Loader2 className={cn('h-5 w-5 mx-auto text-accent', cert.ready ? 'hidden' : 'animate-spin')} aria-hidden="true" />
              <p className="text-sm font-bold mt-2">{cert.ready ? 'Preview unavailable' : 'Your certificate is being prepared'}</p>
              {!cert.ready && <p className="text-xs text-subtle mt-1">It will appear here shortly.</p>}
            </div>
          </div>
        )}
      </div>
      <div className="pt-4 px-2 pb-1.5">
        <div className="font-extrabold text-[17px]">{cert.courseTitleSnapshot}</div>
        <div className="text-[13px] text-subtle mt-0.5">
          Issued {formatDate(cert.issuedAt)} · {cert.certificateNumber}
        </div>
        <div className="flex gap-2 mt-3.5">
          <Button variant="primary" onClick={handleDownload} disabled={isDownloading || !cert.ready} className="flex-1">
            {isDownloading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            Download PDF
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'flex-1 bg-white')}
              aria-label="Share this certificate"
            >
              <Share2 aria-hidden="true" />
              Share
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleLinkedIn}>
                <Award /> Add to LinkedIn
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleCopyLink}>
                <Link2 /> Copy verification link
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}

// ─── On-your-way row ──────────────────────────────────────────────────────────

function OnTheWayRow({ enrollment }: { enrollment: EnrollmentSummary }) {
  const thumbUrl = getImageUrl(enrollment.course.thumbnail);
  const lessonsToGo = Math.max(0, enrollment.totalLessons - enrollment.lessonNumber);

  return (
    <div className="bg-white rounded-[20px] p-3 flex items-center gap-4 flex-wrap">
      <div className="relative w-[88px] h-16 rounded-xl overflow-hidden bg-tint-strong flex-none">
        {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="88px" />}
      </div>
      <div className="flex-[1_1_220px] min-w-0">
        <div className="font-bold text-base">{enrollment.course.title}</div>
        <div className="flex items-center gap-2.5 mt-2">
          <span className="flex-1 max-w-[260px] h-1.5 rounded-full bg-track overflow-hidden">
            <span className="block h-full bg-accent" style={{ width: `${enrollment.progress}%` }} />
          </span>
          <span className="text-[13px] text-subtle whitespace-nowrap">
            {lessonsToGo} lesson{lessonsToGo !== 1 ? 's' : ''} to go
          </span>
        </div>
      </div>
      <Link
        href={`/learner/courses/${enrollment.courseId}/learn`}
        className={buttonVariants({ variant: 'dark', size: 'sm' })}
      >
        Continue
      </Link>
    </div>
  );
}

// ─── Page content ─────────────────────────────────────────────────────────────

function CertificatesPageContent() {
  const [certificates, setCertificates] = useState<Certificate[] | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [certRes, statsRes] = await Promise.all([
          apiGet<{ certificates: Certificate[] }>('/api/certificates/me'),
          apiGet<DashboardStatsSlice>('/api/enrollments/me/stats'),
        ]);
        if (!active) return;
        setCertificates(certRes.data.certificates);
        setEnrollments(statsRes.data.enrollments);
      } catch {
        if (active) setError('Failed to load your certificates');
      }
    })();

    return () => {
      active = false;
    };
  }, [fetchKey]);

  const onTheWay = useMemo(
    () => [...(enrollments ?? [])].filter((e) => e.progress < 100).sort((a, b) => b.progress - a.progress),
    [enrollments]
  );

  const isLoading = certificates === null || enrollments === null;

  if (error) {
    return (
      <>
        <Navbar />
        <div className="pt-16 flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
        </div>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div className="pt-16 bg-off min-h-screen">
        {/* Hero — tinted angled band */}
        <section className="relative bg-white">
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(120deg,#DCEAFB 0%,#EFF5FD 55%,#FFF3DF 100%)',
              clipPath: 'polygon(0 0,100% 0,100% 82%,0 100%)',
            }}
          />
          <div className="relative max-w-[1240px] mx-auto px-7 pt-11 pb-20 flex justify-between items-end gap-5 flex-wrap">
            <div>
              <h1 className="text-[clamp(36px,4.4vw,56px)] tracking-[-0.035em] font-extrabold text-balance">
                My certificates
              </h1>
              <p className="mt-2.5 text-[17px] text-body max-w-[520px] text-pretty">
                Download, share, or add them to your LinkedIn profile.
              </p>
            </div>
            {!isLoading && (
              <div className="flex gap-2.5">
                <div className="bg-white rounded-2xl px-[18px] py-3">
                  <div className="text-2xl font-extrabold">{certificates!.length}</div>
                  <div className="text-[13px] text-subtle">Earned</div>
                </div>
                <div className="bg-white rounded-2xl px-[18px] py-3">
                  <div className="text-2xl font-extrabold">{onTheWay.length}</div>
                  <div className="text-[13px] text-subtle">In progress</div>
                </div>
              </div>
            )}
          </div>
        </section>

        {isLoading ? (
          <div className="flex justify-center py-24">
            <Loader2 className="h-7 w-7 animate-spin text-accent" />
          </div>
        ) : (
          <>
            <section className="max-w-[1240px] mx-auto px-7 pt-3 pb-10">
              {certificates!.length > 0 ? (
                <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 380px), 1fr))' }}>
                  {certificates!.map((cert) => (
                    <CertificateCard key={cert.id} cert={cert} />
                  ))}
                </div>
              ) : (
                <div className="bg-white rounded-[28px] p-10 flex flex-col items-center text-center gap-3">
                  <span className="size-12 rounded-2xl bg-tint grid place-items-center">
                    <Award className="h-5 w-5 text-accent" />
                  </span>
                  <div>
                    <p className="text-lg font-bold">No certificates yet</p>
                    <p className="text-sm text-body mt-1">Complete a course to earn your first certificate.</p>
                  </div>
                  <Link
                    href="/learner/dashboard"
                    className={cn(buttonVariants({ variant: 'dark', size: 'md' }), 'mt-1')}
                  >
                    Go to my courses
                  </Link>
                </div>
              )}
            </section>

            {onTheWay.length > 0 && (
              <section className="bg-off">
                <div className="max-w-[1240px] mx-auto px-7 pt-[50px] pb-[70px]">
                  <h2 className="text-[26px] tracking-[-0.02em] font-extrabold">On your way</h2>
                  <p className="mt-1.5 text-[15px] text-muted">Finish these courses to earn your next certificates.</p>
                  <div className="flex flex-col gap-3 mt-5">
                    {onTheWay.map((e) => (
                      <OnTheWayRow key={e.courseId} enrollment={e} />
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function LearnerCertificatesPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <CertificatesPageContent />
    </RequireAuth>
  );
}
