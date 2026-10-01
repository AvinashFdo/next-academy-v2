'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Check, Clock, Lock, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import LearnerNav from '@/components/learner/LearnerNav';
import ConfirmModal from '@/components/common/ConfirmModal';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

type AssessmentState = 'locked' | 'unlocked' | 'passed' | 'failed';

interface IntroLesson {
  id: string;
  title: string;
  durationMinutes: number | null;
}

interface IntroNextModule {
  id: string;
  title: string;
  lessonCount: number;
}

interface IntroResponse {
  module: { id: string; title: string; order: number };
  lessons: IntroLesson[];
  questionCount: number;
  passMark: number;
  timeLimitMinutes: number | null;
  nextModule: IntroNextModule | null;
  isLastModule: boolean;
  lastAttempt: { score: number; attemptNumber: number } | null;
  attemptNumber: number;
  state: AssessmentState;
}

interface AttemptOption {
  id: string;
  text: string;
}

interface AttemptQuestion {
  id: string;
  text: string;
  order: number;
  topicLesson: { id: string; title: string } | null;
  options: AttemptOption[];
}

interface AttemptInfo {
  id: string;
  startedAt: string;
  expiresAt: string | null;
  attemptNumber: number;
  answers: { questionId: string; optionId: string }[] | null;
}

interface StartAttemptResponse {
  attempt: AttemptInfo;
  questions: AttemptQuestion[];
}

interface TopicScore {
  lessonId: string;
  lessonTitle: string;
  correct: number;
  total: number;
}

interface NextModuleResult {
  id: string;
  title: string;
  firstLessonId: string | null;
  firstLessonTitle: string | null;
  lessonCount: number;
  minutes: number;
}

interface SubmitResult {
  score: number;
  passed: boolean;
  correct: number;
  total: number;
  passMark: number;
  topicScores: TopicScore[];
  nextModule: NextModuleResult | null;
  isLastModule: boolean;
  attemptNumber: number;
}

type PageState = 'loading' | 'start' | 'in-progress' | 'result';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function resumeKey(assessmentId: string): string {
  return `assessment-attempt:${assessmentId}`;
}

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── Start screen ─────────────────────────────────────────────────────────────

interface StartScreenProps {
  intro: IntroResponse;
  courseId: string;
  courseThumbnail: string | null;
  isStarting: boolean;
  onStart: () => void;
}

function AssessmentStartScreen({ intro, courseId, courseThumbnail, isStarting, onStart }: StartScreenProps) {
  const isRetry = intro.state === 'failed';
  const hasPassed = intro.state === 'passed';
  const lastScore = intro.lastAttempt?.score ?? 0;
  const passCount = Math.ceil((intro.passMark / 100) * intro.questionCount);
  const lastCorrectApprox = Math.round((lastScore / 100) * intro.questionCount);
  const needMore = Math.max(1, passCount - lastCorrectApprox);
  const thumbUrl = getImageUrl(courseThumbnail);

  const unlockTargetLabel = intro.isLastModule ? 'The certificate' : `Module ${String(intro.module.order + 1).padStart(2, '0')}`;
  const lockCardLabel = intro.isLastModule
    ? 'Course certificate'
    : `Module ${String(intro.module.order + 1).padStart(2, '0')} · ${intro.nextModule?.title ?? ''}`;

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-7">
        {/* Dark hero */}
        <div className="relative overflow-hidden bg-ink text-white rounded-[32px] p-3.5 flex gap-3.5 flex-wrap">
          <div className="absolute -right-[110px] -top-[140px] w-[380px] h-[380px] rounded-full bg-accent opacity-[.28]" />
          <div className="relative flex-[1_1_420px] min-w-0 p-[26px_24px_24px]">
            <div className="flex gap-2 flex-wrap">
              <span className="bg-sun text-ink rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.08em]">
                MODULE {String(intro.module.order).padStart(2, '0')} · FINAL CHECK
              </span>
              {(isRetry || hasPassed) && (
                <span className="bg-white/10 rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.08em]">
                  ATTEMPT {intro.attemptNumber}
                </span>
              )}
            </div>
            <h1 className="mt-4.5 text-[clamp(38px,4.6vw,56px)] tracking-[-0.04em] font-extrabold leading-[1.02]">
              Module Assessment
            </h1>
            <div className="text-lg font-bold text-[#BFD7F7] mt-2.5">{intro.module.title}</div>
            <p className="mt-3 text-[15px] leading-relaxed text-[#C9D3E3] max-w-[500px] text-pretty">
              One final check across every lesson in this module. It&apos;s harder than the lesson quizzes, so
              take your time and read each option carefully.
            </p>
            <div className="mt-5.5 text-xs font-bold tracking-[.1em] text-accent-soft">COVERS</div>
            <div className="flex flex-col gap-2.5 mt-2.5 max-w-[460px]">
              {intro.lessons.map((lesson) => (
                <div key={lesson.id} className="flex items-center gap-2.5 text-sm font-semibold">
                  <span className="flex-none size-[22px] rounded-full bg-success text-white grid place-items-center text-[11px] font-extrabold">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <span className="flex-1 min-w-0">{lesson.title}</span>
                  <span className="text-[13px] font-medium text-[#8B95A8]">
                    {lesson.durationMinutes ? `${lesson.durationMinutes} min` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="relative flex-[1_1_300px] min-h-[320px] rounded-[22px] overflow-hidden bg-[#24304A]">
            {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="400px" />}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent from-40% to-[rgba(22,27,38,.6)]" />
            <div className="absolute left-4 right-4 bottom-4 bg-white text-ink rounded-2xl px-4 py-3.5 flex items-center gap-3">
              <span className="flex-none size-[38px] rounded-[11px] bg-butter grid place-items-center text-[#8A5A00]">
                <Lock className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold tracking-[.08em] text-faint">PASS TO UNLOCK</div>
                <div className="font-extrabold text-[15px] mt-0.5 truncate">{lockCardLabel}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Stat cards */}
        <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <div className="bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="text-[13px] font-bold text-subtle">Questions</div>
            <div className="text-[34px] font-extrabold tracking-[-0.03em] mt-1.5">{intro.questionCount}</div>
            <div className="text-[13px] text-subtle mt-0.5">Multiple choice</div>
          </div>
          <div className="bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="text-[13px] font-bold text-subtle">Time limit</div>
            <div className="text-[34px] font-extrabold tracking-[-0.03em] mt-1.5">
              {intro.timeLimitMinutes ? `${intro.timeLimitMinutes} min` : 'None'}
            </div>
            <div className="text-[13px] text-subtle mt-0.5">
              {intro.timeLimitMinutes ? 'Starts when you begin' : 'Take your time'}
            </div>
          </div>
          <div className="bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="text-[13px] font-bold text-subtle">Pass mark</div>
            <div className="text-[34px] font-extrabold tracking-[-0.03em] mt-1.5">{intro.passMark}%</div>
            <div className="text-[13px] text-subtle mt-0.5">{passCount} of {intro.questionCount} correct</div>
          </div>
        </div>

        {/* Warning banner, or an already-passed notice */}
        {hasPassed ? (
          <div className="mt-3 bg-mint border-[1.5px] border-success rounded-[20px] p-[18px_20px] flex gap-3.5 items-start">
            <span className="flex-none size-[38px] rounded-[11px] bg-success text-white grid place-items-center">
              <Check className="h-4 w-4" strokeWidth={3} />
            </span>
            <div>
              <div className="font-extrabold text-base">You passed this assessment — best score {lastScore}%</div>
              <div className="text-sm text-[#2F4A3B] mt-1 leading-relaxed">
                You can retake it to improve your score. {unlockTargetLabel} stays unlocked either way — passing once is enough.
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 bg-warning-bg border-[1.5px] border-[#F5D9A0] rounded-[20px] p-[18px_20px] flex gap-3.5 items-start">
            <span className="flex-none size-[38px] rounded-[11px] bg-sun text-ink grid place-items-center font-extrabold text-lg">!</span>
            <div>
              <div className="font-extrabold text-base">You must pass to unlock {intro.isLastModule ? 'your certificate' : 'the next module'}</div>
              <div className="text-sm text-[#5A4A22] mt-1 leading-relaxed">
                {unlockTargetLabel} stays locked until you score {intro.passMark}% or more.
                You can retry as many times as you need — only your best score counts.
              </div>
            </div>
          </div>
        )}

        {/* Last attempt (retry only) */}
        {isRetry && intro.lastAttempt && (
          <div className="mt-3 bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="flex justify-between items-center gap-2.5 flex-wrap">
              <div className="font-extrabold text-[15px]">Your last attempt</div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-danger-bg text-danger">
                {lastScore}% · Not passed
              </span>
            </div>
            <div className="relative h-3 rounded-[9px] bg-[#EEF2F8] mt-5.5">
              <div className="h-full rounded-[9px] bg-[#E06666]" style={{ width: `${lastScore}%` }} />
              <div className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-ink rounded-sm" style={{ left: `${intro.passMark}%` }} />
              <div className="absolute -top-6 -translate-x-1/2 text-[11px] font-extrabold whitespace-nowrap" style={{ left: `${intro.passMark}%` }}>
                Pass {intro.passMark}%
              </div>
            </div>
            <div className="text-[13px] text-muted mt-3 leading-relaxed">
              You need {needMore} more correct answer{needMore === 1 ? '' : 's'} to pass. Review the lessons you scored lowest on first.
            </div>
          </div>
        )}

        {/* Footer: before you begin */}
        <div className="mt-3 bg-white border border-border rounded-[20px] p-5 flex gap-6 flex-wrap items-center">
          <div className="flex-[1_1_360px] flex flex-col gap-2.5">
            <div className="font-extrabold text-[15px]">Before you begin</div>
            <div className="flex gap-3 text-sm text-body leading-relaxed">
              <span className="flex-none size-6 rounded-lg bg-header text-accent grid place-items-center text-xs font-extrabold">1</span>
              {intro.timeLimitMinutes ? (
                <span>The {intro.timeLimitMinutes}-minute timer keeps running if you leave the page. It submits automatically at zero.</span>
              ) : (
                <span>Take your time — this assessment has no time limit.</span>
              )}
            </div>
            <div className="flex gap-3 text-sm text-body leading-relaxed">
              <span className="flex-none size-6 rounded-lg bg-header text-accent grid place-items-center text-xs font-extrabold">2</span>
              Questions and options appear in a new order on each attempt.
            </div>
            <div className="flex gap-3 text-sm text-body leading-relaxed">
              <span className="flex-none size-6 rounded-lg bg-header text-accent grid place-items-center text-xs font-extrabold">3</span>
              You&apos;ll see your score by lesson afterwards, so you know what to review.
            </div>
          </div>
          <div className="flex-[0_1_260px] flex flex-col gap-2.5">
            {intro.questionCount === 0 ? (
              <p className="text-sm text-faint">
                This assessment has no questions yet. Contact your administrator.
              </p>
            ) : (
              <button
                onClick={onStart}
                disabled={isStarting}
                className="inline-flex items-center justify-center gap-2 border-none bg-ink hover:bg-ink-soft text-white font-bold text-base py-4 px-[22px] rounded-xl transition-colors shadow-[0_10px_24px_-10px_rgba(22,27,38,.6)] disabled:opacity-60"
              >
                {isStarting && <Loader2 className="h-4 w-4 animate-spin" />}
                {hasPassed ? 'Retake assessment' : isRetry ? 'Retry assessment' : 'Start assessment'}
              </button>
            )}
            <Link
              href={`/learner/courses/${courseId}/learn`}
              className="border-[1.5px] border-border-strong bg-white text-ink text-[15px] font-bold py-3.5 px-5 rounded-xl hover:bg-off transition-colors text-center"
            >
              Review module lessons
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── In-progress screen ───────────────────────────────────────────────────────

interface InProgressProps {
  intro: IntroResponse;
  courseId: string;
  attempt: AttemptInfo;
  questions: AttemptQuestion[];
  initialAnswers: Record<string, string>;
  onComplete: (result: SubmitResult) => void;
}

function AssessmentInProgress({ intro, courseId, attempt, questions, initialAnswers, onComplete }: InProgressProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(initialAnswers);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasAutoSubmittedRef = useRef(false);

  const submitAssessment = useCallback(async () => {
    setIsSubmitting(true);
    try {
      const res = await apiPost<SubmitResult>(`/api/attempts/${attempt.id}/submit`);
      sessionStorage.removeItem(resumeKey(intro.module.id));
      onComplete(res.data);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to submit assessment'), { duration: 6000 });
      setIsSubmitting(false);
    }
  }, [attempt.id, intro.module.id, onComplete]);

  // Native "leave site?" prompt while the attempt is in progress
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  useEffect(() => {
    if (!attempt.expiresAt) return;

    const calcRemaining = () => Math.max(0, (new Date(attempt.expiresAt!).getTime() - Date.now()) / 1000);

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRemainingSeconds(calcRemaining());

    const interval = setInterval(() => {
      const rem = calcRemaining();
      setRemainingSeconds(rem);
      if (rem <= 0 && !hasAutoSubmittedRef.current) {
        hasAutoSubmittedRef.current = true;
        clearInterval(interval);
        toast.info('Time is up! Submitting your answers...');
        void submitAssessment();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [attempt.expiresAt, submitAssessment]);

  if (!questions || questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center p-8">
          <p className="text-lg font-semibold text-ink mb-2">No questions yet</p>
          <p className="text-sm text-faint">This assessment has no questions. Please contact your administrator.</p>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];

  if (!currentQuestion) {
    // Reset to first question if index is invalid
    setCurrentIndex(0);
    return null;
  }

  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentIndex === questions.length - 1;
  const isUrgent = remainingSeconds !== null && remainingSeconds < 120;
  const unlockTarget = intro.isLastModule ? 'your certificate' : `Module ${String(intro.module.order + 1).padStart(2, '0')}`;

  const pickOption = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    apiPatch(`/api/attempts/${attempt.id}/answers`, { questionId, optionId }).catch(() => {
      // Autosave is best-effort — the final submit sends the authoritative set.
    });
  };

  const handleSubmitClick = () => {
    if (answeredCount < questions.length) {
      setShowConfirm(true);
    } else {
      void submitAssessment();
    }
  };

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-7">
        {/* Header card */}
        <div className="relative overflow-hidden bg-ink text-white rounded-[22px] p-[20px_24px] flex items-center gap-5 flex-wrap">
          <div className="absolute -right-[60px] -top-[90px] w-[220px] h-[220px] rounded-full bg-accent opacity-25" />
          <div className="relative flex-[1_1_280px] min-w-0">
            <div className="text-xs font-extrabold tracking-[.1em] text-sun">
              MODULE ASSESSMENT · MODULE {String(intro.module.order).padStart(2, '0')}
            </div>
            <h1 className="mt-1 text-2xl tracking-[-0.025em] font-extrabold">{intro.module.title}</h1>
          </div>
          <div className="relative flex-[1_1_220px]">
            <div className="flex justify-between text-[13px] font-semibold text-[#C9D3E3]">
              <span>Question {currentIndex + 1} of {questions.length}</span>
              <span>{answeredCount} answered</span>
            </div>
            <div className="h-[7px] rounded-full bg-white/[.14] mt-2 overflow-hidden">
              <div
                className="h-full bg-sun rounded-full transition-all duration-300"
                style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
              />
            </div>
          </div>
          {remainingSeconds !== null && (
            <span
              className={`relative rounded-xl px-3.5 py-2.5 font-extrabold text-[15px] whitespace-nowrap border ${
                isUrgent ? 'bg-danger text-white border-danger' : 'bg-white/10 border-white/20 text-white'
              }`}
            >
              <Clock className="inline h-4 w-4 -mt-0.5 mr-1" />
              {formatTime(remainingSeconds)} left
            </span>
          )}
        </div>

        <div className="flex gap-5 mt-5 flex-wrap items-start">
          {/* Question card */}
          <div className="flex-[1_1_560px] min-w-0 bg-white border border-border shadow-[inset_0_4px_0_#FFD98A] rounded-[24px] p-[30px]">
            <div className="flex justify-between gap-2.5 flex-wrap text-[13px] font-bold text-subtle">
              <span>Question {currentIndex + 1} · Multiple choice</span>
              {currentQuestion.topicLesson && (
                <span className="text-faint font-semibold">Covers: {currentQuestion.topicLesson.title}</span>
              )}
            </div>
            <h2 className="mt-2.5 text-2xl leading-[1.35] tracking-[-0.02em] font-extrabold text-pretty">
              {currentQuestion.text}
            </h2>

            <div className="flex flex-col gap-2.5 mt-6">
              {currentQuestion.options.map((option, i) => {
                const isSelected = answers[currentQuestion.id] === option.id;
                return (
                  <button
                    key={option.id}
                    onClick={() => pickOption(currentQuestion.id, option.id)}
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
                  onClick={handleSubmitClick}
                  disabled={isSubmitting}
                  className="bg-ink text-white text-[15px] font-bold px-[22px] py-3 rounded-xl hover:bg-ink-soft transition-colors disabled:opacity-60"
                >
                  Submit assessment
                </button>
              )}
            </div>
          </div>

          {/* Navigator */}
          <aside className="flex-[0_1_280px] min-w-[250px] bg-white border border-border rounded-[24px] p-[22px]">
            <div className="font-extrabold text-base">Questions</div>
            <div className="grid gap-1.5 mt-3.5" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
              {questions.map((q, i) => {
                const isCurrent = i === currentIndex;
                const isAnswered = !!answers[q.id];
                return (
                  <button
                    key={q.id}
                    onClick={() => setCurrentIndex(i)}
                    className={`aspect-square rounded-[10px] border-[1.5px] font-extrabold text-sm transition-colors ${
                      isCurrent
                        ? 'bg-ink border-ink text-white'
                        : isAnswered
                        ? 'bg-[#FFE7B0] border-[#FFE7B0] text-ink'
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
              <div className="flex gap-2 items-center"><span className="size-3 rounded-[4px] bg-[#FFE7B0]" />Answered</div>
              <div className="flex gap-2 items-center"><span className="size-3 rounded-[4px] border-[1.5px] border-border-strong" />Not answered</div>
            </div>
            <div className="mt-[18px] bg-header rounded-[14px] px-3.5 py-3 text-[13px] text-body leading-relaxed">
              Pass mark is <b>{intro.passMark}%</b>. Passing unlocks {unlockTarget}.
            </div>
            <button
              onClick={handleSubmitClick}
              disabled={isSubmitting}
              className="w-full mt-3.5 border-[1.5px] border-ink bg-white text-sm font-bold py-2.5 rounded-[11px] hover:bg-off transition-colors disabled:opacity-60"
            >
              Submit assessment
            </button>
          </aside>
        </div>
      </div>

      <ConfirmModal
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Submit assessment"
        description={`You have ${questions.length - answeredCount} unanswered question${questions.length - answeredCount === 1 ? '' : 's'}. They'll be marked wrong.`}
        confirmLabel="Submit"
        onConfirm={() => { setShowConfirm(false); void submitAssessment(); }}
        isLoading={isSubmitting}
      />
    </div>
  );
}

// ─── Result screen ────────────────────────────────────────────────────────────

interface ResultScreenProps {
  intro: IntroResponse;
  result: SubmitResult;
  courseId: string;
  courseThumbnail: string | null;
  onRetry: () => void;
}

function AssessmentResultScreen({ intro, result, courseId, courseThumbnail, onRetry }: ResultScreenProps) {
  const { passed, score } = result;
  const heroBg = passed ? 'bg-mint' : 'bg-danger-bg';
  const ringColor = passed ? '#3FB984' : '#E06666';
  const fgClass = passed ? 'text-success-text' : 'text-danger';
  const deg = Math.round((score / 100) * 360);
  const markerDeg = Math.round((result.passMark / 100) * 360);
  const need = Math.max(0, Math.ceil((result.passMark / 100) * result.total) - result.correct);
  const thumbUrl = getImageUrl(courseThumbnail);

  const moduleLabel = `MODULE ${String(intro.module.order).padStart(2, '0')}`;
  const unlockTarget = intro.isLastModule ? 'your certificate' : `Module ${String(intro.module.order + 1).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav backLabel="Back to lesson" backHref={`/learner/courses/${courseId}/learn`} />

      <div className="max-w-[1100px] mx-auto px-6 py-7">
        <div className={`${heroBg} rounded-[28px] p-8 flex gap-8 items-center flex-wrap`}>
          <div
            className="flex-none size-[180px] rounded-full grid place-items-center relative"
            style={{ background: `conic-gradient(${ringColor} ${deg}deg, #FFFFFF 0)` }}
          >
            <div className={`size-[140px] rounded-full grid place-items-center text-center ${heroBg}`}>
              <div>
                <div className="text-[42px] font-extrabold tracking-[-0.03em] leading-none">{Math.round(score)}%</div>
                <div className="text-[13px] font-semibold text-body mt-1">your score</div>
              </div>
            </div>
            <div
              className="absolute left-1/2 top-[-6px] bottom-[-6px] w-0"
              style={{ transform: `rotate(${markerDeg}deg)`, transformOrigin: 'center' }}
            >
              <span className="absolute top-0 -left-[1.5px] w-[3px] h-[26px] bg-ink rounded-sm" />
            </div>
          </div>
          <div className="flex-[1_1_380px]">
            <div className="flex gap-2 flex-wrap">
              <span className={`bg-white rounded-full px-3 py-1.5 text-[13px] font-extrabold ${fgClass}`}>
                {passed ? `✓ PASSED · ${moduleLabel} COMPLETE` : 'NOT PASSED'}
              </span>
              <span className="bg-ink text-sun rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.08em]">
                MODULE ASSESSMENT
              </span>
            </div>
            <h1 className="mt-3.5 text-[clamp(30px,3.6vw,42px)] tracking-[-0.035em] font-extrabold text-balance">
              {passed ? 'Congratulations — you passed!' : 'Not quite — you can do this'}
            </h1>
            <p className="mt-2 text-base text-body leading-relaxed text-pretty">
              {passed
                ? `You scored ${score}% on the ${intro.module.title} assessment. ${intro.isLastModule ? 'Your certificate is now ready.' : `${unlockTarget} is now unlocked and ready when you are.`}`
                : `You scored ${score}%. The pass mark is ${result.passMark}% — that's ${need} more correct answer${need === 1 ? '' : 's'}. ${unlockTarget} stays locked until you pass.`}
            </p>
            <div className="flex gap-2 flex-wrap mt-4">
              <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">{result.correct} of {result.total} correct</span>
              <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">Pass mark {result.passMark}%</span>
              <span className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">Attempt {result.attemptNumber}</span>
            </div>
            {!passed && (
              <div className="flex gap-2.5 flex-wrap mt-[22px]">
                <button
                  onClick={onRetry}
                  className="bg-ink text-white text-[15px] font-bold px-[22px] py-3 rounded-xl hover:bg-ink-soft transition-colors"
                >
                  ↻ Retry assessment
                </button>
                <Link
                  href={`/learner/courses/${courseId}/learn`}
                  className="border-[1.5px] border-ink bg-white text-[15px] font-bold px-5 py-3 rounded-xl hover:bg-off transition-colors"
                >
                  Back to course
                </Link>
              </div>
            )}
          </div>
        </div>

        {passed && (
          <div className="mt-4 bg-white border border-border rounded-[26px] p-3 flex gap-4.5 items-center flex-wrap">
            <div className="relative flex-[0_1_220px] min-w-[180px] h-[140px] rounded-[18px] overflow-hidden bg-tint-strong">
              {thumbUrl && <Image src={thumbUrl} alt="" fill className="object-cover" sizes="220px" />}
            </div>
            <div className="flex-[1_1_260px] min-w-0 py-1.5">
              {intro.isLastModule ? (
                <>
                  <div className="flex gap-2 items-center flex-wrap">
                    <span className="bg-success-bg text-success-text rounded-full px-2.5 py-1 text-xs font-extrabold tracking-[.06em]">READY</span>
                  </div>
                  <div className="font-extrabold text-xl tracking-[-0.02em] mt-2">Your certificate</div>
                  <div className="text-sm text-subtle mt-1">Course complete — download it any time from My certificates.</div>
                </>
              ) : result.nextModule ? (
                <>
                  <div className="flex gap-2 items-center flex-wrap">
                    <span className="bg-success-bg text-success-text rounded-full px-2.5 py-1 text-xs font-extrabold tracking-[.06em]">UNLOCKED</span>
                    <span className="text-xs font-bold tracking-[.1em] text-faint">MODULE {String(intro.module.order + 1).padStart(2, '0')}</span>
                  </div>
                  <div className="font-extrabold text-xl tracking-[-0.02em] mt-2">{result.nextModule.title}</div>
                  <div className="text-sm text-subtle mt-1">
                    {result.nextModule.lessonCount} lesson{result.nextModule.lessonCount === 1 ? '' : 's'} · {result.nextModule.minutes} min
                    {result.nextModule.firstLessonTitle ? ` · Up next: ${result.nextModule.firstLessonTitle}` : ''}
                  </div>
                </>
              ) : null}
            </div>
            <div className="flex-[1_1_240px] flex flex-col gap-2.5 py-1.5 px-2 min-w-[200px]">
              {intro.isLastModule ? (
                <Link
                  href="/learner/certificates"
                  className="w-full inline-flex items-center justify-center gap-2 bg-accent text-white text-[15px] font-bold px-5 py-4 rounded-xl hover:bg-accent-hover transition-colors text-center shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)]"
                >
                  View certificate <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  href={`/learner/courses/${courseId}/learn${result.nextModule?.firstLessonId ? `?lesson=${result.nextModule.firstLessonId}` : ''}`}
                  className="w-full inline-flex items-center justify-center gap-2 bg-accent text-white text-[15px] font-bold px-5 py-4 rounded-xl hover:bg-accent-hover transition-colors text-center shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)]"
                >
                  Continue to Module {String(intro.module.order + 1).padStart(2, '0')} <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              <Link
                href="/learner/dashboard"
                className="text-subtle text-[13px] font-bold hover:text-ink hover:underline transition-colors text-center py-1"
              >
                Back to dashboard
              </Link>
            </div>
          </div>
        )}

        <div className={`mt-4 rounded-[24px] p-[24px_26px] border ${passed ? 'bg-white border-border' : 'bg-[#FFF8EA] border-[#F5D9A0]'}`}>
          <div className="flex gap-3.5 items-start flex-wrap">
            {!passed && (
              <span className="flex-none size-10 rounded-xl bg-sun grid place-items-center font-extrabold text-base">↺</span>
            )}
            <div className="flex-[1_1_300px]">
              <h2 className="text-[22px] tracking-[-0.02em] font-extrabold">
                {passed ? 'How you did by lesson' : 'Review the lessons before retrying'}
              </h2>
              <p className="mt-1.5 text-sm text-muted leading-relaxed">
                {passed
                  ? 'A quick look at your strongest and weakest topics in this module.'
                  : "Start with the lessons below pass mark — they'll make the biggest difference on your next attempt. Correct answers aren't shown so the assessment stays fair."}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 mt-4.5">
            {result.topicScores.map((t, i) => {
              const pct = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
              const weak = pct < result.passMark;
              return (
                <div key={t.lessonId} className="bg-white border border-border rounded-2xl px-4 py-3.5 flex items-center gap-4 flex-wrap">
                  <div className="flex-[1_1_220px] min-w-0">
                    <div className="text-[11px] font-bold tracking-[.08em] text-faint">LESSON {i + 1}</div>
                    <div className="font-bold text-[15px] mt-0.5">{t.lessonTitle}</div>
                  </div>
                  <div className="flex-[1_1_200px] flex items-center gap-2.5">
                    <span className="flex-1 h-2 rounded-full bg-[#EEF2F8] overflow-hidden">
                      <span className={`block h-full rounded-full ${weak ? 'bg-[#E8962E]' : 'bg-success'}`} style={{ width: `${pct}%` }} />
                    </span>
                    <span className={`text-[13px] font-extrabold w-[44px] text-right ${weak ? 'text-[#8A5A00]' : 'text-success-text'}`}>{pct}%</span>
                  </div>
                  {weak ? (
                    <Link
                      href={`/learner/courses/${courseId}/learn`}
                      className="border-[1.5px] border-ink bg-white text-[13px] font-bold px-3 py-2 rounded-[10px] hover:bg-off transition-colors whitespace-nowrap"
                    >
                      Review lesson
                    </Link>
                  ) : (
                    <span className="bg-success-bg text-success-text text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap">✓ Strong</span>
                  )}
                </div>
              );
            })}
          </div>

          {!passed && !intro.isLastModule && (
            <div className="flex gap-2.5 items-center mt-4 text-[13px] text-[#5A4A22]">
              <Lock className="h-3.5 w-3.5" />
              Module {String(intro.module.order + 1).padStart(2, '0')}{intro.nextModule ? ` · ${intro.nextModule.title}` : ''} stays locked until you pass.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main page content ────────────────────────────────────────────────────────

function AssessmentPageContent() {
  const params = useParams<{ courseId: string; assessmentId: string }>();
  const router = useRouter();
  const courseId = params.courseId;
  const assessmentId = params.assessmentId;

  const [pageState, setPageState] = useState<PageState>('loading');
  const [intro, setIntro] = useState<IntroResponse | null>(null);
  const [courseThumbnail, setCourseThumbnail] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<AttemptInfo | null>(null);
  const [questions, setQuestions] = useState<AttemptQuestion[]>([]);
  const [initialAnswers, setInitialAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      const introRes = await apiGet<IntroResponse>(`/api/assessments/${assessmentId}/intro`);
      setIntro(introRes.data);

      apiGet<{ course: { thumbnail: string | null } }>(`/api/progress/course/${courseId}`)
        .then((r) => setCourseThumbnail(r.data.course.thumbnail))
        .catch(() => { /* cosmetic only */ });

      // Resume a mid-attempt session after a refresh — only if we know (via
      // sessionStorage) the learner already started one this session, since
      // the start/resume endpoint is a mutation we don't want to fire just
      // from viewing the start screen.
      const storedAttemptId = sessionStorage.getItem(resumeKey(introRes.data.module.id));
      if (storedAttemptId) {
        try {
          const resumeRes = await apiPost<StartAttemptResponse>(`/api/assessments/${assessmentId}/attempts`);
          sessionStorage.setItem(resumeKey(introRes.data.module.id), resumeRes.data.attempt.id);
          setAttempt(resumeRes.data.attempt);
          setQuestions(resumeRes.data.questions);
          const answerMap: Record<string, string> = {};
          (resumeRes.data.attempt.answers ?? []).forEach((a) => { answerMap[a.questionId] = a.optionId; });
          setInitialAnswers(answerMap);
          setPageState('in-progress');
          return;
        } catch {
          sessionStorage.removeItem(resumeKey(introRes.data.module.id));
        }
      }

      setPageState('start');
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (status === 403 && code === 'MODULE_GATED') {
        toast.error("This module is locked until you pass the previous module's assessment", { duration: 6000 });
      } else {
        toast.error('Failed to load assessment', { duration: 6000 });
      }
      router.push(`/learner/courses/${courseId}/learn`);
    }
  }, [assessmentId, courseId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const handleStart = async () => {
    if (!intro) return;
    setIsStarting(true);
    try {
      const res = await apiPost<StartAttemptResponse>(`/api/assessments/${assessmentId}/attempts`);
      sessionStorage.setItem(resumeKey(intro.module.id), res.data.attempt.id);
      setAttempt(res.data.attempt);
      setQuestions(res.data.questions);
      const answerMap: Record<string, string> = {};
      (res.data.attempt.answers ?? []).forEach((a) => { answerMap[a.questionId] = a.optionId; });
      setInitialAnswers(answerMap);
      setPageState('in-progress');
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to start assessment'), { duration: 6000 });
    } finally {
      setIsStarting(false);
    }
  };

  const handleComplete = (res: SubmitResult) => {
    setResult(res);
    setPageState('result');
  };

  const handleRetry = async () => {
    setResult(null);
    setAttempt(null);
    setPageState('loading');
    await load();
  };

  if (pageState === 'loading' || !intro) {
    return (
      <div className="min-h-screen bg-off flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-accent" />
      </div>
    );
  }

  if (pageState === 'result' && result) {
    return (
      <AssessmentResultScreen
        intro={intro}
        result={result}
        courseId={courseId}
        courseThumbnail={courseThumbnail}
        onRetry={handleRetry}
      />
    );
  }

  if (pageState === 'in-progress' && attempt) {
    return (
      <AssessmentInProgress
        intro={intro}
        courseId={courseId}
        attempt={attempt}
        questions={questions}
        initialAnswers={initialAnswers}
        onComplete={handleComplete}
      />
    );
  }

  return (
    <AssessmentStartScreen
      intro={intro}
      courseId={courseId}
      courseThumbnail={courseThumbnail}
      isStarting={isStarting}
      onStart={handleStart}
    />
  );
}

// ─── Page export ──────────────────────────────────────────────────────────────

export default function AssessmentPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <AssessmentPageContent />
    </RequireAuth>
  );
}
