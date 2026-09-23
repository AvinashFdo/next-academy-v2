'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Pencil,
  Trash2,
  X,
  Check,
  Loader2,
  FileQuestion,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import EmptyState from '@/components/common/EmptyState';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Option {
  id: string;
  text: string;
  isCorrect: boolean;
  order: number;
}

interface Question {
  id: string;
  text: string;
  type: 'MCQ' | 'SHORT_ANSWER';
  order: number;
  expectedAnswer: string | null;
  options: Option[];
}

interface Quiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questions: Question[];
}

interface Lesson {
  id: string;
  title: string;
}

interface EditOption {
  id?: string;
  text: string;
  isCorrect: boolean;
}

// ─── SettingsField ─────────────────────────────────────────────────────────────

interface SettingsFieldProps {
  label: string;
  value: string;
  isEditing: boolean;
  editValue: string;
  isSaving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onEditValueChange: (v: string) => void;
  inputType?: string;
  placeholder?: string;
}

function SettingsField({
  label,
  value,
  isEditing,
  editValue,
  isSaving,
  onEdit,
  onCancel,
  onSave,
  onEditValueChange,
  inputType = 'text',
  placeholder,
}: SettingsFieldProps) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-[#F8FAFC] last:border-0">
      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide w-32 shrink-0">
        {label}
      </span>
      {isEditing ? (
        <>
          <Input
            type={inputType}
            value={editValue}
            onChange={(e) => onEditValueChange(e.target.value)}
            placeholder={placeholder}
            className="h-7 text-sm flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSave();
              if (e.key === 'Escape') onCancel();
            }}
            autoFocus
          />
          <button
            onClick={onSave}
            disabled={isSaving}
            className="p-1.5 text-green-600 hover:bg-green-50 rounded-md transition-colors disabled:opacity-50 shrink-0"
            title="Save"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={onCancel}
            className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-md transition-colors shrink-0"
            title="Cancel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      ) : (
        <>
          <span className="text-sm text-brand-navy flex-1">{value}</span>
          <button
            onClick={onEdit}
            className="p-1.5 text-slate-300 hover:text-brand-blue hover:bg-brand-blue-light rounded-md transition-colors shrink-0"
            title="Edit"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AdminQuizBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = String(params.courseId);
  const lessonId = String(params.lessonId);

  // Page data
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  // Create quiz form (no-quiz state)
  const [createTitle, setCreateTitle] = useState('');
  const [createPassMark, setCreatePassMark] = useState(70);
  const [createTimeLimit, setCreateTimeLimit] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Quiz settings inline edit
  const [editingField, setEditingField] = useState<
    'title' | 'passMark' | 'timeLimitMinutes' | null
  >(null);
  const [editValue, setEditValue] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [deleteQuizOpen, setDeleteQuizOpen] = useState(false);
  const [isDeletingQuiz, setIsDeletingQuiz] = useState(false);

  // Question inline edit
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editQText, setEditQText] = useState('');
  const [editQExpected, setEditQExpected] = useState('');
  const [editQOptions, setEditQOptions] = useState<EditOption[]>([]);
  const [deletedOptionIds, setDeletedOptionIds] = useState<string[]>([]);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);

  // Delete question
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<{
    id: string;
    text: string;
  } | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);

  // Option inline edit (view mode)
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [editOptionText, setEditOptionText] = useState('');
  const [editOptionCorrect, setEditOptionCorrect] = useState(false);
  const [isSavingOption, setIsSavingOption] = useState(false);

  // Delete option
  const [deleteOptionTarget, setDeleteOptionTarget] = useState<{
    id: string;
    text: string;
  } | null>(null);
  const [isDeletingOption, setIsDeletingOption] = useState(false);

  // Add option in view mode
  const [addingOptionToQuestionId, setAddingOptionToQuestionId] = useState<string | null>(null);
  const [newOptionText, setNewOptionText] = useState('');
  const [newOptionCorrect, setNewOptionCorrect] = useState(false);
  const [isAddingOption, setIsAddingOption] = useState(false);

  // Move question
  const [movingQuestionId, setMovingQuestionId] = useState<string | null>(null);

  // Add question form
  const [addType, setAddType] = useState<'MCQ' | 'SHORT_ANSWER'>('MCQ');
  const [addText, setAddText] = useState('');
  const [addOptions, setAddOptions] = useState([
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
  ]);
  const [addExpectedAnswer, setAddExpectedAnswer] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isAddingQuestion, setIsAddingQuestion] = useState(false);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const fetchLesson = apiGet<{ lesson: Lesson }>(`/api/lessons/${lessonId}`);
        const fetchQuiz = apiGet<{ quiz: Quiz }>(
          `/api/quizzes/lesson/${lessonId}/admin`
        ).catch((err: { response?: { status?: number } }) => {
          if (err.response?.status === 404) return null;
          throw err;
        });

        const [lessonRes, quizRes] = await Promise.all([fetchLesson, fetchQuiz]);
        if (!active) return;
        setLesson(lessonRes.data.lesson);
        setQuiz(quizRes ? quizRes.data.quiz : null);
      } catch {
        if (active) setError('Failed to load quiz builder. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [lessonId, fetchKey]);

  // ─── Create quiz ─────────────────────────────────────────────────────────────

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim()) return;
    setIsCreating(true);
    try {
      await apiPost(`/api/quizzes/lesson/${lessonId}`, {
        title: createTitle.trim(),
        passMark: createPassMark,
        timeLimitMinutes: createTimeLimit ? Number(createTimeLimit) : null,
      });
      toast.success('Quiz created');
      setCreateTitle('');
      setCreatePassMark(70);
      setCreateTimeLimit('');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to create quiz', { duration: 6000 });
    } finally {
      setIsCreating(false);
    }
  };

  // ─── Quiz settings ───────────────────────────────────────────────────────────

  const startEditField = (field: 'title' | 'passMark' | 'timeLimitMinutes') => {
    if (!quiz) return;
    setEditingField(field);
    if (field === 'title') setEditValue(quiz.title);
    else if (field === 'passMark') setEditValue(String(quiz.passMark));
    else
      setEditValue(
        quiz.timeLimitMinutes != null ? String(quiz.timeLimitMinutes) : ''
      );
  };

  const handleSaveField = async () => {
    if (!quiz || !editingField) return;
    setIsSavingSettings(true);
    try {
      const payload: Record<string, unknown> = {};
      if (editingField === 'title') payload.title = editValue.trim();
      else if (editingField === 'passMark') payload.passMark = Number(editValue);
      else payload.timeLimitMinutes = editValue ? Number(editValue) : null;

      await apiPut(`/api/quizzes/${quiz.id}`, payload);
      toast.success('Quiz updated');
      setEditingField(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to update quiz', { duration: 6000 });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDeleteQuiz = async () => {
    if (!quiz) return;
    setIsDeletingQuiz(true);
    try {
      await apiDelete(`/api/quizzes/${quiz.id}`);
      toast.success('Quiz deleted');
      router.push(`/admin/courses/${courseId}/builder`);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to delete quiz', { duration: 6000 });
      setIsDeletingQuiz(false);
      setDeleteQuizOpen(false);
    }
  };

  // ─── Move question ───────────────────────────────────────────────────────────

  const handleMoveQuestion = async (questionId: string, direction: 'up' | 'down') => {
    setMovingQuestionId(questionId);
    try {
      await apiPatch(`/api/quizzes/questions/${questionId}/move`, { direction });
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to move question', { duration: 6000 });
    } finally {
      setMovingQuestionId(null);
    }
  };

  // ─── Question inline edit ────────────────────────────────────────────────────

  const startEditQuestion = (q: Question) => {
    setEditingQuestionId(q.id);
    setEditQText(q.text);
    setEditQExpected(q.expectedAnswer ?? '');
    setEditQOptions(
      q.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect }))
    );
    setDeletedOptionIds([]);
    // close any option edit/add panels
    setEditingOptionId(null);
    setAddingOptionToQuestionId(null);
  };

  const handleSaveQuestion = async () => {
    if (!editingQuestionId || !quiz) return;
    const question = quiz.questions.find((q) => q.id === editingQuestionId);
    if (!question) return;
    setIsSavingQuestion(true);
    try {
      if (question.type === 'SHORT_ANSWER') {
        await apiPut(`/api/quizzes/questions/${editingQuestionId}`, {
          text: editQText,
          expectedAnswer: editQExpected,
        });
      } else {
        await apiPut(`/api/quizzes/questions/${editingQuestionId}`, {
          text: editQText,
        });
        // Delete removed options first
        await Promise.all(
          deletedOptionIds.map((id) => apiDelete(`/api/quizzes/options/${id}`))
        );
        // Update existing options and create new ones
        await Promise.all(
          editQOptions.map((opt) => {
            const optId = opt.id;
            if (optId) {
              return apiPut(`/api/quizzes/options/${optId}`, {
                text: opt.text,
                isCorrect: opt.isCorrect,
              });
            }
            return apiPost(
              `/api/quizzes/questions/${editingQuestionId}/options`,
              { text: opt.text, isCorrect: opt.isCorrect }
            );
          })
        );
      }
      toast.success('Question updated');
      setEditingQuestionId(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to update question', { duration: 6000 });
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
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to delete question', { duration: 6000 });
    } finally {
      setIsDeletingQuestion(false);
    }
  };

  // ─── Option inline edit (view mode) ─────────────────────────────────────────

  const startEditOption = (opt: Option) => {
    setEditingOptionId(opt.id);
    setEditOptionText(opt.text);
    setEditOptionCorrect(opt.isCorrect);
    setAddingOptionToQuestionId(null);
  };

  const handleSaveOption = async () => {
    if (!editingOptionId) return;
    setIsSavingOption(true);
    try {
      await apiPut(`/api/quizzes/options/${editingOptionId}`, {
        text: editOptionText,
        isCorrect: editOptionCorrect,
      });
      toast.success('Option updated');
      setEditingOptionId(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to update option', { duration: 6000 });
    } finally {
      setIsSavingOption(false);
    }
  };

  const handleDeleteOption = async () => {
    if (!deleteOptionTarget) return;
    setIsDeletingOption(true);
    try {
      await apiDelete(`/api/quizzes/options/${deleteOptionTarget.id}`);
      toast.success('Option deleted');
      setDeleteOptionTarget(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to delete option', { duration: 6000 });
    } finally {
      setIsDeletingOption(false);
    }
  };

  // ─── Add option in view mode ─────────────────────────────────────────────────

  const handleAddOption = async (questionId: string) => {
    if (!newOptionText.trim()) return;
    setIsAddingOption(true);
    try {
      await apiPost(`/api/quizzes/questions/${questionId}/options`, {
        text: newOptionText.trim(),
        isCorrect: newOptionCorrect,
      });
      toast.success('Option added');
      setAddingOptionToQuestionId(null);
      setNewOptionText('');
      setNewOptionCorrect(false);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to add option', { duration: 6000 });
    } finally {
      setIsAddingOption(false);
    }
  };

  // ─── Add question ────────────────────────────────────────────────────────────

  const resetAddForm = () => {
    setAddText('');
    setAddOptions([
      { text: '', isCorrect: false },
      { text: '', isCorrect: false },
    ]);
    setAddExpectedAnswer('');
    setAddError(null);
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quiz) return;
    setAddError(null);

    if (!addText.trim()) {
      setAddError('Question text is required.');
      return;
    }

    if (addType === 'MCQ') {
      const filled = addOptions.filter((o) => o.text.trim());
      if (filled.length < 2) {
        setAddError('MCQ questions require at least 2 options with text.');
        return;
      }
      if (!addOptions.some((o) => o.isCorrect && o.text.trim())) {
        setAddError('At least one option must be marked as correct.');
        return;
      }
    }

    if (addType === 'SHORT_ANSWER' && !addExpectedAnswer.trim()) {
      setAddError('Expected answer is required for short answer questions.');
      return;
    }

    setIsAddingQuestion(true);
    try {
      const payload: Record<string, unknown> = {
        text: addText.trim(),
        type: addType,
      };
      if (addType === 'MCQ') {
        payload.options = addOptions
          .filter((o) => o.text.trim())
          .map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect }));
      } else {
        payload.expectedAnswer = addExpectedAnswer.trim();
      }

      await apiPost(`/api/quizzes/${quiz.id}/questions`, payload);
      toast.success('Question added');
      resetAddForm();
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to add question', { duration: 6000 });
    } finally {
      setIsAddingQuestion(false);
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="p-6 lg:p-8">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 lg:p-8">
        <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-3xl">
      {/* Header */}
      <div className="mb-8">
        <Link
          href={`/admin/courses/${courseId}/builder`}
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-brand-navy transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to builder
        </Link>
        <h1 className="text-2xl font-bold text-brand-navy tracking-tight">Quiz Builder</h1>
        {lesson && (
          <p className="mt-1 text-sm text-slate-400">{lesson.title}</p>
        )}
      </div>

      {/* ── No quiz state ── */}
      {!quiz && (
        <div className="bg-white rounded-xl border border-[#E2E8F0]">
          <EmptyState
            icon={FileQuestion}
            title="No quiz yet"
            description="Create a quiz for this lesson to test learner understanding."
          />
          <div className="px-6 pb-6 border-t border-[#F1F5F9]">
            <p className="text-sm font-semibold text-brand-navy mt-5 mb-4">Create quiz</p>
            <form onSubmit={handleCreateQuiz} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Title
                </label>
                <Input
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder="e.g. Module 1 Quiz"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                    Pass mark (%)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={createPassMark}
                    onChange={(e) =>
                      setCreatePassMark(
                        isNaN(e.target.valueAsNumber) ? 70 : e.target.valueAsNumber
                      )
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                    Time limit (minutes, optional)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={createTimeLimit}
                    onChange={(e) => setCreateTimeLimit(e.target.value)}
                    placeholder="No limit"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isCreating || !createTitle.trim()}
                className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors disabled:opacity-50"
              >
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Create quiz
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── Quiz exists ── */}
      {quiz && (
        <div className="space-y-6">
          {/* Quiz settings card */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-6">
            <div className="flex items-start justify-between mb-2">
              <h2 className="text-sm font-semibold text-brand-navy">Quiz settings</h2>
              <button
                onClick={() => setDeleteQuizOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-danger border border-danger/30 px-3 py-1.5 rounded-lg hover:bg-danger-light transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete quiz
              </button>
            </div>

            <SettingsField
              label="Title"
              value={quiz.title}
              isEditing={editingField === 'title'}
              editValue={editValue}
              isSaving={isSavingSettings}
              onEdit={() => startEditField('title')}
              onCancel={() => setEditingField(null)}
              onSave={handleSaveField}
              onEditValueChange={setEditValue}
              inputType="text"
            />
            <SettingsField
              label="Pass mark"
              value={`${quiz.passMark}%`}
              isEditing={editingField === 'passMark'}
              editValue={editValue}
              isSaving={isSavingSettings}
              onEdit={() => startEditField('passMark')}
              onCancel={() => setEditingField(null)}
              onSave={handleSaveField}
              onEditValueChange={setEditValue}
              inputType="number"
            />
            <SettingsField
              label="Time limit"
              value={
                quiz.timeLimitMinutes != null
                  ? `${quiz.timeLimitMinutes} min`
                  : 'No limit'
              }
              isEditing={editingField === 'timeLimitMinutes'}
              editValue={editValue}
              isSaving={isSavingSettings}
              onEdit={() => startEditField('timeLimitMinutes')}
              onCancel={() => setEditingField(null)}
              onSave={handleSaveField}
              onEditValueChange={setEditValue}
              inputType="number"
              placeholder="Enter minutes, or leave blank for no limit"
            />
          </div>

          {/* Questions list */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-brand-navy">
              Questions
              <span className="ml-2 text-xs font-normal text-slate-400">
                ({quiz.questions.length})
              </span>
            </h2>

            {quiz.questions.length === 0 && (
              <div className="bg-white rounded-xl border border-[#E2E8F0] px-6 py-12 text-center">
                <FileQuestion className="h-8 w-8 text-slate-200 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-400">No questions yet</p>
                <p className="text-xs text-slate-300 mt-1">
                  Add your first question using the form below.
                </p>
              </div>
            )}

            {quiz.questions.map((q, idx) => {
              const isEditing = editingQuestionId === q.id;
              const isFirst = idx === 0;
              const isLast = idx === quiz.questions.length - 1;
              const isMoving = movingQuestionId === q.id;

              return (
                <div
                  key={q.id}
                  className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden"
                >
                  {/* Question row */}
                  <div className="flex items-start gap-3 p-4">
                    {/* Move buttons + number */}
                    <div className="flex flex-col items-center gap-0.5 shrink-0 mt-0.5">
                      <button
                        onClick={() => handleMoveQuestion(q.id, 'up')}
                        disabled={isFirst || isMoving}
                        className="p-0.5 text-slate-300 hover:text-slate-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="Move up"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <span className="text-xs font-bold text-slate-400 leading-none select-none">
                        {idx + 1}
                      </span>
                      <button
                        onClick={() => handleMoveQuestion(q.id, 'down')}
                        disabled={isLast || isMoving}
                        className="p-0.5 text-slate-300 hover:text-slate-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="Move down"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                            q.type === 'MCQ'
                              ? 'bg-blue-50 text-blue-600'
                              : 'bg-purple-50 text-purple-600'
                          }`}
                        >
                          {q.type === 'MCQ' ? 'Multiple choice' : 'Short answer'}
                        </span>
                      </div>
                      {isEditing ? (
                        <Textarea
                          value={editQText}
                          onChange={(e) => setEditQText(e.target.value)}
                          className="text-sm resize-none"
                          rows={2}
                        />
                      ) : (
                        <p className="text-sm font-medium text-brand-navy">{q.text}</p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      {isEditing ? (
                        <>
                          <button
                            onClick={handleSaveQuestion}
                            disabled={isSavingQuestion}
                            className="p-1.5 text-green-600 hover:bg-green-50 rounded-md transition-colors disabled:opacity-50"
                            title="Save"
                          >
                            {isSavingQuestion ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => setEditingQuestionId(null)}
                            disabled={isSavingQuestion}
                            className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-md transition-colors"
                            title="Cancel"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => startEditQuestion(q)}
                            className="p-1.5 text-slate-400 hover:text-brand-blue hover:bg-brand-blue-light rounded-md transition-colors"
                            title="Edit question"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setDeleteQuestionTarget({ id: q.id, text: q.text })
                            }
                            className="p-1.5 text-slate-400 hover:text-danger hover:bg-danger-light rounded-md transition-colors"
                            title="Delete question"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* MCQ options */}
                  {q.type === 'MCQ' && (
                    <div className="border-t border-[#F8FAFC] px-4 pb-4 pt-3 space-y-2 ml-7">
                      {isEditing ? (
                        // Edit mode: all options editable
                        <div className="space-y-2">
                          {editQOptions.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-2">
                              <Input
                                value={opt.text}
                                onChange={(e) => {
                                  const updated = [...editQOptions];
                                  updated[oi] = { ...updated[oi], text: e.target.value };
                                  setEditQOptions(updated);
                                }}
                                placeholder={`Option ${oi + 1}`}
                                className="h-7 text-xs flex-1"
                              />
                              <label className="flex items-center gap-1 text-xs text-slate-500 shrink-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={opt.isCorrect}
                                  onChange={(e) => {
                                    const updated = [...editQOptions];
                                    updated[oi] = {
                                      ...updated[oi],
                                      isCorrect: e.target.checked,
                                    };
                                    setEditQOptions(updated);
                                  }}
                                  className="h-3 w-3"
                                />
                                Correct
                              </label>
                              <button
                                onClick={() => {
                                  const removed = editQOptions[oi];
                                  const optId = removed.id;
                                  if (optId) {
                                    setDeletedOptionIds((prev) => [...prev, optId]);
                                  }
                                  setEditQOptions((prev) =>
                                    prev.filter((_, i) => i !== oi)
                                  );
                                }}
                                className="p-1 text-slate-300 hover:text-danger transition-colors"
                                title="Remove option"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setEditQOptions((prev) => [
                                ...prev,
                                { text: '', isCorrect: false },
                              ])
                            }
                            className="flex items-center gap-1.5 text-xs text-brand-blue hover:text-brand-blue-vivid font-medium transition-colors"
                          >
                            <Plus className="h-3 w-3" />
                            Add option
                          </button>
                        </div>
                      ) : (
                        // View mode: options with individual edit/delete
                        <>
                          {q.options.map((opt) => (
                            <div key={opt.id} className="flex items-center gap-2">
                              <span
                                className={`h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                                  opt.isCorrect
                                    ? 'border-success bg-success'
                                    : 'border-slate-200'
                                }`}
                              >
                                {opt.isCorrect && (
                                  <Check className="h-2.5 w-2.5 text-white" />
                                )}
                              </span>

                              {editingOptionId === opt.id ? (
                                <>
                                  <Input
                                    value={editOptionText}
                                    onChange={(e) => setEditOptionText(e.target.value)}
                                    className="h-7 text-xs flex-1"
                                    autoFocus
                                  />
                                  <label className="flex items-center gap-1 text-xs text-slate-500 shrink-0 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editOptionCorrect}
                                      onChange={(e) =>
                                        setEditOptionCorrect(e.target.checked)
                                      }
                                      className="h-3 w-3"
                                    />
                                    Correct
                                  </label>
                                  <button
                                    onClick={handleSaveOption}
                                    disabled={isSavingOption}
                                    className="p-1 text-green-600 hover:bg-green-50 rounded transition-colors disabled:opacity-50"
                                  >
                                    {isSavingOption ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Check className="h-3 w-3" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => setEditingOptionId(null)}
                                    className="p-1 text-slate-400 hover:bg-slate-100 rounded transition-colors"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span className="text-sm text-slate-700 flex-1">
                                    {opt.text}
                                  </span>
                                  <button
                                    onClick={() => startEditOption(opt)}
                                    className="p-1 text-slate-300 hover:text-brand-blue transition-colors"
                                    title="Edit option"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() =>
                                      setDeleteOptionTarget({
                                        id: opt.id,
                                        text: opt.text,
                                      })
                                    }
                                    className="p-1 text-slate-300 hover:text-danger transition-colors"
                                    title="Delete option"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          ))}

                          {/* Add option inline */}
                          {addingOptionToQuestionId === q.id ? (
                            <div className="flex items-center gap-2 mt-1">
                              <span className="h-4 w-4 rounded-full border-2 border-slate-200 shrink-0" />
                              <Input
                                value={newOptionText}
                                onChange={(e) => setNewOptionText(e.target.value)}
                                placeholder="Option text"
                                className="h-7 text-xs flex-1"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleAddOption(q.id);
                                }}
                                autoFocus
                              />
                              <label className="flex items-center gap-1 text-xs text-slate-500 shrink-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newOptionCorrect}
                                  onChange={(e) => setNewOptionCorrect(e.target.checked)}
                                  className="h-3 w-3"
                                />
                                Correct
                              </label>
                              <button
                                onClick={() => handleAddOption(q.id)}
                                disabled={isAddingOption || !newOptionText.trim()}
                                className="p-1 text-green-600 hover:bg-green-50 rounded transition-colors disabled:opacity-50"
                              >
                                {isAddingOption ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setAddingOptionToQuestionId(null);
                                  setNewOptionText('');
                                  setNewOptionCorrect(false);
                                }}
                                className="p-1 text-slate-400 hover:bg-slate-100 rounded transition-colors"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setAddingOptionToQuestionId(q.id);
                                setNewOptionText('');
                                setNewOptionCorrect(false);
                                setEditingOptionId(null);
                              }}
                              className="flex items-center gap-1.5 text-xs text-brand-blue hover:text-brand-blue-vivid font-medium mt-1 transition-colors"
                            >
                              <Plus className="h-3 w-3" />
                              Add option
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Short answer */}
                  {q.type === 'SHORT_ANSWER' && (
                    <div className="border-t border-[#F8FAFC] px-4 pb-4 pt-3 ml-7">
                      {isEditing ? (
                        <div>
                          <label className="text-xs font-medium text-slate-500 block mb-1">
                            Expected answer
                          </label>
                          <Input
                            value={editQExpected}
                            onChange={(e) => setEditQExpected(e.target.value)}
                            className="text-sm"
                          />
                        </div>
                      ) : (
                        <>
                          <span className="text-xs text-slate-400 font-medium">
                            Expected answer:
                          </span>
                          <code className="block mt-1 text-sm bg-[#F8FAFC] text-slate-700 px-3 py-2 rounded-lg font-mono border border-[#E2E8F0]">
                            {q.expectedAnswer ?? (
                              <span className="text-slate-300 italic">none</span>
                            )}
                          </code>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add question form */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-6">
            <h2 className="text-sm font-semibold text-brand-navy mb-4">Add question</h2>

            {/* Type toggle */}
            <div className="flex gap-1 bg-[#F8FAFC] p-1 rounded-lg mb-5 w-fit">
              {(['MCQ', 'SHORT_ANSWER'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setAddType(t);
                    setAddError(null);
                  }}
                  className={`text-xs font-semibold px-4 py-1.5 rounded-md transition-colors ${
                    addType === t
                      ? 'bg-white text-brand-navy shadow-sm'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {t === 'MCQ' ? 'Multiple choice' : 'Short answer'}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddQuestion} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Question text
                </label>
                <Textarea
                  value={addText}
                  onChange={(e) => setAddText(e.target.value)}
                  placeholder="Enter your question..."
                  rows={2}
                  className="resize-none"
                />
              </div>

              {addType === 'MCQ' && (
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-2">
                    Options
                  </label>
                  <div className="space-y-2">
                    {addOptions.map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        <Input
                          value={opt.text}
                          onChange={(e) => {
                            const updated = [...addOptions];
                            updated[oi] = { ...updated[oi], text: e.target.value };
                            setAddOptions(updated);
                          }}
                          placeholder={`Option ${oi + 1}`}
                          className="h-8 text-sm flex-1"
                        />
                        <label className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={opt.isCorrect}
                            onChange={(e) => {
                              const updated = [...addOptions];
                              updated[oi] = {
                                ...updated[oi],
                                isCorrect: e.target.checked,
                              };
                              setAddOptions(updated);
                            }}
                            className="h-3.5 w-3.5"
                          />
                          Correct
                        </label>
                        {addOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setAddOptions((prev) => prev.filter((_, i) => i !== oi))
                            }
                            className="p-1 text-slate-300 hover:text-danger transition-colors"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setAddOptions((prev) => [...prev, { text: '', isCorrect: false }])
                      }
                      className="flex items-center gap-1.5 text-xs text-brand-blue hover:text-brand-blue-vivid font-medium transition-colors mt-1"
                    >
                      <Plus className="h-3 w-3" />
                      Add option
                    </button>
                  </div>
                </div>
              )}

              {addType === 'SHORT_ANSWER' && (
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                    Expected answer
                  </label>
                  <Input
                    value={addExpectedAnswer}
                    onChange={(e) => setAddExpectedAnswer(e.target.value)}
                    placeholder="e.g. photosynthesis"
                  />
                  <p className="text-xs text-slate-400 mt-1">
                    Answers are matched case-insensitively.
                  </p>
                </div>
              )}

              {addError && (
                <p className="text-xs text-danger bg-danger-light px-3 py-2 rounded-lg">
                  {addError}
                </p>
              )}

              <button
                type="submit"
                disabled={isAddingQuestion}
                className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors disabled:opacity-50"
              >
                {isAddingQuestion && <Loader2 className="h-4 w-4 animate-spin" />}
                Add question
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Confirm modals */}
      <ConfirmModal
        open={deleteQuizOpen}
        onOpenChange={setDeleteQuizOpen}
        title="Delete quiz"
        description="This will permanently delete the quiz and all its questions. This cannot be undone."
        confirmLabel="Delete quiz"
        variant="danger"
        onConfirm={handleDeleteQuiz}
        isLoading={isDeletingQuiz}
      />

      <ConfirmModal
        open={!!deleteQuestionTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteQuestionTarget(null);
        }}
        title="Delete question"
        description={`Delete this question? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDeleteQuestion}
        isLoading={isDeletingQuestion}
      />

      <ConfirmModal
        open={!!deleteOptionTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteOptionTarget(null);
        }}
        title="Delete option"
        description={`Delete option "${deleteOptionTarget?.text}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDeleteOption}
        isLoading={isDeletingOption}
      />
    </div>
  );
}
