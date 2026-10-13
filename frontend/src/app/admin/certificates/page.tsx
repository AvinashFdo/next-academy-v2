'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Loader2, Mail, Plus, Search, ShieldOff, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useOpenSession } from '@/hooks/useOpenSession';
import AsyncPicker, { type PickerOption } from '@/components/admin/AsyncPicker';
import { searchCourses, searchLearners } from '@/components/admin/pickers';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import Logo from '@/components/common/Logo';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface AdminCertificate {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  fileUrl: string | null;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string };
}

interface CertificatesResponse {
  certificates: AdminCertificate[];
  total: number;
  page: number;
  limit: number;
  summary: { issued: number; issuedThisMonth: number; revoked: number };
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
        <div className="text-sm font-bold text-ink truncate">{c.user.name}</div>
        <div className="text-xs text-faint truncate">{c.user.email}</div>
      </div>
    ),
  },
  {
    key: 'course',
    header: 'Course',
    render: (c) => <span className="text-sm text-body line-clamp-2">{c.course.title}</span>,
  },
  {
    key: 'issued',
    header: 'Issued',
    widthClassName: 'w-40',
    render: (c) => (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm text-body whitespace-nowrap">{shortDate(c.issuedAt)}</span>
        {c.revokedAt && <StatusPill status="REVOKED" className="px-2 py-0.5" />}
      </div>
    ),
  },
];

export default function AdminCertificatesPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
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
  }, [debouncedSearch, page, fetchKey]);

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
          <Plus className="h-4 w-4" />
          Issue manually
        </Button>
      </div>

      <div className="relative mt-5 max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
        <Input
          placeholder="Search number, learner or course…"
          aria-label="Search certificates"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10"
        />
      </div>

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
              minWidth={720}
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
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="text-[13px] font-semibold px-3 py-1.5 rounded-lg border border-border text-body hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="text-[13px] font-bold px-3 py-1.5 rounded-lg border border-border text-ink hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed disabled:font-semibold disabled:text-body transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        <div ref={previewRef} className="w-full lg:w-[340px] lg:shrink-0 lg:sticky lg:top-[90px] scroll-mt-20">
          {selected ? (
            <PreviewCard
              certificate={selected}
              onRevoke={() => setRevokeOpen(true)}
              onResent={refresh}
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
        <RevokeDialog
          open={revokeOpen}
          onOpenChange={setRevokeOpen}
          certificate={selected}
          onRevoked={refresh}
        />
      )}
    </div>
  );
}

// ─── Preview card ─────────────────────────────────────────────────────────────

function PreviewCard({
  certificate,
  onRevoke,
  onResent,
  onClose,
}: {
  certificate: AdminCertificate;
  onRevoke: () => void;
  onResent: () => void;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [resending, setResending] = useState(false);
  const revoked = !!certificate.revokedAt;

  const download = async () => {
    setDownloading(true);
    try {
      await downloadFile(`/api/certificates/${certificate.id}/download`, `${certificate.certificateNumber}.pdf`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not download the certificate.'), { duration: 6000 });
    } finally {
      setDownloading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await apiPost(`/api/certificates/${certificate.id}/resend`);
      toast.success(`Certificate sent to ${certificate.user.email}`);
      onResent();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the certificate.'), { duration: 6000 });
    } finally {
      setResending(false);
    }
  };

  return (
    <article className="bg-white border border-border rounded-[26px] p-3 shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)]">
      <div className="bg-tint rounded-[20px] p-[18px] relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="absolute top-2.5 right-2.5 size-7 grid place-items-center rounded-full bg-white/80 text-subtle hover:text-ink lg:hidden"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <div
          className={`bg-white rounded-xl px-6 py-[22px] border border-border ${revoked ? 'opacity-60' : ''}`}
          style={{ boxShadow: 'inset 0 0 0 6px #fff, inset 0 0 0 7px #DCEAFB' }}
        >
          <div className="flex justify-between items-center gap-2">
            <Logo variant="horizontal" tone="color" className="h-[23px] -ml-1" />
            <span className="text-[10px] font-bold tracking-[.06em] text-faint whitespace-nowrap">
              {certificate.certificateNumber}
            </span>
          </div>
          <div className="text-[10px] font-bold tracking-[.16em] text-accent mt-[18px]">CERTIFICATE OF COMPLETION</div>
          <div className="text-2xl font-extrabold tracking-[-0.02em] mt-1.5 break-words">{certificate.user.name}</div>
          <div className="text-xs text-subtle mt-1.5">has successfully completed</div>
          <div className="text-base font-bold mt-0.5">{certificate.course.title}</div>
          <div className="flex justify-between items-end mt-[18px] text-[11px] text-subtle">
            <span>Issued {longDate(certificate.issuedAt)}</span>
            <span aria-hidden="true" className="w-10 h-10 rounded-full bg-sun grid place-items-center font-extrabold text-ink text-sm">
              ✓
            </span>
          </div>
        </div>
      </div>

      <div className="px-2 pt-4 pb-1.5">
        {revoked && (
          <div className="mb-3 rounded-xl bg-danger-bg px-3.5 py-2.5 text-sm text-danger">
            <b>Revoked {longDate(certificate.revokedAt!)}.</b>{' '}
            {certificate.revokedReason ? `Reason: ${certificate.revokedReason}` : 'No reason was recorded.'}
            <div className="text-xs mt-1 opacity-90">It no longer verifies and the learner can&apos;t see or download it.</div>
          </div>
        )}
        <div className="text-[13px] text-subtle break-words">{certificate.user.email}</div>
        <div className="flex flex-col gap-2 mt-3">
          <Button type="button" variant="primary" onClick={download} disabled={downloading || !certificate.fileUrl}>
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download PDF
          </Button>
          {!certificate.fileUrl && <p className="text-xs text-subtle -mt-1">The PDF hasn&apos;t been generated.</p>}
          <Button type="button" variant="outline-light" onClick={resend} disabled={resending || revoked}>
            {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            Resend to learner
          </Button>
          <Button type="button" variant="destructive" onClick={onRevoke} disabled={revoked}>
            <ShieldOff className="h-4 w-4" />
            Revoke certificate
          </Button>
        </div>
      </div>
    </article>
  );
}

// ─── Issue manually ───────────────────────────────────────────────────────────

// The form lives in its own component: the dialog unmounts it when closed, so
// every opening starts with empty pickers.
function IssueDialog({
  open,
  onOpenChange,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onIssued: (certificate: { id: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Issue a certificate manually</DialogTitle>
          <DialogDescription>
            Creates the certificate and its PDF straight away, whether or not the learner has completed the course.
            Normally they are issued automatically.
          </DialogDescription>
        </DialogHeader>
        <IssueForm
          key={session}
          busy={busy}
          setBusy={setBusy}
          onCancel={() => onOpenChange(false)}
          onIssued={(c) => {
            onOpenChange(false);
            onIssued(c);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function IssueForm({
  busy,
  setBusy,
  onCancel,
  onIssued,
}: {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onIssued: (certificate: { id: string }) => void;
}) {
  const [learner, setLearner] = useState<PickerOption | null>(null);
  const [course, setCourse] = useState<PickerOption | null>(null);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!learner || !course) return;
    setBusy(true);
    try {
      const res = await apiPost<{ certificate: { id: string } }>('/api/certificates', {
        userId: learner.id,
        courseId: course.id,
      });
      toast.success('Certificate issued');
      onIssued(res.data.certificate);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not issue the certificate.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={issue} className="grid gap-4">
      <AsyncPicker label="Learner" placeholder="Search by name or email" value={learner} onChange={setLearner} search={searchLearners} disabled={busy} />
      <AsyncPicker label="Course" placeholder="Search courses" value={course} onChange={setCourse} search={searchCourses} disabled={busy} />
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!learner || !course || busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Issue certificate
        </Button>
      </DialogFooter>
    </form>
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
  const [busy, setBusy] = useState(false);
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Revoke this certificate?</DialogTitle>
          <DialogDescription>
            {certificate.certificateNumber} for {certificate.user.name}{' '}
            will stop verifying, and the learner will no longer see or be able to download it. This can&apos;t be undone here.
          </DialogDescription>
        </DialogHeader>
        <RevokeForm
          key={session}
          certificateId={certificate.id}
          busy={busy}
          setBusy={setBusy}
          onCancel={() => onOpenChange(false)}
          onRevoked={() => {
            onOpenChange(false);
            onRevoked();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function RevokeForm({
  certificateId,
  busy,
  setBusy,
  onCancel,
  onRevoked,
}: {
  certificateId: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onRevoked: () => void;
}) {
  const [reason, setReason] = useState('');

  const revoke = async () => {
    setBusy(true);
    try {
      await apiPatch(`/api/certificates/${certificateId}/revoke`, { reason: reason.trim() || undefined });
      toast.success('Certificate revoked');
      onRevoked();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not revoke the certificate.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor="revoke-reason" className="text-sm font-semibold text-ink">
          Reason <span className="font-normal text-subtle">(optional, kept for your records)</span>
        </label>
        <Textarea
          id="revoke-reason"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
          className="min-h-20"
        />
      </div>
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" onClick={revoke} disabled={busy} className="bg-danger text-white hover:bg-danger/90">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Revoke certificate
        </Button>
      </DialogFooter>
    </>
  );
}
