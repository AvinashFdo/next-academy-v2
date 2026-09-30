'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Award, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import ErrorMessage from '@/components/common/ErrorMessage';
import Logo from '@/components/common/Logo';
import Navbar from '@/components/layout/Navbar';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import { getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Certificate {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  fileUrl: string | null;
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

const FRAME_CLASSES = ['bg-tint', 'bg-mint', 'bg-lavender', 'bg-butter'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

// ─── Certificate card ─────────────────────────────────────────────────────────

function CertificateCard({
  cert,
  learnerName,
  frameClass,
}: {
  cert: Certificate;
  learnerName: string;
  frameClass: string;
}) {
  const [isDownloading, setIsDownloading] = useState(false);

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
      link.download = `${cert.certificateNumber}.pdf`;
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
      name: cert.course.title,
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
      <div className={`${frameClass} rounded-[20px] p-[18px]`}>
        <div
          className="bg-white rounded-xl px-6 py-[22px] border border-border"
          style={{ boxShadow: 'inset 0 0 0 6px #fff, inset 0 0 0 7px #DCEAFB' }}
        >
          <div className="flex justify-between items-center">
            <Logo variant="horizontal" tone="color" className="h-[23px] -ml-1" />
            <span className="text-[10px] font-bold tracking-[.12em] text-faint">{cert.certificateNumber}</span>
          </div>
          <div className="text-[10px] font-bold tracking-[.16em] text-accent mt-[18px]">CERTIFICATE OF COMPLETION</div>
          <div className="text-2xl font-extrabold tracking-[-0.02em] mt-1.5">{learnerName}</div>
          <div className="text-xs text-subtle mt-1.5">has successfully completed</div>
          <div className="text-base font-bold mt-0.5">{cert.course.title}</div>
          <div className="flex justify-between items-end mt-[18px] text-[11px] text-subtle">
            <span>Issued {formatDate(cert.issuedAt)}</span>
            <span className="w-10 h-10 rounded-full bg-sun grid place-items-center font-extrabold text-ink text-sm">✓</span>
          </div>
        </div>
      </div>
      <div className="pt-4 px-2 pb-1.5">
        <div className="font-extrabold text-[17px]">{cert.course.title}</div>
        <div className="text-[13px] text-subtle mt-0.5">
          Issued {formatDate(cert.issuedAt)} · {cert.certificateNumber}
        </div>
        <div className="flex gap-2 mt-3.5 flex-wrap">
          <button
            onClick={handleDownload}
            disabled={isDownloading}
            className="flex-1 inline-flex items-center justify-center gap-1.5 border-none bg-accent hover:bg-accent-hover text-white text-sm font-bold px-3.5 py-2.5 rounded-xl whitespace-nowrap transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Download PDF
          </button>
          <button
            onClick={handleLinkedIn}
            className="flex-1 border-[1.5px] border-ink bg-white text-sm font-bold px-3.5 py-2.5 rounded-xl whitespace-nowrap hover:bg-off transition-colors"
          >
            Add to LinkedIn
          </button>
          <button
            onClick={handleCopyLink}
            className="border-[1.5px] border-border-strong bg-white text-sm font-bold px-3.5 py-2.5 rounded-xl hover:bg-off transition-colors"
          >
            Copy link
          </button>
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
        className="bg-ink text-white font-bold text-sm px-[18px] py-2.5 rounded-xl hover:bg-ink-soft transition-colors"
      >
        Continue
      </Link>
    </div>
  );
}

// ─── Page content ─────────────────────────────────────────────────────────────

function CertificatesPageContent() {
  const { user } = useAuth();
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
                <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))' }}>
                  {certificates!.map((cert, i) => (
                    <CertificateCard
                      key={cert.id}
                      cert={cert}
                      learnerName={user?.name ?? ''}
                      frameClass={FRAME_CLASSES[i % FRAME_CLASSES.length]}
                    />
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
                    className="mt-1 bg-ink text-white font-bold text-sm px-5 py-2.5 rounded-xl hover:bg-ink-soft transition-colors"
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
