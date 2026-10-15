'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Download, Loader2, Mail, Plus, RefreshCw, ShieldOff, TriangleAlert, X } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import api, { apiGet, apiPatch, apiPost } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useOpenSession } from '@/hooks/useOpenSession';
import AsyncPicker, { type PickerOption } from '@/components/admin/AsyncPicker';
import { searchCourses, searchLearners } from '@/components/admin/pickers';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import SearchInput from '@/components/common/SearchInput';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface AdminCertificate {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  revokedBy: { id: string; name: string } | null;
  fileUrl: string | null;
  recipientName: string;
  courseTitleSnapshot: string;
  renderError: string | null;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string };
}

interface CertificatesResponse {
  certificates: AdminCertificate[];
  total: number;
  page: number;
  limit: number;
  summary: { issued: number; issuedThisMonth: number; revoked: number; needsAttention: number };
}

const PAGE_SIZE = 20;

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

const COLUMNS: DataTableColumn<AdminCertificate>[] = [
  {
    key: 'number',
    header: 'Number',
    widthClassName: 'w-44',
    render: (c) => <span className="font-mono text-xs text-body whitespace-nowrap">{c.certificateNumber}</span>,
  },
  {
    key: 'learner',
    header: 'Learner',
    render: (c) => (
      <div className="min-w-0">
        <div className="text-sm font-bold text-ink truncate">{c.recipientName}</div>
        <div className="text-xs text-faint truncate">{c.user.email}</div>
      </div>
    ),
  },
  {
    key: 'course',
    header: 'Course',
    render: (c) => <span className="text-sm text-body line-clamp-2">{c.courseTitleSnapshot}</span>,
  },
  {
    key: 'issued',
    header: 'Issued',
    widthClassName: 'w-32',
    render: (c) => <span className="text-sm text-body whitespace-nowrap">{shortDate(c.issuedAt)}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    widthClassName: 'w-36',
    render: (c) =>
      c.revokedAt ? <StatusPill status="REVOKED" /> : c.renderError ? <StatusPill status="PENDING" label="Needs attention" /> : <StatusPill status="PUBLISHED" label="Valid" />,
  },
];

// useSearchParams (the alert email links here with ?search=<certificate number>) needs Suspense.
export default function AdminCertificatesPage() {
  return (
    <Suspense fallback={null}>
      <CertificatesView />
    </Suspense>
  );
}

function CertificatesView() {
  const initialSearch = useSearchParams().get('search') ?? '';
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [certificates, setCertificates] = useState<AdminCertificate[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<CertificatesResponse['summary'] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Dialogs
  const [issueOpen, setIssueOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [resendOpen, setResendOpen] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (onlyAttention) params.set('attention', '1');
        const res = await apiGet<CertificatesResponse>(`/api/certificates/admin?${params}`);
        if (!active) return;
        setCertificates(res.data.certificates);
        setTotal(res.data.total);
        setSummary(res.data.summary);
      } catch {
        if (active) setError('We couldn’t load the certificates.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [debouncedSearch, page, fetchKey, onlyAttention]);

  const selected = certificates.find((c) => c.id === selectedId) ?? null;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const fromRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const toRow = Math.min(page * PAGE_SIZE, total);

  const select = (c: AdminCertificate) => {
    setSelectedId(c.id);
    // On narrow screens the preview sits below the table, so bring it into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  const refresh = useCallback(() => setFetchKey((k) => k + 1), []);

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Certificates</h1>
          <p className="text-sm text-subtle mt-1">
            {summary ? (
              <>
                {summary.issued.toLocaleString('en-GB')} issued · {summary.issuedThisMonth.toLocaleString('en-GB')} this month
                {summary.revoked > 0 && <> · {summary.revoked} revoked</>} · issued automatically on course completion
              </>
            ) : (
              'Loading…'
            )}
          </p>
        </div>
        <Button type="button" variant="primary" onClick={() => setIssueOpen(true)}>
          <Plus aria-hidden="true" />
          Issue manually
        </Button>
      </div>

      {summary && summary.needsAttention > 0 && (
        <div role="status" className="mt-5 flex items-start gap-3 rounded-[16px] bg-warning-bg px-4 py-3.5 text-sm text-warning-text">
          <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <b>
              {summary.needsAttention} certificate{summary.needsAttention !== 1 ? 's need' : ' needs'} attention.
            </b>{' '}
            The name or course title has characters the certificate fonts can&rsquo;t display, so no PDF was made. Fix the
            learner&rsquo;s name (or the course title), then select the certificate and press Regenerate.
          </div>
          <Button
            type="button"
            variant="outline-light"
            size="sm"
            className="bg-white shrink-0"
            onClick={() => {
              setOnlyAttention((v) => !v);
              setPage(1);
            }}
          >
            {onlyAttention ? 'Show all' : 'Show them'}
          </Button>
        </div>
      )}

      <SearchInput
        aria-label="Search certificates"
        placeholder="Search number, learner or course…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mt-5 max-w-md"
      />

      <div className="mt-4 flex gap-4 items-start flex-wrap lg:flex-nowrap">
        <div className="flex-1 min-w-0 w-full">
          {error ? (
            <div className="rounded-2xl border border-border bg-white py-14 text-center">
              <p className="text-sm text-muted">{error}</p>
              <Button type="button" variant="outline-light" className="mt-3" onClick={refresh}>
                Try again
              </Button>
            </div>
          ) : (
            <DataTable
              columns={COLUMNS}
              rows={certificates}
              rowKey={(c) => c.id}
              isLoading={isLoading}
              minWidth={760}
              onRowClick={select}
              rowClassName={(c) => (c.id === selectedId ? 'bg-tint hover:bg-tint' : undefined)}
              emptyState={debouncedSearch ? 'No certificates match your search.' : 'No certificates have been issued yet.'}
            />
          )}

          {!isLoading && !error && total > 0 && (
            <div className="flex items-center justify-between px-1 py-3.5">
              <span className="text-[13px] text-subtle">
                Showing {fromRow}–{toRow} of {total}
              </span>
              <div className="flex gap-1.5">
                <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                  Previous
                </Button>
                <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>

        <div ref={previewRef} className="w-full lg:w-[340px] lg:shrink-0 lg:sticky lg:top-[90px] scroll-mt-20">
          {selected ? (
            <PreviewCard
              certificate={selected}
              onRevoke={() => setRevokeOpen(true)}
              onResend={() => setResendOpen(true)}
              onRegenerate={() => setRegenerateOpen(true)}
              imageVersion={fetchKey}
              onClose={() => setSelectedId(null)}
            />
          ) : (
            <div className="rounded-[22px] border border-dashed border-border-strong bg-white/60 px-5 py-10 text-center text-sm text-subtle">
              Select a certificate to preview it, download the PDF, resend it or revoke it.
            </div>
          )}
        </div>
      </div>

      <IssueDialog
        open={issueOpen}
        onOpenChange={setIssueOpen}
        onIssued={(c) => {
          setSearch('');
          setDebouncedSearch('');
          setPage(1);
          setSelectedId(c.id);
          refresh();
        }}
      />

      {selected && (
        <>
          <RevokeDialog open={revokeOpen} onOpenChange={setRevokeOpen} certificate={selected} onRevoked={refresh} />
          <ResendDialog open={resendOpen} onOpenChange={setResendOpen} certificate={selected} />
          <RegenerateDialog open={regenerateOpen} onOpenChange={setRegenerateOpen} certificate={selected} onDone={refresh} />
        </>
      )}
    </div>
  );
}

// ─── Preview card ─────────────────────────────────────────────────────────────

function PreviewCard({
  certificate,
  onRevoke,
  onResend,
  onRegenerate,
  imageVersion,
  onClose,
}: {
  certificate: AdminCertificate;
  onRevoke: () => void;
  onResend: () => void;
  onRegenerate: () => void;
  imageVersion: number;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  // The thumbnail needs the admin's token, so it is fetched as a blob (an <img> tag cannot send it).
  const [thumb, setThumb] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let active = true;
    api
      .get(`/api/certificates/${certificate.id}/thumbnail.png`, { responseType: 'blob' })
      .then((res) => {
        objectUrl = URL.createObjectURL(res.data as Blob);
        if (active) setThumb({ id: certificate.id, url: objectUrl });
      })
      .catch(() => active && setThumb({ id: certificate.id, url: null }));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [certificate.id, imageVersion]);
  const thumbReady = thumb?.id === certificate.id;
  const revoked = !!certificate.revokedAt;

  const download = async () => {
    setDownloading(true);
    try {
      await downloadFile(`/api/certificates/${certificate.id}/download`, `${revoked ? 'REVOKED-' : 'Certificate-'}${certificate.certificateNumber}.pdf`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not download the certificate.'), { duration: 6000 });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="bg-white border border-border rounded-[26px] p-3 shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)]">
      <div className="bg-tint rounded-[20px] p-[18px] relative">
        <Button
          type="button"
          variant="outline-light"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close preview"
          className="touch-target absolute top-2.5 right-2.5 lg:hidden"
        >
          <X aria-hidden="true" />
        </Button>
        <div className="relative aspect-[480/339] rounded-xl overflow-hidden border border-border bg-white">
          {thumbReady && thumb.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumb.url}
              alt={`Certificate of completion for ${certificate.recipientName}, ${certificate.courseTitleSnapshot}`}
              width={480}
              height={339}
              className={`block w-full h-full ${revoked ? 'opacity-70' : ''}`}
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center text-center px-6 text-sm text-subtle">
              {thumbReady ? 'No preview available. The certificate has not been rendered.' : <Loader2 className="h-5 w-5 animate-spin text-accent" aria-label="Loading preview" />}
            </div>
          )}
          {revoked && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <span className="-rotate-12 rounded-lg border-[3px] border-danger/70 bg-white/80 px-4 py-1.5 text-[26px] font-extrabold tracking-[.12em] text-danger/80">
                REVOKED
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="px-2 pt-4 pb-1.5">
        <div className="text-[13px] text-subtle break-words">{certificate.user.email}</div>
        {certificate.renderError && !revoked && (
          <div className="mt-3 rounded-[14px] bg-warning-bg px-3.5 py-3 text-sm text-warning-text" role="status">
            <b>Needs attention.</b> {certificate.renderError}
            <div className="text-xs mt-1 opacity-90">The learner sees “being prepared”. Fix the name, then Regenerate.</div>
          </div>
        )}
        {revoked ? (
          // A revoked certificate has no actions: the banner says what happened.
          <div className="mt-3 rounded-[14px] bg-danger-bg px-3.5 py-3 text-sm text-danger" role="status">
            <b>Revoked {longDate(certificate.revokedAt!)}{certificate.revokedBy ? ` by ${certificate.revokedBy.name}` : ''}.</b>{' '}
            {certificate.revokedReason ? `Reason: ${certificate.revokedReason}` : 'No reason was recorded.'}
            <div className="text-xs mt-1 opacity-90">It no longer verifies and the learner can’t see or download it.</div>
            <Button type="button" variant="outline-light" size="sm" className="mt-3 bg-white text-ink" onClick={download} disabled={downloading}>
              {downloading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
              Download revoked copy
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 mt-3">
            <Button type="button" variant="primary" onClick={download} disabled={downloading || !!certificate.renderError}>
              {downloading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
              Download PDF
            </Button>
            {!certificate.fileUrl && !certificate.renderError && <p className="text-xs text-subtle -mt-1">The PDF is still being prepared; downloading it now makes it on the spot.</p>}
            <Button type="button" variant="outline-light" onClick={onRegenerate}>
              <RefreshCw aria-hidden="true" />
              Regenerate
            </Button>
            <Button type="button" variant="outline-light" onClick={onResend}>
              <Mail aria-hidden="true" />
              Resend to learner
            </Button>
            <Button type="button" variant="destructive" onClick={onRevoke}>
              <ShieldOff aria-hidden="true" />
              Revoke certificate
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

// ─── Issue manually ───────────────────────────────────────────────────────────

interface EnrolmentSummary {
  progress: number;
}

function IssueDialog({
  open,
  onOpenChange,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onIssued: (certificate: { id: string }) => void;
}) {
  // The form lives in its own component, keyed per opening, so every opening
  // starts with empty pickers. The dialog shell stays mounted while closed.
  const session = useOpenSession(open);
  return <IssueForm key={session} open={open} onOpenChange={onOpenChange} onIssued={onIssued} />;
}

function IssueForm({
  open,
  onOpenChange,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onIssued: (certificate: { id: string }) => void;
}) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [learner, setLearner] = useState<PickerOption | null>(null);
  const [course, setCourse] = useState<PickerOption | null>(null);
  const [issuedOn, setIssuedOn] = useState(today);
  const [enrolments, setEnrolments] = useState<Record<string, EnrolmentSummary>>({});
  const [busy, setBusy] = useState(false);

  // When a learner is chosen, load their enrolments so the course list can say
  // whether they are enrolled and how far they have got.
  const chooseLearner = (next: PickerOption | null) => {
    setLearner(next);
    setCourse(null);
    setEnrolments({});
    if (!next) return;
    apiGet<{ enrollments: { course: { id: string }; progress: number }[] }>(`/api/enrollments/admin?userId=${next.id}&limit=100`)
      .then((res) => setEnrolments(Object.fromEntries(res.data.enrollments.map((e) => [e.course.id, { progress: Math.round(e.progress) }]))))
      .catch(() => setEnrolments({}));
  };

  const searchCoursesWithEnrolment = useMemo(
    () => async (query: string): Promise<PickerOption[]> => {
      const options = await searchCourses(query);
      if (!learner) return options;
      return options.map((o) => {
        const e = enrolments[o.id];
        return { ...o, description: e ? `Enrolled · ${e.progress}% complete` : 'Not enrolled' };
      });
    },
    [learner, enrolments]
  );

  const issue = async () => {
    if (!learner || !course) return;
    setBusy(true);
    try {
      const res = await apiPost<{ certificate: { id: string } }>('/api/certificates', {
        userId: learner.id,
        courseId: course.id,
        issuedAt: issuedOn,
      });
      toast.success('Certificate issued');
      onOpenChange(false);
      onIssued(res.data.certificate);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not issue the certificate.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Issue a certificate"
      description="Creates the certificate and its PDF straight away. Normally they are issued automatically on completion."
      confirmLabel="Issue certificate"
      onConfirm={issue}
      isLoading={busy}
      confirmDisabled={!learner || !course || !issuedOn}
    >
      <AsyncPicker label="Learner" placeholder="Search by name or email" value={learner} onChange={chooseLearner} search={searchLearners} disabled={busy} />
      <AsyncPicker
        label="Course"
        placeholder={learner ? 'Search courses' : 'Choose a learner first'}
        value={course}
        onChange={setCourse}
        search={searchCoursesWithEnrolment}
        disabled={busy || !learner}
      />
      <div className="grid gap-1.5">
        <label htmlFor="issue-date" className="block text-sm font-semibold text-ink">Issue date</label>
        <input
          id="issue-date"
          type="date"
          value={issuedOn}
          max={today}
          onChange={(e) => setIssuedOn(e.target.value)}
          disabled={busy}
          className="box-border h-10 w-full rounded-[11px] border-[1.5px] border-border-strong bg-white px-3 text-sm text-ink outline-none focus:border-accent disabled:opacity-60"
        />
      </div>
      <div className="flex items-start gap-2.5 rounded-[14px] border border-[#F5D9A8] bg-warning-bg px-3.5 py-3 text-[13px] leading-[1.5] text-[#5C3D00]">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>This bypasses the completion rules: the learner doesn’t need to have finished the course or passed its quizzes.</span>
      </div>
    </ConfirmDialog>
  );
}

// ─── Revoke ───────────────────────────────────────────────────────────────────

function RevokeDialog({
  open,
  onOpenChange,
  certificate,
  onRevoked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  certificate: AdminCertificate;
  onRevoked: () => void;
}) {
  const session = useOpenSession(open);
  return <RevokeForm key={session} open={open} onOpenChange={onOpenChange} certificate={certificate} onRevoked={onRevoked} />;
}

function RevokeForm({
  open,
  onOpenChange,
  certificate,
  onRevoked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  certificate: AdminCertificate;
  onRevoked: () => void;
}) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const missing = tried && !reason.trim();

  const revoke = async () => {
    setTried(true);
    if (!reason.trim()) return;
    setBusy(true);
    try {
      await apiPatch(`/api/certificates/${certificate.id}/revoke`, { reason: reason.trim() });
      toast.success('Certificate revoked');
      onOpenChange(false);
      onRevoked();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not revoke the certificate.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Revoke this certificate?"
      description={`${certificate.certificateNumber} for ${certificate.user.name}`}
      confirmLabel="Revoke certificate"
      tone="danger"
      onConfirm={revoke}
      isLoading={busy}
    >
      <div className="rounded-[14px] bg-off px-3.5 py-3 text-sm">
        <div className="font-bold text-ink">{certificate.course.title}</div>
        <div className="mt-0.5 text-subtle">
          {certificate.user.name} · {certificate.user.email} · issued {longDate(certificate.issuedAt)}
        </div>
      </div>
      <div className="flex items-start gap-2.5 rounded-[14px] bg-danger-bg px-3.5 py-3 text-[13px] leading-[1.5] text-danger">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>The learner will lose access to this certificate, and its verification link will stop working.</span>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="revoke-reason" className="text-sm font-semibold text-ink">
          Reason <span className="font-normal text-subtle">(required, saved to the audit record)</span>
        </label>
        <Textarea
          id="revoke-reason"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
          aria-invalid={missing}
          aria-describedby={missing ? 'revoke-reason-error' : undefined}
          className="min-h-20"
        />
        {missing && (
          <p id="revoke-reason-error" role="alert" className="text-[13px] font-semibold text-danger">
            Enter a reason to revoke this certificate.
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

// ─── Regenerate ───────────────────────────────────────────────────────────────

function RegenerateDialog({
  open,
  onOpenChange,
  certificate,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  certificate: AdminCertificate;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const regenerate = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/certificates/${certificate.id}/regenerate`);
      toast.success('Certificate regenerated');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not regenerate the certificate.'), { duration: 8000 });
    } finally {
      setBusy(false);
      // Refresh either way: a failed attempt can flag the certificate.
      onDone();
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Regenerate this certificate?"
      description="This reads the learner’s current name and the course’s current title, then creates the PDF, thumbnail and share image again. The certificate number, issue date and verify link stay the same, and the signatory shown is the current one."
      confirmLabel="Regenerate"
      onConfirm={regenerate}
      isLoading={busy}
    />
  );
}

// ─── Resend ───────────────────────────────────────────────────────────────────

function ResendDialog({
  open,
  onOpenChange,
  certificate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  certificate: AdminCertificate;
}) {
  const [busy, setBusy] = useState(false);

  const resend = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/certificates/${certificate.id}/resend`);
      toast.success(`Certificate sent to ${certificate.user.email}`);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the certificate.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Resend this certificate?"
      description="We’ll email it again to the address on the learner’s account."
      confirmLabel="Send certificate"
      onConfirm={resend}
      isLoading={busy}
    >
      <div className="rounded-[14px] bg-off px-3.5 py-3 text-sm">
        <div className="text-xs font-bold text-faint">SENDING TO</div>
        <div className="mt-0.5 font-bold text-ink">{certificate.user.name}</div>
        <div className="text-subtle">{certificate.user.email}</div>
      </div>
      <p className="text-[13px] text-subtle">
        Wrong address?{' '}
        <Link
          href={`/admin/users?search=${encodeURIComponent(certificate.user.email)}`}
          className="font-bold text-accent hover:text-accent-hover"
        >
          Change it in Users
        </Link>
        .
      </p>
    </ConfirmDialog>
  );
}
