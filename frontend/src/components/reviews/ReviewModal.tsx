'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { Check, CircleAlert, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import { apiPatch, apiPost } from '@/lib/api';
import { getImageUrl, cn } from '@/lib/utils';
import { StarInput } from './StarRating';

export const COMMENT_MIN = 20;
export const COMMENT_MAX = 1000;

export interface MyReview {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  editedAt: string | null;
}

interface ReviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: { id: string; title: string; thumbnail?: string | null };
  /** Present when editing. */
  existing?: MyReview | null;
  /** A star already chosen (from the completion screen). */
  initialRating?: number;
  onSaved: (review: MyReview, mode: 'created' | 'edited') => void;
}

// Write or edit a review. Learners never see moderation: the copy only ever says
// "your review", and the success text is the same whatever an admin later decides.
export default function ReviewModal(props: ReviewModalProps) {
  // Remount on every opening so the fields start from the right values.
  const [session, setSession] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (props.open) setSession((s) => s + 1);
  }, [props.open]);
  return <ModalBody key={session} {...props} />;
}

function ModalBody({ open, onOpenChange, course, existing, initialRating = 0, onSaved }: ReviewModalProps) {
  const editing = !!existing;
  const [rating, setRating] = useState(existing?.rating ?? initialRating);
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [phase, setPhase] = useState<'form' | 'saving' | 'done'>('form');
  const [errors, setErrors] = useState<{ rating?: string; comment?: string }>({});
  const [failed, setFailed] = useState('');
  const [discard, setDiscard] = useState(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);

  const trimmed = comment.trim();
  const dirty = rating !== (existing?.rating ?? initialRating) || comment !== (existing?.comment ?? '');
  const remaining = COMMENT_MIN - trimmed.length;
  const saving = phase === 'saving';

  useEffect(() => {
    if (phase === 'done') doneHeading.current?.focus();
  }, [phase]);

  const requestClose = () => {
    if (saving) return;
    if (phase === 'form' && dirty && trimmed.length > 0 && !(editing && !dirty)) setDiscard(true);
    else onOpenChange(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const found: typeof errors = {};
    if (!rating) found.rating = 'Choose a star rating.';
    if (trimmed.length < COMMENT_MIN) found.comment = `Your review needs at least ${COMMENT_MIN} characters.`;
    setErrors(found);
    setFailed('');
    if (found.rating || found.comment) return;

    setPhase('saving');
    try {
      const res = editing
        ? await apiPatch<{ review: MyReview }>(`/api/reviews/${existing!.id}`, { rating, comment: trimmed })
        : await apiPost<{ review: MyReview }>(`/api/courses/${course.id}/reviews`, { rating, comment: trimmed });
      onSaved(res.data.review, editing ? 'edited' : 'created');
      setPhase('done');
    } catch (err) {
      const data = (err as { response?: { status?: number; data?: { code?: string; error?: string } } })?.response;
      setPhase('form');
      if (data?.status === 400 && data.data?.code === 'invalid_rating') setErrors({ rating: 'Choose a star rating.' });
      else if (data?.status === 400 && data.data?.error) setErrors({ comment: data.data.error });
      else if (data?.status === 403 && data.data?.code === 'not_eligible') setFailed('Complete at least one lesson before you review this course.');
      else if (data?.status === 409) setFailed('You have already reviewed this course. Close this window and use Edit on your review.');
      else setFailed('We couldn’t save your review. Check your connection and try again. Your rating and comment are still here.');
    }
  };

  const thumb = getImageUrl(course.thumbnail);

  return (
    <>
      <DialogPrimitive.Root open={open} onOpenChange={(o) => (o ? onOpenChange(true) : requestClose())}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 isolate z-50 bg-ink/[.42] duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
          <DialogPrimitive.Popup
            className="fixed z-50 flex max-h-[92vh] flex-col overflow-y-auto bg-white shadow-modal outline-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-[22px] sm:left-1/2 sm:top-1/2 sm:w-[560px] sm:max-w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px]"
          >
            {phase === 'done' ? (
              <div className="flex flex-col items-center px-6 pb-7 pt-9 text-center">
                <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-mint text-success-text"><Check className="size-6" strokeWidth={3} /></span>
                <DialogPrimitive.Title ref={doneHeading} tabIndex={-1} className="mt-4 text-2xl font-extrabold tracking-[-0.02em] outline-none">
                  {editing ? 'Changes saved' : 'Thanks for your review!'}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="mt-2 max-w-[400px] text-[15px] leading-relaxed text-body">
                  {editing
                    ? 'Your review has been updated. You can change it again at any time from the course page.'
                    : 'Your review helps other learners choose the right course. You can edit or delete it at any time from the course page.'}
                </DialogPrimitive.Description>
                <Button type="button" className="mt-6 min-w-32" onClick={() => onOpenChange(false)}>Done</Button>
              </div>
            ) : (
              <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
                <div className="flex items-center gap-3.5 border-b border-hairline px-5 py-4">
                  <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-tint-strong">
                    {thumb && <Image src={thumb} alt="" fill sizes="64px" className="object-cover" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <DialogPrimitive.Title className="text-lg font-extrabold leading-tight tracking-[-0.02em]">{editing ? 'Edit your review' : 'Write a review'}</DialogPrimitive.Title>
                    <DialogPrimitive.Description className="truncate text-[13px] text-subtle">{course.title}</DialogPrimitive.Description>
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={requestClose}><X /></Button>
                </div>

                <div className="space-y-5 px-5 py-5">
                  {failed && (
                    <div role="alert" className="flex items-start gap-3 rounded-[14px] bg-danger-bg px-4 py-3 text-sm leading-normal text-danger">
                      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>{failed}</span>
                    </div>
                  )}

                  <fieldset disabled={saving}>
                    <legend className="mb-1 text-sm font-bold">Your rating</legend>
                    <StarInput value={rating} onChange={(n) => { setRating(n); if (errors.rating) setErrors((p) => ({ ...p, rating: undefined })); }} describedBy={errors.rating ? 'rv-rating-err' : undefined} invalid={!!errors.rating} />
                    {errors.rating && <p id="rv-rating-err" role="alert" className="mt-1 text-[13px] font-semibold text-danger">{errors.rating}</p>}
                  </fieldset>

                  <div>
                    <label htmlFor="rv-comment" className="mb-1.5 block text-sm font-bold">Your review</label>
                    <Textarea
                      id="rv-comment"
                      rows={6}
                      maxLength={COMMENT_MAX}
                      value={comment}
                      disabled={saving}
                      onChange={(e) => { setComment(e.target.value); if (errors.comment) setErrors((p) => ({ ...p, comment: undefined })); }}
                      placeholder="What did you like? What could be better? Would you recommend it to others?"
                      aria-invalid={!!errors.comment}
                      aria-describedby={cn('rv-hint', errors.comment && 'rv-comment-err')}
                      className="min-h-[148px] resize-y py-2.5 text-base leading-relaxed"
                    />
                    <div className="mt-1.5 flex justify-between gap-3 text-[13px]">
                      <div id="rv-hint" className={cn('min-w-0', remaining > 0 ? 'text-subtle' : 'text-success-text')}>
                        {errors.comment ? <span id="rv-comment-err" role="alert" className="font-semibold text-danger">{errors.comment}</span>
                          : remaining > 0 ? (trimmed.length === 0 ? 'At least 20 characters' : `${remaining} more character${remaining === 1 ? '' : 's'} needed`) : 'At least 20 characters'}
                      </div>
                      <div aria-live="polite" className={cn('shrink-0 tabular-nums', comment.length >= 950 ? 'font-bold text-warning-text' : 'text-subtle')}>{comment.length} / {COMMENT_MAX}</div>
                    </div>
                    <p className="mt-3 text-[13px] leading-normal text-subtle">
                      Reviews are public and show your first name and initial. Please follow our <Link href="/terms#terms-reviews" target="_blank" className="font-bold text-accent hover:text-accent-hover">review guidelines</Link>.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 border-t border-hairline px-5 py-4 sm:justify-end max-sm:[&>button]:flex-1">
                  <Button type="button" variant="outline-light" onClick={requestClose} disabled={saving}>Cancel</Button>
                  <Button type="submit" disabled={saving} aria-busy={saving}>
                    {saving ? (<><Loader2 className="animate-spin" aria-hidden="true" />{editing ? 'Saving…' : 'Submitting…'}</>) : editing ? 'Save changes' : 'Submit review'}
                  </Button>
                </div>
              </form>
            )}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title="Discard your review?"
        description="What you've written so far will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep writing"
        destructive
        onConfirm={() => { setDiscard(false); onOpenChange(false); }}
      />
    </>
  );
}
