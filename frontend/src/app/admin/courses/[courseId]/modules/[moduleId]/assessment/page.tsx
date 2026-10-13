'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, ChevronDown, ChevronLeft, ChevronUp, ExternalLink, Loader2, X } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import { cn } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Button, buttonVariants } from '@/components/ui/button';

// ─── Types ────────────────────────────────────────────────────────────────────

interface OptionItem {
  id: string;
  text: string;
  isCorrect: boolean;
  order: number;
}

interface TopicLesson {
  id: string;
  title: string;
}

interface AssessmentQuestion {
  id: string;
  text: string;
  order: number;
  topicLessonId: string | null;
  topicLesson: TopicLesson | null;
  options: OptionItem[];
}

interface AssessmentQuiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questions: AssessmentQuestion[];
}

interface ModuleHeader {
  id: string;
  title: string;
  order: number;
}

interface LessonOption {
  id: string;
  title: string;
  order: number;
}

interface NextModule {
  id: string;
  title: string;
  order: number;
}

interface AssessmentResponse {
  quiz: AssessmentQuiz;
  module: ModuleHeader;
  courseTitle: string;
  lessons: LessonOption[];
  nextModule: NextModule | null;
  isLastModule: boolean;
  enrollmentCount: number;
}

interface EditorOption {
  id?: string;
  text: string;
  isCorrect: boolean;
}

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

function validateQuestion(q: AssessmentQuestion): string | null {
  if (!q.text.trim()) return 'is missing question text';
  if (q.options.length < 2) return 'needs at least 2 options';
  if (q.options.filter((o) => o.isCorrect).length !== 1) return 'needs exactly 1 correct option';
  if (!q.topicLessonId) return "needs a covered lesson (its lesson may have been deleted — pick a new one)";
  return null;
}

// ─── QuestionListItem ───────────────────────────────────────────────────────────
// Module-scope — see quiz builder's identical note: an inline component
// definition would get remounted every render, dropping focus/scroll state.

interface QuestionListItemProps {
  question: AssessmentQuestion;
  index: number;
  selected: boolean;
  isFirst: boolean;
  isLast: boolean;
  isMoving: boolean;
  onSelect: () => void;
  onMove: (direction: 'up' | 'down') => void;
}

function QuestionListItem({ question, index, selected, isFirst, isLast, isMoving, onSelect, onMove }: QuestionListItemProps) {
  const issue = validateQuestion(question);

  return (
    <div
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 px-4 py-3 border-b border-[#F1F4F9] last:border-b-0 cursor-pointer border-l-[3px] transition-colors',
        selected ? 'bg-tint border-l-accent' : 'bg-white border-l-transparent hover:bg-off',
      )}
    >
      <div className="flex flex-col shrink-0" onClick={(e) => e.stopPropagation()}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move question up"
          onClick={() => onMove('up')}
          disabled={isFirst || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move question down"
          onClick={() => onMove('down')}
          disabled={isLast || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </div>
      <span className="shrink-0 w-[26px] h-[26px] rounded-lg bg-white border border-border-strong grid place-items-center text-xs font-extrabold">
        {index + 1}
      </span>
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-snug">{question.text || 'Untitled question'}</div>
        <div className={cn('text-[11px] font-bold mt-1 tracking-[.04em]', issue ? 'text-danger' : 'text-muted')}>
          {issue ? issue.toUpperCase() : (question.topicLesson?.title.toUpperCase() ?? '')}
        </div>
      </div>
    </div>
  );
}

// ─── QuestionEditorPanel ────────────────────────────────────────────────────────

interface QuestionEditorPanelProps {
  question: AssessmentQuestion | null;
  questionNumber: number | null;
  lessons: LessonOption[];
  isSaving: boolean;
  onCreate: (payload: { text: string; options: { text: string; isCorrect: boolean }[]; topicLessonId: string }) => void;
  onUpdate: (
    questionId: string,
    text: string,
    options: EditorOption[],
    originalOptionIds: string[],
    topicLessonId: string,
  ) => void;
  onDelete: (question: AssessmentQuestion) => void;
  onDuplicate: (question: AssessmentQuestion) => void;
  isDuplicating: boolean;
}

const DEFAULT_OPTIONS: EditorOption[] = [{ text: '', isCorrect: false }, { text: '', isCorrect: false }];

function QuestionEditorPanel({
  question, questionNumber, lessons, isSaving, onCreate, onUpdate, onDelete, onDuplicate, isDuplicating,
}: QuestionEditorPanelProps) {
  const [text, setText] = useState('');
  const [options, setOptions] = useState<EditorOption[]>(DEFAULT_OPTIONS);
  const [topicLessonId, setTopicLessonId] = useState('');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(question?.text ?? '');
    setOptions(
      question
        ? question.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect }))
        : DEFAULT_OPTIONS,
    );
    setTopicLessonId(question?.topicLessonId ?? '');
  }, [question?.id]);

  const toggleCorrect = (index: number) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o)));
  };

  const handleSave = () => {
    if (!text.trim()) { toast.error('Question text is required', { duration: 6000 }); return; }
    const filled = options.filter((o) => o.text.trim());
    if (filled.length < 2) { toast.error('Add at least 2 options', { duration: 6000 }); return; }
    if (!filled.some((o) => o.isCorrect)) { toast.error('Mark one option as correct', { duration: 6000 }); return; }
    if (filled.filter((o) => o.isCorrect).length > 1) { toast.error('Only one option can be correct', { duration: 6000 }); return; }
    if (!topicLessonId) { toast.error('Select the lesson this question covers', { duration: 6000 }); return; }

    if (!question) {
      onCreate({
        text: text.trim(),
        options: filled.map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect })),
        topicLessonId,
      });
    } else {
      onUpdate(question.id, text.trim(), options, question.options.map((o) => o.id), topicLessonId);
    }
  };

  return (
    <div className="flex-1 min-w-0 bg-white border border-border rounded-[20px] p-[22px] shadow-[inset_0_4px_0_#FFD98A]">
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="font-extrabold text-[17px]">{question ? `Question ${questionNumber}` : 'New question'}</div>
        <span className="bg-header rounded-lg px-2.5 py-1.5 text-xs font-bold text-body">Multiple choice only</span>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Enter your question…"
        rows={3}
        className="mt-3.5 w-full text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent resize-y min-h-[76px]"
      />

      <div className="text-[13px] font-bold mt-4">
        Answer options <span className="font-medium text-faint">— click the circle to mark the correct answer</span>
      </div>
      <div className="flex flex-col gap-2 mt-2">
        {options.map((opt, i) => (
          <div
            key={i}
            className={cn(
              'box-border flex h-10 items-center gap-1.5 rounded-xl pl-1.5 pr-1 border-[1.5px]',
              opt.isCorrect ? 'border-success bg-mint' : 'border-border-strong bg-white',
            )}
          >
            <button
              type="button"
              onClick={() => toggleCorrect(i)}
              className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px]"
              aria-label={opt.isCorrect ? 'Correct answer' : 'Mark as correct answer'}
            >
              <span
                className={cn(
                  'grid size-[22px] place-items-center rounded-full border-2 text-white text-[11px] font-extrabold transition-colors',
                  opt.isCorrect ? 'border-success bg-success' : 'border-border-strong bg-white',
                )}
              >
                {opt.isCorrect && <Check className="h-3 w-3" />}
              </span>
            </button>
            <input
              value={opt.text}
              onChange={(e) => setOptions((prev) => prev.map((o, oi) => (oi === i ? { ...o, text: e.target.value } : o)))}
              placeholder={`Option ${i + 1}`}
              className="box-border h-8 flex-1 min-w-0 text-sm bg-transparent outline-none"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove option ${i + 1}`}
              onClick={() => setOptions((prev) => prev.filter((_, oi) => oi !== i))}
              className="shrink-0 text-faint hover:text-danger"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {options.length < 6 && (
          <button
            type="button"
            onClick={() => setOptions((prev) => [...prev, { text: '', isCorrect: false }])}
            className="box-border flex h-10 items-center border-[1.5px] border-dashed border-border-strong rounded-xl px-3 text-[13px] font-bold text-accent hover:bg-off transition-colors text-left"
          >
            + Add option
          </button>
        )}
      </div>

      <label className="flex flex-col gap-1.5 text-[13px] font-bold mt-4">
        Lesson this question covers
        <select
          value={topicLessonId}
          onChange={(e) => setTopicLessonId(e.target.value)}
          className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent bg-white font-normal"
        >
          <option value="">Select a lesson…</option>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>{l.title}</option>
          ))}
        </select>
        <span className="text-xs text-faint font-medium">Used to show learners their score by lesson, so they know what to review.</span>
      </label>

      <Button type="button" variant="primary" className="w-full mt-5" disabled={isSaving} onClick={handleSave}>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        {question ? 'Save changes' : 'Add question'}
      </Button>

      {question && (
        <div className="flex items-center justify-between mt-3 pt-4 border-t border-[#EEF2F8]">
          <button type="button" onClick={() => onDelete(question)} className="text-[13px] font-bold text-danger hover:underline">
            Delete question
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(question)}
            disabled={isDuplicating}
            className="text-[13px] font-bold text-muted hover:text-ink transition-colors disabled:opacity-50"
          >
            {isDuplicating ? 'Duplicating…' : 'Duplicate'}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminAssessmentBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = String(params.courseId);
  const moduleId = String(params.moduleId);

  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [settingsTitle, setSettingsTitle] = useState('');
  const [settingsPassMark, setSettingsPassMark] = useState('');
  const [settingsTimeLimit, setSettingsTimeLimit] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [movingQuestionId, setMovingQuestionId] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<AssessmentQuestion | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [deleteAssessmentOpen, setDeleteAssessmentOpen] = useState(false);
  const [isDeletingAssessment, setIsDeletingAssessment] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<AssessmentResponse>(`/api/modules/${moduleId}/assessment`);
        if (!active) return;
        setData(res.data);
        setSettingsTitle(res.data.quiz.title);
        setSettingsPassMark(String(res.data.quiz.passMark));
        setSettingsTimeLimit(res.data.quiz.timeLimitMinutes != null ? String(res.data.quiz.timeLimitMinutes) : '');
        setSelectedQuestionId((prev) => {
          if (prev && res.data.quiz.questions.some((q) => q.id === prev)) return prev;
          return res.data.quiz.questions[0]?.id ?? null;
        });
      } catch {
        if (active) setError('Failed to load the assessment. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [moduleId, fetchKey]);

  const quiz = data?.quiz ?? null;
  const selectedQuestion = quiz?.questions.find((q) => q.id === selectedQuestionId) ?? null;
  const selectedIndex = selectedQuestion ? quiz!.questions.findIndex((q) => q.id === selectedQuestion.id) : -1;

  const passMarkNumber = Number(settingsPassMark) || 0;
  const passCount = quiz ? Math.ceil((passMarkNumber / 100) * quiz.questions.length) : 0;

  const validationErrors: string[] = [];
  if (quiz) {
    if (quiz.questions.length < 5) {
      validationErrors.push(`Add at least 5 questions (recommended 15–25) — currently ${quiz.questions.length}.`);
    }
    quiz.questions.forEach((q, i) => {
      const issue = validateQuestion(q);
      if (issue) validationErrors.push(`Question ${i + 1} ${issue}.`);
    });
  }

  // ── Settings ───────────────────────────────────────────────────────────────
  const handleSaveSettings = async () => {
    if (!quiz) return;
    if (!settingsTitle.trim()) { toast.error('Assessment title is required', { duration: 6000 }); return; }
    setIsSavingSettings(true);
    try {
      await apiPatch(`/api/assessments/${quiz.id}`, {
        title: settingsTitle.trim(),
        passMark: settingsPassMark.trim() ? Number(settingsPassMark) : 80,
        timeLimitMinutes: settingsTimeLimit.trim() ? Number(settingsTimeLimit) : null,
      });
      toast.success('Assessment saved');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to save assessment'), { duration: 6000 });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDeleteAssessment = async () => {
    if (!quiz) return;
    setIsDeletingAssessment(true);
    try {
      await apiDelete(`/api/assessments/${quiz.id}`);
      toast.success('Assessment deleted');
      router.push(`/admin/courses/${courseId}/builder`);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete assessment'), { duration: 6000 });
      setIsDeletingAssessment(false);
      setDeleteAssessmentOpen(false);
    }
  };

  // ── Move question ─────────────────────────────────────────────────────────
  const handleMoveQuestion = async (questionId: string, direction: 'up' | 'down') => {
    setMovingQuestionId(questionId);
    try {
      await apiPatch(`/api/quizzes/questions/${questionId}/move`, { direction });
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to move question'), { duration: 6000 });
    } finally {
      setMovingQuestionId(null);
    }
  };

  // ── Create / update question ──────────────────────────────────────────────
  const handleCreateQuestion = async (payload: { text: string; options: { text: string; isCorrect: boolean }[]; topicLessonId: string }) => {
    if (!quiz) return;
    setIsSavingQuestion(true);
    try {
      const res = await apiPost<{ question: AssessmentQuestion }>(`/api/quizzes/${quiz.id}/questions`, {
        ...payload,
        type: 'MCQ',
      });
      toast.success('Question added');
      setSelectedQuestionId(res.data.question.id);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to add question'), { duration: 6000 });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleUpdateQuestion = async (
    questionId: string,
    text: string,
    options: EditorOption[],
    originalOptionIds: string[],
    topicLessonId: string,
  ) => {
    setIsSavingQuestion(true);
    try {
      await apiPut(`/api/quizzes/questions/${questionId}`, { text, type: 'MCQ', topicLessonId });
      const removedIds = originalOptionIds.filter((id) => !options.some((o) => o.id === id));
      await Promise.all(removedIds.map((id) => apiDelete(`/api/quizzes/options/${id}`)));
      await Promise.all(
        options.map((o) => (o.id
          ? apiPut(`/api/quizzes/options/${o.id}`, { text: o.text.trim(), isCorrect: o.isCorrect })
          : apiPost(`/api/quizzes/questions/${questionId}/options`, { text: o.text.trim(), isCorrect: o.isCorrect }))),
      );
      toast.success('Question updated');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to update question'), { duration: 6000 });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async () => {
    if (!deleteQuestionTarget) return;
    setIsDeletingQuestion(true);
    try {
      await apiDelete(`/api/quizzes/questions/${deleteQuestionTarget.id}`);
      toast.success('Question deleted');
      setDeleteQuestionTarget(null);
      if (selectedQuestionId === deleteQuestionTarget.id) setSelectedQuestionId(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete question'), { duration: 6000 });
    } finally {
      setIsDeletingQuestion(false);
    }
  };

  const handleDuplicateQuestion = async (question: AssessmentQuestion) => {
    if (!quiz) return;
    setIsDuplicating(true);
    try {
      const res = await apiPost<{ question: AssessmentQuestion }>(`/api/quizzes/${quiz.id}/questions`, {
        text: question.text,
        type: 'MCQ',
        options: question.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
        topicLessonId: question.topicLessonId,
      });
      toast.success('Question duplicated');
      setSelectedQuestionId(res.data.question.id);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to duplicate question'), { duration: 6000 });
    } finally {
      setIsDuplicating(false);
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

  if (error || !data || !quiz) {
    return <ErrorMessage message={error ?? 'Assessment not found'} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  const unlockTarget = data.isLastModule ? 'the certificate' : (data.nextModule?.title ?? 'the next module');

  return (
    <div>
      {/* ── Header ── */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <Link
            href={`/admin/courses/${courseId}/builder`}
            className="inline-flex items-center gap-1 text-[13px] font-bold text-subtle hover:text-ink transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back to curriculum
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap mt-2">
            <span className="bg-ink text-sun rounded-full px-2.5 py-[5px] text-[11px] font-extrabold tracking-[.1em]">
              ASSESSMENT
            </span>
            <span className="text-xs font-bold tracking-[.1em] text-faint">
              MODULE {String(data.module.order).padStart(2, '0')}
            </span>
          </div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink mt-1.5">{data.module.title}</h1>
          <p className="text-sm text-subtle mt-1">
            {data.courseTitle} · Multiple choice only · {quiz.questions.length} question{quiz.questions.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setDeleteAssessmentOpen(true)}
            className="text-[14px] font-bold text-danger hover:underline px-1.5"
          >
            Delete assessment
          </button>
          <a
            href={`/learner/courses/${courseId}/assessment/${quiz.id}`}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: 'outline-light', size: 'md' }), 'bg-white')}
          >
            Preview as learner <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button type="button" variant="primary" disabled={isSavingSettings || validationErrors.length > 0} onClick={handleSaveSettings}>
            {isSavingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
            Save assessment
          </Button>
        </div>
      </div>

      {data.enrollmentCount > 0 && (
        <div className="mt-3.5 bg-warning-bg text-[#8A5A00] rounded-xl px-4 py-2.5 text-[13px] font-semibold">
          {data.enrollmentCount} learner{data.enrollmentCount === 1 ? ' is' : 's are'} already enrolled in this course — changes here affect their gate immediately.
        </div>
      )}

      {/* ── Settings + unlock rule ── */}
      <div className="flex gap-3.5 mt-4 flex-wrap">
        <div className="flex-[2_1_460px] bg-white border border-border rounded-[20px] p-[18px_20px] grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink col-span-full">
            Assessment title
            <input
              value={settingsTitle}
              onChange={(e) => setSettingsTitle(e.target.value)}
              className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Pass mark
            <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
              <input
                type="number" min={50} max={100}
                value={settingsPassMark}
                onChange={(e) => setSettingsPassMark(e.target.value)}
                className="h-full w-full min-w-0 text-sm px-3 outline-none"
              />
              <span className="flex items-center bg-header px-2.5 text-xs text-subtle">%</span>
            </div>
            <span className="text-xs text-faint font-medium">= {passCount} of {quiz.questions.length} correct</span>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
            Time limit
            <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
              <input
                type="number" min={5} max={180}
                value={settingsTimeLimit}
                onChange={(e) => setSettingsTimeLimit(e.target.value)}
                placeholder="30"
                className="h-full w-full min-w-0 text-sm px-3 outline-none"
              />
              <span className="flex items-center bg-header px-2.5 text-xs text-subtle">min</span>
            </div>
            <span className="text-xs text-faint font-medium">Auto-submits at zero</span>
          </label>
        </div>

        <div className="flex-[1_1_300px] relative overflow-hidden bg-ink text-white rounded-[20px] p-5">
          <div className="absolute -right-[60px] -top-20 w-[200px] h-[200px] rounded-full bg-accent opacity-[.28]" />
          <div className="relative">
            <div className="text-[11px] font-extrabold tracking-[.1em] text-sun">UNLOCK RULE</div>
            <div className="flex flex-col gap-2.5 mt-3 text-sm leading-relaxed text-[#DCE4F2]">
              <div className="flex gap-2.5">
                <span className="shrink-0 w-[22px] h-[22px] rounded-[7px] bg-white/10 grid place-items-center text-[11px] font-extrabold">1</span>
                <span>Opens when all {data.lessons.length} lesson{data.lessons.length === 1 ? '' : 's'} in Module {String(data.module.order).padStart(2, '0')} are complete</span>
              </div>
              <div className="flex gap-2.5">
                <span className="shrink-0 w-[22px] h-[22px] rounded-[7px] bg-white/10 grid place-items-center text-[11px] font-extrabold">2</span>
                <span>Learners must pass to unlock <b className="text-white">{unlockTarget}</b></span>
              </div>
              <div className="flex gap-2.5">
                <span className="shrink-0 w-[22px] h-[22px] rounded-[7px] bg-white/10 grid place-items-center text-[11px] font-extrabold">3</span>
                <span>Unlimited retries · correct answers aren&apos;t revealed</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Questions + editor ── */}
      <div className="flex gap-[18px] mt-3.5 flex-wrap items-start">
        <div className="flex-[0_1_360px] min-w-[270px] bg-white border border-border rounded-[20px] overflow-hidden">
          <div className="px-4 py-3.5 font-extrabold text-[15px] border-b border-[#EEF2F8] flex justify-between items-center gap-2 flex-wrap">
            <span className="whitespace-nowrap">Questions ({quiz.questions.length})</span>
            <span className="text-xs font-normal text-faint whitespace-nowrap">Recommended 15–25</span>
          </div>
          <div className="max-h-[600px] overflow-y-auto">
            {quiz.questions.map((q, idx) => (
              <QuestionListItem
                key={q.id}
                question={q}
                index={idx}
                selected={selectedQuestionId === q.id}
                isFirst={idx === 0}
                isLast={idx === quiz.questions.length - 1}
                isMoving={movingQuestionId === q.id}
                onSelect={() => setSelectedQuestionId(q.id)}
                onMove={(direction) => handleMoveQuestion(q.id, direction)}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSelectedQuestionId(null)}
            className="box-border flex h-10 w-full items-center px-4 text-left text-[13px] font-bold text-accent hover:bg-off transition-colors border-t border-[#EEF2F8]"
          >
            + Add question
          </button>
        </div>

        <QuestionEditorPanel
          question={selectedQuestion}
          questionNumber={selectedIndex >= 0 ? selectedIndex + 1 : null}
          lessons={data.lessons}
          isSaving={isSavingQuestion}
          onCreate={handleCreateQuestion}
          onUpdate={handleUpdateQuestion}
          onDelete={setDeleteQuestionTarget}
          onDuplicate={handleDuplicateQuestion}
          isDuplicating={isDuplicating}
        />
      </div>

      {validationErrors.length > 0 && (
        <div className="mt-3.5 bg-danger-bg text-danger rounded-xl px-4 py-3 text-[13px] font-semibold flex flex-col gap-1">
          <div>Before this assessment can be saved:</div>
          <ul className="list-disc pl-4">
            {validationErrors.map((msg, i) => <li key={i}>{msg}</li>)}
          </ul>
        </div>
      )}

      <ConfirmModal
        open={deleteAssessmentOpen}
        onOpenChange={setDeleteAssessmentOpen}
        title="Delete assessment"
        description="This removes the gate immediately — every learner can move on to the next module without passing it. The assessment and all its questions will be permanently deleted."
        confirmLabel="Delete assessment"
        onConfirm={handleDeleteAssessment}
        isLoading={isDeletingAssessment}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteQuestionTarget}
        onOpenChange={(open) => { if (!open) setDeleteQuestionTarget(null); }}
        title="Delete question"
        description="This question and its options will be permanently deleted."
        confirmLabel="Delete"
        onConfirm={handleDeleteQuestion}
        isLoading={isDeletingQuestion}
        variant="danger"
      />
    </div>
  );
}
