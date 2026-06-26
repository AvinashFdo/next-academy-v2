'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  GripVertical,
  Pencil,
  Paperclip,
  Upload,
  FileQuestion,
  Trash2,
  X,
  Check,
  Loader2,
  BookOpen,
  Plus,
} from 'lucide-react';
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
  h5pUrl: string | null;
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

function h5pFolderName(url: string): string {
  const parts = url.split('/');
  return parts[parts.length - 2] ?? 'h5p-content';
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
  isEditing: boolean;
  editState: { title: string; description: string; videoUrl: string; embedCode: string };
  isSavingEdit: boolean;
  onEditChange: (field: keyof LessonCardProps['editState'], value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onDeleteLesson: () => void;
  expandedResources: boolean;
  expandedH5p: boolean;
  onToggleResources: () => void;
  onToggleH5p: () => void;
  uploadingResourceId: string | null;
  onUploadResource: (lessonId: string, file: File) => Promise<void>;
  onDeleteResource: (id: string, name: string) => void;
  uploadingH5pId: string | null;
  onUploadH5p: (lessonId: string, file: File) => Promise<void>;
  onDeleteH5p: () => void;
}

function LessonCard({
  lesson,
  courseId,
  index,
  isEditing,
  editState,
  isSavingEdit,
  onEditChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDeleteLesson,
  expandedResources,
  expandedH5p,
  onToggleResources,
  onToggleH5p,
  uploadingResourceId,
  onUploadResource,
  onDeleteResource,
  uploadingH5pId,
  onUploadH5p,
  onDeleteH5p,
}: LessonCardProps) {
  const resourceFileRef = useRef<HTMLInputElement>(null);
  const h5pFileRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      {/* ── Main card ── */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
        {isEditing ? (
          /* Inline edit form */
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                Editing lesson {index + 1}
              </span>
              <button
                onClick={onCancelEdit}
                className="p-1 rounded text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">Title *</label>
              <Input
                value={editState.title}
                onChange={(e) => onEditChange('title', e.target.value)}
                placeholder="Lesson title"
                className="h-9"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">Description</label>
              <Textarea
                value={editState.description}
                onChange={(e) => onEditChange('description', e.target.value)}
                placeholder="Brief lesson overview"
                className="resize-none min-h-[64px]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">Video URL</label>
              <Input
                value={editState.videoUrl}
                onChange={(e) => onEditChange('videoUrl', e.target.value)}
                placeholder="https://..."
                className="h-9"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-1">Embed code</label>
              <Textarea
                value={editState.embedCode}
                onChange={(e) => onEditChange('embedCode', e.target.value)}
                placeholder="Paste iframe embed code here"
                className="resize-none min-h-[64px] font-mono text-xs"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={onCancelEdit}
                disabled={isSavingEdit}
                className="px-3 py-2 text-sm font-medium text-slate-600 border border-[#E2E8F0] rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={onSaveEdit}
                disabled={isSavingEdit}
                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-brand-blue rounded-lg hover:bg-brand-blue-vivid disabled:opacity-50 transition-colors"
              >
                {isSavingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Save
              </button>
            </div>
          </div>
        ) : (
          /* Default card view */
          <div className="p-4">
            <div className="flex items-start gap-3">
              {/* Drag handle */}
              <GripVertical className="h-4 w-4 text-slate-300 mt-1 shrink-0 cursor-grab" />

              {/* Content */}
              <div className="flex-1 min-w-0">
                <p className="text-xs text-slate-400 font-medium mb-0.5">Lesson {index + 1}</p>
                <h3 className="text-sm font-semibold text-brand-navy leading-snug">{lesson.title}</h3>
                {lesson.description && (
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{lesson.description}</p>
                )}

                {/* Badges */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {lesson.videoUrl && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                      Video
                    </span>
                  )}
                  {lesson.h5pUrl && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700">
                      H5P
                    </span>
                  )}
                  {lesson.quiz && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700">
                      Quiz ({lesson.quiz.passMark}% pass)
                    </span>
                  )}
                  {lesson.resources.length > 0 && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {lesson.resources.length} {lesson.resources.length === 1 ? 'resource' : 'resources'}
                    </span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={onStartEdit}
                  title="Edit"
                  className="p-1.5 rounded-md text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={onToggleResources}
                  title="Resources"
                  className={`p-1.5 rounded-md transition-colors ${expandedResources ? 'text-brand-blue bg-blue-50' : 'text-slate-400 hover:text-brand-blue hover:bg-blue-50'}`}
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={onToggleH5p}
                  title="H5P"
                  className={`p-1.5 rounded-md transition-colors ${expandedH5p ? 'text-purple-600 bg-purple-50' : 'text-slate-400 hover:text-purple-600 hover:bg-purple-50'}`}
                >
                  <Upload className="h-3.5 w-3.5" />
                </button>
                <Link
                  href={`/admin/courses/${courseId}/quiz/${lesson.id}`}
                  title="Quiz"
                  className="p-1.5 rounded-md text-slate-400 hover:text-green-600 hover:bg-green-50 transition-colors"
                >
                  <FileQuestion className="h-3.5 w-3.5" />
                </Link>
                <button
                  onClick={onDeleteLesson}
                  title="Delete"
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Resources panel ── */}
      {expandedResources && (
        <div className="mt-1.5 bg-white rounded-xl border border-[#E2E8F0] p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Resources</p>

          {lesson.resources.length === 0 ? (
            <p className="text-xs text-slate-400 mb-3">No resources uploaded yet.</p>
          ) : (
            <div className="space-y-1.5 mb-3">
              {lesson.resources.map((r) => (
                <div key={r.id} className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg bg-slate-50">
                  <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-700 flex-1 truncate">{r.name}</span>
                  <span className="text-xs text-slate-400 shrink-0">{formatFileSize(r.fileSize)}</span>
                  <button
                    onClick={() => onDeleteResource(r.id, r.name)}
                    className="p-0.5 text-slate-400 hover:text-red-500 transition-colors"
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
            className="inline-flex items-center gap-2 text-sm font-medium text-brand-blue hover:text-brand-blue-vivid disabled:opacity-50 transition-colors"
          >
            {uploadingResourceId === lesson.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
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
      )}

      {/* ── H5P panel ── */}
      {expandedH5p && (
        <div className="mt-1.5 bg-white rounded-xl border border-[#E2E8F0] p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">H5P Content</p>

          {lesson.h5pUrl ? (
            <div className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg bg-purple-50 mb-3">
              <Upload className="h-3.5 w-3.5 text-purple-500 shrink-0" />
              <span className="text-xs font-medium text-purple-700 flex-1 truncate">
                {h5pFolderName(lesson.h5pUrl)}
              </span>
              <button
                onClick={() => h5pFileRef.current?.click()}
                disabled={uploadingH5pId === lesson.id}
                className="text-xs font-medium text-purple-600 hover:text-purple-800 transition-colors"
              >
                Replace
              </button>
              <button
                onClick={onDeleteH5p}
                className="text-xs font-medium text-red-500 hover:text-red-700 transition-colors"
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="mb-3">
              <p className="text-xs text-slate-400 mb-2">No H5P package uploaded yet.</p>
              <button
                onClick={() => h5pFileRef.current?.click()}
                disabled={uploadingH5pId === lesson.id}
                className="inline-flex items-center gap-2 text-sm font-medium text-purple-600 hover:text-purple-800 disabled:opacity-50 transition-colors"
              >
                {uploadingH5pId === lesson.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload H5P package
              </button>
            </div>
          )}

          {uploadingH5pId === lesson.id && (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> Uploading and extracting...
            </p>
          )}

          <input
            ref={h5pFileRef}
            type="file"
            accept=".h5p"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadH5p(lesson.id, file);
              e.target.value = '';
            }}
          />
        </div>
      )}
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
  const [addVideoUrl, setAddVideoUrl] = useState('');
  const [addEmbedCode, setAddEmbedCode] = useState('');
  const [isAddingLesson, setIsAddingLesson] = useState(false);

  // Inline edit
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editState, setEditState] = useState({ title: '', description: '', videoUrl: '', embedCode: '' });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Panels
  const [expandedResources, setExpandedResources] = useState<string | null>(null);
  const [expandedH5p, setExpandedH5p] = useState<string | null>(null);

  // Delete lesson modal
  const [deleteLessonTarget, setDeleteLessonTarget] = useState<Lesson | null>(null);
  const [isDeletingLesson, setIsDeletingLesson] = useState(false);

  // Delete resource modal
  const [deleteResourceTarget, setDeleteResourceTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeletingResource, setIsDeletingResource] = useState(false);

  // H5P
  const [uploadingH5pId, setUploadingH5pId] = useState<string | null>(null);
  const [h5pDeleteTarget, setH5pDeleteTarget] = useState<Lesson | null>(null);
  const [isDeletingH5p, setIsDeletingH5p] = useState(false);

  // Resource upload
  const [uploadingResourceId, setUploadingResourceId] = useState<string | null>(null);

  // Publish
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // Fetch course + lessons on mount and on refetch
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);

    Promise.all([
      apiGet<{ course: Course }>(`/api/courses/admin/${courseId}`),
      apiGet<{ lessons: Lesson[] }>(`/api/lessons/course/${courseId}`),
    ])
      .then(([courseRes, lessonsRes]) => {
        if (!active) return;
        setCourse(courseRes.data.course);
        setLessons(lessonsRes.data.lessons);
      })
      .catch(() => {
        if (active) setError('Failed to load builder. Please try again.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => { active = false; };
  }, [courseId, fetchKey]);

  // ── Add lesson ─────────────────────────────────────────────────────────────
  const handleAddLesson = async () => {
    if (!addTitle.trim()) { toast.error('Lesson title is required'); return; }
    setIsAddingLesson(true);
    try {
      await apiPost(`/api/lessons/course/${courseId}`, {
        title: addTitle.trim(),
        description: addDescription.trim() || undefined,
        videoUrl: addVideoUrl.trim() || undefined,
        embedCode: addEmbedCode.trim() || undefined,
      });
      toast.success('Lesson added');
      setAddTitle('');
      setAddDescription('');
      setAddVideoUrl('');
      setAddEmbedCode('');
      refetch();
    } catch {
      toast.error('Failed to add lesson');
    } finally {
      setIsAddingLesson(false);
    }
  };

  // ── Inline edit ────────────────────────────────────────────────────────────
  const startEdit = (lesson: Lesson) => {
    setEditingLessonId(lesson.id);
    setEditState({
      title: lesson.title,
      description: lesson.description ?? '',
      videoUrl: lesson.videoUrl ?? '',
      embedCode: lesson.embedCode ?? '',
    });
  };

  const handleSaveEdit = async () => {
    if (!editState.title.trim()) { toast.error('Title is required'); return; }
    setIsSavingEdit(true);
    try {
      await apiPut(`/api/lessons/${editingLessonId}`, {
        title: editState.title.trim(),
        description: editState.description.trim() || undefined,
        videoUrl: editState.videoUrl.trim() || undefined,
        embedCode: editState.embedCode.trim() || undefined,
      });
      toast.success('Lesson updated');
      setEditingLessonId(null);
      refetch();
    } catch {
      toast.error('Failed to update lesson');
    } finally {
      setIsSavingEdit(false);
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
      toast.error('Failed to delete lesson');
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
      toast.error('Failed to upload resource');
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
      toast.error('Failed to delete resource');
    } finally {
      setIsDeletingResource(false);
    }
  };

  // ── H5P upload ─────────────────────────────────────────────────────────────
  const handleH5pUpload = async (lessonId: string, file: File) => {
    setUploadingH5pId(lessonId);
    try {
      const fd = new FormData();
      fd.append('h5p', file);
      await api.post(`/api/lessons/${lessonId}/h5p`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('H5P uploaded');
      refetch();
    } catch {
      toast.error('Failed to upload H5P');
    } finally {
      setUploadingH5pId(null);
    }
  };

  // ── Delete H5P ─────────────────────────────────────────────────────────────
  const handleDeleteH5p = async () => {
    if (!h5pDeleteTarget) return;
    setIsDeletingH5p(true);
    try {
      await apiDelete(`/api/lessons/${h5pDeleteTarget.id}/h5p`);
      toast.success('H5P removed');
      setH5pDeleteTarget(null);
      refetch();
    } catch {
      toast.error('Failed to remove H5P');
    } finally {
      setIsDeletingH5p(false);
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
      toast.error('Failed to update course status');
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
                isEditing={editingLessonId === lesson.id}
                editState={editState}
                isSavingEdit={isSavingEdit}
                onEditChange={(field, value) =>
                  setEditState((prev) => ({ ...prev, [field]: value }))
                }
                onStartEdit={() => startEdit(lesson)}
                onCancelEdit={() => setEditingLessonId(null)}
                onSaveEdit={handleSaveEdit}
                onDeleteLesson={() => setDeleteLessonTarget(lesson)}
                expandedResources={expandedResources === lesson.id}
                expandedH5p={expandedH5p === lesson.id}
                onToggleResources={() =>
                  setExpandedResources(expandedResources === lesson.id ? null : lesson.id)
                }
                onToggleH5p={() =>
                  setExpandedH5p(expandedH5p === lesson.id ? null : lesson.id)
                }
                uploadingResourceId={uploadingResourceId}
                onUploadResource={handleResourceUpload}
                onDeleteResource={(id, name) => setDeleteResourceTarget({ id, name })}
                uploadingH5pId={uploadingH5pId}
                onUploadH5p={handleH5pUpload}
                onDeleteH5p={() => setH5pDeleteTarget(lesson)}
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
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Video URL
              </label>
              <Input
                value={addVideoUrl}
                onChange={(e) => setAddVideoUrl(e.target.value)}
                placeholder="https://..."
                className="h-9"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Embed code
              </label>
              <Textarea
                value={addEmbedCode}
                onChange={(e) => setAddEmbedCode(e.target.value)}
                placeholder="Paste iframe embed code here"
                className="resize-none min-h-[64px] font-mono text-xs"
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
        open={!!h5pDeleteTarget}
        onOpenChange={(open) => { if (!open) setH5pDeleteTarget(null); }}
        title="Remove H5P content"
        description="The H5P package will be permanently removed from this lesson."
        confirmLabel="Remove"
        onConfirm={handleDeleteH5p}
        isLoading={isDeletingH5p}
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
