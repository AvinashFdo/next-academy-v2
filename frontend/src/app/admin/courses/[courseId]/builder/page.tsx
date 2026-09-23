'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  FileCode,
  FileQuestion,
  Loader2,
  BookOpen,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import api from '@/lib/api';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import EmptyState from '@/components/common/EmptyState';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Resource {
  id: string;
  name: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
}

interface Quiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  _count: { questions: number };
}

interface Lesson {
  id: string;
  title: string;
  description: string | null;
  videoUrl: string | null;
  embedCode: string | null;
  interactiveUrl: string | null;
  order: number;
  resources: Resource[];
  quiz: Quiz | null;
}

interface Course {
  id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_STYLE: Record<string, string> = {
  DRAFT:       'bg-slate-100 text-slate-600',
  PUBLISHED:   'bg-green-50 text-green-700',
  UNPUBLISHED: 'bg-amber-50 text-amber-700',
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Unpublished',
};

// ─── LessonCard ───────────────────────────────────────────────────────────────

interface LessonCardProps {
  lesson: Lesson;
  courseId: string;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDeleteLesson: () => void;
  onDeleteResource: (id: string, name: string) => void;
  onUploadResource: (lessonId: string, file: File) => Promise<void>;
  uploadingResourceId: string | null;
  onUploadInteractive: (lessonId: string, file: File) => Promise<void>;
  uploadingInteractiveId: string | null;
  onDeleteInteractive: () => void;
  onRefetch: () => void;
}

function LessonCard({
  lesson,
  courseId,
  index,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onDeleteLesson,
  onDeleteResource,
  onUploadResource,
  uploadingResourceId,
  onUploadInteractive,
  uploadingInteractiveId,
  onDeleteInteractive,
  onRefetch,
}: LessonCardProps) {
  const resourceFileRef = useRef<HTMLInputElement>(null);
  const interactiveFileRef = useRef<HTMLInputElement>(null);

  // Expand / collapse
  const [isOpen, setIsOpen] = useState(false);

  // Edit form state - seeded from lesson, re-synced on lesson data change
  const [editForm, setEditForm] = useState({
    title: lesson.title,
    description: lesson.description ?? '',
    videoUrl: lesson.videoUrl ?? '',
    embedCode: lesson.embedCode ?? '',
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditForm({
      title: lesson.title,
      description: lesson.description ?? '',
      videoUrl: lesson.videoUrl ?? '',
      embedCode: lesson.embedCode ?? '',
    });
  }, [lesson.id, lesson.title, lesson.description, lesson.videoUrl, lesson.embedCode]);

  const isDirty =
    editForm.title !== lesson.title ||
    editForm.description !== (lesson.description ?? '') ||
    editForm.videoUrl !== (lesson.videoUrl ?? '') ||
    editForm.embedCode !== (lesson.embedCode ?? '');

  const handleSave = async () => {
    if (!editForm.title.trim()) { toast.error('Title is required', { duration: 6000 }); return; }
    setIsSaving(true);
    try {
      await apiPut(`/api/lessons/${lesson.id}`, {
        title: editForm.title.trim(),
        description: editForm.description.trim() || undefined,
        videoUrl: editForm.videoUrl.trim() || undefined,
        embedCode: editForm.embedCode.trim() || undefined,
      });
      toast.success('Lesson updated');
      onRefetch();
    } catch {
      toast.error('Failed to update lesson', { duration: 6000 });
    } finally {
      setIsSaving(false);
    }
  };

  // Badge visibility
  const hasVideo = !!(lesson.videoUrl || lesson.embedCode);
  const hasInteractive = !!lesson.interactiveUrl;
  const hasQuiz = !!lesson.quiz;
  const hasResources = lesson.resources.length > 0;
  const hasAnyBadge = hasVideo || hasInteractive || hasQuiz || hasResources;

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">

      {/* ── Collapsed header ─────────────────────────────────────────────────── */}
      <div className="p-4 flex items-start gap-3">

        {/* Up / down reorder buttons */}
        <div className="flex flex-col gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={(e) => { e.stopPropagation(); onMoveUp(); }}
            disabled={isFirst}
            className="p-0.5 rounded text-slate-300 hover:text-slate-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Move up"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onMoveDown(); }}
            disabled={isLast}
            className="p-0.5 rounded text-slate-300 hover:text-slate-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Move down"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Clickable body */}
        <div
          className="flex-1 min-w-0 cursor-pointer select-none"
          onClick={() => setIsOpen((o) => !o)}
        >
          <p className="text-xs text-slate-400 font-medium mb-0.5">
            Lesson {index + 1}
          </p>
          <h3 className="text-sm font-semibold text-brand-navy leading-snug">
            {lesson.title}
          </h3>
          {lesson.description && (
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {lesson.description}
            </p>
          )}
          {hasAnyBadge && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {hasVideo && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                  Video
                </span>
              )}
              {hasInteractive && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">
                  HTML
                </span>
              )}
              {hasQuiz && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700">
                  Quiz ({lesson.quiz!.passMark}% pass)
                </span>
              )}
              {hasResources && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {lesson.resources.length}{' '}
                  {lesson.resources.length === 1 ? 'resource' : 'resources'}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-0.5 shrink-0 mt-0.5">
          <button
            onClick={() => setIsOpen((o) => !o)}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 transition-colors"
            aria-label={isOpen ? 'Collapse lesson' : 'Expand lesson'}
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDeleteLesson(); }}
            className="p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
            title="Delete lesson"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ── Expanded body ─────────────────────────────────────────────────────── */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-5">

              {/* ── Section 1: Lesson details ─────────────────────────────── */}
              <div className="pt-4 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">
                  Lesson details
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1">
                      Title
                    </label>
                    <Input
                      value={editForm.title}
                      onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                      className="h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1">
                      Description
                    </label>
                    <Textarea
                      value={editForm.description}
                      onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="Brief lesson overview"
                      className="resize-none min-h-[60px]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1">
                      Video URL (optional)
                    </label>
                    <Input
                      value={editForm.videoUrl}
                      onChange={(e) => setEditForm((f) => ({ ...f, videoUrl: e.target.value }))}
                      placeholder="https://..."
                      className="h-9"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1">
                      Embed code (optional)
                    </label>
                    <Textarea
                      value={editForm.embedCode}
                      onChange={(e) => setEditForm((f) => ({ ...f, embedCode: e.target.value }))}
                      placeholder="Paste iframe embed code here"
                      className="resize-none min-h-[60px] font-mono text-xs"
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={!isDirty || isSaving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-blue text-white text-xs font-semibold hover:bg-brand-blue-vivid transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {isSaving ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Save
                    </button>
                  </div>
                </div>
              </div>

              {/* ── Section 2: Resources ──────────────────────────────────── */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-1.5 mb-3">
                  <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Resources
                  </span>
                </div>

                {lesson.resources.length === 0 ? (
                  <p className="text-xs text-slate-400 mb-3">No resources added yet</p>
                ) : (
                  <div className="space-y-1.5 mb-3">
                    {lesson.resources.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg bg-slate-50"
                      >
                        <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="text-xs font-medium text-slate-700 flex-1 truncate">
                          {r.name}
                        </span>
                        <span className="text-xs text-slate-400 shrink-0">
                          {formatFileSize(r.fileSize)}
                        </span>
                        <button
                          onClick={() => onDeleteResource(r.id, r.name)}
                          className="p-0.5 text-slate-400 hover:text-red-500 transition-colors"
                          title="Delete resource"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  onClick={() => resourceFileRef.current?.click()}
                  disabled={uploadingResourceId === lesson.id}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  {uploadingResourceId === lesson.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  Upload resource
                </button>
                <input
                  ref={resourceFileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadResource(lesson.id, file);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* ── Section 3: Interactive content ─────────────────────────── */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-1.5 mb-3">
                  <FileCode className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Interactive content
                  </span>
                </div>

                {lesson.interactiveUrl ? (
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <Check className="h-3.5 w-3.5 text-green-600 shrink-0" />
                      <span className="text-xs font-medium text-green-700">
                        Interactive content uploaded
                      </span>
                    </div>
                    <button
                      onClick={() => interactiveFileRef.current?.click()}
                      disabled={uploadingInteractiveId === lesson.id}
                      className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                    >
                      {uploadingInteractiveId === lesson.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        'Replace'
                      )}
                    </button>
                    <button
                      onClick={onDeleteInteractive}
                      className="text-xs font-semibold px-2.5 py-1 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => interactiveFileRef.current?.click()}
                    disabled={uploadingInteractiveId === lesson.id}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                  >
                    {uploadingInteractiveId === lesson.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    Upload HTML file
                  </button>
                )}

                <input
                  ref={interactiveFileRef}
                  type="file"
                  accept=".html"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadInteractive(lesson.id, file);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* ── Section 4: Quiz ───────────────────────────────────────── */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-1.5 mb-3">
                  <FileQuestion className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Quiz
                  </span>
                </div>

                {lesson.quiz ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-brand-navy truncate">
                        {lesson.quiz.title}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {lesson.quiz._count.questions}{' '}
                        {lesson.quiz._count.questions === 1 ? 'question' : 'questions'} ·{' '}
                        {lesson.quiz.passMark}% pass mark
                      </p>
                    </div>
                    <Link
                      href={`/admin/courses/${courseId}/quiz/${lesson.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 transition-colors shrink-0"
                    >
                      Manage quiz
                    </Link>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-400">No quiz for this lesson</p>
                    <Link
                      href={`/admin/courses/${courseId}/quiz/${lesson.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 transition-colors shrink-0"
                    >
                      Create quiz
                    </Link>
                  </div>
                )}
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CourseBuilderPage() {
  const params = useParams();
  const courseId = String(params.courseId);

  // Core data
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const refetch = useCallback(() => setFetchKey((k) => k + 1), []);

  // Add lesson form
  const [addTitle, setAddTitle] = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [isAddingLesson, setIsAddingLesson] = useState(false);

  // Delete lesson modal
  const [deleteLessonTarget, setDeleteLessonTarget] = useState<Lesson | null>(null);
  const [isDeletingLesson, setIsDeletingLesson] = useState(false);

  // Delete resource modal
  const [deleteResourceTarget, setDeleteResourceTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeletingResource, setIsDeletingResource] = useState(false);

  // Interactive content
  const [uploadingInteractiveId, setUploadingInteractiveId] = useState<string | null>(null);
  const [interactiveDeleteTarget, setInteractiveDeleteTarget] = useState<Lesson | null>(null);
  const [isDeletingInteractive, setIsDeletingInteractive] = useState(false);

  // Resource upload
  const [uploadingResourceId, setUploadingResourceId] = useState<string | null>(null);

  // Publish
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // Fetch course + lessons
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [courseRes, lessonsRes] = await Promise.all([
          apiGet<{ course: Course }>(`/api/courses/admin/${courseId}`),
          apiGet<{ lessons: Lesson[] }>(`/api/lessons/course/${courseId}`),
        ]);
        if (!active) return;
        setCourse(courseRes.data.course);
        setLessons(lessonsRes.data.lessons);
      } catch {
        if (active) setError('Failed to load builder. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [courseId, fetchKey]);

  // ── Add lesson ─────────────────────────────────────────────────────────────
  const handleAddLesson = async () => {
    if (!addTitle.trim()) { toast.error('Lesson title is required', { duration: 6000 }); return; }
    setIsAddingLesson(true);
    try {
      await apiPost(`/api/lessons/course/${courseId}`, {
        title: addTitle.trim(),
        description: addDescription.trim() || undefined,
      });
      toast.success('Lesson added');
      setAddTitle('');
      setAddDescription('');
      refetch();
    } catch {
      toast.error('Failed to add lesson', { duration: 6000 });
    } finally {
      setIsAddingLesson(false);
    }
  };

  // ── Reorder lessons ────────────────────────────────────────────────────────
  const handleReorder = async (index: number, direction: 'up' | 'down') => {
    const otherIndex = direction === 'up' ? index - 1 : index + 1;
    const updated = lessons.map((l) => ({ id: l.id, order: l.order }));
    const tmp = updated[index].order;
    updated[index].order = updated[otherIndex].order;
    updated[otherIndex].order = tmp;
    try {
      await apiPatch(`/api/lessons/course/${courseId}/reorder`, { lessonOrders: updated });
      refetch();
    } catch {
      toast.error('Failed to reorder lessons', { duration: 6000 });
    }
  };

  // ── Delete lesson ──────────────────────────────────────────────────────────
  const handleDeleteLesson = async () => {
    if (!deleteLessonTarget) return;
    setIsDeletingLesson(true);
    try {
      await apiDelete(`/api/lessons/${deleteLessonTarget.id}`);
      toast.success('Lesson deleted');
      setDeleteLessonTarget(null);
      refetch();
    } catch {
      toast.error('Failed to delete lesson', { duration: 6000 });
    } finally {
      setIsDeletingLesson(false);
    }
  };

  // ── Resource upload ────────────────────────────────────────────────────────
  const handleResourceUpload = async (lessonId: string, file: File) => {
    setUploadingResourceId(lessonId);
    try {
      const fd = new FormData();
      fd.append('resource', file);
      await api.post(`/api/resources/lesson/${lessonId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Resource uploaded');
      refetch();
    } catch {
      toast.error('Failed to upload resource', { duration: 6000 });
    } finally {
      setUploadingResourceId(null);
    }
  };

  // ── Delete resource ────────────────────────────────────────────────────────
  const handleDeleteResource = async () => {
    if (!deleteResourceTarget) return;
    setIsDeletingResource(true);
    try {
      await apiDelete(`/api/resources/${deleteResourceTarget.id}`);
      toast.success('Resource deleted');
      setDeleteResourceTarget(null);
      refetch();
    } catch {
      toast.error('Failed to delete resource', { duration: 6000 });
    } finally {
      setIsDeletingResource(false);
    }
  };

  // ── Interactive content upload ────────────────────────────────────────────
  const handleInteractiveUpload = async (lessonId: string, file: File) => {
    setUploadingInteractiveId(lessonId);
    try {
      const fd = new FormData();
      fd.append('interactive', file);
      await api.post(`/api/lessons/${lessonId}/interactive`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Interactive content uploaded');
      refetch();
    } catch {
      toast.error('Failed to upload interactive content', { duration: 6000 });
    } finally {
      setUploadingInteractiveId(null);
    }
  };

  // ── Delete interactive content ────────────────────────────────────────────
  const handleDeleteInteractive = async () => {
    if (!interactiveDeleteTarget) return;
    setIsDeletingInteractive(true);
    try {
      await apiDelete(`/api/lessons/${interactiveDeleteTarget.id}/interactive`);
      toast.success('Interactive content removed');
      setInteractiveDeleteTarget(null);
      refetch();
    } catch {
      toast.error('Failed to remove interactive content', { duration: 6000 });
    } finally {
      setIsDeletingInteractive(false);
    }
  };

  // ── Publish / Unpublish ────────────────────────────────────────────────────
  const handlePublishToggle = async () => {
    if (!course) return;
    const newStatus = course.status === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED';
    setIsPublishing(true);
    try {
      const res = await apiPatch<{ message: string; course: Course }>(
        `/api/courses/${courseId}/status`,
        { status: newStatus }
      );
      setCourse(res.data.course);
      toast.success(newStatus === 'PUBLISHED' ? 'Course published' : 'Course unpublished');
      setPublishModalOpen(false);
    } catch {
      toast.error('Failed to update course status', { duration: 6000 });
    } finally {
      setIsPublishing(false);
    }
  };

  // ── Loading / Error ────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="p-6 lg:p-8 flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="p-6 lg:p-8">
        <ErrorMessage message={error ?? 'Course not found'} onRetry={refetch} />
      </div>
    );
  }

  const isPublished = course.status === 'PUBLISHED';

  return (
    <div className="p-6 lg:p-8 max-w-6xl">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/admin/courses"
            className="p-1.5 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-brand-navy truncate">
              {course.title} - Builder
            </h1>
            <p className="text-sm text-slate-400 mt-0.5">Manage lessons and content</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Link
            href={`/admin/courses/${courseId}/edit`}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 border border-[#E2E8F0] px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit course
          </Link>

          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_STYLE[course.status]}`}>
            {STATUS_LABEL[course.status]}
          </span>

          <button
            onClick={() => setPublishModalOpen(true)}
            className={`text-sm font-semibold px-3 py-2 rounded-lg transition-colors ${
              isPublished
                ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                : 'bg-green-50 text-green-700 hover:bg-green-100'
            }`}
          >
            {isPublished ? 'Unpublish' : 'Publish'}
          </button>
        </div>
      </div>

      {/* ── Body ───────────────────────────────────────────────────── */}
      <div className="grid lg:grid-cols-[1fr_300px] gap-6 items-start">

        {/* Lesson list */}
        <div className="space-y-3">
          {lessons.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E2E8F0]">
              <EmptyState
                icon={BookOpen}
                title="No lessons yet"
                description="Add your first lesson using the form on the right"
              />
            </div>
          ) : (
            lessons.map((lesson, idx) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                courseId={courseId}
                index={idx}
                isFirst={idx === 0}
                isLast={idx === lessons.length - 1}
                onMoveUp={() => handleReorder(idx, 'up')}
                onMoveDown={() => handleReorder(idx, 'down')}
                onDeleteLesson={() => setDeleteLessonTarget(lesson)}
                onDeleteResource={(id, name) => setDeleteResourceTarget({ id, name })}
                onUploadResource={handleResourceUpload}
                uploadingResourceId={uploadingResourceId}
                onUploadInteractive={handleInteractiveUpload}
                uploadingInteractiveId={uploadingInteractiveId}
                onDeleteInteractive={() => setInteractiveDeleteTarget(lesson)}
                onRefetch={refetch}
              />
            ))
          )}
        </div>

        {/* Add lesson form */}
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-5">
          <h2 className="text-sm font-bold text-brand-navy mb-4">Add lesson</h2>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Title <span className="text-red-500">*</span>
              </label>
              <Input
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddLesson()}
                placeholder="Lesson title"
                className="h-9"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Description
              </label>
              <Textarea
                value={addDescription}
                onChange={(e) => setAddDescription(e.target.value)}
                placeholder="Brief lesson overview"
                className="resize-none min-h-[64px]"
              />
            </div>
            <button
              onClick={handleAddLesson}
              disabled={isAddingLesson}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-brand-blue rounded-lg hover:bg-brand-blue-vivid disabled:opacity-50 transition-colors"
            >
              {isAddingLesson ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add lesson
            </button>
          </div>
        </div>
      </div>

      {/* ── Modals ─────────────────────────────────────────────────── */}
      <ConfirmModal
        open={!!deleteLessonTarget}
        onOpenChange={(open) => { if (!open) setDeleteLessonTarget(null); }}
        title="Delete lesson"
        description={
          deleteLessonTarget
            ? `"${deleteLessonTarget.title}" and all its content will be permanently deleted.`
            : undefined
        }
        confirmLabel="Delete"
        onConfirm={handleDeleteLesson}
        isLoading={isDeletingLesson}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteResourceTarget}
        onOpenChange={(open) => { if (!open) setDeleteResourceTarget(null); }}
        title="Delete resource"
        description={
          deleteResourceTarget
            ? `"${deleteResourceTarget.name}" will be permanently deleted.`
            : undefined
        }
        confirmLabel="Delete"
        onConfirm={handleDeleteResource}
        isLoading={isDeletingResource}
        variant="danger"
      />

      <ConfirmModal
        open={!!interactiveDeleteTarget}
        onOpenChange={(open) => { if (!open) setInteractiveDeleteTarget(null); }}
        title="Remove interactive content"
        description="The HTML file will be permanently removed from this lesson."
        confirmLabel="Remove"
        onConfirm={handleDeleteInteractive}
        isLoading={isDeletingInteractive}
        variant="danger"
      />

      <ConfirmModal
        open={publishModalOpen}
        onOpenChange={setPublishModalOpen}
        title={isPublished ? 'Unpublish course' : 'Publish course'}
        description={
          isPublished
            ? 'This course will be hidden from the public catalog. Enrolled learners can still access it.'
            : 'This course will be visible to all learners on the public catalog.'
        }
        confirmLabel={isPublished ? 'Unpublish' : 'Publish'}
        onConfirm={handlePublishToggle}
        isLoading={isPublishing}
        variant={isPublished ? 'danger' : 'default'}
      />
    </div>
  );
}
