'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Clock, EyeOff, Loader2, MessageSquareText, Star, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPost } from '@/lib/api';
import ReviewEditDrawer, { type EditAction } from '@/components/admin/ReviewEditDrawer';
import { cn, formatDate } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import EmptyState from '@/components/common/EmptyState';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';

import PageHeader from '@/components/common/PageHeader';
import ErrorMessage from '@/components/common/ErrorMessage';
type ReviewStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN';
type Filter = 'ALL' | ReviewStatus;

interface AdminReview {
  id: string;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
  createdAt: string;
  editWaiting: boolean;
  pendingRating: number | null;
  pendingComment: string | null;
  user: { id: string; name: string; email: string; profileImage: string | null };
  course: { id: string; title: string; slug: string };
}

interface ReviewsResponse {
  reviews: AdminReview[];
  total: number;
  page: number;
  limit: number;
  summary: {
    ratingAvg: number;
    published: number;
    pending: number;
    counts: { ALL: number; PENDING: number; PUBLISHED: number; HIDDEN: number };
  };
}

const PAGE_SIZE = 20;

const EMPTY: Record<Filter, { icon: LucideIcon; tile: string; title: string; description: string }> = {
  ALL: { icon: MessageSquareText, tile: 'bg-tint-strong', title: 'No reviews yet', description: 'Learners can review a course once they are enrolled. Their reviews will show here.' },
  PENDING: { icon: Clock, tile: 'bg-butter', title: 'Nothing waiting for approval', description: 'New reviews that need a decision will appear here.' },
  PUBLISHED: { icon: CheckCheck, tile: 'bg-mint', title: 'No published reviews', description: 'Reviews you approve are shown on the course page and count towards its rating.' },
  HIDDEN: { icon: EyeOff, tile: 'bg-chip', title: 'No hidden reviews', description: 'Reviews you hide are kept here, and can be restored at any time.' },
};

const FILTER_NOUN: Record<Filter, string> = { ALL: '', PENDING: 'pending ', PUBLISHED: 'published ', HIDDEN: 'hidden ' };


function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={cn('h-3.5 w-3.5', n <= rating ? 'fill-star text-star' : 'fill-transparent text-border-strong')}
        />
      ))}
    </span>
  );
}

// Moderation actions per status. A pending review can be approved or rejected
// (hidden); published reviews can be hidden; hidden ones restored.
const ACTIONS: Record<ReviewStatus, { label: string; to: ReviewStatus; primary?: boolean }[]> = {
  PENDING: [
    { label: 'Approve', to: 'PUBLISHED', primary: true },
    { label: 'Hide', to: 'HIDDEN' },
  ],
  PUBLISHED: [{ label: 'Hide', to: 'HIDDEN' }],
  HIDDEN: [{ label: 'Restore', to: 'PUBLISHED' }],
};

const EDIT_COPY: Record<EditAction, string> = {
  publish: 'Edit published. The course page now shows the new version.',
  keep: 'Edit declined. The previous version stays on the course page.',
  hide: 'Review hidden from the course page.',
};

const SUCCESS_COPY: Record<ReviewStatus, string> = {
  PUBLISHED: 'Review published',
  HIDDEN: 'Review hidden',
  PENDING: 'Review moved to pending',
};

export default function AdminReviewsPage() {
  // A link from the dashboard can open one status (?status=PENDING) and point at one review (?review=id).
  const [linked] = useState(() => (typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)));
  const linkedStatus = linked.get('status')?.toUpperCase();
  const linkedReview = linked.get('review');
  const [filter, setFilter] = useState<Filter>(linkedStatus === 'PENDING' || linkedStatus === 'PUBLISHED' || linkedStatus === 'HIDDEN' ? linkedStatus : 'ALL');
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<ReviewsResponse['summary'] | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The edited review open in the compare drawer (from a row, or a link from the bell).
  const [openEditId, setOpenEditId] = useState<string | null>(linkedReview);

  // First page whenever the filter changes (or after a moderation action).
  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ page: '1', limit: String(PAGE_SIZE) });
        if (filter !== 'ALL') params.set('status', filter);
        const res = await apiGet<ReviewsResponse>(`/api/reviews/admin?${params}`);
        if (!active) return;
        setReviews(res.data.reviews);
        setTotal(res.data.total);
        setSummary(res.data.summary);
        setPage(1);
      } catch {
        if (active) setError('We couldn’t load the reviews.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [filter, fetchKey]);

  // Bring the linked review into view once the list has loaded.
  useEffect(() => {
    if (!linkedReview || isLoading) return;
    document.getElementById(`review-${linkedReview}`)?.scrollIntoView({ block: 'center' });
  }, [linkedReview, isLoading]);

  const loadMore = useCallback(async () => {
    setIsLoadingMore(true);
    try {
      const params = new URLSearchParams({ page: String(page + 1), limit: String(PAGE_SIZE) });
      if (filter !== 'ALL') params.set('status', filter);
      const res = await apiGet<ReviewsResponse>(`/api/reviews/admin?${params}`);
      setReviews((prev) => [...prev, ...res.data.reviews.filter((r) => !prev.some((p) => p.id === r.id))]);
      setTotal(res.data.total);
      setPage((p) => p + 1);
    } catch {
      toast.error('Could not load more reviews.', { duration: 6000 });
    } finally {
      setIsLoadingMore(false);
    }
  }, [filter, page]);

  // Every decision can be undone for 10 seconds (the server also enforces a short window).
  const undoable = (message: string, reviewId: string, eventId: string) => {
    toast.success(message, {
      duration: 10000,
      action: eventId
        ? {
            label: 'Undo',
            onClick: async () => {
              try {
                await apiPost(`/api/reviews/admin/${reviewId}/undo`, { eventId });
                toast.success('Undone.');
                setFetchKey((k) => k + 1);
                window.dispatchEvent(new Event('reviews:changed'));
              } catch {
                toast.error('That can no longer be undone.', { duration: 6000 });
              }
            },
          }
        : undefined,
    });
  };

  const moderate = async (review: AdminReview, to: ReviewStatus) => {
    setBusyId(review.id);
    try {
      const res = await apiPost<{ eventId: string }>(`/api/reviews/admin/${review.id}/status`, { status: to });
      undoable(SUCCESS_COPY[to], review.id, res.data.eventId);
      setFetchKey((k) => k + 1);
      // Keeps the sidebar's "pending" badge in step.
      window.dispatchEvent(new Event('reviews:changed'));
    } catch {
      toast.error('Could not update the review. Please try again.', { duration: 6000 });
    } finally {
      setBusyId(null);
    }
  };

  const onEditDecided = (action: EditAction, eventId: string) => {
    if (!eventId) {
      toast.error('Could not update the review. Please try again.', { duration: 6000 });
      return;
    }
    undoable(EDIT_COPY[action], openEditId ?? '', eventId);
    setFetchKey((k) => k + 1);
    window.dispatchEvent(new Event('reviews:changed'));
  };

  return (
    <div>
      <PageHeader title="Reviews" description={<>{summary && summary.published > 0 ? (
              <>
                Average rating {summary.ratingAvg.toFixed(1)} · {summary.published.toLocaleString('en-GB')} published review
                {summary.published !== 1 ? 's' : ''}
              </>
            ) : (
              'No published reviews yet'
            )}
            {summary && summary.pending > 0 && <> · {summary.pending} awaiting approval</>}</>} />

      <SegmentedTabs
        aria-label="Review status"
        className="mt-5"
        options={[
          { value: 'ALL' as Filter, label: 'All', count: summary?.counts.ALL },
          { value: 'PENDING' as Filter, label: 'Pending', count: summary?.counts.PENDING, tone: summary && summary.counts.PENDING > 0 ? ('warning' as const) : undefined },
          { value: 'PUBLISHED' as Filter, label: 'Published', count: summary?.counts.PUBLISHED },
          { value: 'HIDDEN' as Filter, label: 'Hidden', count: summary?.counts.HIDDEN },
        ]}
        value={filter}
        onChange={setFilter}
      />

      <div className="flex flex-col gap-2.5 mt-[18px]">
        {isLoading ? (
          <ReviewSkeletons count={3} />
        ) : error ? (
          <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} className="rounded-2xl border border-border bg-white" />
        ) : reviews.length === 0 ? (
          <div className="rounded-[18px] border border-border bg-white">
            <EmptyState
              icon={EMPTY[filter].icon}
              tileClassName={EMPTY[filter].tile}
              title={EMPTY[filter].title}
              description={EMPTY[filter].description}
            />
          </div>
        ) : (
          reviews.map((r) => (
            <article
              key={r.id}
              id={`review-${r.id}`}
              className={cn(
                "bg-white border border-border rounded-[18px] px-[18px] py-4 flex gap-4 items-start flex-wrap",
                r.editWaiting && "border-l-[3px] border-l-[#CFC6F5]",
                r.id === linkedReview && "border-accent ring-4 ring-tint-strong"
              )}
            >
              <Avatar name={r.user.name} profileImage={r.user.profileImage} size="md" className="shrink-0" />
              <div className="flex-[1_1_340px] min-w-0">
                <div className="flex gap-2.5 items-center flex-wrap">
                  <b className="text-sm">{r.user.name}</b>
                  <Stars rating={r.rating} />
                  <span className="text-xs text-faint">
                    {r.course.title} · {formatDate(r.createdAt)}
                  </span>
                </div>
                {r.editWaiting ? (
                  <p className="mt-1.5 text-sm leading-[1.55] text-body whitespace-pre-line break-words line-clamp-2">{r.pendingComment}</p>
                ) : r.comment ? (
                  <p className="mt-1.5 text-sm leading-[1.55] text-body whitespace-pre-line break-words">{r.comment}</p>
                ) : (
                  <p className="mt-1.5 text-sm text-faint italic">Rating only, no written comment.</p>
                )}
              </div>
              <div className="flex gap-1.5 items-center flex-wrap">
                <StatusPill status={r.status} />
                {r.editWaiting && <span className="inline-flex h-6 items-center rounded-full bg-lavender px-2.5 text-xs font-bold text-lavender-text">Edit waiting</span>}
                {r.editWaiting && (
                  <Button type="button" size="sm" variant="primary" onClick={() => setOpenEditId(r.id)}>Review edit</Button>
                )}
                {!r.editWaiting && ACTIONS[r.status].map((action) => (
                  <Button
                    key={action.label}
                    type="button"
                    size="sm"
                    variant={action.primary ? 'primary' : 'outline-light'}
                    disabled={busyId === r.id}
                    onClick={() => moderate(r, action.to)}
                  >
                    {busyId === r.id && <Loader2 className="animate-spin" aria-hidden="true" />}
                    {action.label}
                  </Button>
                ))}
              </div>
            </article>
          ))
        )}
      </div>

      <ReviewEditDrawer reviewId={openEditId} onOpenChange={(o) => !o && setOpenEditId(null)} onDecided={onEditDecided} />

      {isLoadingMore && (
        <div className="mt-2.5 flex flex-col gap-2.5">
          <ReviewSkeletons count={2} />
        </div>
      )}

      {!isLoading && !error && reviews.length > 0 && (
        <div className="flex flex-col items-center gap-2 px-1 py-4 text-center">
          {reviews.length < total ? (
            <>
              <Button type="button" variant="outline-light" onClick={loadMore} disabled={isLoadingMore}>
                {isLoadingMore && <Loader2 className="animate-spin" aria-hidden="true" />}
                Show more reviews
              </Button>
              <span className="text-[13px] text-subtle">
                Showing {reviews.length} of {total}
              </span>
            </>
          ) : (
            <span className="text-[13px] text-subtle">
              That’s all {total} {FILTER_NOUN[filter]}review{total !== 1 ? 's' : ''}.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// Placeholder rows while a page of reviews loads.
function ReviewSkeletons({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} aria-hidden="true" className="flex items-start gap-4 rounded-[18px] border border-border bg-white px-[18px] py-4">
          <div className="size-10 shrink-0 animate-pulse rounded-full bg-off" />
          <div className="flex-1 space-y-2.5">
            <div className="h-4 w-1/3 animate-pulse rounded bg-off" />
            <div className="h-3.5 w-full animate-pulse rounded bg-off" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-off" />
          </div>
        </div>
      ))}
    </>
  );
}
