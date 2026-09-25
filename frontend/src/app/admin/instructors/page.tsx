'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { toast } from 'sonner';
import { Loader2, MoreVertical, Star, Trash2, Upload } from 'lucide-react';
import { apiGet, apiDelete } from '@/lib/api';
import api from '@/lib/api';
import { cn, getImageUrl } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import EmptyState from '@/components/common/EmptyState';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InstructorRow {
  id: string;
  name: string;
  title: string | null;
  bio: string | null;
  photo: string | null;
  _count: { courses: number };
  avgRating: number;
}

const CARD_TINTS = ['bg-tint-strong', 'bg-butter', 'bg-lavender', 'bg-mint'];

function tintFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) & 0xffffffff;
  return CARD_TINTS[Math.abs(hash) % CARD_TINTS.length];
}

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── InstructorCard ─────────────────────────────────────────────────────────────
// Module-scope, not defined inside the page render — an inline component
// definition gets a new identity on every render and React would remount it.

interface InstructorCardProps {
  instructor: InstructorRow;
  onEdit: () => void;
  onDelete: () => void;
}

function InstructorCard({ instructor, onEdit, onDelete }: InstructorCardProps) {
  const imageUrl = getImageUrl(instructor.photo);
  const initial = instructor.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="bg-white border border-border rounded-[22px] p-2.5">
      <div className={cn('rounded-2xl h-[150px] flex items-end justify-center overflow-hidden', tintFor(instructor.id))}>
        {imageUrl ? (
          <div className="relative w-[120px] h-[140px] shrink-0">
            <Image src={imageUrl} alt={instructor.name} fill sizes="120px" className="object-cover rounded-t-full" />
          </div>
        ) : (
          <span className="w-[120px] h-[140px] shrink-0 flex items-end justify-center pb-4 text-4xl font-extrabold text-ink/40">
            {initial}
          </span>
        )}
      </div>
      <div className="px-2 pt-3.5 pb-1.5">
        <div className="font-extrabold text-base truncate">{instructor.name}</div>
        {instructor.title && <div className="text-[13px] font-semibold text-accent mt-0.5 truncate">{instructor.title}</div>}
        <div className="text-xs text-subtle mt-2">
          {instructor._count.courses} course{instructor._count.courses === 1 ? '' : 's'}
          {instructor.avgRating > 0 && (
            <> · <Star className="inline h-3 w-3 -mt-0.5 fill-star text-star" /> {instructor.avgRating.toFixed(1)}</>
          )}
        </div>
        <div className="flex gap-1.5 mt-3">
          <Button type="button" variant="outline" size="sm" className="flex-1" onClick={onEdit}>
            Edit profile
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger className="shrink-0 rounded-[9px] border-[1.5px] border-border-strong px-2.5 text-faint hover:text-ink hover:bg-off transition-colors">
              <MoreVertical className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 /> Delete instructor
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}

// ─── InstructorDialog ───────────────────────────────────────────────────────────

interface InstructorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instructor: InstructorRow | null;
  isSaving: boolean;
  onSubmit: (fields: { name: string; title: string; bio: string }, photoFile: File | null) => void;
}

function InstructorDialog({ open, onOpenChange, instructor, isSaving, onSubmit }: InstructorDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [bio, setBio] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(instructor?.name ?? '');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTitle(instructor?.title ?? '');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBio(instructor?.bio ?? '');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotoFile(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotoPreview(getImageUrl(instructor?.photo));
  }, [open, instructor?.id]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (photoFile && photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  useEffect(() => {
    return () => {
      if (photoFile && photoPreview) URL.revokeObjectURL(photoPreview);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoPreview]);

  const handleSubmit = () => {
    if (!name.trim()) { toast.error('Instructor name is required', { duration: 6000 }); return; }
    onSubmit({ name: name.trim(), title: title.trim(), bio: bio.trim() }, photoFile);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{instructor ? 'Edit instructor' : 'Add instructor'}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3.5">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="relative shrink-0 w-16 h-16 rounded-full overflow-hidden bg-tint border border-border-strong grid place-items-center"
            >
              {photoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element -- can be a blob: object URL, which next/image can't optimize
                <img src={photoPreview} alt="" className="absolute inset-0 w-full h-full object-cover" />
              ) : (
                <span className="text-lg font-extrabold text-accent">{name.trim().charAt(0).toUpperCase() || '?'}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-[13px] font-bold px-3 py-2 rounded-[10px] border-[1.5px] border-border-strong text-ink hover:bg-off transition-colors"
            >
              <Upload className="h-3.5 w-3.5" /> {photoPreview ? 'Replace photo' : 'Upload photo'}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
          </div>

          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Reyes"
              className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Title
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Senior Product Designer"
              className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Bio
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={4}
              className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent resize-y min-h-[90px]"
            />
          </label>
        </div>

        <Button type="button" variant="primary" className="w-full" disabled={isSaving} onClick={handleSubmit}>
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {instructor ? 'Save changes' : 'Add instructor'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminInstructorsPage() {
  const [instructors, setInstructors] = useState<InstructorRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingInstructor, setEditingInstructor] = useState<InstructorRow | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InstructorRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ instructors: InstructorRow[] }>('/api/instructors');
        if (active) setInstructors(res.data.instructors);
      } catch {
        if (active) setError('Failed to load instructors.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [fetchKey]);

  const openCreate = () => { setEditingInstructor(null); setDialogOpen(true); };
  const openEdit = (instructor: InstructorRow) => { setEditingInstructor(instructor); setDialogOpen(true); };

  const handleSubmit = async (fields: { name: string; title: string; bio: string }, photoFile: File | null) => {
    setIsSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', fields.name);
      fd.append('title', fields.title);
      fd.append('bio', fields.bio);
      if (photoFile) fd.append('photo', photoFile);

      if (editingInstructor) {
        const res = await api.patch<{ instructor: InstructorRow }>(`/api/instructors/${editingInstructor.id}`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        // The update endpoint doesn't return `_count`/`avgRating` — merge
        // only the edited fields so the existing course count and rating
        // survive.
        const { name, title, bio, photo } = res.data.instructor;
        setInstructors((prev) => prev.map((i) => (i.id === editingInstructor.id ? { ...i, name, title, bio, photo } : i)));
        toast.success('Instructor updated');
      } else {
        const res = await api.post<{ instructor: InstructorRow }>('/api/instructors', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const created: InstructorRow = { ...res.data.instructor, _count: { courses: 0 }, avgRating: 0 };
        setInstructors((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        toast.success('Instructor added');
      }
      setDialogOpen(false);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to save instructor'), { duration: 6000 });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await apiDelete(`/api/instructors/${deleteTarget.id}`);
      toast.success('Instructor deleted');
      setInstructors((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete instructor'), { duration: 6000 });
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Instructors</h1>
          <p className="text-sm text-subtle mt-1">Optional per course — courses without one hide the instructor section</p>
        </div>
        <Button type="button" variant="primary" onClick={openCreate}>
          + Add instructor
        </Button>
      </div>

      {instructors.length === 0 ? (
        <div className="bg-white border border-border rounded-[20px] mt-4">
          <EmptyState title="No instructors yet" description="Add an instructor to start assigning them to courses." />
        </div>
      ) : (
        <div className="grid gap-3.5 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
          {instructors.map((instructor) => (
            <InstructorCard
              key={instructor.id}
              instructor={instructor}
              onEdit={() => openEdit(instructor)}
              onDelete={() => setDeleteTarget(instructor)}
            />
          ))}
        </div>
      )}

      <InstructorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        instructor={editingInstructor}
        isSaving={isSaving}
        onSubmit={handleSubmit}
      />

      <ConfirmModal
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete instructor"
        description={
          deleteTarget
            ? `"${deleteTarget.name}" will be removed from any courses they're assigned to (their instructor section will be hidden), then permanently deleted.`
            : undefined
        }
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isLoading={isDeleting}
        variant="danger"
      />
    </div>
  );
}
