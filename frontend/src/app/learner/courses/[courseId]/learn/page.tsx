'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle, Lock, PlayCircle, Download, Loader2,
  ChevronLeft, Clock, AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import H5PPlayer from '@/components/course/H5PPlayer';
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

function getFileExtensionLabel(filename: string, mimeType: string): string {
  const extFromName = filename.split('.').pop();
  if (extFromName && extFromName.length <= 5) {
    return extFromName.toUpperCase();
  }
  const mimeSegment = mimeType.split('/').pop() || 'FILE';
  return mimeSegment.split('.').pop()!.toUpperCase().slice(0, 5);
}

function getVideoEmbed(url: string): { type: 'youtube' | 'vimeo' | 'native'; src: string } {
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/);
  if (ytMatch) return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  return { type: 'native', src: url };
}

// ─── Inner page ───────────────────────────────────────────────────────────────

function LearnPageContent() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = params.courseId;

  const [data, setData] = useState<LearningData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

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
        return (
          fresh.lessons.find((l) => l.isUnlocked && !l.isCompleted) ??
          fresh.lessons.find((l) => l.isUnlocked) ??
          fresh.lessons[0] ??
          null
        );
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

  // Derived values
  const lessonIndex = data.lessons.findIndex((l) => l.id === activeLesson.id);
  const lessonNumber = lessonIndex + 1;
  const totalLessons = data.lessons.length;
  const completedCount = data.lessons.filter((l) => l.isCompleted).length;
  const progress = Math.round(data.enrollment.progress);
  const quizPassed = activeLesson.quiz
    ? data.passedQuizIds.includes(activeLesson.quiz.id)
    : true;
  const canComplete = !activeLesson.quiz || quizPassed;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Top nav */}
      <div className="bg-white border-b border-[#E2E8F0] sticky top-0 z-30">
        <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-3 h-12">
          <button
            onClick={() => router.push('/learner/dashboard')}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0D0F1F] transition-colors shrink-0"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            My dashboard
          </button>
          <span className="text-slate-200 shrink-0">|</span>
          <p className="text-sm font-medium text-[#0D0F1F] truncate">{data.course.title}</p>
        </div>
      </div>

      {/* Two-column grid */}
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_0.95fr] gap-6 items-start">

          {/* ── LEFT COLUMN ── */}
          <div className="flex flex-col gap-5">

            {/* 1. Lesson header card */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              {/* Header row */}
              <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E2E8F0]">
                <div>
                  <h1 className="text-xl font-bold text-[#0D0F1F] leading-snug">
                    {activeLesson.title}
                  </h1>
                  <p className="text-sm text-slate-400 mt-0.5">
                    Lesson {lessonNumber} of {totalLessons}
                  </p>
                </div>
                {activeLesson.isCompleted ? (
                  <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold">
                    <CheckCircle className="h-3.5 w-3.5" />
                    Completed
                  </span>
                ) : (
                  <span className="shrink-0 inline-flex items-center px-3 py-1 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold">
                    {progress}% complete
                  </span>
                )}
              </div>

              {/* Video + description */}
              <div className="p-5">
                <div className="rounded-2xl bg-slate-900 overflow-hidden">
                  <div className="aspect-video relative">
                    {activeLesson.embedCode ? (
                      <div
                        className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full"
                        dangerouslySetInnerHTML={{ __html: activeLesson.embedCode }}
                      />
                    ) : activeLesson.videoUrl ? (
                      (() => {
                        const embed = getVideoEmbed(activeLesson.videoUrl);
                        if (embed.type === 'native') {
                          return (
                            <video
                              src={embed.src}
                              controls
                              className="absolute inset-0 w-full h-full"
                            />
                          );
                        }
                        return (
                          <iframe
                            src={embed.src}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="absolute inset-0 w-full h-full"
                            title="Lesson video"
                          />
                        );
                      })()
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                        <PlayCircle className="h-12 w-12 text-white/30" />
                        <p className="text-sm text-white/50">No video added for this lesson</p>
                      </div>
                    )}
                  </div>
                </div>

                {activeLesson.description && (
                  <div className="mt-4 text-[15px] text-slate-600 leading-relaxed space-y-2">
                    {activeLesson.description
                      .split('\n')
                      .filter(Boolean)
                      .map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Resources card */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#0D0F1F]">Lesson Resources</h2>
                  <p className="text-sm text-slate-400 mt-0.5">Download materials for this lesson</p>
                </div>
                {activeLesson.resources.length > 0 && (
                  <span className="hidden sm:inline-flex shrink-0 items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold">
                    {activeLesson.resources.length} file{activeLesson.resources.length !== 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {activeLesson.resources.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {activeLesson.resources.map((resource) => (
                    <div
                      key={resource.id}
                      className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] px-4 py-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0D0F1F] truncate">{resource.name}</p>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 text-[10px] font-bold tracking-wide">
                          {getFileExtensionLabel(resource.name, resource.fileType)}
                        </span>
                      </div>
                      <button
                        onClick={() => handleDownload(resource)}
                        disabled={downloading === resource.id}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0D0F1F] text-white text-xs font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50"
                      >
                        {downloading === resource.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-[#E2E8F0] rounded-xl">
                  <p className="text-sm text-slate-400">No resources available</p>
                  <p className="text-xs text-slate-300 mt-1">Resources will appear here when added</p>
                </div>
              )}
            </div>

            {/* 3. H5P card */}
            {activeLesson.h5pUrl && (
              <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#0D0F1F]">Activity</h2>
                    <p className="text-sm text-slate-400 mt-0.5">
                      Complete the interactive activity below
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                    H5P
                  </span>
                </div>
                <H5PPlayer h5pUrl={activeLesson.h5pUrl} />
              </div>
            )}

            {/* 4. Quiz card */}
            {activeLesson.quiz && (
              <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#0D0F1F]">Lesson Quiz</h2>
                    <p className="text-sm text-slate-400 mt-0.5">
                      Pass this quiz to complete the lesson
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                        {activeLesson.quiz._count.questions} question
                        {activeLesson.quiz._count.questions !== 1 ? 's' : ''}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                        Pass mark: {activeLesson.quiz.passMark}%
                      </span>
                      {quizPassed ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold">
                          Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-semibold">
                          Not attempted
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    href={`/learner/courses/${courseId}/quiz/${activeLesson.id}`}
                    className="shrink-0 inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors"
                  >
                    {quizPassed ? 'Review / Retry Quiz' : 'Attempt Quiz'}
                  </Link>
                </div>
              </div>
            )}

          </div>

          {/* ── RIGHT COLUMN ── */}
          <div className="flex flex-col gap-5">

            {/* 1. Course Progress card */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5">
              <h2 className="text-base font-semibold text-[#0D0F1F] mb-4">Course Progress</h2>

              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-slate-500">
                  {completedCount} of {totalLessons} lessons completed
                </span>
                <span className="text-sm font-bold text-[#2563EB]">{progress}%</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
                <div
                  className="h-full bg-[#2563EB] rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <button
                onClick={handleComplete}
                disabled={activeLesson.isCompleted || !canComplete || isCompleting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D0F1F] text-white text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isCompleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {activeLesson.isCompleted
                  ? 'Lesson Completed'
                  : isCompleting
                  ? 'Saving...'
                  : 'Mark Lesson Complete'}
              </button>

              {activeLesson.quiz && !quizPassed && (
                <div className="mt-3 flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-100">
                  <AlertCircle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700">
                    Pass the lesson quiz before marking this lesson complete.
                  </p>
                </div>
              )}

              <div className="mt-3 flex items-start gap-2 px-3 py-2.5 rounded-lg bg-slate-50">
                <Clock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-500">
                  Complete this lesson to unlock the next lesson.
                </p>
              </div>
            </div>

            {/* 2. Lesson List card */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-base font-semibold text-[#0D0F1F]">Lesson List</h2>
              </div>
              <div className="p-2">
                {data.lessons.map((lesson) => {
                  const isActive = lesson.id === activeLesson.id;
                  const isClickable = lesson.isUnlocked || lesson.isCompleted;

                  return (
                    <button
                      key={lesson.id}
                      onClick={() => isClickable && setActiveLesson(lesson)}
                      disabled={!isClickable}
                      className={[
                        'w-full text-left px-4 py-3 rounded-xl flex items-start gap-3 transition-colors mb-1 last:mb-0',
                        isActive
                          ? 'bg-slate-50 border border-slate-900'
                          : lesson.isCompleted
                          ? 'bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                          : !isClickable
                          ? 'opacity-60 cursor-not-allowed bg-slate-50/50 border border-transparent'
                          : 'bg-white border border-transparent hover:bg-slate-50 cursor-pointer',
                      ].join(' ')}
                    >
                      <div className="flex-1 min-w-0">
                        <p
                          className={[
                            'text-sm leading-snug font-medium',
                            isActive
                              ? 'text-[#0D0F1F]'
                              : lesson.isCompleted
                              ? 'text-emerald-800'
                              : !isClickable
                              ? 'text-slate-400'
                              : 'text-[#334155]',
                          ].join(' ')}
                        >
                          {lesson.order}. {lesson.title}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5 truncate">
                          {lesson.description || 'No description'}
                        </p>
                      </div>
                      <span
                        className={[
                          'shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 whitespace-nowrap',
                          isActive
                            ? 'bg-slate-900 text-white'
                            : lesson.isCompleted
                            ? 'bg-emerald-100 text-emerald-700'
                            : !isClickable
                            ? 'bg-slate-100 text-slate-400'
                            : 'bg-blue-50 text-blue-600',
                        ].join(' ')}
                      >
                        {isActive ? (
                          'Current'
                        ) : lesson.isCompleted ? (
                          <>
                            <CheckCircle className="h-3 w-3" />
                            Completed
                          </>
                        ) : !isClickable ? (
                          <>
                            <Lock className="h-3 w-3" />
                            Locked
                          </>
                        ) : (
                          'Unlocked'
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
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
