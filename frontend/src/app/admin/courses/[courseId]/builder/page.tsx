'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ExternalLink,
  GripVertical,
  Loader2,
  MoreVertical,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ResourceItem {
  id: string;
  name: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
}

interface RawQuiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  isHidden?: boolean;
  questions?: unknown[];
}

interface QuizSummary {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  isHidden: boolean;
  questionsCount: number;
}

interface RawLesson {
  id: string;
  title: string;
  description: string | null;
  videoUrl: string | null;
  embedCode: string | null;
  interactiveUrl: string | null;
  keyTakeaways: string[];
  order: number;
  moduleId: string;
  durationMinutes: number | null;
  resources: ResourceItem[];
  quiz: RawQuiz | null;
}

interface LessonItem extends Omit<RawLesson, 'quiz'> {
  quiz: QuizSummary | null;
}

interface RawAssessment {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  _count: { questions: number };
}

interface AssessmentSummary {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questionCount: number;
}

interface RawModule {
  id: string;
  title: string;
  order: number;
  lessons?: RawLesson[];
  assessment?: RawAssessment | null;
}

interface ModuleItem {
  id: string;
  title: string;
  order: number;
  lessons: LessonItem[];
  assessment: AssessmentSummary | null;
}

interface CourseAdminDetail {
  id: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  modules: (RawModule & { lessons: RawLesson[] })[];
}

interface CourseHeader {
  id: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizeQuiz(quiz: RawQuiz | null): QuizSummary | null {
  if (!quiz) return null;
  return {
    id: quiz.id,
    title: quiz.title,
    passMark: quiz.passMark,
    timeLimitMinutes: quiz.timeLimitMinutes,
    isHidden: quiz.isHidden ?? false,
    questionsCount: quiz.questions?.length ?? 0,
  };
}

function normalizeLesson(lesson: RawLesson): LessonItem {
  return { ...lesson, quiz: normalizeQuiz(lesson.quiz) };
}

function normalizeAssessment(assessment: RawAssessment | null | undefined): AssessmentSummary | null {
  if (!assessment) return null;
  return {
    id: assessment.id,
    title: assessment.title,
    passMark: assessment.passMark,
    timeLimitMinutes: assessment.timeLimitMinutes,
    questionCount: assessment._count.questions,
  };
}

function formatMinutes(total: number): string {
  if (!total) return '0m';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resourceTypeLabel(fileType: string): string {
  if (fileType === 'application/pdf') return 'PDF';
  if (fileType.includes('word')) return 'DOC';
  if (fileType.includes('sheet') || fileType.includes('excel')) return 'XLS';
  if (fileType.includes('presentation') || fileType.includes('powerpoint')) return 'PPT';
  if (fileType.startsWith('video/')) return 'VIDEO';
  if (fileType.startsWith('audio/')) return 'AUDIO';
  if (fileType === 'text/csv') return 'CSV';
  if (fileType === 'text/plain') return 'TXT';
  if (fileType === 'application/zip') return 'ZIP';
  return 'FILE';
}

const EMPTY_MODULE_PREFIX = 'module-empty-';

// ─── LessonRow (sortable) ──────────────────────────────────────────────────────
// Defined at module scope — never inline-defined inside a render function —
// so its component identity stays stable across re-renders (see the
// CourseForm.tsx focus-loss fix: an inline component definition gets a new
// identity every render and React remounts it, dropping focus/drag state).

interface LessonRowProps {
  lesson: LessonItem;
  selected: boolean;
  onSelect: () => void;
}

function LessonRow({ lesson, selected, onSelect }: LessonRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lesson.id,
    data: { type: 'lesson', moduleId: lesson.moduleId },
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };

  const tags: { label: string; className: string }[] = [];
  if (lesson.videoUrl || lesson.embedCode) tags.push({ label: 'Video', className: 'bg-tint text-accent' });
  if (lesson.resources.length > 0) tags.push({ label: 'Resources', className: 'bg-butter text-[#8A5A00]' });
  if (lesson.interactiveUrl) tags.push({ label: 'Interactive', className: 'bg-lavender text-[#4B3AA8]' });
  if (lesson.quiz) {
    tags.push(
      lesson.quiz.isHidden
        ? { label: 'Quiz · Hidden', className: 'bg-[#EEF2F8] text-faint opacity-70' }
        : { label: 'Quiz', className: 'bg-mint text-success-text' },
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 px-4 py-2.5 border-b border-[#F1F4F9] last:border-b-0 cursor-pointer border-l-[3px] transition-colors',
        selected ? 'bg-tint border-l-accent' : 'bg-white border-l-transparent hover:bg-off',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-border-strong hover:text-faint cursor-grab active:cursor-grabbing touch-none"
        aria-label="Drag to reorder lesson"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <div className="flex-1 min-w-0">
        <div className="font-bold text-sm truncate">{lesson.title}</div>
        {tags.length > 0 && (
          <div className="flex gap-1.5 flex-wrap mt-1">
            {tags.map((t) => (
              <span key={t.label} className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full', t.className)}>
                {t.label}
              </span>
            ))}
          </div>
        )}
      </div>
      <span className="shrink-0 text-[13px] text-muted whitespace-nowrap">
        {lesson.durationMinutes ? `${lesson.durationMinutes}m` : '—'}
      </span>
    </div>
  );
}

// ─── AssessmentRow ──────────────────────────────────────────────────────────────
// Sits at the bottom of every module card, after "+ Add lesson" — never
// draggable, always last. Two states straight from the mockup: a dark
// "has an assessment" row with "Edit assessment", or a dashed "no
// assessment yet" row with "+ Add assessment".

interface AssessmentRowProps {
  courseId: string;
  moduleId: string;
  assessment: AssessmentSummary | null;
  unlockLabel: string;
  onAdd: (moduleId: string) => void;
  isAdding: boolean;
}

function AssessmentRow({ courseId, moduleId, assessment, unlockLabel, onAdd, isAdding }: AssessmentRowProps) {
  if (assessment) {
    const meta = [
      `${assessment.questionCount} question${assessment.questionCount === 1 ? '' : 's'}`,
      `Pass ${assessment.passMark}%`,
      assessment.timeLimitMinutes ? `${assessment.timeLimitMinutes} min` : 'No time limit',
      unlockLabel,
    ].join(' · ');

    return (
      <div className="mx-3 mb-3 flex flex-wrap items-center gap-3 rounded-[14px] bg-ink px-3.5 py-3 text-white">
        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-sun text-sm font-extrabold text-ink">
          A
        </span>
        <div className="min-w-[180px] flex-1">
          <div className="text-sm font-extrabold">Assessment</div>
          <div className="mt-0.5 text-xs text-[#B9C3D6]">{meta}</div>
        </div>
        <Button
          render={<Link href={`/admin/courses/${courseId}/modules/${moduleId}/assessment`} />}
          nativeButton={false}
          size="sm"
          className="whitespace-nowrap bg-white text-ink hover:bg-white/90"
        >
          Edit assessment
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-3 mb-3 flex flex-wrap items-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-[#BFCDE0] bg-off px-3.5 py-3">
      <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-[#EEF2F8] text-sm font-extrabold text-faint">
        A
      </span>
      <div className="min-w-[180px] flex-1">
        <div className="text-sm font-bold text-muted">Assessment</div>
        <div className="mt-0.5 text-xs text-faint">None — learners go straight to the next module</div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAdding}
        onClick={() => onAdd(moduleId)}
        className="whitespace-nowrap"
      >
        {isAdding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        + Add assessment
      </Button>
    </div>
  );
}

// ─── ModuleCard (sortable) ──────────────────────────────────────────────────────

interface ModuleCardProps {
  module: ModuleItem;
  index: number;
  courseId: string;
  unlockLabel: string;
  selectedLessonId: string | null;
  onSelectLesson: (lessonId: string) => void;
  onRename: (moduleId: string, title: string) => void;
  onDelete: (module: ModuleItem) => void;
  onAddLesson: (moduleId: string) => void;
  addingLessonModuleId: string | null;
  onAddAssessment: (moduleId: string) => void;
  addingAssessmentModuleId: string | null;
}

function ModuleCard({
  module: mod,
  index,
  courseId,
  unlockLabel,
  selectedLessonId,
  onSelectLesson,
  onRename,
  onDelete,
  onAddLesson,
  addingLessonModuleId,
  onAddAssessment,
  addingAssessmentModuleId,
}: ModuleCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: mod.id,
    data: { type: 'module' },
  });
  const { setNodeRef: setDroppableRef } = useDroppable({
    id: `${EMPTY_MODULE_PREFIX}${mod.id}`,
    data: { type: 'module-dropzone' },
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(mod.title);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRenameValue(mod.title);
  }, [mod.title]);

  const totalMinutes = mod.lessons.reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const meta = `${mod.lessons.length} lesson${mod.lessons.length === 1 ? '' : 's'} · ${formatMinutes(totalMinutes)}${mod.assessment ? ' · Assessment' : ''}`;

  const submitRename = () => {
    const trimmed = renameValue.trim();
    setIsRenaming(false);
    if (!trimmed || trimmed === mod.title) {
      setRenameValue(mod.title);
      return;
    }
    onRename(mod.id, trimmed);
  };

  return (
    <div ref={setNodeRef} style={style} className="bg-white border border-border rounded-[20px] overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5 bg-off border-b border-[#EEF2F8]">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-border-strong hover:text-faint cursor-grab active:cursor-grabbing touch-none"
          aria-label="Drag to reorder module"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span className="shrink-0 w-[30px] h-[30px] rounded-[9px] bg-white border border-border-strong grid place-items-center font-extrabold text-xs">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          {isRenaming ? (
            <input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={submitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') { setRenameValue(mod.title); setIsRenaming(false); }
              }}
              className="box-border h-8 w-full font-extrabold text-[15px] outline-none border-b-[1.5px] border-accent bg-transparent"
            />
          ) : (
            <div className="font-extrabold text-[15px] truncate">{mod.title}</div>
          )}
          <div className="text-xs text-muted">{meta}</div>
        </div>
        {!isRenaming && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsRenaming(true)}
            className="shrink-0 text-muted hover:text-ink"
          >
            Rename
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-faint hover:text-ink hover:bg-white transition-colors">
            <MoreVertical className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(mod)}>
              <Trash2 /> Delete module
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div ref={setDroppableRef}>
        <SortableContext items={mod.lessons.map((l) => l.id)} strategy={verticalListSortingStrategy}>
          {mod.lessons.length === 0 ? (
            <div className="px-4 py-6 text-sm text-faint text-center">No lessons yet</div>
          ) : (
            mod.lessons.map((lesson) => (
              <LessonRow
                key={lesson.id}
                lesson={lesson}
                selected={selectedLessonId === lesson.id}
                onSelect={() => onSelectLesson(lesson.id)}
              />
            ))
          )}
        </SortableContext>
      </div>

      <button
        type="button"
        onClick={() => onAddLesson(mod.id)}
        disabled={addingLessonModuleId === mod.id}
        className="box-border flex h-10 w-full items-center px-4 text-left text-[13px] font-bold text-accent hover:bg-off transition-colors disabled:opacity-50"
      >
        {addingLessonModuleId === mod.id ? 'Adding…' : '+ Add lesson'}
      </button>

      <AssessmentRow
        courseId={courseId}
        moduleId={mod.id}
        assessment={mod.assessment}
        unlockLabel={unlockLabel}
        onAdd={onAddAssessment}
        isAdding={addingAssessmentModuleId === mod.id}
      />
    </div>
  );
}

// ─── LessonEditorPanel ──────────────────────────────────────────────────────────

interface LessonEditFields {
  title: string;
  description: string;
  durationMinutes: string;
  videoMode: 'url' | 'embed';
  videoUrl: string;
  embedCode: string;
  keyTakeaways: string[];
}

interface LessonEditorPanelProps {
  lesson: LessonItem | null;
  courseId: string;
  isSaving: boolean;
  onSave: (lessonId: string, fields: LessonEditFields) => void;
  onDelete: (lesson: LessonItem) => void;
  onResourceUpload: (lessonId: string, file: File) => void;
  onResourceDelete: (lessonId: string, resource: ResourceItem) => void;
  uploadingResourceLessonId: string | null;
  onInteractiveUpload: (lessonId: string, file: File) => void;
  onInteractiveDelete: (lesson: LessonItem) => void;
  uploadingInteractiveLessonId: string | null;
}

function LessonEditorPanel({
  lesson,
  courseId,
  isSaving,
  onSave,
  onDelete,
  onResourceUpload,
  onResourceDelete,
  uploadingResourceLessonId,
  onInteractiveUpload,
  onInteractiveDelete,
  uploadingInteractiveLessonId,
}: LessonEditorPanelProps) {
  const resourceFileRef = useRef<HTMLInputElement>(null);
  const interactiveFileRef = useRef<HTMLInputElement>(null);

  const [fields, setFields] = useState<LessonEditFields>({
    title: '', description: '', durationMinutes: '', videoMode: 'url', videoUrl: '', embedCode: '', keyTakeaways: [],
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFields({
      title: lesson?.title ?? '',
      description: lesson?.description ?? '',
      durationMinutes: lesson?.durationMinutes != null ? String(lesson.durationMinutes) : '',
      videoMode: lesson?.embedCode && !lesson?.videoUrl ? 'embed' : 'url',
      videoUrl: lesson?.videoUrl ?? '',
      embedCode: lesson?.embedCode ?? '',
      keyTakeaways: lesson?.keyTakeaways ?? [],
    });
  }, [lesson?.id]);

  if (!lesson) {
    return (
      <div className="bg-white border border-border rounded-[20px] p-6 text-center text-sm text-muted lg:sticky lg:top-[78px]">
        Select a lesson to edit its content, or add a new one.
      </div>
    );
  }

  const uploadingResource = uploadingResourceLessonId === lesson.id;
  const uploadingInteractive = uploadingInteractiveLessonId === lesson.id;

  return (
    <div className="bg-white border border-border rounded-[20px] p-5 lg:sticky lg:top-[78px]">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-[.1em] text-accent">EDIT LESSON</span>
        <button
          type="button"
          onClick={() => onDelete(lesson)}
          className="text-[13px] font-bold text-danger hover:underline"
        >
          Delete
        </button>
      </div>

      <div className="flex flex-col gap-3 mt-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
          Title
          <input
            value={fields.title}
            onChange={(e) => setFields((f) => ({ ...f, title: e.target.value }))}
            className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
          />
        </label>

        <div className="grid grid-cols-[1fr_110px] gap-2.5">
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Description
            <input
              value={fields.description}
              onChange={(e) => setFields((f) => ({ ...f, description: e.target.value }))}
              placeholder="Brief lesson overview"
              className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Duration
            <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
              <input
                type="number" min="0" step="1"
                value={fields.durationMinutes}
                onChange={(e) => setFields((f) => ({ ...f, durationMinutes: e.target.value }))}
                className="h-full w-full min-w-0 text-sm px-2.5 outline-none"
              />
              <span className="flex items-center bg-header px-2 text-xs text-subtle">min</span>
            </div>
          </label>
        </div>

        <div>
          <p className="text-[13px] font-bold text-ink">Video</p>
          <SegmentedTabs
            aria-label="Video source"
            className="mt-1.5 w-max"
            options={[{ value: 'url', label: 'Video URL' }, { value: 'embed', label: 'Embed code' }]}
            value={fields.videoMode}
            onChange={(v) => setFields((f) => ({ ...f, videoMode: v }))}
          />
          {fields.videoMode === 'url' ? (
            <>
              <input
                value={fields.videoUrl}
                onChange={(e) => setFields((f) => ({ ...f, videoUrl: e.target.value }))}
                placeholder="https://vimeo.com/…"
                className="box-border h-10 mt-2 w-full text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
              />
              <p className="mt-1.5 text-xs text-faint">
                Paste a YouTube or Vimeo link. For other platforms use Embed code below.
              </p>
            </>
          ) : (
            <>
              <textarea
                value={fields.embedCode}
                onChange={(e) => setFields((f) => ({ ...f, embedCode: e.target.value }))}
                placeholder="Paste iframe embed code here"
                rows={3}
                className="mt-2 w-full text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent resize-none font-mono text-xs"
              />
              <p className="mt-1.5 text-xs text-faint">
                For SharePoint, OneDrive, Google Drive or any platform that provides an embed code — paste the full iframe code here.
              </p>
            </>
          )}
        </div>

        <div>
          <p className="text-[13px] font-bold text-ink">Key takeaways</p>
          <p className="text-xs text-faint mt-0.5">Bullet points shown in the lesson Overview tab</p>
          <div className="flex flex-col gap-1.5 mt-1.5">
            {fields.keyTakeaways.map((item, index) => (
              <div key={index} className="box-border flex h-10 items-center gap-2 rounded-[11px] border border-border-strong pl-3 pr-1">
                <input
                  type="text"
                  value={item}
                  onChange={(e) => setFields((f) => ({
                    ...f,
                    keyTakeaways: f.keyTakeaways.map((t, i) => (i === index ? e.target.value : t)),
                  }))}
                  placeholder="e.g. You can now build a responsive layout with Flexbox"
                  className="h-full flex-1 min-w-0 text-sm outline-none bg-transparent"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove takeaway"
                  onClick={() => setFields((f) => ({
                    ...f,
                    keyTakeaways: f.keyTakeaways.filter((_, i) => i !== index),
                  }))}
                  className="shrink-0 text-faint hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setFields((f) => ({ ...f, keyTakeaways: [...f.keyTakeaways, ''] }))}
              className="box-border flex h-10 w-full items-center rounded-[11px] border-[1.5px] border-dashed border-border-strong px-3 text-left text-[13px] font-bold text-accent hover:bg-off transition-colors"
            >
              + Add takeaway
            </button>
          </div>
        </div>

        <div>
          <p className="text-[13px] font-bold text-ink">Resources</p>
          <div className="flex flex-col gap-1.5 mt-1.5">
            {lesson.resources.map((r) => (
              <div key={r.id} className="flex items-center gap-2.5 border border-border rounded-[10px] px-2.5 py-2 text-[13px]">
                <span className="bg-butter text-[#8A5A00] rounded-md px-1.5 py-0.5 text-[10px] font-extrabold">
                  {resourceTypeLabel(r.fileType)}
                </span>
                <span className="flex-1 min-w-0 truncate">{r.name}</span>
                <span className="text-faint text-xs shrink-0">{formatFileSize(r.fileSize)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${r.name}`}
                  onClick={() => onResourceDelete(lesson.id, r)}
                  className="shrink-0 text-faint hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => resourceFileRef.current?.click()}
              disabled={uploadingResource}
              className="border-[1.5px] border-dashed border-border-strong rounded-[10px] p-3 text-center text-[13px] text-muted hover:bg-off transition-colors disabled:opacity-60"
            >
              {uploadingResource ? (
                <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…</span>
              ) : (
                <>Drop files or <b className="text-accent">browse</b> · max 200MB</>
              )}
            </button>
            <input
              ref={resourceFileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onResourceUpload(lesson.id, file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div>
          <p className="text-[13px] font-bold text-ink">Interactive content</p>
          {lesson.interactiveUrl ? (
            <div className="flex items-center gap-2.5 mt-1.5">
              <span className="flex-1 text-[13px] font-medium text-success-text">Interactive content uploaded</span>
              <Button
                type="button"
                variant="outline-light"
                size="sm"
                onClick={() => interactiveFileRef.current?.click()}
                disabled={uploadingInteractive}
                className="text-muted"
              >
                {uploadingInteractive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Replace'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onInteractiveDelete(lesson)}
                className="text-danger hover:bg-danger-bg"
              >
                Remove
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => interactiveFileRef.current?.click()}
              disabled={uploadingInteractive}
              className="box-border mt-1.5 inline-flex h-10 items-center gap-1.5 text-[13px] font-bold px-3 rounded-[11px] border-[1.5px] border-dashed border-border-strong text-muted hover:bg-off transition-colors disabled:opacity-60 w-full justify-center"
            >
              {uploadingInteractive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload HTML file · max 50MB
            </button>
          )}
          <input
            ref={interactiveFileRef}
            type="file"
            accept=".html"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onInteractiveUpload(lesson.id, file);
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex items-center gap-3 bg-mint rounded-xl px-3.5 py-3">
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm">{lesson.quiz ? lesson.quiz.title : 'No quiz yet'}</div>
            <div className="text-xs text-[#2F4A3B]">
              {lesson.quiz
                ? `${lesson.quiz.questionsCount} question${lesson.quiz.questionsCount === 1 ? '' : 's'} · ${lesson.quiz.passMark}% pass${lesson.quiz.isHidden ? ' · Hidden from learners' : ''}`
                : 'Add a quiz to test understanding'}
            </div>
          </div>
          <Button
            render={<Link href={`/admin/courses/${courseId}/quiz/${lesson.id}`} />}
            nativeButton={false}
            variant="dark"
            size="sm"
          >
            {lesson.quiz ? 'Edit quiz' : '+ Add quiz'}
          </Button>
        </div>
      </div>

      <Button
        type="button"
        variant="primary"
        className="w-full mt-4"
        disabled={isSaving}
        onClick={() => onSave(lesson.id, fields)}
      >
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        Save lesson
      </Button>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CourseBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = String(params.courseId);

  const [course, setCourse] = useState<CourseHeader | null>(null);
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [isDirtyOrder, setIsDirtyOrder] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [isSavingLesson, setIsSavingLesson] = useState(false);

  const [addingLessonModuleId, setAddingLessonModuleId] = useState<string | null>(null);
  const [isAddingModule, setIsAddingModule] = useState(false);
  const [addingAssessmentModuleId, setAddingAssessmentModuleId] = useState<string | null>(null);

  const [deleteModuleTarget, setDeleteModuleTarget] = useState<ModuleItem | null>(null);
  const [isDeletingModule, setIsDeletingModule] = useState(false);

  const [deleteLessonTarget, setDeleteLessonTarget] = useState<LessonItem | null>(null);
  const [isDeletingLesson, setIsDeletingLesson] = useState(false);

  const [uploadingResourceLessonId, setUploadingResourceLessonId] = useState<string | null>(null);
  const [deleteResourceTarget, setDeleteResourceTarget] = useState<{ lessonId: string; resource: ResourceItem } | null>(null);
  const [isDeletingResource, setIsDeletingResource] = useState(false);

  const [uploadingInteractiveLessonId, setUploadingInteractiveLessonId] = useState<string | null>(null);
  const [deleteInteractiveTarget, setDeleteInteractiveTarget] = useState<LessonItem | null>(null);
  const [isDeletingInteractive, setIsDeletingInteractive] = useState(false);

  const [activeDrag, setActiveDrag] = useState<{ type: 'module' | 'lesson'; id: string } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Modules and lessons share one DndContext (lessons need to drop onto
  // modules other than their own), so plain closestCenter would resolve a
  // dragged module against nearby lesson rows instead of other modules —
  // restrict collision candidates to same-type droppables when dragging a
  // module.
  const collisionDetection: CollisionDetection = (args) => {
    if (args.active.data.current?.type === 'module') {
      const moduleContainers = args.droppableContainers.filter(
        (c) => c.data.current?.type === 'module',
      );
      return closestCenter({ ...args, droppableContainers: moduleContainers });
    }
    return closestCenter(args);
  };

  // ── Fetch ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ course: CourseAdminDetail }>(`/api/courses/admin/${courseId}`);
        if (!active) return;
        const data = res.data.course;
        setCourse({ id: data.id, title: data.title, slug: data.slug, status: data.status });
        const mapped: ModuleItem[] = data.modules.map((m) => ({
          id: m.id,
          title: m.title,
          order: m.order,
          lessons: m.lessons.map(normalizeLesson),
          assessment: normalizeAssessment(m.assessment),
        }));
        setModules(mapped);
        setIsDirtyOrder(false);

        const allLessonIds = new Set(mapped.flatMap((m) => m.lessons.map((l) => l.id)));
        setSelectedLessonId((prev) => {
          if (prev && allLessonIds.has(prev)) return prev;
          return mapped.find((m) => m.lessons.length > 0)?.lessons[0]?.id ?? null;
        });
      } catch {
        if (active) setError('Failed to load curriculum builder.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [courseId, fetchKey]);

  const selectedLesson = useMemo(() => {
    for (const m of modules) {
      const found = m.lessons.find((l) => l.id === selectedLessonId);
      if (found) return found;
    }
    return null;
  }, [modules, selectedLessonId]);

  const totalLessons = modules.reduce((s, m) => s + m.lessons.length, 0);
  const totalMinutes = modules.reduce((s, m) => s + m.lessons.reduce((s2, l) => s2 + (l.durationMinutes ?? 0), 0), 0);

  // ── Drag & drop ────────────────────────────────────────────────────────────
  const handleDragStart = (event: DragStartEvent) => {
    const type = event.active.data.current?.type as 'module' | 'lesson' | undefined;
    if (type) setActiveDrag({ type, id: String(event.active.id) });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const activeType = active.data.current?.type;

    if (activeType === 'module') {
      if (over.data.current?.type !== 'module') return;
      setModules((prev) => {
        const oldIndex = prev.findIndex((m) => m.id === active.id);
        const newIndex = prev.findIndex((m) => m.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return prev;
        return arrayMove(prev, oldIndex, newIndex);
      });
      setIsDirtyOrder(true);
      return;
    }

    if (activeType === 'lesson') {
      const activeLessonId = String(active.id);
      const overId = String(over.id);

      setModules((prev) => {
        const sourceModule = prev.find((m) => m.lessons.some((l) => l.id === activeLessonId));
        if (!sourceModule) return prev;

        const overModule =
          prev.find((m) => m.lessons.some((l) => l.id === overId)) ??
          prev.find((m) => `${EMPTY_MODULE_PREFIX}${m.id}` === overId);
        if (!overModule) return prev;

        if (sourceModule.id === overModule.id) {
          // Same-array move — compute both indices against the ORIGINAL
          // array (arrayMove), not remove-then-search: searching for the
          // target index in an array that already had the dragged item
          // removed shifts everything after it down by one, which silently
          // cancels a "move down by one" drag.
          const activeIndex = sourceModule.lessons.findIndex((l) => l.id === activeLessonId);
          const overIndex = sourceModule.lessons.findIndex((l) => l.id === overId);
          if (activeIndex === -1 || overIndex === -1) return prev;
          const reordered = arrayMove(sourceModule.lessons, activeIndex, overIndex);
          return prev.map((m) => (m.id === sourceModule.id ? { ...m, lessons: reordered } : m));
        }

        const sourceLessons = [...sourceModule.lessons];
        const activeIndex = sourceLessons.findIndex((l) => l.id === activeLessonId);
        const [moved] = sourceLessons.splice(activeIndex, 1);

        const destLessons = [...overModule.lessons];
        const overIndex = destLessons.findIndex((l) => l.id === overId);
        const insertAt = overIndex === -1 ? destLessons.length : overIndex;
        destLessons.splice(insertAt, 0, { ...moved, moduleId: overModule.id });

        return prev.map((m) => {
          if (m.id === sourceModule.id) return { ...m, lessons: sourceLessons };
          if (m.id === overModule.id) return { ...m, lessons: destLessons };
          return m;
        });
      });
      setIsDirtyOrder(true);
    }
  };

  const handleSaveOrder = async () => {
    setIsSavingOrder(true);
    try {
      await apiPatch(`/api/courses/${courseId}/curriculum/reorder`, {
        modules: modules.map((m, mi) => ({
          id: m.id,
          order: mi + 1,
          lessons: m.lessons.map((l, li) => ({ id: l.id, order: li + 1 })),
        })),
      });
      setIsDirtyOrder(false);
      toast.success('Curriculum saved');
    } catch {
      toast.error('Failed to save curriculum order', { duration: 6000 });
    } finally {
      setIsSavingOrder(false);
    }
  };

  // ── Modules ────────────────────────────────────────────────────────────────
  const handleAddModule = async () => {
    setIsAddingModule(true);
    try {
      const res = await apiPost<{ module: RawModule }>(`/api/courses/${courseId}/modules`, { title: 'New module' });
      setModules((prev) => [...prev, { id: res.data.module.id, title: res.data.module.title, order: res.data.module.order, lessons: [], assessment: null }]);
    } catch {
      toast.error('Failed to add module', { duration: 6000 });
    } finally {
      setIsAddingModule(false);
    }
  };

  const handleRenameModule = async (moduleId: string, title: string) => {
    setModules((prev) => prev.map((m) => (m.id === moduleId ? { ...m, title } : m)));
    try {
      await apiPatch(`/api/modules/${moduleId}`, { title });
    } catch {
      toast.error('Failed to rename module', { duration: 6000 });
    }
  };

  const handleAddAssessment = async (moduleId: string) => {
    setAddingAssessmentModuleId(moduleId);
    try {
      await apiPost(`/api/modules/${moduleId}/assessment`, {});
      router.push(`/admin/courses/${courseId}/modules/${moduleId}/assessment`);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? 'Failed to add assessment', { duration: 6000 });
    } finally {
      setAddingAssessmentModuleId(null);
    }
  };

  const handleDeleteModule = async () => {
    if (!deleteModuleTarget) return;
    const hasLessons = deleteModuleTarget.lessons.length > 0;
    setIsDeletingModule(true);
    try {
      await apiDelete(`/api/modules/${deleteModuleTarget.id}${hasLessons ? '?cascade=true' : ''}`);
      toast.success('Module deleted');
      setDeleteModuleTarget(null);
      if (hasLessons) {
        // Lessons were moved server-side into another module — resync from source of truth.
        if (deleteModuleTarget.lessons.some((l) => l.id === selectedLessonId)) setSelectedLessonId(null);
        setFetchKey((k) => k + 1);
      } else {
        setModules((prev) => prev.filter((m) => m.id !== deleteModuleTarget.id));
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? 'Failed to delete module', { duration: 6000 });
    } finally {
      setIsDeletingModule(false);
    }
  };

  // ── Lessons ────────────────────────────────────────────────────────────────
  const handleAddLesson = async (moduleId: string) => {
    setAddingLessonModuleId(moduleId);
    try {
      const res = await apiPost<{ lesson: RawLesson }>(`/api/lessons/course/${courseId}`, {
        title: 'New lesson',
        moduleId,
      });
      const lesson = normalizeLesson(res.data.lesson);
      setModules((prev) => prev.map((m) => (m.id === moduleId ? { ...m, lessons: [...m.lessons, lesson] } : m)));
      setSelectedLessonId(lesson.id);
    } catch {
      toast.error('Failed to add lesson', { duration: 6000 });
    } finally {
      setAddingLessonModuleId(null);
    }
  };

  const handleSaveLesson = async (lessonId: string, fields: LessonEditFields) => {
    if (!fields.title.trim()) { toast.error('Lesson title is required', { duration: 6000 }); return; }
    setIsSavingLesson(true);
    try {
      const payload = {
        title: fields.title.trim(),
        description: fields.description.trim(),
        videoUrl: fields.videoMode === 'url' ? fields.videoUrl.trim() : '',
        embedCode: fields.videoMode === 'embed' ? fields.embedCode.trim() : '',
        durationMinutes: fields.durationMinutes.trim() ? Number(fields.durationMinutes) : undefined,
        keyTakeaways: fields.keyTakeaways.map((t) => t.trim()).filter(Boolean),
      };
      await apiPut(`/api/lessons/${lessonId}`, payload);
      setModules((prev) => prev.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => (l.id === lessonId ? {
          ...l,
          title: payload.title,
          description: payload.description || null,
          videoUrl: payload.videoUrl || null,
          embedCode: payload.embedCode || null,
          durationMinutes: payload.durationMinutes ?? l.durationMinutes,
          keyTakeaways: payload.keyTakeaways,
        } : l)),
      })));
      toast.success('Lesson saved');
    } catch {
      toast.error('Failed to save lesson', { duration: 6000 });
    } finally {
      setIsSavingLesson(false);
    }
  };

  const handleDeleteLesson = async () => {
    if (!deleteLessonTarget) return;
    setIsDeletingLesson(true);
    try {
      await apiDelete(`/api/lessons/${deleteLessonTarget.id}`);
      setModules((prev) => prev.map((m) => ({ ...m, lessons: m.lessons.filter((l) => l.id !== deleteLessonTarget.id) })));
      if (selectedLessonId === deleteLessonTarget.id) setSelectedLessonId(null);
      toast.success('Lesson deleted');
      setDeleteLessonTarget(null);
    } catch {
      toast.error('Failed to delete lesson', { duration: 6000 });
    } finally {
      setIsDeletingLesson(false);
    }
  };

  // ── Resources ──────────────────────────────────────────────────────────────
  const handleResourceUpload = async (lessonId: string, file: File) => {
    setUploadingResourceLessonId(lessonId);
    try {
      const fd = new FormData();
      fd.append('resource', file);
      const res = await api.post<{ resource: ResourceItem }>(`/api/resources/lesson/${lessonId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setModules((prev) => prev.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => (l.id === lessonId ? { ...l, resources: [...l.resources, res.data.resource] } : l)),
      })));
      toast.success('Resource uploaded');
    } catch {
      toast.error('Failed to upload resource', { duration: 6000 });
    } finally {
      setUploadingResourceLessonId(null);
    }
  };

  const handleDeleteResource = async () => {
    if (!deleteResourceTarget) return;
    setIsDeletingResource(true);
    try {
      await apiDelete(`/api/resources/${deleteResourceTarget.resource.id}`);
      setModules((prev) => prev.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => (l.id === deleteResourceTarget.lessonId
          ? { ...l, resources: l.resources.filter((r) => r.id !== deleteResourceTarget.resource.id) }
          : l)),
      })));
      toast.success('Resource deleted');
      setDeleteResourceTarget(null);
    } catch {
      toast.error('Failed to delete resource', { duration: 6000 });
    } finally {
      setIsDeletingResource(false);
    }
  };

  // ── Interactive content ────────────────────────────────────────────────────
  const handleInteractiveUpload = async (lessonId: string, file: File) => {
    setUploadingInteractiveLessonId(lessonId);
    try {
      const fd = new FormData();
      fd.append('interactive', file);
      const res = await api.post<{ lesson: { interactiveUrl: string | null } }>(`/api/lessons/${lessonId}/interactive`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setModules((prev) => prev.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => (l.id === lessonId ? { ...l, interactiveUrl: res.data.lesson.interactiveUrl } : l)),
      })));
      toast.success('Interactive content uploaded');
    } catch {
      toast.error('Failed to upload interactive content', { duration: 6000 });
    } finally {
      setUploadingInteractiveLessonId(null);
    }
  };

  const handleDeleteInteractive = async () => {
    if (!deleteInteractiveTarget) return;
    setIsDeletingInteractive(true);
    try {
      await apiDelete(`/api/lessons/${deleteInteractiveTarget.id}/interactive`);
      setModules((prev) => prev.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => (l.id === deleteInteractiveTarget.id ? { ...l, interactiveUrl: null } : l)),
      })));
      toast.success('Interactive content removed');
      setDeleteInteractiveTarget(null);
    } catch {
      toast.error('Failed to remove interactive content', { duration: 6000 });
    } finally {
      setIsDeletingInteractive(false);
    }
  };

  // ── Loading / error ────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error || !course) {
    return <ErrorMessage message={error ?? 'Course not found'} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  const dragGhostModule = activeDrag?.type === 'module' ? modules.find((m) => m.id === activeDrag.id) : undefined;
  const dragGhostLesson = activeDrag?.type === 'lesson'
    ? modules.flatMap((m) => m.lessons).find((l) => l.id === activeDrag.id)
    : undefined;

  return (
    <div>
      {/* ── Header ── */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">{course.title}</h1>
          <p className="text-sm text-subtle mt-1">
            {modules.length} module{modules.length === 1 ? '' : 's'} · {totalLessons} lesson{totalLessons === 1 ? '' : 's'} · {formatMinutes(totalMinutes)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/courses/${course.slug}`}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: 'outline-light', size: 'md' }), 'bg-white')}
          >
            Preview as learner <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button type="button" variant="primary" disabled={!isDirtyOrder || isSavingOrder} onClick={handleSaveOrder}>
            {isSavingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </Button>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="flex gap-1 border-b-[1.5px] border-border mt-4">
        <Link href={`/admin/courses/${courseId}/edit`} className="px-3.5 py-2.5 text-sm font-semibold text-faint hover:text-ink transition-colors">
          Details
        </Link>
        <span className="px-3.5 py-2.5 text-sm font-bold border-b-[2.5px] border-accent -mb-px text-ink">
          Curriculum
        </span>
      </div>

      {/* ── Body ── */}
      <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid lg:grid-cols-[1fr_400px] gap-4 mt-4 items-start">
          <div className="min-w-0 flex flex-col gap-3">
            <SortableContext items={modules.map((m) => m.id)} strategy={verticalListSortingStrategy}>
              {modules.map((mod, index) => {
                const isLastModule = index === modules.length - 1;
                const unlockLabel = isLastModule
                  ? 'Required to unlock the certificate'
                  : `Required to unlock Module ${String(modules[index + 1].order).padStart(2, '0')}`;

                return (
                  <ModuleCard
                    key={mod.id}
                    module={mod}
                    index={index}
                    courseId={courseId}
                    unlockLabel={unlockLabel}
                    selectedLessonId={selectedLessonId}
                    onSelectLesson={setSelectedLessonId}
                    onRename={handleRenameModule}
                    onDelete={setDeleteModuleTarget}
                    onAddLesson={handleAddLesson}
                    addingLessonModuleId={addingLessonModuleId}
                    onAddAssessment={handleAddAssessment}
                    addingAssessmentModuleId={addingAssessmentModuleId}
                  />
                );
              })}
            </SortableContext>

            {modules.length === 0 && (
              <p className="text-sm text-muted">Add your first module to start building the curriculum.</p>
            )}

            <button
              type="button"
              onClick={handleAddModule}
              disabled={isAddingModule}
              className="border-[1.5px] border-dashed border-border-strong rounded-[20px] p-4 text-center text-sm font-bold text-accent hover:bg-off transition-colors bg-white disabled:opacity-60"
            >
              {isAddingModule ? 'Adding…' : '+ Add module'}
            </button>
          </div>

          <LessonEditorPanel
            lesson={selectedLesson}
            courseId={courseId}
            isSaving={isSavingLesson}
            onSave={handleSaveLesson}
            onDelete={setDeleteLessonTarget}
            onResourceUpload={handleResourceUpload}
            onResourceDelete={(lessonId, resource) => setDeleteResourceTarget({ lessonId, resource })}
            uploadingResourceLessonId={uploadingResourceLessonId}
            onInteractiveUpload={handleInteractiveUpload}
            onInteractiveDelete={setDeleteInteractiveTarget}
            uploadingInteractiveLessonId={uploadingInteractiveLessonId}
          />
        </div>

        <DragOverlay>
          {dragGhostModule && (
            <div className="bg-white border border-border rounded-[20px] px-4 py-3.5 shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)] font-extrabold text-[15px]">
              {dragGhostModule.title}
            </div>
          )}
          {dragGhostLesson && (
            <div className="bg-white border border-border rounded-xl px-4 py-2.5 shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)] font-bold text-sm">
              {dragGhostLesson.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {/* ── Modals ── */}
      <ConfirmModal
        open={!!deleteModuleTarget}
        onOpenChange={(open) => { if (!open) setDeleteModuleTarget(null); }}
        title="Delete module"
        description={
          deleteModuleTarget && deleteModuleTarget.lessons.length > 0
            ? `"${deleteModuleTarget.title}" has ${deleteModuleTarget.lessons.length} lesson${deleteModuleTarget.lessons.length === 1 ? '' : 's'} — they'll be moved into another module.`
            : deleteModuleTarget
              ? `"${deleteModuleTarget.title}" will be permanently deleted.`
              : undefined
        }
        confirmLabel="Delete"
        onConfirm={handleDeleteModule}
        isLoading={isDeletingModule}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteLessonTarget}
        onOpenChange={(open) => { if (!open) setDeleteLessonTarget(null); }}
        title="Delete lesson"
        description={deleteLessonTarget ? `"${deleteLessonTarget.title}" and all its content will be permanently deleted.` : undefined}
        confirmLabel="Delete"
        onConfirm={handleDeleteLesson}
        isLoading={isDeletingLesson}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteResourceTarget}
        onOpenChange={(open) => { if (!open) setDeleteResourceTarget(null); }}
        title="Delete resource"
        description={deleteResourceTarget ? `"${deleteResourceTarget.resource.name}" will be permanently deleted.` : undefined}
        confirmLabel="Delete"
        onConfirm={handleDeleteResource}
        isLoading={isDeletingResource}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteInteractiveTarget}
        onOpenChange={(open) => { if (!open) setDeleteInteractiveTarget(null); }}
        title="Remove interactive content"
        description="The HTML file will be permanently removed from this lesson."
        confirmLabel="Remove"
        onConfirm={handleDeleteInteractive}
        isLoading={isDeletingInteractive}
        variant="danger"
      />
    </div>
  );
}
