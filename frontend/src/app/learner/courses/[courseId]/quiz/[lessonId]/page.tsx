'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle, XCircle, Clock, ChevronLeft, ChevronRight,
  Loader2, FileQuestion, HelpCircle, Target,
} from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import LearnerNav from '@/components/learner/LearnerNav';
import { apiGet, apiPost } from '@/lib/api';
import ConfirmModal from '@/components/common/ConfirmModal';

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
  courseId: string;
  onStart: () => void;
}

function StartScreen({ quiz, latestAttempt, isStarting, courseId, onStart }: StartScreenProps) {
  const hasAttempt = latestAttempt && latestAttempt.submittedAt;

  return (
    <div className="min-h-screen bg-slate-50">
      <LearnerNav
        backLabel="Back to lesson"
        backHref={`/learner/courses/${courseId}/learn`}
      />

      {/* Navy header band */}
      <div className="bg-[#0D0F1F]">
        <div className="max-w-3xl mx-auto px-6 py-10 text-center">
          <p className="text-blue-400 text-xs font-semibold tracking-widest mb-2">
            LESSON QUIZ
          </p>
          <h1 className="text-white text-3xl font-bold tracking-tight">
            {quiz.title}
          </h1>
        </div>
      </div>

      {/* Centered card */}
      <div className="max-w-lg mx-auto px-6 pb-12">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 -mt-6">

          {/* Quiz icon */}
          <div className="flex justify-center mb-6">
            <div className="h-16 w-16 rounded-full bg-blue-50 flex items-center justify-center">
              <FileQuestion className="h-8 w-8 text-[#2563EB]" />
            </div>
          </div>

          {/* Info pills */}
          <div className="flex flex-wrap justify-center gap-3 mb-6">
            <div className="flex items-center gap-2 bg-slate-50 border border-[#E2E8F0] rounded-full px-4 py-2 text-sm text-slate-600">
              <HelpCircle className="h-4 w-4 text-slate-400" />
              {quiz.questions.length} {quiz.questions.length === 1 ? 'question' : 'questions'}
            </div>
            <div className="flex items-center gap-2 bg-slate-50 border border-[#E2E8F0] rounded-full px-4 py-2 text-sm text-slate-600">
              <Target className="h-4 w-4 text-slate-400" />
              Pass mark: {quiz.passMark}%
            </div>
            {quiz.timeLimitMinutes && (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-full px-4 py-2 text-sm text-amber-700">
                <Clock className="h-4 w-4 text-amber-500" />
                {quiz.timeLimitMinutes} min limit
              </div>
            )}
          </div>

          {/* Previous attempt result */}
          {hasAttempt && (
            <div className={`rounded-xl p-4 text-center mb-6 ${
              latestAttempt.passed
                ? 'bg-green-50 border border-green-100'
                : 'bg-red-50 border border-red-100'
            }`}>
              <p className={`text-sm font-medium ${
                latestAttempt.passed ? 'text-green-700' : 'text-red-700'
              }`}>
                Last attempt: {Math.round(latestAttempt.score)}%
                {' '}- {latestAttempt.passed ? 'Passed' : 'Failed'}
              </p>
            </div>
          )}

          {/* Start button */}
          <button
            onClick={onStart}
            disabled={isStarting}
            className="w-full flex items-center justify-center gap-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold py-3 rounded-xl transition-colors text-base disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isStarting && <Loader2 className="h-4 w-4 animate-spin" />}
            {hasAttempt ? 'Retake quiz' : 'Start quiz'}
          </button>
        </div>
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
      , { duration: 6000 });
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

  const questions = quiz.questions;
  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentIndex === questions.length - 1;

  const setAnswer = (questionId: string, answer: { selectedOptionId?: string; textAnswer?: string }) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const handleAnswerSelect = (questionId: string, optionId: string) => {
    setAnswer(questionId, { selectedOptionId: optionId });
  };

  const handleShortAnswer = (questionId: string, value: string) => {
    setAnswer(questionId, { textAnswer: value });
  };

  const handlePrevious = () => {
    setCurrentIndex((i) => Math.max(0, i - 1));
  };

  const handleNext = () => {
    setCurrentIndex((i) => i + 1);
  };

  const handleConfirmSubmit = () => {
    setShowConfirm(false);
    void submitQuiz(answers);
  };

  const getTimerColor = () => {
    if (!quiz.timeLimitMinutes || remainingSeconds === null) return 'text-white';
    const totalSeconds = quiz.timeLimitMinutes * 60;
    const percentRemaining = (remainingSeconds / totalSeconds) * 100;
    if (percentRemaining > 60) return 'text-green-400';
    if (percentRemaining > 30) return 'text-amber-400';
    return 'text-red-400';
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">

      {/* Fixed top bar */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-[#0D0F1F] h-14 flex items-center px-6">
        <div className="flex-1">
          <p className="text-white text-sm font-medium truncate max-w-xs">{quiz.title}</p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-slate-400 text-sm">
            Question {currentIndex + 1} of {questions.length}
          </p>
        </div>
        <div className="flex-1 flex justify-end">
          {quiz.timeLimitMinutes && remainingSeconds !== null && (
            <div className={`flex items-center gap-2 text-sm font-mono font-semibold ${getTimerColor()}`}>
              <Clock className={`h-4 w-4 ${getTimerColor()}`} />
              {formatTime(remainingSeconds)}
            </div>
          )}
        </div>
      </div>

      {/* Progress bar - full width, below top bar */}
      <div className="fixed top-14 left-0 right-0 z-40 h-1 bg-slate-700">
        <div
          className="h-full bg-[#2563EB] transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      {/* Main content */}
      <div className="flex-1 pt-20 pb-24 px-6">
        <div className="max-w-2xl mx-auto">

          {/* Question card */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8">

            {/* Question label */}
            <p className="text-xs font-semibold text-[#2563EB] uppercase tracking-widest mb-4">
              Question {currentIndex + 1} of {questions.length}
            </p>

            {/* Question text */}
            <p className="text-xl font-semibold text-[#0D0F1F] leading-relaxed mb-8">
              {currentQuestion.text}
            </p>

            {/* MCQ options */}
            {currentQuestion.type === 'MCQ' && (
              <div className="space-y-3">
                {currentQuestion.options.map((option) => (
                  <button
                    key={option.id}
                    onClick={() => handleAnswerSelect(currentQuestion.id, option.id)}
                    className={`w-full text-left px-5 py-4 rounded-xl border-2 transition-all text-base ${
                      answers[currentQuestion.id]?.selectedOptionId === option.id
                        ? 'border-[#2563EB] bg-blue-50 text-[#0D0F1F]'
                        : 'border-[#E2E8F0] bg-white text-[#0D0F1F] hover:border-[#2563EB] hover:bg-blue-50/50'
                    }`}
                  >
                    {option.text}
                  </button>
                ))}
              </div>
            )}

            {/* Short answer */}
            {currentQuestion.type === 'SHORT_ANSWER' && (
              <textarea
                value={answers[currentQuestion.id]?.textAnswer || ''}
                onChange={(e) => handleShortAnswer(currentQuestion.id, e.target.value)}
                placeholder="Type your answer here..."
                rows={4}
                className="w-full rounded-xl border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 p-4 text-base text-[#0D0F1F] resize-none outline-none transition-all"
              />
            )}
          </div>
        </div>
      </div>

      {/* Bottom navigation bar - fixed */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E2E8F0] px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between">

          {/* Previous */}
          <button
            onClick={handlePrevious}
            disabled={currentIndex === 0}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </button>

          {/* Answered count */}
          <p className="text-sm text-slate-400">
            {answeredCount} of {questions.length} answered
          </p>

          {/* Next or Submit */}
          {!isLastQuestion ? (
            <button
              onClick={handleNext}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1D4ED8] transition-colors"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={() => setShowConfirm(true)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1D4ED8] transition-colors"
            >
              Submit quiz
              <CheckCircle className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Submit confirmation ConfirmModal */}
      <ConfirmModal
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Submit quiz"
        description={`You have answered ${answeredCount} of ${questions.length} ${questions.length === 1 ? 'question' : 'questions'}. Once submitted you cannot change your answers.`}
        confirmLabel="Submit"
        onConfirm={handleConfirmSubmit}
        isLoading={isSubmitting}
      />
    </div>
  );
}

// ─── Result screen ────────────────────────────────────────────────────────────

interface ResultScreenProps {
  score: number;
  passed: boolean;
  passMark: number;
  quizTitle: string;
  courseId: string;
  onRetake: () => void;
}

function ResultScreen({ score, passed, passMark, quizTitle, courseId, onRetake }: ResultScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50">

      <LearnerNav
        backLabel="Back to lesson"
        backHref={`/learner/courses/${courseId}/learn`}
      />

      {/* Navy header band */}
      <div className="bg-[#0D0F1F]">
        <div className="max-w-3xl mx-auto px-6 py-10 text-center">
          <p className="text-blue-400 text-xs font-semibold tracking-widest mb-2">
            QUIZ RESULT
          </p>
          <h1 className="text-white text-3xl font-bold tracking-tight">{quizTitle}</h1>
        </div>
      </div>

      {/* Result card */}
      <div className="max-w-lg mx-auto px-6 pb-12">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 -mt-6 text-center">

          {/* Result icon */}
          <div className="flex justify-center mb-4">
            <div className={`h-20 w-20 rounded-full flex items-center justify-center ${
              passed ? 'bg-green-50' : 'bg-red-50'
            }`}>
              {passed ? (
                <CheckCircle className="h-10 w-10 text-green-500" />
              ) : (
                <XCircle className="h-10 w-10 text-red-500" />
              )}
            </div>
          </div>

          {/* Result heading */}
          <h2 className={`text-2xl font-bold mb-1 ${
            passed ? 'text-green-700' : 'text-red-700'
          }`}>
            {passed ? 'You passed!' : 'You did not pass'}
          </h2>

          {/* Score */}
          <p className={`text-5xl font-bold mt-4 ${
            passed ? 'text-green-600' : 'text-red-600'
          }`}>
            {Math.round(score)}%
          </p>

          <p className="text-slate-400 text-sm mt-2">
            Pass mark: {passMark}%
          </p>

          <div className="border-t border-[#E2E8F0] mt-10 pt-6 flex gap-3">
            <Link
              href={`/learner/courses/${courseId}/learn`}
              className="flex-1 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-slate-600 transition-colors text-center"
            >
              Back to lesson
            </Link>
            <button
              onClick={onRetake}
              className="flex-1 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors"
            >
              Retake quiz
            </button>
          </div>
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
      , { duration: 6000 });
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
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
        quizTitle={quiz.title}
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
