'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Check, Lock, Play, Download, Loader2, AlertCircle,
  ChevronDown, Menu, FileQuestion, HelpCircle, X as XIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import InteractivePlayer from '@/components/course/InteractivePlayer';
import LearnerNav from '@/components/learner/LearnerNav';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { apiGet, apiPatch } from '@/lib/api';
import { redirectIfRefunded } from '@/lib/courseAccess';
import api from '@/lib/api';

import PageSkeleton from '@/components/common/PageSkeleton';
import ErrorMessage from '@/components/common/ErrorMessage';
import CourseCompletion from '@/components/reviews/CourseCompletion';
import { useAuth } from '@/hooks/useAuth';
// ─── Types — shaped to match progress.service.ts's getCourseLearningData() ────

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
  keyTakeaways: string[];
  order: number;
  moduleId: string;
  durationMinutes: number | null;
  resources: Resource[];
  quiz: Quiz | null;
  isCompleted: boolean;
  isUnlocked: boolean;
}

type AssessmentState = 'locked' | 'unlocked' | 'passed' | 'failed';

interface ModuleAssessment {
  id: string;
  state: AssessmentState;
  bestScore: number | null;
  attempts: number;
  questionCount: number;
  passMark: number;
  timeLimitMinutes: number | null;
}

interface ModuleWithLessons {
  id: string;
  title: string;
  order: number;
  lessons: Lesson[];
  assessment: ModuleAssessment | null;
  gated: boolean;
}

interface Course {
  id: string;
  slug: string;
  title: string;
  thumbnail: string | null;
}

interface Enrollment {
  id: string;
  progress: number;
}

interface LearningData {
  course: Course;
  lessons: Lesson[];
  modules: ModuleWithLessons[];
  enrollment: Enrollment;
  passedQuizIds: string[];
}

type TabKey = 'overview' | 'resources' | 'interactive' | 'quiz';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatMinutes(total: number | null): string {
  if (!total) return '';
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

function fileExtLabel(filename: string, mimeType: string): string {
  const extFromName = filename.split('.').pop();
  if (extFromName && extFromName.length <= 5) return extFromName.toUpperCase();
  const mimeSegment = mimeType.split('/').pop() || 'FILE';
  return mimeSegment.toUpperCase().slice(0, 5);
}

// SharePoint / OneDrive-for-work "Anyone with the link" share URLs, e.g.
// https://tenant.sharepoint.com/:v:/s/site/<id>?e=<token>. The host is parsed
// (not substring-matched) so a lookalike such as evil.com/?sharepoint.com
// is never treated as SharePoint.
function buildSharePointEmbedUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.sharepoint.com')) return null;

  // Already an embed link — leave untouched.
  if (parsed.pathname.includes('/embed') || parsed.searchParams.get('action') === 'embedview') {
    return url;
  }

  parsed.searchParams.set('action', 'embedview');
  return parsed.toString();
}

function getVideoEmbed(url: string): { type: 'youtube' | 'vimeo' | 'sharepoint' | 'native'; src: string } {
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/);
  if (ytMatch) return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  const sharePointUrl = buildSharePointEmbedUrl(url);
  if (sharePointUrl) return { type: 'sharepoint', src: sharePointUrl };
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  return { type: 'native', src: url };
}

// ─── Assessment row — sits at the bottom of a module's lesson list ────────────

function AssessmentRow({ assessment, onNavigate }: {
  assessment: ModuleAssessment;
  onNavigate: () => void;
}) {
  const score = assessment.bestScore ?? 0;

  if (assessment.state === 'locked') {
    return (
      <div className="mx-3.5 mt-2 mb-1 flex items-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-border-strong bg-off px-3 py-2.5 opacity-70 cursor-not-allowed">
        <span className="flex-none size-7 rounded-control-sm bg-header grid place-items-center text-faint">
          <Lock className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-muted">Assessment</div>
          <div className="text-xs text-faint mt-0.5">Complete all lessons to unlock</div>
        </div>
      </div>
    );
  }

  if (assessment.state === 'passed') {
    return (
      <button
        type="button"
        onClick={onNavigate}
        className="mx-3.5 mt-2 mb-1 flex w-[calc(100%-28px)] items-center gap-3 rounded-[14px] border-[1.5px] border-mint bg-white px-3 py-2.5 text-left hover:bg-off transition-colors"
      >
        <span className="flex-none size-7 rounded-control-sm bg-mint grid place-items-center text-success-text">
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-ink">Assessment</div>
          <div className="text-xs text-success-text font-semibold mt-0.5">Passed · {score}%</div>
        </div>
        <span className="shrink-0 text-[11px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap bg-ink text-white">
          Review / Retake
        </span>
      </button>
    );
  }

  const isFailed = assessment.state === 'failed';

  return (
    <button
      type="button"
      onClick={onNavigate}
      className={`mx-3.5 mt-2 mb-1 flex w-[calc(100%-28px)] items-center gap-3 rounded-[14px] border-[1.5px] px-3 py-2.5 text-left transition-colors ${
        isFailed
          ? 'border-[#F2C9C9] bg-[#FDF3F3] hover:bg-[#FBE8E8]'
          : 'border-accent bg-tint hover:bg-tint-strong'
      }`}
    >
      <span className={`flex-none size-7 rounded-control-sm grid place-items-center ${isFailed ? 'bg-danger-bg text-danger' : 'bg-accent text-white'}`}>
        {isFailed ? <XIcon className="h-3.5 w-3.5" strokeWidth={3} /> : <Play className="h-3 w-3 fill-white" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`text-sm font-bold ${isFailed ? 'text-ink' : 'text-accent'}`}>Assessment</div>
        <div className={`text-xs mt-0.5 ${isFailed ? 'text-danger font-semibold' : 'text-body'}`}>
          {isFailed
            ? `Not passed · ${score}%`
            : `${assessment.questionCount} question${assessment.questionCount === 1 ? '' : 's'}${assessment.timeLimitMinutes ? ` · ${assessment.timeLimitMinutes} min` : ''} · Pass ${assessment.passMark}%`}
        </div>
      </div>
      <span className={`shrink-0 text-[11px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap ${isFailed ? 'bg-danger text-white' : 'bg-accent text-white'}`}>
        {isFailed ? '↻ Retry' : 'Start'}
      </span>
    </button>
  );
}

// ─── Right sidebar — module accordion ──────────────────────────────────────────

function CourseContentSidebar({
  modules,
  activeLesson,
  completedCount,
  totalLessons,
  progressPercent,
  onSelect,
  onNavigateAssessment,
}: {
  modules: ModuleWithLessons[];
  activeLesson: Lesson;
  completedCount: number;
  totalLessons: number;
  progressPercent: number;
  onSelect: (lesson: Lesson) => void;
  onNavigateAssessment: (assessmentId: string) => void;
}) {
  const [openModuleId, setOpenModuleId] = useState<string | null>(
    modules.find((m) => m.lessons.some((l) => l.id === activeLesson.id))?.id ?? null
  );

  // Follow the active lesson (state adjusted during render, not in an effect).
  const [followedLessonId, setFollowedLessonId] = useState(activeLesson.id);
  if (followedLessonId !== activeLesson.id) {
    setFollowedLessonId(activeLesson.id);
    const activeModule = modules.find((m) => m.lessons.some((l) => l.id === activeLesson.id));
    if (activeModule) setOpenModuleId(activeModule.id);
  }

  return (
    <>
      <div className="px-5 py-[18px] border-b border-hairline shrink-0">
        <div className="font-extrabold text-[17px]">Course content</div>
        <div className="text-[13px] text-subtle mt-0.5">{completedCount} of {totalLessons} lessons completed</div>
        <div className="h-1.5 rounded-full bg-track mt-3 overflow-hidden">
          <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <div className="overflow-y-auto flex-1">
        {modules.map((mod, i) => {
          const doneCount = mod.lessons.filter((l) => l.isCompleted).length;
          const minutes = mod.lessons.reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
          const isOpen = openModuleId === mod.id;

          return (
            <div key={mod.id} className="border-b border-hairline">
              <button
                onClick={() => setOpenModuleId(isOpen ? null : mod.id)}
                className={`w-full flex items-center gap-3 px-5 py-3.5 text-left transition-colors ${isOpen ? 'bg-off' : 'hover:bg-off'}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-bold tracking-[.08em] text-faint">MODULE {String(i + 1).padStart(2, '0')}</div>
                  <div className="font-bold text-sm mt-0.5 truncate">{mod.title}</div>
                  {mod.gated ? (
                    <div className="text-xs font-bold text-warning-text mt-0.5">
                      Locked · Pass the Module {String(i).padStart(2, '0')} assessment
                    </div>
                  ) : (
                    <div className="text-xs text-subtle mt-0.5">
                      {doneCount}/{mod.lessons.length}{minutes > 0 && ` · ${formatMinutes(minutes)}`}
                    </div>
                  )}
                </div>
                <ChevronDown className={`h-3.5 w-3.5 text-subtle shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="pb-2">
                  {mod.lessons.map((lesson) => {
                    const isActive = lesson.id === activeLesson.id;
                    const isClickable = lesson.isUnlocked || lesson.isCompleted;

                    let iconBg = 'bg-off';
                    let iconFg = 'text-faint';
                    let icon = <span className="size-1.5 rounded-full bg-faint" />;
                    if (lesson.isCompleted) {
                      iconBg = 'bg-mint';
                      iconFg = 'text-success-text';
                      icon = <Check className="h-3 w-3" strokeWidth={3} />;
                    } else if (isActive) {
                      iconBg = 'bg-tint';
                      iconFg = 'text-accent';
                      icon = <Play className="h-3 w-3 fill-accent" />;
                    } else if (!isClickable) {
                      iconBg = 'bg-off';
                      iconFg = 'text-faint';
                      icon = <Lock className="h-3 w-3" />;
                    }

                    return (
                      <button
                        key={lesson.id}
                        onClick={() => isClickable && onSelect(lesson)}
                        disabled={!isClickable}
                        className={`w-full flex items-center gap-3 px-5 py-2.5 text-left transition-colors border-l-[3px] ${
                          isActive ? 'border-accent bg-tint/40' : 'border-transparent'
                        } ${!isClickable ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-off'}`}
                      >
                        <span className={`flex-none size-6 rounded-full grid place-items-center ${iconBg} ${iconFg}`}>
                          {icon}
                        </span>
                        <span className={`flex-1 min-w-0 text-sm leading-snug ${isActive || lesson.isCompleted ? 'font-bold' : 'font-medium'}`}>
                          {lesson.title}
                        </span>
                        {(lesson.durationMinutes ?? 0) > 0 && (
                          <span className="text-xs text-faint whitespace-nowrap">{formatMinutes(lesson.durationMinutes)}</span>
                        )}
                      </button>
                    );
                  })}
                  {mod.assessment && (
                    <AssessmentRow
                      assessment={mod.assessment}
                      onNavigate={() => onNavigateAssessment(mod.assessment!.id)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ─── Inner page ───────────────────────────────────────────────────────────────

function LearnPageContent() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseId = params.courseId;
  const requestedLessonId = searchParams.get('lesson');

  const [data, setData] = useState<LearningData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [isCompleting, setIsCompleting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [showCompletion, setShowCompletion] = useState(false);
  const { user } = useAuth();

  const load = useCallback(async () => {
    try {
      const res = await apiGet<LearningData>(`/api/progress/course/${courseId}`);
      const fresh = res.data;
      setData(fresh);
      setActiveLesson((prev) => {
        if (prev) {
          const updated = fresh.lessons.find((l) => l.id === prev.id);
          return updated ?? fresh.lessons.find((l) => l.isUnlocked) ?? fresh.lessons[0] ?? null;
        }
        const requested = requestedLessonId
          ? fresh.lessons.find((l) => l.id === requestedLessonId && (l.isUnlocked || l.isCompleted))
          : undefined;
        return (
          requested ??
          fresh.lessons.find((l) => l.isUnlocked && !l.isCompleted) ??
          fresh.lessons.find((l) => l.isUnlocked) ??
          fresh.lessons[0] ??
          null
        );
      });
      setIsLoading(false);
    } catch (err: unknown) {
      if (redirectIfRefunded(err)) return;
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        toast.error('You must enrol in this course to access it', { duration: 6000 });
        router.push('/catalog');
      } else {
        setLoadError(true);
        setIsLoading(false);
      }
    }
  }, [courseId, router, requestedLessonId]);

  useEffect(() => {
    // Data fetch on mount / when the course changes: load() sets state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Reset to the Overview tab and record the view (for the dashboard's resume
  // card) whenever the active lesson changes.
  const [tabLessonId, setTabLessonId] = useState<string | undefined>(undefined);
  if (activeLesson && activeLesson.id !== tabLessonId) {
    setTabLessonId(activeLesson.id);
    setActiveTab('overview');
  }
  useEffect(() => {
    if (!activeLesson) return;
    apiPatch(`/api/progress/lesson/${activeLesson.id}/view`).catch(() => {
      // Non-critical — resume tracking failing shouldn't block the learner.
    });
  }, [activeLesson?.id]);

  const progressNow = data?.enrollment.progress ?? 0;
  useEffect(() => {
    if (progressNow < 100) return;
    const key = `na_completion_seen:${courseId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return; // storage unavailable: skip the screen rather than show it on every visit
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowCompletion(true);
  }, [progressNow, courseId]);

  const handleSelectLesson = (lesson: Lesson) => setActiveLesson(lesson);

  const handleNavigateAssessment = (assessmentId: string) => {
    router.push(`/learner/courses/${courseId}/assessment/${assessmentId}`);
  };

  const handleComplete = async () => {
    if (!activeLesson) return;
    setIsCompleting(true);
    try {
      await apiPatch(`/api/progress/lesson/${activeLesson.id}/complete`);
      toast.success('Lesson marked as complete!');
      await load();
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Failed to mark lesson complete',
        { duration: 6000 }
      );
    } finally {
      setIsCompleting(false);
    }
  };

  const handleDownload = async (resource: Resource) => {
    setDownloading(resource.id);
    try {
      const response = await api.get(`/api/resources/${resource.id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = resource.name;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed. Please try again.', { duration: 6000 });
    } finally {
      setDownloading(null);
    }
  };

  const lessonIndex = useMemo(
    () => (data && activeLesson ? data.lessons.findIndex((l) => l.id === activeLesson.id) : -1),
    [data, activeLesson]
  );
  const moduleIndex = useMemo(
    () => (data && activeLesson ? data.modules.findIndex((m) => m.lessons.some((l) => l.id === activeLesson.id)) : -1),
    [data, activeLesson]
  );

  if (loadError) {
    return (
      <div className="min-h-screen bg-off flex items-center justify-center">
        <ErrorMessage
          message="We couldn’t load this course."
          onRetry={() => {
            setLoadError(false);
            setIsLoading(true);
            void load();
          }}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <PageSkeleton variant="focus" />
    );
  }

  if (!data || !activeLesson) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <p className="text-faint text-sm">No lessons available</p>
      </div>
    );
  }

  if (showCompletion) {
    return (
      <div className="min-h-screen bg-off">
        <LearnerNav
          backLabel="My dashboard"
          backHref="/learner/dashboard"
          centerContent={
            <>
              <span className="text-sm font-bold truncate max-w-[220px]">{data.course.title}</span>
              <span className="w-[140px] h-1.5 rounded-full bg-track overflow-hidden shrink-0">
                <span className="block h-full bg-success rounded-full" style={{ width: '100%' }} />
              </span>
              <span className="shrink-0 rounded-full bg-success-bg px-2.5 py-0.5 text-[13px] font-bold text-success-text">100% complete</span>
            </>
          }
        />
        <CourseCompletion
          course={{ id: data.course.id, slug: data.course.slug, title: data.course.title, thumbnail: data.course.thumbnail }}
          firstName={user?.name?.split(' ')[0] || 'there'}
          onClose={() => setShowCompletion(false)}
        />
      </div>
    );
  }

  const lessonNumber = lessonIndex + 1;
  const totalLessons = data.lessons.length;
  const completedCount = data.lessons.filter((l) => l.isCompleted).length;
  // Overall progress comes from the server: lessons AND module assessments
  // both count, so this matches the dashboard (a lessons-only figure would
  // read 100% while an assessment is still outstanding).
  const progressPercent = data.enrollment.progress;
  const quizPassed = activeLesson.quiz ? data.passedQuizIds.includes(activeLesson.quiz.id) : true;
  const hasVideo = !!(activeLesson.videoUrl || activeLesson.embedCode);
  const isBlockedByQuiz = !!activeLesson.quiz && !quizPassed;

  const prevLesson = lessonIndex > 0 ? data.lessons[lessonIndex - 1] : null;
  const nextLesson = lessonIndex < totalLessons - 1 ? data.lessons[lessonIndex + 1] : null;
  const canGoNext = !!nextLesson && (nextLesson.isUnlocked || nextLesson.isCompleted);

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    ...(activeLesson.resources.length > 0 ? [{ key: 'resources' as const, label: `Resources (${activeLesson.resources.length})` }] : []),
    ...(activeLesson.interactiveUrl ? [{ key: 'interactive' as const, label: 'Interactive' }] : []),
    ...(activeLesson.quiz ? [{ key: 'quiz' as const, label: 'Quiz' }] : []),
  ];

  const sidebarProps = {
    modules: data.modules,
    activeLesson,
    completedCount,
    totalLessons,
    progressPercent,
    onSelect: handleSelectLesson,
    onNavigateAssessment: handleNavigateAssessment,
  };

  return (
    <div className="min-h-screen bg-off">
      <LearnerNav
        backLabel="My dashboard"
        backHref="/learner/dashboard"
        centerContent={
          <>
            <span className="text-sm font-bold truncate max-w-[220px]">{data.course.title}</span>
            <span className="w-[140px] h-1.5 rounded-full bg-track overflow-hidden shrink-0">
              <span className="block h-full bg-accent rounded-full transition-all" style={{ width: `${progressPercent}%` }} />
            </span>
            <span className="text-[13px] font-bold text-body shrink-0">{progressPercent}%</span>
          </>
        }
      />

      <main className="max-w-[1440px] mx-auto p-6 flex gap-6 flex-wrap items-start">

        {/* ── Main content ── */}
        <div className="flex-[1_1_640px] min-w-0">

          {/* Mobile course-content trigger */}
          <div className="lg:hidden flex justify-end mb-3">
            <Sheet>
              <SheetTrigger className="inline-flex items-center gap-2 text-sm font-bold text-body border border-border-strong px-3 py-1.5 rounded-lg hover:bg-off transition-colors bg-white">
                <Menu className="h-4 w-4" />
                Course content
              </SheetTrigger>
              <SheetContent side="right" className="w-80 p-0 flex flex-col">
                <CourseContentSidebar {...sidebarProps} />
              </SheetContent>
            </Sheet>
          </div>

          {/* Video area — existing embed/video logic */}
          {hasVideo && (
            <div className="relative aspect-video rounded-[24px] overflow-hidden bg-ink">
              {activeLesson.embedCode ? (
                <div
                  className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full"
                  dangerouslySetInnerHTML={{ __html: activeLesson.embedCode }}
                />
              ) : activeLesson.videoUrl ? (
                (() => {
                  const embed = getVideoEmbed(activeLesson.videoUrl);
                  if (embed.type === 'native') {
                    return <video src={embed.src} controls className="absolute inset-0 w-full h-full" />;
                  }
                  return (
                    <iframe
                      src={embed.src}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      className="absolute inset-0 w-full h-full"
                      title="Lesson video"
                    />
                  );
                })()
              ) : null}
            </div>
          )}

          {/* Lesson header */}
          <div className="flex justify-between items-start gap-4 flex-wrap mt-[22px]">
            <div>
              <div className="text-xs font-bold tracking-[.1em] text-accent">
                {moduleIndex >= 0 ? `MODULE ${String(moduleIndex + 1).padStart(2, '0')} · ` : ''}LESSON {lessonNumber}
              </div>
              <h1 className="mt-1.5 text-[clamp(26px,3vw,34px)] tracking-[-0.03em] font-extrabold leading-tight">
                {activeLesson.title}
              </h1>
            </div>

            <div className="flex gap-2 shrink-0">
              <Button
                variant="outline-light"
                size="md"
                onClick={() => prevLesson && setActiveLesson(prevLesson)}
                disabled={!prevLesson}
                className="bg-white disabled:opacity-40"
              >
                ‹ Previous
              </Button>
              <Button
                variant="dark"
                size="md"
                onClick={() => nextLesson && setActiveLesson(nextLesson)}
                disabled={!canGoNext}
                className="disabled:opacity-40"
              >
                Next ›
              </Button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 border-b-[1.5px] border-border mt-6 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`text-[15px] font-semibold px-4 py-3.5 -mb-[1.5px] border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === t.key ? 'text-ink border-accent' : 'text-faint border-transparent hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="bg-white border border-border rounded-b-[22px] p-[26px]">
            {activeTab === 'overview' && (
              <>
                {activeLesson.description && (
                  <p className="text-base leading-[1.7] text-body">{activeLesson.description}</p>
                )}
                {activeLesson.keyTakeaways.length > 0 && (
                  <>
                    <h2 className="mt-6 text-lg font-extrabold">Key takeaways</h2>
                    <div className="flex flex-col gap-2.5 mt-3">
                      {activeLesson.keyTakeaways.map((t, i) => (
                        <div key={i} className="flex gap-2.5 text-[15px] text-body">
                          <span className="flex-none size-[22px] rounded-full bg-mint text-success-text grid place-items-center text-xs font-extrabold">
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                          {t}
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {!activeLesson.description && activeLesson.keyTakeaways.length === 0 && (
                  <p className="text-sm text-faint">Nothing to show yet for this lesson.</p>
                )}
              </>
            )}

            {activeTab === 'resources' && (
              <div className="flex flex-col gap-2.5">
                {activeLesson.resources.map((r) => (
                  <div key={r.id} className="flex items-center gap-3.5 border border-border rounded-2xl px-4 py-3.5">
                    <span className="size-11 rounded-xl bg-butter grid place-items-center text-[11px] font-extrabold text-warning-text shrink-0">
                      {fileExtLabel(r.name, r.fileType)}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[15px] truncate">{r.name}</div>
                      <div className="text-[13px] text-subtle">{formatFileSize(r.fileSize)}</div>
                    </div>
                    <Button
                      variant="outline-light"
                      size="sm"
                      onClick={() => handleDownload(r)}
                      disabled={downloading === r.id}
                      className="bg-white"
                    >
                      {downloading === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      Download
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'interactive' && activeLesson.interactiveUrl && (
              <div className="w-full rounded-[18px] overflow-hidden" style={{ minHeight: 320 }}>
                <InteractivePlayer lessonId={activeLesson.id} interactiveUrl={activeLesson.interactiveUrl} />
              </div>
            )}

            {activeTab === 'quiz' && activeLesson.quiz && (
              <div className="flex gap-[18px] items-center flex-wrap bg-tint rounded-[18px] p-[22px]">
                <span className="size-14 rounded-2xl bg-white grid place-items-center text-accent shrink-0">
                  <HelpCircle className="h-6 w-6" />
                </span>
                <div className="flex-[1_1_260px]">
                  <div className="font-extrabold text-lg">{activeLesson.quiz.title}</div>
                  <div className="flex gap-1.5 flex-wrap mt-2">
                    <span className="bg-white rounded-full px-2.5 py-1 text-xs font-semibold">
                      {activeLesson.quiz._count.questions} question{activeLesson.quiz._count.questions !== 1 ? 's' : ''}
                    </span>
                    <span className="bg-white rounded-full px-2.5 py-1 text-xs font-semibold">Pass mark {activeLesson.quiz.passMark}%</span>
                    {activeLesson.quiz.timeLimitMinutes && (
                      <span className="bg-white rounded-full px-2.5 py-1 text-xs font-semibold">{activeLesson.quiz.timeLimitMinutes} min limit</span>
                    )}
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${quizPassed ? 'bg-success-bg text-success-text' : 'bg-warning-bg text-warning-text'}`}>
                      {quizPassed ? 'Passed' : 'Not attempted'}
                    </span>
                  </div>
                </div>
                <Link
                  href={`/learner/courses/${courseId}/quiz/${activeLesson.id}`}
                  className={buttonVariants({ variant: 'primary', size: 'md' })}
                >
                  {quizPassed ? 'Retake quiz' : 'Start quiz'}
                </Link>
              </div>
            )}
          </div>

          {/* Completion bar */}
          <div className="mt-[18px] bg-white border border-border rounded-[20px] px-5 py-4 flex items-center gap-3.5 flex-wrap">
            {isBlockedByQuiz && (
              <div className="flex-[1_1_260px] flex gap-2.5 items-center">
                <span className="size-[30px] rounded-full bg-warning-bg text-warning-text grid place-items-center font-extrabold text-[13px] shrink-0">
                  <AlertCircle className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm text-body">Pass the quiz to complete this lesson and unlock the next one.</span>
              </div>
            )}
            <Button
              variant="dark"
              size="md"
              onClick={handleComplete}
              disabled={activeLesson.isCompleted || isCompleting || isBlockedByQuiz}
              className={`ml-auto ${
                activeLesson.isCompleted
                  ? 'bg-success-bg text-success-text cursor-default disabled:opacity-100'
                  : isBlockedByQuiz
                  ? 'bg-track text-faint cursor-not-allowed disabled:opacity-100'
                  : ''
              }`}
            >
              {activeLesson.isCompleted ? '✓ Lesson completed' : isCompleting ? 'Saving…' : 'Mark as complete'}
            </Button>
          </div>
        </div>

        {/* ── Right sidebar (desktop only) ── */}
        <aside className="hidden lg:flex flex-col flex-[0_1_360px] min-w-[300px] sticky top-[80px] bg-white border border-border rounded-card overflow-hidden max-h-[calc(100vh-104px)]">
          <CourseContentSidebar {...sidebarProps} />
        </aside>

      </main>
    </div>
  );
}

// ─── Page export ──────────────────────────────────────────────────────────────

export default function LearnPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <LearnPageContent />
    </RequireAuth>
  );
}
