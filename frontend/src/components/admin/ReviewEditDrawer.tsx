'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Drawer from '@/components/common/Drawer';
import ErrorMessage from '@/components/common/ErrorMessage';
import StatusPill from '@/components/common/StatusPill';
import Toggle from '@/components/common/Toggle';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Stars } from '@/components/reviews/StarRating';
import { apiGet, apiPost } from '@/lib/api';
import { wordDiff, type DiffPart } from '@/lib/wordDiff';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

export interface ReviewDetail {
  id: string;
  rating: number;
  comment: string | null;
  status: 'PENDING' | 'PUBLISHED' | 'HIDDEN';
  createdAt: string;
  editedAt: string | null;
  pendingRating: number | null;
  pendingComment: string | null;
  pendingAt: string | null;
  editWaiting: boolean;
  progress: number | null;
  editCount: number;
  moderatedAt: string | null;
  moderatedBy: { name: string } | null;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string };
}

export type EditAction = 'publish' | 'keep' | 'hide';

// Compare a learner's edit with the version that is public, then publish it, keep the
// previous one, or hide the review. The learner is never told which.
export default function ReviewEditDrawer({
  reviewId,
  onOpenChange,
  onDecided,
}: {
  reviewId: string | null;
  onOpenChange: (open: boolean) => void;
  /** Called after an action succeeds, with the history id Undo needs. */
  onDecided: (action: EditAction, eventId: string) => void;
}) {
  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [busy, setBusy] = useState<EditAction | null>(null);
  const [confirmHide, setConfirmHide] = useState(false);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!reviewId) return;
    let active = true;
    /* eslint-disable react-hooks/set-state-in-effect */
    setReview(null);
    setError(false);
    setConfirmHide(false);
    setNote('');
    /* eslint-enable react-hooks/set-state-in-effect */
    apiGet<{ review: ReviewDetail }>(`/api/reviews/admin/${reviewId}`)
      .then((res) => active && setReview(res.data.review))
      .catch(() => active && setError(true));
    return () => { active = false; };
  }, [reviewId, attempt]);

  const diff = useMemo(
    () => (review?.editWaiting ? wordDiff(review.comment ?? '', review.pendingComment ?? '') : null),
    [review]
  );

  const act = async (action: EditAction) => {
    if (!review) return;
    setBusy(action);
    try {
      const res = action === 'hide'
        ? await apiPost<{ eventId: string }>(`/api/reviews/admin/${review.id}/status`, { status: 'HIDDEN', note: note.trim() || undefined })
        : await apiPost<{ eventId: string }>(`/api/reviews/admin/${review.id}/edit/${action === 'publish' ? 'publish' : 'keep'}`);
      onDecided(action, res.data.eventId);
      onOpenChange(false);
    } catch {
      // The page shows the toast text; keep the drawer open so nothing is lost.
      onDecided(action, '');
    } finally {
      setBusy(null);
    }
  };

  const first = review?.user.name.split(' ')[0] ?? 'The learner';
  const ratingChanged = !!review && review.pendingRating != null && review.pendingRating !== review.rating;
  const commentChanged = !!review && (review.pendingComment ?? '') !== (review.comment ?? '');

  return (
    <Drawer
      open={!!reviewId}
      onOpenChange={onOpenChange}
      title={review ? `Edited review by ${review.user.name}` : 'Edited review'}
      description="Compare the edited review with the version on the course page"
      className="data-[side=right]:sm:max-w-[720px]"
      footer={review?.editWaiting ? (
        confirmHide ? (
          <div className="rounded-[14px] bg-danger-bg p-4">
            <div className="text-sm font-extrabold text-danger">Hide this review?</div>
            <p className="mt-1 text-[13px] leading-relaxed text-danger">
              Both versions stop showing on the course page and the rating is recalculated. {first} can still see and edit their review.
            </p>
            <label htmlFor="rv-note" className="mt-3 block text-[13px] font-bold text-ink">Internal note (optional)</label>
            <Textarea id="rv-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 bg-white" />
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline-light" className="bg-white" onClick={() => setConfirmHide(false)} disabled={busy !== null}>Cancel</Button>
              <Button type="button" size="sm" variant="destructive" className="bg-danger text-white hover:bg-danger/90" onClick={() => act('hide')} disabled={busy !== null}>
                {busy === 'hide' && <Loader2 className="animate-spin" aria-hidden="true" />}Hide review
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:flex-1">
            <Button type="button" variant="ghost" className="text-danger hover:bg-danger-bg hover:text-danger sm:mr-auto" onClick={() => setConfirmHide(true)} disabled={busy !== null}>Hide</Button>
            <Button type="button" variant="outline-light" onClick={() => act('keep')} disabled={busy !== null}>
              {busy === 'keep' && <Loader2 className="animate-spin" aria-hidden="true" />}Keep previous
            </Button>
            <Button type="button" onClick={() => act('publish')} disabled={busy !== null}>
              {busy === 'publish' && <Loader2 className="animate-spin" aria-hidden="true" />}Publish edit
            </Button>
          </div>
        )
      ) : undefined}
    >
      {error ? (
        <ErrorMessage message="We couldn't load this review." onRetry={() => setAttempt((a) => a + 1)} />
      ) : !review ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-chip" />)}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={review.status} />
            {review.editWaiting && <span className="inline-flex h-6 items-center rounded-full bg-lavender px-2.5 text-xs font-bold text-lavender-text">Edit waiting</span>}
            <span className="text-[13px] text-subtle">
              {review.course.title} &middot; posted {formatDate(review.createdAt)}{review.editedAt ? ` · edited ${formatDateTime(review.editedAt)}` : ''}
            </span>
          </div>

          {!review.editWaiting ? (
            <p className="rounded-[14px] bg-off p-4 text-sm text-body">There is no edit waiting on this review. It may already have been dealt with.</p>
          ) : (
            <>
              <p className="rounded-[14px] bg-tint px-4 py-3 text-sm leading-relaxed text-ink">
                The current version stays on the course page until you publish the edit. {first} isn&rsquo;t told what you decide.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {ratingChanged && <span className="inline-flex h-6 items-center rounded-full bg-warning-bg px-2.5 text-xs font-bold text-warning-text">Rating {review.rating} &rarr; {review.pendingRating}</span>}
                {commentChanged && <span className="inline-flex h-6 items-center rounded-full bg-chip px-2.5 text-xs font-bold text-muted">Comment changed</span>}
                <label className="ml-auto flex items-center gap-2 text-[13px] font-semibold text-body">
                  Highlight changes
                  <Toggle checked={highlight} onChange={setHighlight} label="Highlight changes" />
                </label>
              </div>

              <div className="grid gap-3.5 md:grid-cols-2">
                <VersionCard title="Currently public" rating={review.rating} text={review.comment ?? ''} parts={highlight ? diff?.before : undefined} kind="del" />
                <VersionCard title="Edited version" rating={review.pendingRating ?? review.rating} text={review.pendingComment ?? ''} parts={highlight ? diff?.after : undefined} kind="ins" edited />
              </div>
            </>
          )}

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 rounded-[14px] bg-off px-4 py-3.5 text-sm">
            <dt className="text-subtle">Learner</dt><dd className="font-semibold">{review.user.name} &middot; {review.user.email}</dd>
            <dt className="text-subtle">Progress</dt><dd className="font-semibold">{review.progress != null ? `${Math.round(review.progress)}% of ${review.course.title}` : 'Not available'}</dd>
            <dt className="text-subtle">History</dt>
            <dd className="font-semibold">
              {review.moderatedAt && review.moderatedBy ? `Last decision by ${review.moderatedBy.name} on ${formatDate(review.moderatedAt)}` : 'No decision yet'}
              {review.editCount > 0 ? ` · ${review.editCount} edit${review.editCount === 1 ? '' : 's'}` : ''}
            </dd>
          </dl>
        </>
      )}
    </Drawer>
  );
}

function VersionCard({ title, rating, text, parts, kind, edited }: {
  title: string; rating: number; text: string; parts?: DiffPart[]; kind: 'del' | 'ins'; edited?: boolean;
}) {
  return (
    <section className={cn('rounded-2xl p-4', edited ? 'border-[1.5px] border-[#CFC6F5] bg-[#FBFAFF]' : 'border border-border bg-white')}>
      <h3 className="text-[13px] font-extrabold uppercase tracking-[0.08em] text-faint">{title}</h3>
      <div className="mt-2 flex items-center gap-2">
        <Stars rating={rating} />
        <span className="text-[13px] font-semibold text-body">{rating} out of 5</span>
      </div>
      <p className="mt-2.5 whitespace-pre-line break-words text-sm leading-relaxed text-body">
        {parts
          ? parts.map((p, i) => p.changed
            ? kind === 'del'
              ? <del key={i} className="rounded-[3px] bg-danger-bg text-danger">{p.text}</del>
              : <ins key={i} className="rounded-[3px] bg-success-bg text-success-text underline decoration-success decoration-2 underline-offset-2">{p.text}</ins>
            : <span key={i}>{p.text}</span>)
          : text}
      </p>
      <div className="mt-2.5 text-xs text-subtle">{text.length} characters</div>
    </section>
  );
}
