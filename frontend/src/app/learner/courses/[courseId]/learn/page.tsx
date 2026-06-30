'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle, Lock, Play, FileQuestion,
  Menu, ChevronLeft, Download, Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import { apiGet, apiPatch } from '@/lib/api';
import api from '@/lib/api';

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
  isCompleted: boolean;
  isUnlocked: boolean;
}

interface Course {
  id: string;
  title: string;
}

interface Enrollment {
  id: string;
  progress: number;
}

interface LearningData {
  course: Course;
  lessons: Lesson[];
  enrollment: Enrollment;
  passedQuizIds: string[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getVideoEmbed(url: string): { type: 'youtube' | 'vimeo' | 'native'; src: string } {
  const ytMatch = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/
  );
  if (ytMatch) {
    return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }
  return { type: 'native', src: url };
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

// ─── Sidebar lesson list ──────────────────────────────────────────────────────

interface SidebarProps {
  course: Course;
  lessons: Lesson[];
  enrollment: Enrollment;
  activeLessonId: string;
  onSelect: (lesson: Lesson) => void;
}

function LessonSidebar({ course, lessons, enrollment, activeLessonId, onSelect }: SidebarProps) {
  const progress = Math.round(enrollment.progress);

  return (
    <div className="flex flex-col h-full">
      {/* Course title + progress */}
      <div className="px-4 py-4 border-b border-[#E2E8F0]">
        <p className="text-sm font-bold text-[#0D0F1F] leading-tight mb-3">{course.title}</p>
        <div className="flex items-center gap-2">
          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-[#2563EB] tabular-nums shrink-0">{progress}%</span>
        </div>
      </div>

      {/* Lesson list */}
      <div className="flex-1 overflow-y-auto py-2">
        {lessons.map((lesson) => {
          const isActive = lesson.id === activeLessonId;
          const isClickable = lesson.isUnlocked || lesson.isCompleted;

          let StatusIcon: React.ElementType;
          let iconColor: string;
          if (lesson.isCompleted) {
            StatusIcon = CheckCircle;
            iconColor = 'text-emerald-500';
          } else if (lesson.isUnlocked) {
            StatusIcon = Play;
            iconColor = 'text-[#2563EB]';
          } else {
            StatusIcon = Lock;
            iconColor = 'text-slate-300';
          }

          return (
            <button
              key={lesson.id}
              onClick={() => isClickable && onSelect(lesson)}
              disabled={!isClickable}
              className={[
                'w-full text-left px-4 py-3 flex items-start gap-3 transition-colors',
                isActive
                  ? 'border-l-2 border-[#2563EB] bg-blue-50/70'
                  : 'border-l-2 border-transparent',
                isClickable
                  ? 'hover:bg-slate-50 cursor-pointer'
                  : 'cursor-not-allowed opacity-60',
              ].join(' ')}
            >
              <StatusIcon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                <p className={`text-sm leading-snug truncate ${isActive ? 'font-semibold text-[#0D0F1F]' : 'text-[#334155]'}`}>
                  {lesson.order}. {lesson.title}
                </p>
                {lesson.quiz && (
                  <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-medium text-[#94A3B8]">
                    <FileQuestion className="h-3 w-3" />
                    Quiz
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Video player ─────────────────────────────────────────────────────────────

function VideoPlayer({ videoUrl, embedCode }: { videoUrl: string | null; embedCode: string | null }) {
  if (embedCode) {
    return (
      <div
        className="w-full aspect-video rounded-xl overflow-hidden bg-black"
        dangerouslySetInnerHTML={{ __html: embedCode }}
      />
    );
  }

  if (videoUrl) {
    const embed = getVideoEmbed(videoUrl);

    if (embed.type === 'native') {
      return (
        <video
          src={embed.src}
          controls
          className="w-full aspect-video rounded-xl bg-black"
        />
      );
    }

    return (
      <iframe
        src={embed.src}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="w-full aspect-video rounded-xl"
        title="Lesson video"
      />
    );
  }

  return (
    <div className="w-full aspect-video rounded-xl bg-slate-100 flex items-center justify-center">
      <p className="text-sm text-slate-400">No video for this lesson</p>
    </div>
  );
}

// ─── Main lesson content ──────────────────────────────────────────────────────

interface LessonContentProps {
  lesson: Lesson;
  courseId: string;
  passedQuizIds: string[];
  onComplete: () => void;
}

function LessonContent({ lesson, courseId, passedQuizIds, onComplete }: LessonContentProps) {
  const [isCompleting, setIsCompleting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const quizPassed = lesson.quiz ? passedQuizIds.includes(lesson.quiz.id) : true;
  const canComplete = !lesson.quiz || quizPassed;

  const handleComplete = async () => {
    setIsCompleting(true);
    try {
      await apiPatch(`/api/progress/lesson/${lesson.id}/complete`);
      toast.success('Lesson marked as complete!');
      onComplete();
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'Failed to mark lesson complete'
      );
    } finally {
      setIsCompleting(false);
    }
  };

  const handleDownload = async (resource: Resource) => {
    setDownloading(resource.id);
    try {
      const response = await api.get(`/api/resources/${resource.id}/download`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = resource.name;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed. Please try again.');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Lesson title */}
      <h1 className="text-2xl font-bold text-[#0D0F1F]">{lesson.title}</h1>

      {/* Video */}
      <VideoPlayer videoUrl={lesson.videoUrl} embedCode={lesson.embedCode} />

      {/* Description */}
      {lesson.description && (
        <div className="text-[15px] text-slate-600 leading-relaxed space-y-3">
          {lesson.description.split('\n').filter(Boolean).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}

      {/* H5P interactive content */}
      {lesson.h5pUrl && (
        <div>
          <h2 className="text-base font-semibold text-[#0D0F1F] mb-3">Interactive content</h2>
          <iframe
            src={`${apiBaseUrl}${lesson.h5pUrl}`}
            className="w-full rounded-xl border border-[#E2E8F0]"
            style={{ height: 600 }}
            title="Interactive content"
            allowFullScreen
          />
        </div>
      )}

      {/* Resources */}
      {lesson.resources.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-[#0D0F1F] mb-3">Resources</h2>
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
            {lesson.resources.map((resource) => (
              <div key={resource.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#0D0F1F] truncate">{resource.name}</p>
                  <p className="text-xs text-[#94A3B8]">
                    {resource.fileType.toUpperCase()} - {formatFileSize(resource.fileSize)}
                  </p>
                </div>
                <button
                  onClick={() => handleDownload(resource)}
                  disabled={downloading === resource.id}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2563EB] border border-[#2563EB] rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                >
                  {downloading === resource.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  Download
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiz section */}
      {lesson.quiz && (
        <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#0D0F1F] mb-1">{lesson.quiz.title}</h2>
              <p className="text-sm text-slate-500">
                {lesson.quiz._count.questions} questions - Pass mark: {lesson.quiz.passMark}%
                {lesson.quiz.timeLimitMinutes && ` - ${lesson.quiz.timeLimitMinutes} min limit`}
              </p>
            </div>
            <a
              href={`/learner/courses/${courseId}/quiz/${lesson.id}`}
              className="shrink-0 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors"
            >
              {quizPassed ? 'Retake quiz' : 'Start quiz'}
            </a>
          </div>
          {quizPassed && (
            <p className="mt-3 text-sm text-emerald-600 font-medium flex items-center gap-1.5">
              <CheckCircle className="h-4 w-4" />
              Quiz passed
            </p>
          )}
        </div>
      )}

      {/* Bottom action bar */}
      <div className="pt-2 pb-6">
        {lesson.isCompleted ? (
          <div className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-sm">
            <CheckCircle className="h-4 w-4" />
            Completed
          </div>
        ) : (
          <div>
            <button
              onClick={handleComplete}
              disabled={!canComplete || isCompleting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#2563EB] text-white font-semibold text-sm hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto justify-center"
            >
              {isCompleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Mark as complete
            </button>
            {!canComplete && (
              <p className="mt-2 text-xs text-slate-400">
                Pass the quiz to complete this lesson
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Inner page ───────────────────────────────────────────────────────────────

function LearnPageContent() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = params.courseId;

  const [data, setData] = useState<LearningData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<LearningData>(`/api/progress/course/${courseId}`);
      const fresh = res.data;
      setData(fresh);

      // Keep the same active lesson if possible (after refetch), else pick first unlocked
      setActiveLesson((prev) => {
        if (prev) {
          const updated = fresh.lessons.find((l) => l.id === prev.id);
          return updated ?? fresh.lessons.find((l) => l.isUnlocked) ?? fresh.lessons[0] ?? null;
        }
        return fresh.lessons.find((l) => l.isUnlocked && !l.isCompleted)
          ?? fresh.lessons.find((l) => l.isUnlocked)
          ?? fresh.lessons[0]
          ?? null;
      });
      setIsLoading(false);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        toast.error('You must enroll in this course to access it');
        router.push('/catalog');
      } else {
        toast.error('Failed to load course');
        setIsLoading(false);
      }
    }
  }, [courseId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (!data || !activeLesson) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <p className="text-slate-400 text-sm">No lessons available</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top bar (mobile only) */}
      <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-white border-b border-[#E2E8F0] sticky top-0 z-30">
        <button
          onClick={() => router.back()}
          className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
        >
          <ChevronLeft className="h-5 w-5 text-slate-600" />
        </button>
        <h2 className="flex-1 text-sm font-semibold text-[#0D0F1F] truncate">{activeLesson.title}</h2>
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
        >
          <Menu className="h-5 w-5 text-slate-600" />
        </button>
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 bg-white h-full shadow-xl overflow-hidden flex flex-col z-50">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E8F0]">
              <span className="text-sm font-semibold text-[#0D0F1F]">Lessons</span>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-slate-400"
              >
                x
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <LessonSidebar
                course={data.course}
                lessons={data.lessons}
                enrollment={data.enrollment}
                activeLessonId={activeLesson.id}
                onSelect={(lesson) => { setActiveLesson(lesson); setSidebarOpen(false); }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Desktop layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden lg:flex flex-col w-72 xl:w-80 bg-white border-r border-[#E2E8F0] h-screen sticky top-0 overflow-hidden shrink-0">
          {/* Back link */}
          <div className="px-4 py-3 border-b border-[#E2E8F0]">
            <button
              onClick={() => router.push('/learner/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              My dashboard
            </button>
          </div>
          <div className="flex-1 overflow-hidden">
            <LessonSidebar
              course={data.course}
              lessons={data.lessons}
              enrollment={data.enrollment}
              activeLessonId={activeLesson.id}
              onSelect={setActiveLesson}
            />
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <LessonContent
              lesson={activeLesson}
              courseId={courseId}
              passedQuizIds={data.passedQuizIds}
              onComplete={load}
            />
          </div>
        </main>
      </div>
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
