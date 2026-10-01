'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  Check, X, Clock, Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import LearnerNav from '@/components/learner/LearnerNav';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import ConfirmModal from '@/components/common/ConfirmModal';
import { getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Option {
  id: string;
  text: string;
  order: number;
}

interface FillBlankLearnerConfig {
  template: string;
  blankCount: number;
  caseSensitive: boolean;
}

interface DragDropLearnerConfig {
  zones: { id: string; label: string }[];
  items: { id: string; text: string }[];
  partialCredit: boolean;
}

interface Question {
  id: string;
  text: string;
  type: 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK' | 'DRAG_DROP';
  order: number;
  config: FillBlankLearnerConfig | DragDropLearnerConfig | null;
  options: Option[];
}

interface Quiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questions: Question[];
}

interface ReviewItem {
  questionId: string;
  order: number;
  text: string;
  type: 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK' | 'DRAG_DROP';
  isCorrect: boolean;
  isPartial: boolean;
  yourAnswer: string;
  correctAnswer?: string;
}

interface AttemptResult {
  id: string;
  score: number;
  passed: boolean;
  submittedAt: string | null;
  startedAt: string;
  review?: ReviewItem[];
  correctCount?: number;
  totalQuestions?: number;
  attemptNumber?: number;
}

// Lightweight lesson-position context for the "MODULE 0N · LESSON N" eyebrow —
// reuses the same (now correctly module-then-order sorted) endpoint the
// lesson player uses, rather than adding a new one just for a label.
interface LearningLesson {
  id: string;
  title: string;
}
interface LearningModule {
  id: string;
  title: string;
  lessons: { id: string }[];
}
interface LearningData {
  course: { title: string; thumbnail: string | null };
  lessons: LearningLesson[];
  modules: LearningModule[];
}

// Visual context for the quiz start screen — derived from the same
// progress endpoint fetched for the eyebrow, no extra API call.
interface StartContext {
  courseTitle: string;
  courseThumbnail: string | null;
  moduleNumber: number | null;
  lessonNumber: number;
  lessonTitle: string;
  nextLessonTitle: string | null;
}

type AnswerMap = Record<string, {
  selectedOptionId?: string;
  textAnswer?: string;
  boolAnswer?: boolean;
  blankAnswers?: (string | null)[];
  dragAnswers?: Record<string, string>;
}>;
type PageState = 'loading' | 'start' | 'in-progress' | 'result';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const TYPE_LABEL: Record<Question['type'], string> = {
  MCQ: 'Multiple choice',
  SHORT_ANSWER: 'Short answer',
  TRUE_FALSE: 'True / False',
  FILL_BLANK: 'Fill in the blanks',
  DRAG_DROP: 'Drag and drop',
};

const DND_ZONE_TINTS = [
  { bg: 'bg-mint', text: 'text-success-text', border: 'border-success' },
  { bg: 'bg-butter', text: 'text-[#8A5A00]', border: 'border-[#8A5A00]' },
  { bg: 'bg-lavender', text: 'text-[#4B3AA8]', border: 'border-[#4B3AA8]' },
  { bg: 'bg-tint-strong', text: 'text-accent', border: 'border-accent' },
];

// ─── Start screen ─────────────────────────────────────────────────────────────

interface StartScreenProps {
  quiz: Quiz;
  eyebrow: string;
  startContext: StartContext | null;
  latestAttempt: AttemptResult | null;
  isStarting: boolean;
  courseId: string;
  onStart: () => void;
}

function StartScreen({ quiz, eyebrow, startContext, latestAttempt, isStarting, courseId, onStart }: StartScreenProps) {
  const hasAttempt = Boolean(latestAttempt && latestAttempt.submittedAt);
  const total = quiz.questions.length;
  const distinctTypeCount = new Set(quiz.questions.map((q) => q.type)).size;
  const questionsSubtitle = distinctTypeCount > 1
    ? `${distinctTypeCount} question types`
    : TYPE_LABEL[quiz.questions[0]?.type ?? 'MCQ'];
  const neededCorrect = Math.ceil((quiz.passMark / 100) * total);

  const thumbUrl = getImageUrl(startContext?.courseThumbnail ?? null);
  const lessonNumberLabel = String(startContext?.lessonNumber ?? 1).padStart(2, '0');
  const moduleLabel = startContext?.moduleNumber
    ? `MODULE ${String(startContext.moduleNumber).padStart(2, '0')}`
    : null;

  const pillClass = hasAttempt ? 'bg-warning-bg text-[#8A5A00]' : 'bg-tint text-accent-deep';
  const pillText = hasAttempt ? 'RETAKE · QUIZ' : eyebrow;
  const title = hasAttempt ? 'Ready for another go?' : quiz.title;
  const subtitle = hasAttempt
    ? 'Take a moment to review the gap below, then give it another shot.'
    : `Answer ${total} question${total !== 1 ? 's' : ''} to unlock the next lesson.`;

  const lastScore = latestAttempt ? Math.round(latestAttempt.score) : 0;
  const lastCorrect = Math.round((lastScore / 100) * total);
  const gapCount = Math.max(0, neededCorrect - lastCorrect);

  const tips = hasAttempt
    ? [
        'Review the lesson again if a question caught you off guard.',
        quiz.timeLimitMinutes
          ? `You'll have ${quiz.timeLimitMinutes} minutes once you start — the timer keeps running even if you leave this page.`
          : 'Take your time — this quiz has no time limit.',
        latestAttempt?.passed
          ? `You already passed with ${lastScore}%. Retake it to try for a higher score.`
          : `You need ${gapCount} more correct answer${gapCount !== 1 ? 's' : ''} to pass this time.`,
      ]
    : [
        quiz.timeLimitMinutes
          ? `Once you start, you'll have ${quiz.timeLimitMinutes} minutes — the timer keeps running even if you leave this page.`
          : 'Take your time — this quiz has no time limit.',
        `You need ${quiz.passMark}% (${neededCorrect} of ${total} correct) to pass and unlock the next lesson.`,
        'You can retake the quiz as many times as you need.',
      ];

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-8 pb-20">
        <div className="flex gap-7 flex-wrap items-stretch">
          {/* Framed lesson image */}
          <div className={`flex-[1_1_380px] min-h-[460px] relative rounded-[28px] p-3 ${hasAttempt ? 'bg-butter' : 'bg-tint'}`}>
            <div className="relative w-full h-full min-h-[436px] rounded-[20px] overflow-hidden bg-tint-strong">
              {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="480px" />}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent from-50% to-[rgba(22,27,38,.55)]" />

              <div className="absolute top-7 left-7 bg-white rounded-[14px] px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_16px_30px_-16px_rgba(20,35,70,.45)]">
                <span className="w-[30px] h-[30px] rounded-[9px] bg-tint text-accent grid place-items-center font-extrabold text-[13px]">
                  {lessonNumberLabel}
                </span>
                <div>
                  <div className="text-[11px] font-bold tracking-[.08em] text-faint">LESSON</div>
                  <div className="text-sm font-bold">{startContext?.lessonTitle ?? quiz.title}</div>
                </div>
              </div>

              <div className="absolute left-7 right-7 bottom-7 text-white">
                <div className="text-[13px] font-bold tracking-[.1em] opacity-90">
                  {[startContext?.courseTitle?.toUpperCase(), moduleLabel].filter(Boolean).join(' · ')}
                </div>
                <div className="text-[22px] font-extrabold tracking-[-0.02em] mt-1.5 leading-[1.25] text-balance">
                  {startContext?.nextLessonTitle
                    ? `Pass this check-in to unlock "${startContext.nextLessonTitle}"`
                    : 'Pass this check-in to complete the course'}
                </div>
              </div>
            </div>
          </div>

          {/* Details */}
          <div className="flex-[1_1_440px] min-w-0 flex flex-col">
            <span className={`self-start rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.08em] ${pillClass}`}>
              {pillText}
            </span>
            <h1 className="mt-3.5 text-[clamp(32px,3.6vw,44px)] tracking-[-0.035em] font-extrabold leading-[1.08] text-balance">
              {title}
            </h1>
            <p className="mt-2.5 text-base leading-relaxed text-muted text-pretty">{subtitle}</p>

            <div className="grid grid-cols-3 gap-2.5 mt-[22px]">
              <div className="bg-tint-strong rounded-[18px] p-4">
                <div className="text-xs font-bold text-body">Questions</div>
                <div className="text-[26px] font-extrabold mt-1.5 tracking-[-0.02em]">{total}</div>
                <div className="text-xs text-muted mt-0.5">{questionsSubtitle}</div>
              </div>
              <div className="bg-butter rounded-[18px] p-4">
                <div className="text-xs font-bold text-[#5A4A22]">Time limit</div>
                <div className="text-[26px] font-extrabold mt-1.5 tracking-[-0.02em]">
                  {quiz.timeLimitMinutes ? `${quiz.timeLimitMinutes} min` : 'None'}
                </div>
                <div className="text-xs text-[#5A4A22] mt-0.5">
                  {quiz.timeLimitMinutes ? 'Timer starts on begin' : 'Take your time'}
                </div>
              </div>
              <div className="bg-mint rounded-[18px] p-4">
                <div className="text-xs font-bold text-[#2F4A3B]">Pass mark</div>
                <div className="text-[26px] font-extrabold mt-1.5 tracking-[-0.02em]">{quiz.passMark}%</div>
                <div className="text-xs text-[#2F4A3B] mt-0.5">{neededCorrect} of {total} correct</div>
              </div>
            </div>

            {hasAttempt && latestAttempt && (
              <div className="mt-3.5 bg-white border border-border rounded-[20px] p-[18px_20px]">
                <div className="flex justify-between items-center gap-2.5 flex-wrap">
                  <div className="font-extrabold text-[15px]">Your last attempt</div>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      latestAttempt.passed ? 'bg-success-bg text-success-text' : 'bg-danger-bg text-danger'
                    }`}
                  >
                    {lastScore}% · {latestAttempt.passed ? 'Passed' : 'Not passed'}
                  </span>
                </div>
                <div className="relative h-3 rounded-[9px] bg-[#EEF2F8] mt-4">
                  <div
                    className={`h-full rounded-[9px] ${latestAttempt.passed ? 'bg-success' : 'bg-[#E06666]'}`}
                    style={{ width: `${lastScore}%` }}
                  />
                  <div
                    className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-ink rounded-sm"
                    style={{ left: `${quiz.passMark}%` }}
                  />
                  <div
                    className="absolute -top-[26px] -translate-x-1/2 text-[11px] font-extrabold whitespace-nowrap"
                    style={{ left: `${quiz.passMark}%` }}
                  >
                    Pass {quiz.passMark}%
                  </div>
                </div>
                <div className="text-[13px] text-muted mt-3 leading-relaxed">
                  {latestAttempt.passed
                    ? `You already passed with ${lastScore}%. Retake to try for a higher score.`
                    : `You need ${gapCount} more correct answer${gapCount !== 1 ? 's' : ''} to pass.`}
                </div>
              </div>
            )}

            <div className="mt-[18px] font-extrabold text-[15px]">Before you begin</div>
            <div className="flex flex-col gap-2 mt-2.5">
              {tips.map((tip, i) => (
                <div key={i} className="flex gap-3 items-start text-sm leading-relaxed text-body">
                  <span className="flex-none w-6 h-6 rounded-lg bg-header text-accent grid place-items-center text-xs font-extrabold">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{tip}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2.5 flex-wrap mt-auto pt-6">
              <button
                onClick={onStart}
                disabled={isStarting}
                className="flex-[1_1_200px] inline-flex items-center justify-center gap-2 border-none bg-accent hover:bg-accent-hover text-white font-bold text-base py-[15px] px-[22px] rounded-xl transition-colors shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isStarting && <Loader2 className="h-4 w-4 animate-spin" />}
                {hasAttempt ? 'Retake quiz' : 'Start quiz'}
              </button>
              <Link
                href={`/learner/courses/${courseId}/learn`}
                className="flex-none border-[1.5px] border-ink bg-white text-ink font-bold text-[15px] py-3.5 px-5 rounded-xl hover:bg-off transition-colors"
              >
                Review the lesson first
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Drag & drop question ─────────────────────────────────────────────────────
// Uses native HTML5 drag-and-drop for mouse users, plus a tap-to-select /
// tap-to-place fallback that also covers touch AND keyboard — cards and
// zones are plain buttons, so Tab focuses them and Enter/Space triggers the
// same select/place handlers as a tap. Keyed by question id from the caller
// so drag/selection state can't leak across questions.

interface DragDropQuestionProps {
  config: DragDropLearnerConfig;
  placement: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}

function DragDropQuestion({ config, placement, onChange }: DragDropQuestionProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const place = (itemId: string, zoneId: string | null) => {
    const next = { ...placement };
    if (zoneId) next[itemId] = zoneId;
    else delete next[itemId];
    onChange(next);
    setSelectedId(null);
    setDragId(null);
  };

  const tray = config.items.filter((it) => !placement[it.id]);
  const placedCount = Object.keys(placement).length;
  const active = dragId !== null || selectedId !== null;

  const getDraggedId = (e: React.DragEvent) => {
    try {
      return e.dataTransfer.getData('text/plain') || dragId;
    } catch {
      return dragId;
    }
  };

  const renderCard = (item: { id: string; text: string }) => (
    <button
      key={item.id}
      type="button"
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        try { e.dataTransfer.setData('text/plain', item.id); e.dataTransfer.effectAllowed = 'move'; } catch { /* ignore */ }
        setDragId(item.id);
        setSelectedId(null);
      }}
      onDragEnd={() => setDragId(null)}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedId((prev) => (prev === item.id ? null : item.id));
      }}
      className={`flex items-center gap-2 bg-white border-[1.5px] rounded-xl px-3.5 py-2.5 text-sm font-semibold text-left cursor-grab select-none transition-opacity ${
        selectedId === item.id ? 'border-accent shadow-[0_0_0_4px_#DCEAFB]' : 'border-border-strong shadow-[0_1px_2px_rgba(20,35,70,.06)]'
      } ${dragId === item.id ? 'opacity-40' : 'opacity-100'}`}
    >
      <span className="text-border-strong text-xs tracking-[-2px]">⋮⋮</span>
      {item.text}
    </button>
  );

  return (
    <div className="mt-6">
      <div className="flex justify-between items-center gap-2.5 flex-wrap">
        <span className="text-sm text-body font-semibold">
          {selectedId ? 'Now tap a group to place the selected card.' : 'Drag each card into the right group — or tap a card, then tap a group.'}
        </span>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-header text-subtle whitespace-nowrap">
          {placedCount} of {config.items.length} placed
        </span>
      </div>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const id = getDraggedId(e); if (id) place(id, null); }}
        onClick={() => { if (selectedId && placement[selectedId]) place(selectedId, null); }}
        className={`mt-3 min-h-[66px] border-2 border-dashed rounded-2xl p-3 flex flex-wrap gap-2 items-center bg-off transition-colors ${
          active ? 'border-accent' : 'border-[#BFCDE0]'
        }`}
      >
        {tray.map(renderCard)}
        {tray.length === 0 && (
          <span className="text-[13px] text-faint px-1.5">All cards placed. Drag one back here, or tap it and tap here, to undo.</span>
        )}
      </div>

      <div className="grid gap-3 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        {config.zones.map((zone, zi) => {
          const tint = DND_ZONE_TINTS[zi % DND_ZONE_TINTS.length];
          const placedItems = config.items.filter((it) => placement[it.id] === zone.id);
          return (
            <div
              key={zone.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const id = getDraggedId(e); if (id) place(id, zone.id); }}
              onClick={() => { if (selectedId) place(selectedId, zone.id); }}
              className={`rounded-[20px] p-3.5 min-h-[190px] flex flex-col gap-2 border-2 transition-colors ${tint.bg} ${
                active ? `border-dashed ${tint.border}` : 'border-solid border-transparent'
              } ${selectedId ? 'cursor-pointer' : ''}`}
            >
              <div className="flex items-center justify-between gap-2 px-0.5 pb-1">
                <span className={`font-extrabold text-[15px] ${tint.text}`}>{zone.label}</span>
                <span className={`min-w-6 h-6 rounded-full bg-white grid place-items-center text-xs font-extrabold px-1.5 ${tint.text}`}>
                  {placedItems.length}
                </span>
              </div>
              {placedItems.map(renderCard)}
              {selectedId && (
                <div className={`mt-auto border-2 border-dashed rounded-xl p-2.5 text-center text-[13px] font-bold bg-white/60 ${tint.text}`}>
                  Tap to place here
                </div>
              )}
              {placedItems.length === 0 && !selectedId && (
                <div className={`m-auto text-center text-[13px] opacity-75 ${tint.text}`}>Drop cards here</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex gap-2 items-center text-[13px] text-subtle mt-2.5">
        <span className="w-[18px] h-[18px] rounded-full bg-tint text-accent grid place-items-center text-[11px] font-extrabold">i</span>
        Items are shuffled for each learner. On phones, tap a card and then tap a group.
      </div>
    </div>
  );
}

// ─── In-progress screen ───────────────────────────────────────────────────────

interface InProgressProps {
  quiz: Quiz;
  eyebrow: string;
  courseId: string;
  attemptId: string;
  startedAt: string;
  onComplete: (result: AttemptResult) => void;
}

function QuizInProgress({ quiz, eyebrow, courseId, attemptId, startedAt, onComplete }: InProgressProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerMap>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const answersRef = useRef<AnswerMap>({});
  const hasAutoSubmittedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const submitQuiz = useCallback(async (answersToSubmit: AnswerMap) => {
    setIsSubmitting(true);
    try {
      const answersArray = Object.entries(answersToSubmit).map(([questionId, ans]) => ({
        questionId,
        ...ans,
      }));
      const res = await apiPost<{ attempt: AttemptResult }>(
        `/api/quizzes/attempts/${attemptId}/submit`,
        { answers: answersArray }
      );
      onComplete(res.data.attempt);
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to submit quiz',
        { duration: 6000 }
      );
      setIsSubmitting(false);
    }
  }, [attemptId, onComplete]);

  useEffect(() => {
    if (!quiz.timeLimitMinutes) return;

    const calcRemaining = () => {
      const elapsed = (Date.now() - new Date(startedAt).getTime()) / 1000;
      return Math.max(0, quiz.timeLimitMinutes! * 60 - elapsed);
    };

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRemainingSeconds(calcRemaining());

    const interval = setInterval(() => {
      const rem = calcRemaining();
      setRemainingSeconds(rem);
      if (rem <= 0 && !hasAutoSubmittedRef.current) {
        hasAutoSubmittedRef.current = true;
        clearInterval(interval);
        toast.info('Time is up! Submitting your answers...');
        void submitQuiz(answersRef.current);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [quiz.timeLimitMinutes, startedAt, submitQuiz]);

  const questions = quiz.questions;
  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentIndex === questions.length - 1;
  const isUrgent = remainingSeconds !== null && remainingSeconds < 60;

  const setAnswer = (
    questionId: string,
    answer: {
      selectedOptionId?: string;
      textAnswer?: string;
      boolAnswer?: boolean;
      blankAnswers?: (string | null)[];
      dragAnswers?: Record<string, string>;
    },
  ) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const setBlankAnswer = (questionId: string, blankIndex: number, value: string) => {
    setAnswers((prev) => {
      const current = [...(prev[questionId]?.blankAnswers ?? [])];
      current[blankIndex] = value;
      return { ...prev, [questionId]: { ...prev[questionId], blankAnswers: current } };
    });
  };

  const setDragAnswers = (questionId: string, next: Record<string, string>) => {
    setAnswers((prev) => ({ ...prev, [questionId]: { ...prev[questionId], dragAnswers: next } }));
  };

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-7">

        {/* Header card */}
        <div className="bg-white border border-border rounded-[22px] px-6 py-5 flex items-center gap-5 flex-wrap">
          <div className="flex-[1_1_260px]">
            <div className="text-xs font-bold tracking-[.1em] text-accent">{eyebrow}</div>
            <h1 className="mt-1 text-[26px] tracking-[-0.025em] font-extrabold">{quiz.title}</h1>
          </div>
          <div className="flex-[1_1_220px]">
            <div className="flex justify-between text-[13px] font-semibold text-body">
              <span>Question {currentIndex + 1} of {questions.length}</span>
              <span>{answeredCount} answered</span>
            </div>
            <div className="h-[7px] rounded-full bg-track mt-2 overflow-hidden">
              <div
                className="h-full bg-accent rounded-full transition-all duration-300"
                style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
              />
            </div>
          </div>
          {quiz.timeLimitMinutes && remainingSeconds !== null && (
            <span
              className={`rounded-xl px-3.5 py-2.5 font-extrabold text-[15px] whitespace-nowrap ${
                isUrgent ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-[#8A5A00]'
              }`}
            >
              <Clock className="inline h-4 w-4 -mt-0.5 mr-1" />
              {formatTime(remainingSeconds)} left
            </span>
          )}
        </div>

        <div className="flex gap-5 mt-5 flex-wrap items-start">

          {/* Question card */}
          <div className="flex-[1_1_560px] min-w-0 bg-white border border-border rounded-[24px] p-[30px]">
            <div className="text-[13px] font-bold text-subtle">
              Question {currentIndex + 1} · {TYPE_LABEL[currentQuestion.type]}
            </div>
            <h2 className="mt-2.5 text-2xl leading-[1.35] tracking-[-0.02em] font-extrabold">
              {currentQuestion.text}
            </h2>

            {currentQuestion.type === 'MCQ' && (
              <div className="flex flex-col gap-2.5 mt-6">
                {currentQuestion.options.map((option, i) => {
                  const isSelected = answers[currentQuestion.id]?.selectedOptionId === option.id;
                  return (
                    <button
                      key={option.id}
                      onClick={() => setAnswer(currentQuestion.id, { selectedOptionId: option.id })}
                      className={`flex items-center gap-3.5 text-left border-[1.5px] rounded-2xl px-4 py-3.5 text-base transition-colors ${
                        isSelected ? 'border-accent bg-tint' : 'border-border-strong bg-white hover:bg-off'
                      }`}
                    >
                      <span
                        className={`flex-none size-8 rounded-[10px] grid place-items-center font-extrabold text-sm ${
                          isSelected ? 'bg-accent text-white' : 'bg-header text-body'
                        }`}
                      >
                        {OPTION_LETTERS[i] ?? i + 1}
                      </span>
                      {option.text}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'TRUE_FALSE' && (
              <div className="grid grid-cols-2 gap-3 mt-6">
                {[true, false].map((v) => {
                  const isSelected = answers[currentQuestion.id]?.boolAnswer === v;
                  return (
                    <button
                      key={String(v)}
                      onClick={() => setAnswer(currentQuestion.id, { boolAnswer: v })}
                      className={`flex items-center justify-center gap-3.5 border-[1.5px] rounded-full px-5 py-4 text-lg font-bold transition-colors ${
                        isSelected ? 'border-accent bg-tint' : 'border-border-strong bg-white hover:bg-off'
                      }`}
                    >
                      <span
                        className={`flex-none size-9 rounded-full grid place-items-center font-extrabold text-sm ${
                          isSelected ? 'bg-accent text-white' : 'bg-header text-body'
                        }`}
                      >
                        {v ? <Check className="h-4 w-4" strokeWidth={3} /> : <X className="h-4 w-4" strokeWidth={3} />}
                      </span>
                      {v ? 'True' : 'False'}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'FILL_BLANK' && currentQuestion.config && (() => {
              const fillConfig = currentQuestion.config as FillBlankLearnerConfig;
              return (
              <>
                <div className="mt-6 bg-off border border-border rounded-[20px] px-6 py-[22px] text-[19px] leading-[2.4] font-semibold text-ink text-pretty">
                  {fillConfig.template.split('[blank]').map((segment: string, i: number, segments: string[]) => {
                    const blankAnswers = answers[currentQuestion.id]?.blankAnswers ?? [];
                    const isLastSegment = i === segments.length - 1;
                    const value = blankAnswers[i] ?? '';
                    return (
                      <span key={i}>
                        {segment}
                        {!isLastSegment && (
                          <span className="inline-flex items-center gap-1.5 align-middle mx-1 leading-none">
                            <span
                              className={`w-5 h-5 rounded-md grid place-items-center text-[11px] font-extrabold ${
                                value ? 'bg-accent text-white' : 'bg-tint-strong text-subtle'
                              }`}
                            >
                              {i + 1}
                            </span>
                            <input
                              value={value}
                              onChange={(e) => setBlankAnswer(currentQuestion.id, i, e.target.value)}
                              aria-label={`Blank ${i + 1}`}
                              placeholder="type here"
                              style={{ width: `${Math.max(120, value.length * 11 + 36)}px` }}
                              className={`font-inherit text-[17px] font-bold text-accent bg-white border-none border-b-[2.5px] rounded-t-[8px] rounded-b-[2px] px-2.5 py-[7px] outline-none focus:shadow-[0_0_0_4px_#DCEAFB] ${
                                value ? 'border-accent' : 'border-[#BFCDE0]'
                              }`}
                            />
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
                <div className="flex gap-2 items-center text-[13px] text-subtle mt-2.5">
                  <span className="w-[18px] h-[18px] rounded-full bg-tint text-accent grid place-items-center text-[11px] font-extrabold">i</span>
                  {fillConfig.caseSensitive
                    ? 'Answers are case-sensitive — check capital letters.'
                    : "Capital letters don't matter, but spelling does."}
                </div>
              </>
              );
            })()}

            {currentQuestion.type === 'DRAG_DROP' && currentQuestion.config && (
              <DragDropQuestion
                key={currentQuestion.id}
                config={currentQuestion.config as DragDropLearnerConfig}
                placement={answers[currentQuestion.id]?.dragAnswers ?? {}}
                onChange={(next) => setDragAnswers(currentQuestion.id, next)}
              />
            )}

            {currentQuestion.type === 'SHORT_ANSWER' && (
              <>
                <textarea
                  value={answers[currentQuestion.id]?.textAnswer || ''}
                  onChange={(e) => setAnswer(currentQuestion.id, { textAnswer: e.target.value })}
                  placeholder="Type your answer here..."
                  rows={5}
                  className="mt-6 w-full text-base p-4 border-[1.5px] border-border-strong rounded-2xl outline-none focus:border-slate-400 resize-y"
                />
                <div className="text-[13px] text-subtle mt-2">Keep it to one or two sentences.</div>
              </>
            )}

            <div className="flex justify-between gap-2.5 mt-7 pt-5 border-t border-[#EEF2F8]">
              <button
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0}
                className="border-[1.5px] border-border-strong bg-white text-[15px] font-bold px-[18px] py-3 rounded-xl hover:bg-off transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ‹ Previous
              </button>
              {!isLastQuestion ? (
                <button
                  onClick={() => setCurrentIndex((i) => i + 1)}
                  className="bg-ink text-white text-[15px] font-bold px-[22px] py-3 rounded-xl hover:bg-ink-soft transition-colors"
                >
                  Next question ›
                </button>
              ) : (
                <button
                  onClick={() => setShowConfirm(true)}
                  className="bg-accent text-white text-[15px] font-bold px-[22px] py-3 rounded-xl hover:bg-accent-hover transition-colors"
                >
                  Submit quiz
                </button>
              )}
            </div>
          </div>

          {/* Question navigator */}
          <aside className="flex-[0_1_260px] min-w-[240px] bg-white border border-border rounded-[24px] p-[22px]">
            <div className="font-extrabold text-base">Questions</div>
            <div className="grid gap-2 mt-3.5" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
              {questions.map((q, i) => {
                const isCurrent = i === currentIndex;
                const isAnswered = !!answers[q.id];
                return (
                  <button
                    key={q.id}
                    onClick={() => setCurrentIndex(i)}
                    className={`aspect-square rounded-[11px] border-[1.5px] font-extrabold text-sm transition-colors ${
                      isCurrent
                        ? 'bg-ink border-ink text-white'
                        : isAnswered
                        ? 'bg-tint-strong border-tint-strong text-ink'
                        : 'bg-white border-border-strong text-body'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-2 mt-4 text-[13px] text-subtle">
              <div className="flex gap-2 items-center"><span className="size-3 rounded-[4px] bg-ink" />Current</div>
              <div className="flex gap-2 items-center"><span className="size-3 rounded-[4px] bg-tint-strong" />Answered</div>
              <div className="flex gap-2 items-center"><span className="size-3 rounded-[4px] border-[1.5px] border-border-strong" />Not answered</div>
            </div>
            <div className="mt-[18px] bg-header rounded-[14px] px-3.5 py-3 text-[13px] text-body leading-relaxed">
              Pass mark is <b>{quiz.passMark}%</b>. You can retake this quiz if needed.
            </div>
            <button
              onClick={() => setShowConfirm(true)}
              className="w-full mt-3.5 border-[1.5px] border-ink bg-white text-sm font-bold py-2.5 rounded-[11px] hover:bg-off transition-colors"
            >
              Submit quiz
            </button>
          </aside>
        </div>
      </div>

      <ConfirmModal
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Submit quiz"
        description={`You have answered ${answeredCount} of ${questions.length} ${questions.length === 1 ? 'question' : 'questions'}. Once submitted you cannot change your answers.`}
        confirmLabel="Submit"
        onConfirm={() => { setShowConfirm(false); void submitQuiz(answers); }}
        isLoading={isSubmitting}
      />
    </div>
  );
}

// ─── Result screen ────────────────────────────────────────────────────────────

interface ResultScreenProps {
  result: AttemptResult;
  passMark: number;
  quizTitle: string;
  courseId: string;
  lessonId: string;
  onRetake: () => void;
}

function ResultScreen({ result, passMark, quizTitle, courseId, lessonId, onRetake }: ResultScreenProps) {
  const router = useRouter();
  const [isContinuing, setIsContinuing] = useState(false);
  const { passed, score } = result;
  const correctCount = result.correctCount ?? 0;
  const totalQuestions = result.totalQuestions ?? 0;

  const timeTakenSeconds = result.submittedAt
    ? Math.max(0, Math.round((new Date(result.submittedAt).getTime() - new Date(result.startedAt).getTime()) / 1000))
    : 0;

  const heroBg = passed ? 'bg-mint' : 'bg-danger-bg';
  const ringColor = passed ? '#3FB984' : '#C23B3B';
  const fgClass = passed ? 'text-success-text' : 'text-danger';
  const deg = Math.round((score / 100) * 360);

  const handleContinue = async () => {
    setIsContinuing(true);
    try {
      await apiPatch(`/api/progress/lesson/${lessonId}/complete`);
    } catch {
      // The lesson may already be complete, or completion failed for a
      // reason unrelated to the quiz pass — either way, still let the
      // learner continue rather than get stuck on the results screen.
    } finally {
      router.push(`/learner/courses/${courseId}/learn`);
    }
  };

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-7">
        <div className={`${heroBg} rounded-[28px] p-8 flex gap-8 items-center flex-wrap`}>
          <div
            className="flex-none size-[180px] rounded-full grid place-items-center"
            style={{ background: `conic-gradient(${ringColor} ${deg}deg, #FFFFFF 0)` }}
          >
            <div className={`size-[140px] rounded-full grid place-items-center text-center ${heroBg}`}>
              <div>
                <div className="text-[42px] font-extrabold tracking-[-0.03em] leading-none">{Math.round(score)}%</div>
                <div className="text-[13px] font-semibold text-body mt-1">your score</div>
              </div>
            </div>
          </div>
          <div className="flex-[1_1_360px]">
            <span className={`bg-white rounded-full px-3 py-1.5 text-[13px] font-extrabold ${fgClass}`}>
              {passed ? 'PASSED' : 'NOT PASSED'}
            </span>
            <h1 className="mt-3.5 text-[clamp(30px,3.6vw,42px)] tracking-[-0.035em] font-extrabold">
              {passed ? 'Nice work — you passed!' : "You didn't pass this time"}
            </h1>
            <p className="mt-2 text-base text-body leading-relaxed">
              {passed
                ? "You've unlocked the next lesson."
                : `Review the material and try again — you need ${passMark}% to pass.`}
            </p>
            <div className="flex gap-2 flex-wrap mt-4">
              <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">
                {correctCount} of {totalQuestions} correct
              </span>
              <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">
                Time taken {formatTime(timeTakenSeconds)}
              </span>
              {result.attemptNumber != null && (
                <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">
                  Attempt {result.attemptNumber}
                </span>
              )}
            </div>
            <div className="flex gap-2.5 flex-wrap mt-[22px]">
              {passed && (
                <button
                  onClick={handleContinue}
                  disabled={isContinuing}
                  className="bg-accent text-white text-[15px] font-bold px-[22px] py-3 rounded-xl hover:bg-accent-hover transition-colors disabled:opacity-60"
                >
                  {isContinuing ? 'Loading…' : 'Continue to next lesson'}
                </button>
              )}
              <button
                onClick={onRetake}
                className="border-[1.5px] border-ink bg-white text-[15px] font-bold px-5 py-3 rounded-xl hover:bg-off transition-colors"
              >
                Retake quiz
              </button>
              <Link
                href={`/learner/courses/${courseId}/learn`}
                className="text-[15px] font-bold px-2.5 py-3 hover:underline"
              >
                Back to lesson
              </Link>
            </div>
          </div>
        </div>

        {result.review && result.review.length > 0 && (
          <>
            <h2 className="mt-9 text-2xl tracking-[-0.02em] font-extrabold">Review your answers</h2>
            <div className="flex flex-col gap-3 mt-4">
              {result.review.map((r, i) => {
                const status = r.isCorrect ? 'correct' : r.isPartial ? 'partial' : 'incorrect';
                const badgeClass = status === 'correct'
                  ? 'bg-success-bg text-success-text'
                  : status === 'partial'
                    ? 'bg-warning-bg text-[#8A5A00]'
                    : 'bg-danger-bg text-danger';
                const labelClass = status === 'correct'
                  ? 'text-success-text'
                  : status === 'partial'
                    ? 'text-[#8A5A00]'
                    : 'text-danger';
                const label = status === 'correct' ? 'Correct' : status === 'partial' ? 'Partly correct' : 'Incorrect';
                return (
                  <div key={r.questionId} className="bg-white border border-border rounded-[20px] px-[22px] py-5 flex gap-4 items-start">
                    <span className={`flex-none size-[34px] rounded-full grid place-items-center font-extrabold text-sm ${badgeClass}`}>
                      {status === 'correct' && <Check className="h-4 w-4" strokeWidth={3} />}
                      {status === 'incorrect' && <X className="h-4 w-4" strokeWidth={3} />}
                      {status === 'partial' && <span className="text-base leading-none">~</span>}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className={`text-[13px] font-bold ${labelClass}`}>
                        Question {i + 1} · {TYPE_LABEL[r.type]} · {label}
                      </div>
                      <div className="font-bold text-base mt-1 leading-[1.4]">{r.text}</div>
                      <div className="text-sm text-body mt-2">Your answer: <b>{r.yourAnswer}</b></div>
                      {!r.isCorrect && r.correctAnswer && (
                        <div className="text-sm text-success-text mt-1">Correct answer: <b>{r.correctAnswer}</b></div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main page content ────────────────────────────────────────────────────────

function QuizPageContent() {
  const params = useParams<{ courseId: string; lessonId: string }>();
  const router = useRouter();
  const courseId = params.courseId;
  const lessonId = params.lessonId;

  const [pageState, setPageState] = useState<PageState>('loading');
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [eyebrow, setEyebrow] = useState('QUIZ');
  const [startContext, setStartContext] = useState<StartContext | null>(null);
  const [latestAttempt, setLatestAttempt] = useState<AttemptResult | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [activeStartedAt, setActiveStartedAt] = useState<string | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const loadQuiz = useCallback(async () => {
    try {
      const quizRes = await apiGet<{ quiz: Quiz }>(`/api/quizzes/lesson/${lessonId}/learner`);
      const fetchedQuiz = quizRes.data.quiz;
      setQuiz(fetchedQuiz);

      try {
        const attemptRes = await apiGet<{ attempt: AttemptResult | null }>(`/api/quizzes/${fetchedQuiz.id}/attempts/latest`);
        setLatestAttempt(attemptRes.data.attempt);
      } catch {
        // No previous attempt - fine
      }

      // Best-effort "MODULE 0N · LESSON N" eyebrow and start-screen visual
      // context — reuses the player's own (module-then-order sorted)
      // endpoint rather than adding a new one just for these labels; falls
      // back to a plain "QUIZ" eyebrow and no image/next-lesson copy.
      try {
        const learningRes = await apiGet<LearningData>(`/api/progress/course/${courseId}`);
        const { course, lessons, modules } = learningRes.data;
        const lessonIndex = lessons.findIndex((l) => l.id === lessonId);
        const lessonNumber = lessonIndex + 1;
        const moduleIndex = modules.findIndex((m) => m.lessons.some((l) => l.id === lessonId));
        if (lessonNumber > 0) {
          setEyebrow(
            moduleIndex >= 0
              ? `QUIZ · MODULE ${String(moduleIndex + 1).padStart(2, '0')} · LESSON ${lessonNumber}`
              : `QUIZ · LESSON ${lessonNumber}`
          );
          setStartContext({
            courseTitle: course.title,
            courseThumbnail: course.thumbnail,
            moduleNumber: moduleIndex >= 0 ? moduleIndex + 1 : null,
            lessonNumber,
            lessonTitle: lessons[lessonIndex].title,
            nextLessonTitle: lessons[lessonIndex + 1]?.title ?? null,
          });
        }
      } catch {
        // Cosmetic only - fine to skip
      }

      setPageState('start');
    } catch {
      toast.error('Failed to load quiz', { duration: 6000 });
      router.push(`/learner/courses/${courseId}/learn`);
    }
  }, [lessonId, courseId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadQuiz();
  }, [loadQuiz]);

  const handleStart = async () => {
    if (!quiz) return;
    setIsStarting(true);
    try {
      const res = await apiPost<{ attempt: { id: string; startedAt: string } }>(`/api/quizzes/${quiz.id}/start`, { courseId });
      setActiveAttemptId(res.data.attempt.id);
      setActiveStartedAt(String(res.data.attempt.startedAt));
      setPageState('in-progress');
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to start quiz',
        { duration: 6000 }
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleComplete = (attempt: AttemptResult) => {
    setResult(attempt);
    setLatestAttempt(attempt);
    setPageState('result');
  };

  const handleRetake = () => {
    setResult(null);
    setPageState('start');
  };

  if (pageState === 'loading') {
    return (
      <div className="min-h-screen bg-off flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-accent" />
      </div>
    );
  }

  if (pageState === 'result' && result && quiz) {
    return (
      <ResultScreen
        result={result}
        passMark={quiz.passMark}
        quizTitle={quiz.title}
        courseId={courseId}
        lessonId={lessonId}
        onRetake={handleRetake}
      />
    );
  }

  if (pageState === 'in-progress' && quiz && activeAttemptId && activeStartedAt) {
    return (
      <QuizInProgress
        quiz={quiz}
        eyebrow={eyebrow}
        courseId={courseId}
        attemptId={activeAttemptId}
        startedAt={activeStartedAt}
        onComplete={handleComplete}
      />
    );
  }

  if (quiz) {
    return (
      <StartScreen
        quiz={quiz}
        eyebrow={eyebrow}
        startContext={startContext}
        latestAttempt={latestAttempt}
        isStarting={isStarting}
        courseId={courseId}
        onStart={handleStart}
      />
    );
  }

  return null;
}

// ─── Page export ──────────────────────────────────────────────────────────────

export default function QuizPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <QuizPageContent />
    </RequireAuth>
  );
}
