import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BadgeCheck, SearchX, ShieldOff } from 'lucide-react';
import Logo from '@/components/common/Logo';

// Public, server-rendered certificate check — the target of the learner's
// "Add to LinkedIn" and "Copy link" buttons. It only ever shows what the
// backend's verify endpoint returns (name, course, date, number): never an
// email or user id. Revoked and unknown numbers look identical to a visitor.

interface VerifiedCertificate {
  status: 'VALID';
  certificateNumber: string;
  learnerName: string;
  courseTitle: string;
  issuedAt: string;
}

// A revoked certificate is reported as such, with only its number and course:
// never the learner's name.
interface RevokedCertificate {
  status: 'REVOKED';
  certificateNumber: string;
  courseTitle: string;
}

// Fetched fresh every time so a revoked certificate stops verifying straight away.
const getCertificate = cache(async (number: string): Promise<VerifiedCertificate | RevokedCertificate | null> => {
  // Certificate numbers are short (ALL-2026-123456); anything else can't match.
  if (!/^[A-Za-z0-9-]{3,40}$/.test(number)) return null;

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${apiUrl}/api/certificates/verify/${encodeURIComponent(number)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.status === 'REVOKED') {
      if (!data.certificateNumber || !data.courseTitle) return null;
      return { status: 'REVOKED', certificateNumber: String(data.certificateNumber), courseTitle: String(data.courseTitle) };
    }
    if (!data?.certificateNumber || !data?.learnerName || !data?.courseTitle) return null;
    return {
      status: 'VALID',
      certificateNumber: String(data.certificateNumber),
      learnerName: String(data.learnerName),
      courseTitle: String(data.courseTitle),
      issuedAt: String(data.issuedAt),
    };
  } catch {
    // Network or server trouble reads the same as "not found" to the visitor.
    return null;
  }
});

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

type PageProps = { params: Promise<{ number: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { number } = await params;
  const cert = await getCertificate(number);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

  const valid = cert?.status === 'VALID' ? cert : null;
  const title = valid
    ? `Verified certificate: ${valid.courseTitle}`
    : cert
      ? 'Certificate revoked'
      : 'Certificate verification';
  const description = valid
    ? `${valid.learnerName} completed ${valid.courseTitle} with Altitude Learning Lab. Certificate number ${valid.certificateNumber}, issued ${longDate(valid.issuedAt)}.`
    : 'Check a certificate issued by Altitude Learning Lab.';

  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    // Learners' names are on this page, so keep it out of search engines.
    robots: { index: false, follow: false },
    openGraph: {
      type: 'website',
      siteName: 'Altitude Learning Lab',
      title,
      description,
      images: [{ url: '/brand/altitude-vertical.png', alt: 'Altitude Learning Lab' }],
    },
    twitter: { card: 'summary', title, description },
  };
}

export default async function VerifyCertificatePage({ params }: PageProps) {
  const { number } = await params;
  const cert = await getCertificate(number);

  return (
    <main className="bg-off min-h-[calc(100vh-4rem)] px-4 sm:px-7 py-[clamp(36px,6vw,72px)]">
      <div className="max-w-[620px] mx-auto">
        {cert?.status === 'REVOKED' ? (
          <div className="text-center pt-6 sm:pt-10">
            <div className="size-[84px] rounded-full bg-danger-bg grid place-items-center mx-auto">
              <ShieldOff className="h-[34px] w-[34px] text-danger" strokeWidth={2.2} aria-hidden="true" />
            </div>
            <h1 className="mt-[22px] text-[clamp(26px,4vw,34px)] font-extrabold tracking-[-0.03em] leading-[1.15] text-balance">
              This certificate has been revoked
            </h1>
            <p className="mt-2.5 mx-auto max-w-[440px] text-base leading-relaxed text-muted text-pretty">
              Altitude Learning Lab has withdrawn this certificate, so it no longer proves completion of the course.
            </p>
            <dl className="mt-7 mx-auto max-w-[460px] bg-white border border-border rounded-[20px] px-5 py-4 text-left grid gap-3 text-sm">
              <div>
                <dt className="text-[11px] font-bold tracking-[.1em] text-subtle">CERTIFICATE NUMBER</dt>
                <dd className="font-bold mt-0.5 break-all">{cert.certificateNumber}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold tracking-[.1em] text-subtle">COURSE</dt>
                <dd className="font-bold mt-0.5 text-balance">{cert.courseTitle}</dd>
              </div>
            </dl>
          </div>
        ) : cert ? (
          <>
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mint text-success-text text-sm font-bold px-3.5 py-1.5">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                Verified certificate
              </span>
              <h1 className="mt-4 text-[clamp(26px,4vw,36px)] font-extrabold tracking-[-0.03em] leading-[1.15] text-balance">
                This certificate is genuine
              </h1>
              <p className="mt-2 text-base text-muted text-pretty">
                It was issued by Altitude Learning Lab to the learner named below.
              </p>
            </div>

            <article className="mt-8 bg-white border border-border rounded-[28px] p-3 shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)]">
              <div className="bg-tint rounded-[20px] p-[clamp(12px,3vw,18px)]">
                <div
                  className="bg-white rounded-xl px-[clamp(18px,4vw,32px)] py-[clamp(22px,4vw,30px)] border border-border"
                  style={{ boxShadow: 'inset 0 0 0 6px #fff, inset 0 0 0 7px #DCEAFB' }}
                >
                  <div className="flex justify-between items-center gap-3">
                    <Logo variant="horizontal" tone="color" className="h-[26px] -ml-1" />
                    <span className="text-[10px] font-bold tracking-[.12em] text-faint break-all text-right">
                      {cert.certificateNumber}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold tracking-[.16em] text-accent mt-6">CERTIFICATE OF COMPLETION</div>
                  <div className="text-[clamp(24px,5vw,32px)] font-extrabold tracking-[-0.02em] mt-2 break-words text-balance">
                    {cert.learnerName}
                  </div>
                  <div className="text-sm text-subtle mt-2">has successfully completed</div>
                  <div className="text-lg font-bold mt-1 text-balance">{cert.courseTitle}</div>
                  <div className="flex justify-between items-end mt-6 text-xs text-subtle">
                    <span>Issued {longDate(cert.issuedAt)}</span>
                    <span
                      aria-hidden="true"
                      className="w-11 h-11 rounded-full bg-sun grid place-items-center font-extrabold text-ink text-base"
                    >
                      ✓
                    </span>
                  </div>
                </div>
              </div>

              <dl className="grid gap-x-6 gap-y-3 px-3 sm:px-4 pt-4 pb-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] font-bold tracking-[.1em] text-subtle">LEARNER</dt>
                  <dd className="font-bold mt-0.5 break-words">{cert.learnerName}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold tracking-[.1em] text-subtle">ISSUED</dt>
                  <dd className="font-bold mt-0.5">{longDate(cert.issuedAt)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold tracking-[.1em] text-subtle">CERTIFICATE NUMBER</dt>
                  <dd className="font-bold mt-0.5 break-all">{cert.certificateNumber}</dd>
                </div>
              </dl>
            </article>

            <p className="mt-6 text-center text-sm text-subtle">
              Want to learn something new?{' '}
              <Link href="/catalog" className="font-bold text-accent hover:text-accent-hover">
                Browse courses
              </Link>
            </p>
          </>
        ) : (
          <div className="text-center pt-6 sm:pt-10">
            <div className="size-[84px] rounded-full bg-tint grid place-items-center mx-auto">
              <SearchX className="h-[34px] w-[34px] text-accent" strokeWidth={2.2} aria-hidden="true" />
            </div>
            <h1 className="mt-[22px] text-[clamp(26px,4vw,34px)] font-extrabold tracking-[-0.03em] leading-[1.15] text-balance">
              We couldn&apos;t verify this certificate
            </h1>
            <p className="mt-2.5 mx-auto max-w-[440px] text-base leading-relaxed text-muted text-pretty">
              We have no valid certificate with that number. Please check the link or number and try again.
              If you think this is a mistake, contact the person who shared it with you.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Link
                href="/"
                className="min-h-12 inline-flex items-center justify-center px-6 rounded-xl bg-accent hover:bg-accent-hover text-white text-base font-bold shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] transition-colors"
              >
                Go to the homepage
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
