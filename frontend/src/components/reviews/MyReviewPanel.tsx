'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Star } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import Avatar from '@/components/common/Avatar';
import { apiDelete, apiGet, getApiErrorMessage } from '@/lib/api';
import { getToken, getUser } from '@/lib/auth';
import { cn, formatDate } from '@/lib/utils';
import ReviewModal, { type MyReview } from './ReviewModal';
import { Stars } from './StarRating';

export interface MineResponse {
  review: MyReview | null;
  canReview: boolean;
  access: 'none' | 'ended' | 'active';
  started: boolean;
}

export type PanelKind = 'review' | 'eligible' | 'needs-lesson' | 'ended' | null;

export const panelKindOf = (mine: MineResponse | null): PanelKind => {
  if (!mine) return null;
  if (mine.review) return 'review';
  if (mine.access === 'active') return mine.canReview ? 'eligible' : 'needs-lesson';
  if (mine.access === 'ended') return 'ended';
  return null; // not enrolled: nothing extra
};

/** The signed-in learner's review state for a course. Guests and staff get null. */
export function useMyReview(courseId: string, enabled = true) {
  const [mine, setMine] = useState<MineResponse | null>(null);
  const [learnerId, setLearnerId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const user = getUser();
    if (!enabled || !getToken() || user?.role !== 'LEARNER') return;
    setLearnerId(user.id);
    try {
      const res = await apiGet<MineResponse>(`/api/courses/${courseId}/reviews/mine`);
      setMine(res.data);
    } catch {
      setMine(null); // the panel is an extra: a failure just leaves it out
    }
  }, [courseId, enabled]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return { mine, learnerId, reload: load };
}

// The block at the top of the reviews list: a prompt, or the learner's own review.
export default function MyReviewPanel({
  course,
  mine,
  reload,
}: {
  course: { id: string; title: string; thumbnail?: string | null };
  mine: MineResponse;
  reload: () => Promise<void>;
}) {
  const kind = panelKindOf(mine);
  const [modal, setModal] = useState<'write' | 'edit' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const user = getUser();
  const learnUrl = `/learner/courses/${course.id}/learn`;

  const remove = async () => {
    if (!mine.review) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/reviews/${mine.review.id}`);
      toast.success('Your review was deleted.');
      setConfirmDelete(false);
      await reload();
      window.dispatchEvent(new Event('reviews:mine-changed'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'We couldn’t delete your review. Please try again.'), { duration: 6000 });
    } finally {
      setDeleting(false);
    }
  };

  if (!kind) return null;

  return (
    <>
      {kind === 'eligible' && (
        <div className="flex flex-wrap items-center gap-4 rounded-card bg-tint p-5">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-[17px] font-bold">How are you finding {course.title}?</h3>
            <p className="mt-1 text-sm text-body">Share your experience to help other learners choose the right course.</p>
          </div>
          <Button type="button" onClick={() => setModal('write')}><Star aria-hidden="true" />Write a review</Button>
        </div>
      )}
      {kind === 'needs-lesson' && (
        <div className="flex flex-wrap items-center gap-4 rounded-card bg-off p-5">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-[17px] font-bold">You can review this course after your first lesson</h3>
            <p className="mt-1 text-sm text-body">Complete at least one lesson, then come back here to share what you think.</p>
          </div>
          <Link href={learnUrl} className={buttonVariants({ variant: 'outline' })}>{mine.started ? 'Continue learning' : 'Start learning'}</Link>
        </div>
      )}
      {kind === 'ended' && (
        <div className="rounded-card bg-off p-5">
          <h3 className="text-[17px] font-bold">Reviews are open to learners with active access</h3>
          <p className="mt-1 text-sm text-body">Your access to this course has ended, so you can&rsquo;t write a review right now.</p>
        </div>
      )}
      {kind === 'review' && mine.review && (
        <div className="rounded-card border-[1.5px] border-tint-mid bg-[#F7FAFE] p-5">
          <div className="flex items-center gap-3">
            <Avatar name={user?.name ?? 'You'} profileImage={user?.profileImage} />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold">Your review</div>
              <div className="text-xs text-subtle">
                {mine.review.editedAt ? `Edited ${formatDate(mine.review.editedAt)}` : `Posted ${formatDate(mine.review.createdAt)}`}
              </div>
            </div>
            <Stars rating={mine.review.rating} size="size-4" />
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-body text-pretty">{mine.review.comment}</p>
          <div className="mt-4 flex gap-2">
            <Button type="button" size="sm" variant="outline-light" className="bg-white" onClick={() => setModal('edit')}>Edit</Button>
            <Button type="button" size="sm" variant="ghost" className={cn('text-danger hover:bg-danger-bg hover:text-danger')} onClick={() => setConfirmDelete(true)}>Delete</Button>
          </div>
        </div>
      )}

      <ReviewModal
        open={modal !== null}
        onOpenChange={(o) => !o && setModal(null)}
        course={course}
        existing={modal === 'edit' ? mine.review : null}
        onSaved={() => {
          void reload();
          window.dispatchEvent(new Event('reviews:mine-changed'));
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete your review?"
        description={`Your rating and comment will be removed from ${course.title}. You can write a new review at any time.`}
        confirmLabel="Delete review"
        destructive
        isLoading={deleting}
        onConfirm={remove}
      />
    </>
  );
}
