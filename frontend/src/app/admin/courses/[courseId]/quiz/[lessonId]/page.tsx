'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, ChevronLeft, ChevronDown, ChevronUp, FileQuestion, Loader2, X } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import { cn } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import SegmentedControl from '@/components/common/SegmentedControl';
import Toggle from '@/components/common/Toggle';
import { Button } from '@/components/ui/button';

// ─── Types ────────────────────────────────────────────────────────────────────

type QuestionTypeValue = 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK';

const TYPE_OPTIONS: { value: QuestionTypeValue; label: string }[] = [
  { value: 'MCQ', label: 'Multiple choice' },
  { value: 'TRUE_FALSE', label: 'True / False' },
  { value: 'FILL_BLANK', label: 'Fill in the blanks' },
  { value: 'SHORT_ANSWER', label: 'Short answer' },
];

const TYPE_LABELS_UPPER: Record<QuestionTypeValue, string> = {
  MCQ: 'MULTIPLE CHOICE',
  SHORT_ANSWER: 'SHORT ANSWER',
  TRUE_FALSE: 'TRUE / FALSE',
  FILL_BLANK: 'FILL IN THE BLANKS',
};

interface OptionItem {
  id: string;
  text: string;
  isCorrect: boolean;
  order: number;
}

interface TrueFalseConfig {
  correct: boolean;
}

interface FillBlankConfig {
  template: string;
  blanks: { answers: string[] }[];
  caseSensitive: boolean;
  partialCredit: boolean;
}

interface QuestionItem {
  id: string;
  text: string;
  type: QuestionTypeValue;
  order: number;
  expectedAnswer: string | null;
  config: TrueFalseConfig | FillBlankConfig | null;
  options: OptionItem[];
}

interface QuizDetail {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questions: QuestionItem[];
}

interface LessonHeader {
  id: string;
  title: string;
}

interface EditorOption {
  id?: string;
  text: string;
  isCorrect: boolean;
}

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── QuestionListItem ───────────────────────────────────────────────────────────
// Module-scope, not defined inside the page render — an inline component
// definition gets a new identity on every render and React would remount
// it (see the CourseForm.tsx focus-loss fix from Stop 3).

interface QuestionListItemProps {
  question: QuestionItem;
  index: number;
  selected: boolean;
  isFirst: boolean;
  isLast: boolean;
  isMoving: boolean;
  onSelect: () => void;
  onMove: (direction: 'up' | 'down') => void;
}

function QuestionListItem({ question, index, selected, isFirst, isLast, isMoving, onSelect, onMove }: QuestionListItemProps) {
  return (
    <div
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 px-4 py-3 border-b border-[#F1F4F9] last:border-b-0 cursor-pointer border-l-[3px] transition-colors',
        selected ? 'bg-tint border-l-accent' : 'bg-white border-l-transparent hover:bg-off',
      )}
    >
      <div className="flex flex-col shrink-0" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onMove('up')}
          disabled={isFirst || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30 transition-colors"
        >
          <ChevronUp className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => onMove('down')}
          disabled={isLast || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30 transition-colors"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
      <span className="shrink-0 w-[26px] h-[26px] rounded-lg bg-white border border-border-strong grid place-items-center text-xs font-extrabold">
        {index + 1}
      </span>
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-snug">{question.text}</div>
        <div className="text-[11px] font-bold text-muted mt-1">
          {TYPE_LABELS_UPPER[question.type]}
        </div>
      </div>
    </div>
  );
}

// ─── QuestionEditorPanel ────────────────────────────────────────────────────────

interface QuestionEditorPanelProps {
  question: QuestionItem | null;
  questionNumber: number | null;
  isSaving: boolean;
  onCreate: (payload: {
    text: string;
    type: QuestionTypeValue;
    options?: { text: string; isCorrect: boolean }[];
    expectedAnswer?: string;
    config?: TrueFalseConfig | FillBlankConfig;
  }) => void;
  onUpdate: (
    questionId: string,
    text: string,
    type: QuestionTypeValue,
    options: EditorOption[],
    originalOptionIds: string[],
    expectedAnswer: string,
    config?: TrueFalseConfig | FillBlankConfig,
  ) => void;
  onDelete: (question: QuestionItem) => void;
  onDuplicate: (question: QuestionItem) => void;
  isDuplicating: boolean;
}

const DEFAULT_OPTIONS: EditorOption[] = [{ text: '', isCorrect: false }, { text: '', isCorrect: false }];

interface FillBlankRow {
  answer: string;
  alsoAccept: string;
}

const BLANK_TOKEN = /\[blank\]/g;

function countBlankTokens(template: string): number {
  return (template.match(BLANK_TOKEN) ?? []).length;
}

function QuestionEditorPanel({
  question, questionNumber, isSaving, onCreate, onUpdate, onDelete, onDuplicate, isDuplicating,
}: QuestionEditorPanelProps) {
  const [type, setType] = useState<QuestionTypeValue>('MCQ');
  const [text, setText] = useState('');
  const [options, setOptions] = useState<EditorOption[]>(DEFAULT_OPTIONS);
  const [expectedAnswer, setExpectedAnswer] = useState('');
  const [tfCorrect, setTfCorrect] = useState(true);
  const [fillTemplate, setFillTemplate] = useState('');
  const [fillBlanks, setFillBlanks] = useState<FillBlankRow[]>([]);
  const [fillCaseSensitive, setFillCaseSensitive] = useState(false);
  const [fillPartialCredit, setFillPartialCredit] = useState(false);
  const [pendingType, setPendingType] = useState<QuestionTypeValue | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setType(question?.type ?? 'MCQ');
    setText(question?.text ?? '');
    setExpectedAnswer(question?.expectedAnswer ?? '');
    setTfCorrect(question?.type === 'TRUE_FALSE' ? (question.config as TrueFalseConfig)?.correct ?? true : true);
    setOptions(
      question
        ? question.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect }))
        : DEFAULT_OPTIONS,
    );
    if (question?.type === 'FILL_BLANK' && question.config) {
      const cfg = question.config as FillBlankConfig;
      setFillTemplate(cfg.template);
      setFillBlanks(cfg.blanks.map((b) => ({ answer: b.answers[0] ?? '', alsoAccept: b.answers.slice(1).join(', ') })));
      setFillCaseSensitive(cfg.caseSensitive);
      setFillPartialCredit(cfg.partialCredit);
    } else {
      setFillTemplate('');
      setFillBlanks([]);
      setFillCaseSensitive(false);
      setFillPartialCredit(false);
    }
    setPendingType(null);
  }, [question?.id]);

  // Whether the CURRENT type already has meaningful answer data worth
  // warning about before it's reset by a type switch.
  const hasAnswerData = () => {
    if (type === 'MCQ') return options.some((o) => o.text.trim() || o.isCorrect);
    if (type === 'SHORT_ANSWER') return !!expectedAnswer.trim();
    if (type === 'TRUE_FALSE') return true; // always encodes a concrete answer once saved
    if (type === 'FILL_BLANK') return !!fillTemplate.trim() || fillBlanks.some((b) => b.answer.trim());
    return false;
  };

  const applyTypeChange = (newType: QuestionTypeValue) => {
    setType(newType);
    if (newType === 'MCQ') setOptions(DEFAULT_OPTIONS);
    if (newType === 'SHORT_ANSWER') setExpectedAnswer('');
    if (newType === 'TRUE_FALSE') setTfCorrect(true);
    if (newType === 'FILL_BLANK') {
      setFillTemplate('');
      setFillBlanks([]);
      setFillCaseSensitive(false);
      setFillPartialCredit(false);
    }
  };

  const requestTypeChange = (newType: QuestionTypeValue) => {
    if (newType === type) return;
    if (question && hasAnswerData()) {
      setPendingType(newType);
    } else {
      applyTypeChange(newType);
    }
  };

  // Rows are derived from the sentence's [blank] count — adding or removing
  // a token adds or removes a row, keeping existing values by index.
  const updateFillTemplate = (next: string) => {
    setFillTemplate(next);
    const count = countBlankTokens(next);
    setFillBlanks((prev) => {
      const rows = [...prev];
      while (rows.length < count) rows.push({ answer: '', alsoAccept: '' });
      rows.length = count;
      return rows;
    });
  };

  const insertBlank = () => {
    const trimmedEnd = fillTemplate.replace(/\s+$/, '');
    updateFillTemplate(trimmedEnd ? `${trimmedEnd} [blank]` : '[blank]');
  };

  const updateBlankRow = (index: number, key: keyof FillBlankRow, value: string) => {
    setFillBlanks((prev) => prev.map((b, i) => (i === index ? { ...b, [key]: value } : b)));
  };

  const fillParts = useMemo(() => {
    const segments = fillTemplate.split('[blank]');
    const parts: { isBlank: boolean; text?: string; n?: number; answer?: string }[] = [];
    segments.forEach((segment, i) => {
      if (segment) parts.push({ isBlank: false, text: segment });
      if (i < segments.length - 1) parts.push({ isBlank: true, n: i + 1, answer: fillBlanks[i]?.answer ?? '' });
    });
    return parts;
  }, [fillTemplate, fillBlanks]);

  const handleSave = () => {
    if (!text.trim()) { toast.error('Question text is required', { duration: 6000 }); return; }
    if (type === 'MCQ') {
      const filled = options.filter((o) => o.text.trim());
      if (filled.length < 2) { toast.error('Multiple choice questions need at least 2 options', { duration: 6000 }); return; }
      if (!filled.some((o) => o.isCorrect)) { toast.error('Mark at least one option as correct', { duration: 6000 }); return; }
    } else if (type === 'SHORT_ANSWER' && !expectedAnswer.trim()) {
      toast.error('Expected answer is required', { duration: 6000 });
      return;
    } else if (type === 'FILL_BLANK') {
      if (fillBlanks.length === 0) { toast.error('Add at least one [blank] to the sentence', { duration: 6000 }); return; }
      const emptyIndex = fillBlanks.findIndex((b) => !b.answer.trim());
      if (emptyIndex !== -1) { toast.error(`Blank ${emptyIndex + 1} needs an answer`, { duration: 6000 }); return; }
    }

    const config: TrueFalseConfig | FillBlankConfig | undefined =
      type === 'TRUE_FALSE'
        ? { correct: tfCorrect }
        : type === 'FILL_BLANK'
          ? {
              template: fillTemplate.trim(),
              blanks: fillBlanks.map((b) => ({
                answers: [b.answer.trim(), ...b.alsoAccept.split(',').map((s) => s.trim()).filter(Boolean)],
              })),
              caseSensitive: fillCaseSensitive,
              partialCredit: fillPartialCredit,
            }
          : undefined;

    if (!question) {
      onCreate({
        text: text.trim(),
        type,
        options: type === 'MCQ' ? options.filter((o) => o.text.trim()).map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect })) : undefined,
        expectedAnswer: type === 'SHORT_ANSWER' ? expectedAnswer.trim() : undefined,
        config,
      });
    } else {
      onUpdate(
        question.id,
        text.trim(),
        type,
        options,
        question.options.map((o) => o.id),
        expectedAnswer.trim(),
        config,
      );
    }
  };

  const toggleCorrect = (index: number) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o)));
  };

  return (
    <div className="flex-1 min-w-0 bg-white border border-border rounded-[20px] p-[22px]">
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="font-extrabold text-[17px]">{question ? `Question ${questionNumber}` : 'New question'}</div>
        <SegmentedControl
          options={TYPE_OPTIONS}
          value={type}
          onChange={requestTypeChange}
        />
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Enter your question…"
        rows={3}
        className="mt-3.5 w-full text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent resize-y min-h-[76px]"
      />

      {type === 'MCQ' && (
        <>
          <div className="text-[13px] font-bold mt-4">
            Answer options <span className="font-medium text-faint">— click the circle to mark the correct answer</span>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            {options.map((opt, i) => (
              <div
                key={i}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 border-[1.5px]',
                  opt.isCorrect ? 'border-success bg-mint' : 'border-border-strong bg-white',
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleCorrect(i)}
                  className={cn(
                    'shrink-0 w-[22px] h-[22px] rounded-full border-2 grid place-items-center text-white text-[11px] font-extrabold transition-colors',
                    opt.isCorrect ? 'border-success bg-success' : 'border-border-strong bg-white',
                  )}
                  aria-label={opt.isCorrect ? 'Correct answer' : 'Mark as correct answer'}
                >
                  {opt.isCorrect && <Check className="h-3 w-3" />}
                </button>
                <input
                  value={opt.text}
                  onChange={(e) => setOptions((prev) => prev.map((o, oi) => (oi === i ? { ...o, text: e.target.value } : o)))}
                  placeholder={`Option ${i + 1}`}
                  className="flex-1 min-w-0 text-sm bg-transparent outline-none"
                />
                <button
                  type="button"
                  onClick={() => setOptions((prev) => prev.filter((_, oi) => oi !== i))}
                  className="shrink-0 text-faint hover:text-danger transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, { text: '', isCorrect: false }])}
              className="border-[1.5px] border-dashed border-border-strong rounded-xl px-3 py-2.5 text-[13px] font-bold text-accent hover:bg-off transition-colors text-left"
            >
              + Add option
            </button>
          </div>
        </>
      )}

      {type === 'SHORT_ANSWER' && (
        <label className="flex flex-col gap-1.5 text-[13px] font-bold mt-4">
          Expected answer
          <input
            value={expectedAnswer}
            onChange={(e) => setExpectedAnswer(e.target.value)}
            className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent font-normal"
          />
          <span className="text-xs text-faint font-medium">Learner answers are compared against this when marking.</span>
        </label>
      )}

      {type === 'TRUE_FALSE' && (
        <>
          <div className="text-[13px] font-bold mt-4">
            Correct answer <span className="font-medium text-faint">— click to mark</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-2">
            {[true, false].map((v) => {
              const isSelected = tfCorrect === v;
              return (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setTfCorrect(v)}
                  className={cn(
                    'flex items-center justify-center gap-2.5 rounded-full px-[18px] py-3.5 border-2 text-[15px] font-extrabold text-ink transition-colors',
                    isSelected ? 'border-success bg-mint' : 'border-border-strong bg-white',
                  )}
                >
                  <span
                    className={cn(
                      'w-[22px] h-[22px] rounded-full border-2 grid place-items-center text-white text-[11px] font-extrabold',
                      isSelected ? 'border-success bg-success' : 'border-border-strong bg-white',
                    )}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                  </span>
                  {v ? 'True' : 'False'}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-faint mt-2">Learners see True and False as two large buttons.</div>
        </>
      )}

      {type === 'FILL_BLANK' && (
        <>
          <div className="flex justify-between items-end gap-2.5 mt-4 flex-wrap">
            <div className="text-[13px] font-bold">
              Sentence <span className="font-medium text-faint">— type [blank] where each gap goes</span>
            </div>
            <button
              type="button"
              onClick={insertBlank}
              className="border-[1.5px] border-border-strong bg-white text-xs font-bold px-2.5 py-1.5 rounded-lg text-accent hover:bg-off transition-colors"
            >
              + Insert [blank]
            </button>
          </div>
          <textarea
            value={fillTemplate}
            onChange={(e) => updateFillTemplate(e.target.value)}
            rows={3}
            className="mt-2 w-full text-sm leading-relaxed px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent resize-y min-h-[80px] font-mono"
          />

          <div className="mt-3 bg-off border border-border rounded-2xl px-4 py-3.5">
            <div className="text-[11px] font-bold tracking-[.1em] text-faint">LIVE PREVIEW · WHAT LEARNERS SEE</div>
            <div className="mt-2 text-[15px] leading-[2.1] font-semibold text-ink">
              {fillParts.map((p, i) => (
                p.isBlank ? (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 align-middle mx-[3px] bg-white border-b-[2.5px] border-accent rounded-t-[7px] rounded-b-[2px] px-2.5 py-[3px] text-[13px] text-accent font-bold"
                  >
                    <span className="w-[17px] h-[17px] rounded-[5px] bg-accent text-white grid place-items-center text-[10px]">
                      {p.n}
                    </span>
                    {p.answer || 'answer?'}
                  </span>
                ) : (
                  <span key={i}>{p.text}</span>
                )
              ))}
            </div>
          </div>

          {fillBlanks.length === 0 && (
            <div className="mt-2.5 bg-warning-bg text-[#8A5A00] rounded-[10px] px-3 py-2.5 text-[13px] font-semibold">
              Add at least one [blank] to the sentence.
            </div>
          )}

          {fillBlanks.length > 0 && (
            <>
              <div className="text-[13px] font-bold mt-4">
                Correct answers <span className="font-medium text-faint">— {fillBlanks.length} blank{fillBlanks.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col gap-2 mt-2">
                {fillBlanks.map((b, i) => (
                  <div key={i} className="grid gap-2 items-center" style={{ gridTemplateColumns: '30px minmax(0,1fr) minmax(0,1.2fr)' }}>
                    <span className="w-[26px] h-[26px] rounded-lg bg-accent text-white grid place-items-center text-xs font-extrabold">
                      {i + 1}
                    </span>
                    <input
                      value={b.answer}
                      onChange={(e) => updateBlankRow(i, 'answer', e.target.value)}
                      placeholder="Answer"
                      className={cn(
                        'text-sm px-2.5 py-2 border-[1.5px] rounded-[10px] outline-none focus:border-accent min-w-0',
                        b.answer.trim() ? 'border-border-strong' : 'border-danger',
                      )}
                    />
                    <input
                      value={b.alsoAccept}
                      onChange={(e) => updateBlankRow(i, 'alsoAccept', e.target.value)}
                      placeholder="Also accept (comma separated)"
                      className="text-sm px-2.5 py-2 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent min-w-0"
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex items-center gap-3 mt-3.5 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Case-sensitive</div>
              <div className="text-xs text-subtle">
                {fillCaseSensitive ? '"Outcome" and "outcome" are marked differently.' : 'Capital letters are ignored when marking.'}
              </div>
            </div>
            <Toggle checked={fillCaseSensitive} onChange={setFillCaseSensitive} label="Case-sensitive" />
          </div>
          <div className="flex items-center gap-3 mt-2 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Partial credit</div>
              <div className="text-xs text-subtle">
                {fillPartialCredit ? 'Each correct blank earns a share of the point.' : 'All blanks must be correct to earn the point.'}
              </div>
            </div>
            <Toggle checked={fillPartialCredit} onChange={setFillPartialCredit} label="Partial credit" />
          </div>
        </>
      )}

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

      <ConfirmModal
        open={pendingType !== null}
        onOpenChange={(open) => { if (!open) setPendingType(null); }}
        title="Change question type?"
        description="Switching type keeps the question text but resets its answer settings."
        confirmLabel="Change type"
        onConfirm={() => {
          if (pendingType) applyTypeChange(pendingType);
          setPendingType(null);
        }}
      />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminQuizBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = String(params.courseId);
  const lessonId = String(params.lessonId);

  const [lesson, setLesson] = useState<LessonHeader | null>(null);
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  // Create-quiz form (no-quiz state)
  const [createTitle, setCreateTitle] = useState('');
  const [createPassMark, setCreatePassMark] = useState(70);
  const [createTimeLimit, setCreateTimeLimit] = useState('');
  const [isCreatingQuiz, setIsCreatingQuiz] = useState(false);

  // Quiz settings
  const [settingsTitle, setSettingsTitle] = useState('');
  const [settingsPassMark, setSettingsPassMark] = useState('');
  const [settingsTimeLimit, setSettingsTimeLimit] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [movingQuestionId, setMovingQuestionId] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<QuestionItem | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [deleteQuizOpen, setDeleteQuizOpen] = useState(false);
  const [isDeletingQuiz, setIsDeletingQuiz] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const fetchLesson = apiGet<{ lesson: LessonHeader }>(`/api/lessons/${lessonId}`);
        const fetchQuiz = apiGet<{ quiz: QuizDetail }>(`/api/quizzes/lesson/${lessonId}/admin`).catch(
          (err: { response?: { status?: number } }) => {
            if (err.response?.status === 404) return null;
            throw err;
          },
        );

        const [lessonRes, quizRes] = await Promise.all([fetchLesson, fetchQuiz]);
        if (!active) return;
        setLesson(lessonRes.data.lesson);
        const loadedQuiz = quizRes ? quizRes.data.quiz : null;
        setQuiz(loadedQuiz);

        if (loadedQuiz) {
          setSettingsTitle(loadedQuiz.title);
          setSettingsPassMark(String(loadedQuiz.passMark));
          setSettingsTimeLimit(loadedQuiz.timeLimitMinutes != null ? String(loadedQuiz.timeLimitMinutes) : '');
          setSelectedQuestionId((prev) => {
            if (prev && loadedQuiz.questions.some((q) => q.id === prev)) return prev;
            return loadedQuiz.questions[0]?.id ?? null;
          });
        }
      } catch {
        if (active) setError('Failed to load quiz builder. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [lessonId, fetchKey]);

  const selectedQuestion = quiz?.questions.find((q) => q.id === selectedQuestionId) ?? null;
  const selectedIndex = selectedQuestion ? quiz!.questions.findIndex((q) => q.id === selectedQuestion.id) : -1;

  // ── Create quiz ───────────────────────────────────────────────────────────
  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim()) return;
    setIsCreatingQuiz(true);
    try {
      await apiPost(`/api/quizzes/lesson/${lessonId}`, {
        title: createTitle.trim(),
        passMark: createPassMark,
        timeLimitMinutes: createTimeLimit ? Number(createTimeLimit) : null,
      });
      toast.success('Quiz created');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to create quiz'), { duration: 6000 });
    } finally {
      setIsCreatingQuiz(false);
    }
  };

  // ── Quiz settings ─────────────────────────────────────────────────────────
  const handleSaveSettings = async () => {
    if (!quiz) return;
    if (!settingsTitle.trim()) { toast.error('Quiz title is required', { duration: 6000 }); return; }
    setIsSavingSettings(true);
    try {
      await apiPut(`/api/quizzes/${quiz.id}`, {
        title: settingsTitle.trim(),
        passMark: settingsPassMark.trim() ? Number(settingsPassMark) : 70,
        timeLimitMinutes: settingsTimeLimit.trim() ? Number(settingsTimeLimit) : null,
      });
      toast.success('Quiz saved');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to save quiz'), { duration: 6000 });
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
      toast.error(extractError(err, 'Failed to delete quiz'), { duration: 6000 });
      setIsDeletingQuiz(false);
      setDeleteQuizOpen(false);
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
  const handleCreateQuestion = async (payload: {
    text: string;
    type: QuestionTypeValue;
    options?: { text: string; isCorrect: boolean }[];
    expectedAnswer?: string;
    config?: TrueFalseConfig | FillBlankConfig;
  }) => {
    if (!quiz) return;
    setIsSavingQuestion(true);
    try {
      const res = await apiPost<{ question: QuestionItem }>(`/api/quizzes/${quiz.id}/questions`, payload);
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
    type: QuestionTypeValue,
    options: EditorOption[],
    originalOptionIds: string[],
    expectedAnswer: string,
    config?: TrueFalseConfig | FillBlankConfig,
  ) => {
    setIsSavingQuestion(true);
    try {
      if (type === 'SHORT_ANSWER') {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type, expectedAnswer });
      } else if (type === 'TRUE_FALSE' || type === 'FILL_BLANK') {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type, config });
      } else {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type });
        const removedIds = originalOptionIds.filter((id) => !options.some((o) => o.id === id));
        await Promise.all(removedIds.map((id) => apiDelete(`/api/quizzes/options/${id}`)));
        await Promise.all(
          options.map((o) => (o.id
            ? apiPut(`/api/quizzes/options/${o.id}`, { text: o.text.trim(), isCorrect: o.isCorrect })
            : apiPost(`/api/quizzes/questions/${questionId}/options`, { text: o.text.trim(), isCorrect: o.isCorrect }))),
        );
      }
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

  const handleDuplicateQuestion = async (question: QuestionItem) => {
    if (!quiz) return;
    setIsDuplicating(true);
    try {
      const payload: Record<string, unknown> = { text: question.text, type: question.type };
      if (question.type === 'MCQ') {
        payload.options = question.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect }));
      } else if (question.type === 'TRUE_FALSE' || question.type === 'FILL_BLANK') {
        payload.config = question.config;
      } else {
        payload.expectedAnswer = question.expectedAnswer;
      }
      const res = await apiPost<{ question: QuestionItem }>(`/api/quizzes/${quiz.id}/questions`, payload);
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

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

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
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink mt-1.5">
            {quiz ? quiz.title : lesson?.title ?? 'Quiz'}
          </h1>
          {lesson && quiz && <p className="text-sm text-subtle mt-1">Quiz for {lesson.title}</p>}
        </div>
        {quiz && (
          <Button type="button" variant="primary" disabled={isSavingSettings} onClick={handleSaveSettings}>
            {isSavingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
            Save quiz
          </Button>
        )}
      </div>

      {/* ── No quiz yet ── */}
      {!quiz && (
        <div className="bg-white border border-border rounded-[20px] p-8 mt-4 text-center">
          <FileQuestion className="h-9 w-9 text-border-strong mx-auto" />
          <p className="font-extrabold text-[17px] mt-3">No quiz yet</p>
          <p className="text-sm text-muted mt-1">Create a quiz for this lesson to test learner understanding.</p>
          <form onSubmit={handleCreateQuiz} className="mt-6 max-w-sm mx-auto text-left flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Title
              <input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="e.g. Module 1 quiz"
                className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Pass mark
                <div className="flex border-[1.5px] border-border-strong rounded-[10px] overflow-hidden focus-within:border-accent">
                  <input
                    type="number" min={0} max={100}
                    value={createPassMark}
                    onChange={(e) => setCreatePassMark(isNaN(e.target.valueAsNumber) ? 70 : e.target.valueAsNumber)}
                    className="w-full min-w-0 text-sm px-3 py-2.5 outline-none"
                  />
                  <span className="bg-header px-2.5 py-2.5 text-xs text-subtle">%</span>
                </div>
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Time limit
                <div className="flex border-[1.5px] border-border-strong rounded-[10px] overflow-hidden focus-within:border-accent">
                  <input
                    type="number" min={1}
                    value={createTimeLimit}
                    onChange={(e) => setCreateTimeLimit(e.target.value)}
                    placeholder="No limit"
                    className="w-full min-w-0 text-sm px-3 py-2.5 outline-none"
                  />
                  <span className="bg-header px-2.5 py-2.5 text-xs text-subtle">min</span>
                </div>
              </label>
            </div>
            <Button type="submit" variant="primary" disabled={isCreatingQuiz || !createTitle.trim()} className="mt-1">
              {isCreatingQuiz && <Loader2 className="h-4 w-4 animate-spin" />}
              Create quiz
            </Button>
          </form>
        </div>
      )}

      {/* ── Quiz exists ── */}
      {quiz && (
        <>
          <div className="mt-4 bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="flex justify-end -mt-1 -mb-1">
              <button
                type="button"
                onClick={() => setDeleteQuizOpen(true)}
                className="text-[13px] font-bold text-danger hover:underline"
              >
                Delete quiz
              </button>
            </div>
            <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Quiz title
              <input
                value={settingsTitle}
                onChange={(e) => setSettingsTitle(e.target.value)}
                className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Pass mark
              <div className="flex border-[1.5px] border-border-strong rounded-[10px] overflow-hidden focus-within:border-accent">
                <input
                  type="number" min={0} max={100}
                  value={settingsPassMark}
                  onChange={(e) => setSettingsPassMark(e.target.value)}
                  className="w-full min-w-0 text-sm px-3 py-2.5 outline-none"
                />
                <span className="bg-header px-2.5 py-2.5 text-xs text-subtle">%</span>
              </div>
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Time limit
              <div className="flex border-[1.5px] border-border-strong rounded-[10px] overflow-hidden focus-within:border-accent">
                <input
                  type="number" min={1}
                  value={settingsTimeLimit}
                  onChange={(e) => setSettingsTimeLimit(e.target.value)}
                  placeholder="No limit"
                  className="w-full min-w-0 text-sm px-3 py-2.5 outline-none"
                />
                <span className="bg-header px-2.5 py-2.5 text-xs text-subtle">min</span>
              </div>
            </label>
            </div>
          </div>

          <div className="flex gap-[18px] mt-3.5 flex-wrap items-start">
            <div className="flex-[0_1_340px] min-w-[260px] bg-white border border-border rounded-[20px] overflow-hidden">
              <div className="px-4 py-3.5 font-extrabold text-[15px] border-b border-[#EEF2F8]">
                Questions ({quiz.questions.length})
              </div>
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
              <button
                type="button"
                onClick={() => setSelectedQuestionId(null)}
                className="w-full text-left px-4 py-3 text-[13px] font-bold text-accent hover:bg-off transition-colors"
              >
                + Add question
              </button>
            </div>

            <QuestionEditorPanel
              question={selectedQuestion}
              questionNumber={selectedIndex >= 0 ? selectedIndex + 1 : null}
              isSaving={isSavingQuestion}
              onCreate={handleCreateQuestion}
              onUpdate={handleUpdateQuestion}
              onDelete={setDeleteQuestionTarget}
              onDuplicate={handleDuplicateQuestion}
              isDuplicating={isDuplicating}
            />
          </div>
        </>
      )}

      <ConfirmModal
        open={deleteQuizOpen}
        onOpenChange={setDeleteQuizOpen}
        title="Delete quiz"
        description="This will permanently delete the quiz and all its questions. This cannot be undone."
        confirmLabel="Delete quiz"
        onConfirm={handleDeleteQuiz}
        isLoading={isDeletingQuiz}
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
