'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle, XCircle, Clock, ChevronLeft, ChevronRight,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import { apiGet, apiPost } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Option {
  id: string;
  text: string;
  order: number;
}

interface Question {
  id: string;
  text: string;
  type: 'MCQ' | 'SHORT_ANSWER';
  order: number;
  options: Option[];
}

interface Quiz {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  questions: Question[];
}

interface AttemptResult {
  id: string;
  score: number;
  passed: boolean;
  submittedAt: string | null;
  startedAt: string;
}

type AnswerMap = Record<string, { selectedOptionId?: string; textAnswer?: string }>;
type PageState = 'loading' | 'start' | 'in-progress' | 'result';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── Start screen ─────────────────────────────────────────────────────────────

interface StartScreenProps {
  quiz: Quiz;
  latestAttempt: AttemptResult | null;
  isStarting: boolean;
  onStart: () => void;
}

function StartScreen({ quiz, latestAttempt, isStarting, onStart }: StartScreenProps) {
  const hasAttempt = latestAttempt && latestAttempt.submittedAt;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8">
        <h1 className="text-2xl font-bold text-[#0D0F1F] mb-2">{quiz.title}</h1>
        <p className="text-sm text-[#94A3B8] mb-6">
          You need {quiz.passMark}% to pass
        </p>

        {/* Quiz info */}
        <div className="space-y-3 mb-6">
          <div className="flex items-center gap-2 text-sm text-[#475569]">
            <span className="font-medium">{quiz.questions.length}</span>
            <span>{quiz.questions.length === 1 ? 'question' : 'questions'}</span>
          </div>
          {quiz.timeLimitMinutes && (
            <div className="flex items-center gap-2 text-sm text-[#475569]">
              <Clock className="h-4 w-4 text-amber-500 shrink-0" />
              <span>{quiz.timeLimitMinutes} minutes</span>
            </div>
          )}
        </div>

        {/* Last attempt result */}
        {hasAttempt && (
          <div className={`rounded-xl px-4 py-3 mb-6 text-sm font-medium ${
            latestAttempt.passed
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
              : 'bg-red-50 text-red-600 border border-red-100'
          }`}>
            Last attempt: {Math.round(latestAttempt.score)}% - {latestAttempt.passed ? 'Passed' : 'Failed'}
          </div>
        )}

        <button
          onClick={onStart}
          disabled={isStarting}
          className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#2563EB] text-white font-semibold text-sm hover:bg-[#1D4ED8] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isStarting && <Loader2 className="h-4 w-4 animate-spin" />}
          {hasAttempt ? 'Retake quiz' : 'Start quiz'}
        </button>
      </div>
    </div>
  );
}

// ─── In-progress screen ───────────────────────────────────────────────────────

interface InProgressProps {
  quiz: Quiz;
  attemptId: string;
  startedAt: string;
  onComplete: (result: AttemptResult) => void;
}

function QuizInProgress({ quiz, attemptId, startedAt, onComplete }: InProgressProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerMap>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Refs to avoid stale closures in timer
  const answersRef = useRef<AnswerMap>({});
  const hasAutoSubmittedRef = useRef(false);

  // Keep ref in sync with state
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
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Failed to submit quiz'
      );
      setIsSubmitting(false);
    }
  }, [attemptId, onComplete]);

  // Timer
  useEffect(() => {
    if (!quiz.timeLimitMinutes) return;

    // Initialise from server timestamp immediately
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

  const currentQuestion = quiz.questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentIndex === quiz.questions.length - 1;

  const setAnswer = (questionId: string, answer: { selectedOptionId?: string; textAnswer?: string }) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmitClick = () => {
    if (isLastQuestion) {
      setShowConfirm(true);
    } else {
      setCurrentIndex((i) => i + 1);
    }
  };

  const handleConfirmSubmit = () => {
    setShowConfirm(false);
    void submitQuiz(answers);
  };

  const timerColor =
    remainingSeconds !== null && remainingSeconds < 60
      ? 'text-amber-500'
      : 'text-[#0D0F1F]';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top bar */}
      <div className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center gap-4 sticky top-0 z-10">
        {/* Progress indicator */}
        <div className="flex-1">
          <p className="text-xs font-medium text-[#94A3B8] mb-1">
            Question {currentIndex + 1} of {quiz.questions.length}
          </p>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] rounded-full transition-all"
              style={{ width: `${((currentIndex + 1) / quiz.questions.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Timer */}
        {quiz.timeLimitMinutes && remainingSeconds !== null && (
          <div className={`flex items-center gap-1.5 shrink-0 ${timerColor}`}>
            <Clock className="h-4 w-4" />
            <span className="text-sm font-bold tabular-nums font-mono">
              {formatTime(remainingSeconds)}
            </span>
          </div>
        )}
      </div>

      {/* Question card */}
      <div className="flex-1 flex items-start justify-center px-4 py-8">
        <div className="w-full max-w-xl bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 sm:p-8">
          <p className="text-lg font-semibold text-[#0D0F1F] mb-6 leading-snug">
            {currentQuestion.text}
          </p>

          {/* MCQ options */}
          {currentQuestion.type === 'MCQ' && (
            <div className="space-y-3">
              {currentQuestion.options.map((option) => {
                const isSelected =
                  answers[currentQuestion.id]?.selectedOptionId === option.id;
                return (
                  <label
                    key={option.id}
                    className={[
                      'flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 cursor-pointer transition-all',
                      isSelected
                        ? 'border-[#2563EB] bg-blue-50'
                        : 'border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <input
                      type="radio"
                      name={`question-${currentQuestion.id}`}
                      value={option.id}
                      checked={isSelected}
                      onChange={() =>
                        setAnswer(currentQuestion.id, { selectedOptionId: option.id })
                      }
                      className="sr-only"
                    />
                    <span
                      className={[
                        'h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center',
                        isSelected ? 'border-[#2563EB]' : 'border-slate-300',
                      ].join(' ')}
                    >
                      {isSelected && (
                        <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                      )}
                    </span>
                    <span className="text-sm text-[#334155]">{option.text}</span>
                  </label>
                );
              })}
            </div>
          )}

          {/* Short answer */}
          {currentQuestion.type === 'SHORT_ANSWER' && (
            <Input
              placeholder="Type your answer..."
              value={answers[currentQuestion.id]?.textAnswer ?? ''}
              onChange={(e) =>
                setAnswer(currentQuestion.id, { textAnswer: e.target.value })
              }
              className="mt-1"
            />
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between mt-8 pt-4 border-t border-[#E2E8F0]">
            <button
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              disabled={currentIndex === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>

            <button
              onClick={handleSubmitClick}
              disabled={isSubmitting}
              className={[
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50',
                isLastQuestion
                  ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  : 'border border-[#E2E8F0] text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isLastQuestion ? 'Submit quiz' : 'Next'}
              {!isLastQuestion && <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Confirm submit dialog */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Submit quiz</DialogTitle>
            <DialogDescription>
              You have answered {answeredCount} of {quiz.questions.length}{' '}
              {quiz.questions.length === 1 ? 'question' : 'questions'}. Once
              submitted, you cannot change your answers.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={() => setShowConfirm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 border border-[#E2E8F0] rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmSubmit}
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Result screen ────────────────────────────────────────────────────────────

interface ResultScreenProps {
  score: number;
  passed: boolean;
  passMark: number;
  courseId: string;
  onRetake: () => void;
}

function ResultScreen({ score, passed, passMark, courseId, onRetake }: ResultScreenProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 text-center">
        {passed ? (
          <CheckCircle className="h-14 w-14 text-emerald-500 mx-auto mb-4" />
        ) : (
          <XCircle className="h-14 w-14 text-red-500 mx-auto mb-4" />
        )}

        <h2 className="text-xl font-bold text-[#0D0F1F] mb-1">
          {passed ? 'You passed!' : 'You did not pass'}
        </h2>
        <p className="text-sm text-[#94A3B8] mb-6">Pass mark: {passMark}%</p>

        <div className={`text-5xl font-extrabold mb-8 ${passed ? 'text-emerald-600' : 'text-red-500'}`}>
          {Math.round(score)}%
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <a
            href={`/learner/courses/${courseId}/learn`}
            className="flex-1 flex items-center justify-center px-5 py-3 rounded-xl border-2 border-[#E2E8F0] text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Back to lesson
          </a>
          <button
            onClick={onRetake}
            className="flex-1 px-5 py-3 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors"
          >
            Retake quiz
          </button>
        </div>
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
  const [latestAttempt, setLatestAttempt] = useState<AttemptResult | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [activeStartedAt, setActiveStartedAt] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; passed: boolean } | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const loadQuiz = useCallback(async () => {
    try {
      const quizRes = await apiGet<{ quiz: Quiz }>(
        `/api/quizzes/lesson/${lessonId}/learner`
      );
      const fetchedQuiz = quizRes.data.quiz;
      setQuiz(fetchedQuiz);

      try {
        const attemptRes = await apiGet<{ attempt: AttemptResult | null }>(
          `/api/quizzes/${fetchedQuiz.id}/attempts/latest`
        );
        setLatestAttempt(attemptRes.data.attempt);
      } catch {
        // No previous attempt - fine
      }

      setPageState('start');
    } catch {
      toast.error('Failed to load quiz');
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
      const res = await apiPost<{ attempt: { id: string; startedAt: string } }>(
        `/api/quizzes/${quiz.id}/start`,
        { courseId }
      );
      setActiveAttemptId(res.data.attempt.id);
      setActiveStartedAt(String(res.data.attempt.startedAt));
      setPageState('in-progress');
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Failed to start quiz'
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleComplete = (attempt: AttemptResult) => {
    setResult({ score: attempt.score, passed: attempt.passed });
    setLatestAttempt(attempt);
    setPageState('result');
  };

  const handleRetake = () => {
    setResult(null);
    setPageState('start');
  };

  if (pageState === 'loading') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (pageState === 'result' && result && quiz) {
    return (
      <ResultScreen
        score={result.score}
        passed={result.passed}
        passMark={quiz.passMark}
        courseId={courseId}
        onRetake={handleRetake}
      />
    );
  }

  if (pageState === 'in-progress' && quiz && activeAttemptId && activeStartedAt) {
    return (
      <QuizInProgress
        quiz={quiz}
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
        latestAttempt={latestAttempt}
        isStarting={isStarting}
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
