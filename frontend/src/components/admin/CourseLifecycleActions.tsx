'use client';

import { useState } from 'react';
import { Archive, ArchiveRestore, Loader2, MoreHorizontal, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiDelete, apiPatch } from '@/lib/api';
import { cn } from '@/lib/utils';
import ConfirmModal from '@/components/common/ConfirmModal';
import TypeToConfirmModal from '@/components/common/TypeToConfirmModal';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export interface LifecycleCourse {
  id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  counts: { enrollments: number; transactions: number; certificates: number };
}

const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? 's' : ''}`;

// Mirrors the backend rule (DELETE /api/courses/:id returns 409 in the same
// cases). The backend is the real guard; this only explains the disabled button.
export function deleteBlockReason({ enrollments, transactions, certificates }: LifecycleCourse['counts']): string | null {
  const parts = [
    enrollments > 0 && plural(enrollments, 'enrolment'),
    transactions > 0 && plural(transactions, 'payment'),
    certificates > 0 && plural(certificates, 'certificate'),
  ].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `Has ${list}. Archive it instead.`;
}

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

type DialogKind = 'archive' | 'unarchive' | 'delete' | null;

interface CourseLifecycleActionsProps {
  course: LifecycleCourse;
  /** 'menu': a "More" menu for table rows. 'panel': two buttons for the edit page. */
  variant: 'menu' | 'panel';
  onChanged: () => void;
  onDeleted: () => void;
}

// Archive / Unarchive / Delete for one course, with their confirmation dialogs.
export default function CourseLifecycleActions({ course, variant, onChanged, onDeleted }: CourseLifecycleActionsProps) {
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [busy, setBusy] = useState(false);
  const [restoreAs, setRestoreAs] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');

  const archived = course.status === 'ARCHIVED';
  const blockReason = deleteBlockReason(course.counts);

  const setStatus = async (status: 'ARCHIVED' | 'DRAFT' | 'PUBLISHED', success: string) => {
    setBusy(true);
    try {
      await apiPatch(`/api/courses/${course.id}/status`, { status });
      toast.success(success);
      setDialog(null);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the course.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await apiDelete(`/api/courses/${course.id}`);
      toast.success('Course deleted');
      setDialog(null);
      onDeleted();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete the course.'), { duration: 6000 });
      // The counts may have changed since the page loaded.
      setDialog(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const archiveLabel = archived ? 'Unarchive' : 'Archive';
  const ArchiveIcon = archived ? ArchiveRestore : Archive;
  const openArchive = () => setDialog(archived ? 'unarchive' : 'archive');

  return (
    <>
      {variant === 'menu' ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`More actions for ${course.title}`}
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-ink hover:border-accent transition-colors"
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onClick={openArchive}>
              <ArchiveIcon /> {archiveLabel}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              disabled={!!blockReason}
              onClick={() => setDialog('delete')}
              className="flex-wrap"
            >
              <Trash2 /> Delete
              {blockReason && (
                <span className="basis-full pl-[22px] text-xs text-subtle font-normal">{blockReason}</span>
              )}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <TooltipProvider>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline-light" onClick={openArchive} className="justify-start">
              <ArchiveIcon className="h-4 w-4" /> {archiveLabel} course
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className={cn('block', blockReason && 'cursor-not-allowed')}>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={!!blockReason}
                      onClick={() => setDialog('delete')}
                      className="w-full justify-start disabled:pointer-events-none"
                    >
                      <Trash2 className="h-4 w-4" /> Delete course
                    </Button>
                  </span>
                }
              />
              {blockReason && <TooltipContent>{blockReason}</TooltipContent>}
            </Tooltip>
            {blockReason && <p className="text-xs text-subtle">{blockReason}</p>}
          </div>
        </TooltipProvider>
      )}

      <ConfirmModal
        open={dialog === 'archive'}
        onOpenChange={(open) => !open && !busy && setDialog(null)}
        title="Archive this course?"
        description={`"${course.title}" will be hidden from the catalogue, search and the home page, and new learners won't be able to enrol or buy it. People already enrolled keep full access, and issued certificates stay valid. You can unarchive it at any time.`}
        confirmLabel="Archive course"
        isLoading={busy}
        onConfirm={() => setStatus('ARCHIVED', 'Course archived')}
      />

      <Dialog open={dialog === 'unarchive'} onOpenChange={(open) => !open && !busy && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unarchive this course</DialogTitle>
            <DialogDescription>
              Choose how &ldquo;{course.title}&rdquo; should come back.
            </DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Restore as" className="grid gap-2">
            {([
              ['DRAFT', 'Draft', 'Stays hidden until you publish it.'],
              ['PUBLISHED', 'Published', 'Visible in the catalogue and open for enrolment straight away.'],
            ] as const).map(([value, label, hint]) => (
              <label
                key={value}
                className={cn(
                  'flex items-start gap-3 rounded-xl border-[1.5px] p-3 cursor-pointer transition-colors',
                  restoreAs === value ? 'border-accent bg-tint' : 'border-border hover:bg-off'
                )}
              >
                <input
                  type="radio"
                  name="restore-as"
                  value={value}
                  checked={restoreAs === value}
                  onChange={() => setRestoreAs(value)}
                  className="mt-1 accent-[#2F6FDB]"
                />
                <span>
                  <span className="block text-sm font-bold text-ink">{label}</span>
                  <span className="block text-xs text-subtle mt-0.5">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline-light" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={() => setStatus(restoreAs, restoreAs === 'PUBLISHED' ? 'Course published' : 'Course restored as draft')}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Unarchive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TypeToConfirmModal
        open={dialog === 'delete'}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Delete this course permanently?"
        description="This removes the course, its modules, lessons, quizzes, assessments, resources and uploaded files. It can't be undone. Courses that have enrolments, payments or certificates can only be archived."
        confirmPhrase={course.title}
        confirmLabel="Delete course"
        isLoading={busy}
        onConfirm={remove}
      />
    </>
  );
}
