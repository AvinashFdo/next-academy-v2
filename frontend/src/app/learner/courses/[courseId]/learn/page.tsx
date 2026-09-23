'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle, Lock, PlayCircle, Download, Loader2,
  AlertCircle, Paperclip, Box, FileQuestion,
  Circle, Menu, ChevronDown, BookOpen,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'framer-motion';
import RequireAuth from '@/components/auth/RequireAuth';
import InteractivePlayer from '@/components/course/InteractivePlayer';
import LearnerNav from '@/components/learner/LearnerNav';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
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
  interactiveUrl: string | null;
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

// ─── Accordion section wrapper ────────────────────────────────────────────────

function AccordionSection({
  sectionKey,
  title,
  icon: Icon,
  iconBg,
  iconColor,
  headerBg,
  titleColor,
  chevronColor,
  isOpen,
  onToggle,
  sectionRef,
  children,
}: {
  sectionKey: string;
  title: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  headerBg: string;
  titleColor: string;
  chevronColor: string;
  isOpen: boolean;
  onToggle: (key: string) => void;
  sectionRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  return (
    <div ref={sectionRef} className="border-b border-[#E2E8F0] last:border-b-0">
      <button
        onClick={() => onToggle(sectionKey)}
        className={`w-full flex items-center justify-between px-6 py-4 ${headerBg} transition-colors text-left`}
      >
        <div className="flex items-center gap-3">
          <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>
            <Icon className={`h-4 w-4 ${iconColor}`} />
          </div>
          <span className={`text-sm font-semibold ${titleColor}`}>{title}</span>
        </div>
        <ChevronDown
          className={`h-4 w-4 ${chevronColor} transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key={sectionKey}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="bg-white px-6 pt-4 pb-6">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Lesson sidebar (shared between desktop and mobile Sheet) ─────────────────

function LessonList({
  lessons,
  activeLesson,
  onSelect,
}: {
  lessons: Lesson[];
  activeLesson: Lesson;
  onSelect: (lesson: Lesson) => void;
}) {
  return (
    <>
      {lessons.map((lesson) => {
        const isActive = lesson.id === activeLesson.id;
        const isClickable = lesson.isUnlocked || lesson.isCompleted;

        let statusIcon: React.ReactNode;
        let iconClass: string;
        if (lesson.isCompleted) {
          statusIcon = <CheckCircle className="h-3.5 w-3.5" />;
          iconClass = 'bg-green-100 text-green-600';
        } else if (isActive) {
          statusIcon = <PlayCircle className="h-3.5 w-3.5" />;
          iconClass = 'bg-blue-100 text-blue-600';
        } else if (!isClickable) {
          statusIcon = <Lock className="h-3.5 w-3.5" />;
          iconClass = 'bg-slate-100 text-slate-400';
        } else {
          statusIcon = <Circle className="h-3.5 w-3.5" />;
          iconClass = 'bg-slate-100 text-slate-500';
        }

        return (
          <button
            key={lesson.id}
            onClick={() => isClickable && onSelect(lesson)}
            disabled={!isClickable}
            className={[
              'w-full text-left px-4 py-3 flex items-start gap-3 transition-colors',
              isActive ? 'bg-blue-50 border-r-2 border-[#2563EB]' : 'hover:bg-slate-50',
              !isClickable ? 'pointer-events-none opacity-60' : 'cursor-pointer',
            ].join(' ')}
          >
            <span className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${iconClass}`}>
              {statusIcon}
            </span>
            <div className="flex-1 min-w-0">
              <p className={[
                'text-sm leading-snug',
                isActive || lesson.isCompleted ? 'font-medium' : '',
                !isClickable ? 'text-slate-400' : 'text-[#0D0F1F]',
              ].join(' ')}>
                {lesson.order}. {lesson.title}
                {lesson.quiz && (
                  <FileQuestion className="inline ml-1.5 h-3 w-3 text-slate-400" />
                )}
              </p>
            </div>
          </button>
        );
      })}
    </>
  );
}

// ─── Sidebar card content (shared between desktop and mobile Sheet) ───────────

function SidebarContent({
  lessons,
  activeLesson,
  completedCount,
  totalLessons,
  progressPercent,
  quizPassed,
  isCompleting,
  onSelect,
  onComplete,
}: {
  lessons: Lesson[];
  activeLesson: Lesson;
  completedCount: number;
  totalLessons: number;
  progressPercent: number;
  quizPassed: boolean;
  isCompleting: boolean;
  onSelect: (lesson: Lesson) => void;
  onComplete: () => void;
}) {
  return (
    <>
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#E2E8F0] shrink-0">
        <p className="text-sm font-semibold text-[#0D0F1F]">Course content</p>
        <p className="text-xs text-slate-400 mt-0.5">
          {completedCount} of {totalLessons} lessons completed
        </p>
      </div>

      {/* Progress bar */}
      <div className="px-5 pt-4 pb-4 border-b border-[#E2E8F0] shrink-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-slate-400">Your progress</span>
          <span className={`text-xs font-semibold ${
            progressPercent >= 100 ? 'text-green-600' : 'text-[#2563EB]'
          }`}>
            {progressPercent}%
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-100">
          <div
            className={`h-1.5 rounded-full transition-all ${
              progressPercent >= 100 ? 'bg-green-400' : 'bg-[#2563EB]'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Lesson list */}
      <div className="flex-1 overflow-y-auto">
        <LessonList
          lessons={lessons}
          activeLesson={activeLesson}
          onSelect={onSelect}
        />
      </div>

      {/* Mark complete */}
      <div className="px-5 py-4 border-t border-[#E2E8F0] shrink-0">
        {activeLesson.quiz && !quizPassed && (
          <div className="flex items-start gap-2 mb-3 p-3 rounded-lg bg-amber-50 border border-amber-100">
            <AlertCircle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              Pass the quiz to complete this lesson
            </p>
          </div>
        )}
        <button
          onClick={onComplete}
          disabled={activeLesson.isCompleted || isCompleting || (!!activeLesson.quiz && !quizPassed)}
          className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-colors ${
            activeLesson.isCompleted
              ? 'bg-green-50 text-green-700 cursor-default'
              : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-50 disabled:cursor-not-allowed'
          }`}
        >
          {activeLesson.isCompleted
            ? '✓ Lesson completed'
            : isCompleting
              ? 'Saving...'
              : 'Mark as complete'}
        </button>
      </div>
    </>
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
  const [isCompleting, setIsCompleting] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set<string>());

  const toggleSection = (key: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const sectionRefs = {
    about: useRef<HTMLDivElement>(null),
    video: useRef<HTMLDivElement>(null),
    resources: useRef<HTMLDivElement>(null),
    interactive: useRef<HTMLDivElement>(null),
    quiz: useRef<HTMLDivElement>(null),
  };

  const scrollToSection = (key: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setTimeout(() => {
      sectionRefs[key as keyof typeof sectionRefs]?.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 100);
  };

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
        toast.error('You must enroll in this course to access it', { duration: 6000 });
        router.push('/catalog');
      } else {
        toast.error('Failed to load course', { duration: 6000 });
        setIsLoading(false);
      }
    }
  }, [courseId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    if (!activeLesson) return;
    const sections = new Set<string>();
    if (activeLesson.description) sections.add('about');
    if (activeLesson.videoUrl || activeLesson.embedCode) sections.add('video');
    if (activeLesson.resources.length > 0) sections.add('resources');
    if (activeLesson.interactiveUrl) sections.add('interactive');
    if (activeLesson.quiz) sections.add('quiz');
    setOpenSections(sections);
  }, [activeLesson?.id]);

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
      toast.error('Download failed. Please try again.', { duration: 6000 });
    } finally {
      setDownloading(null);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0D0F1F] flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (!data || !activeLesson) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <p className="text-slate-400 text-sm">No lessons available</p>
      </div>
    );
  }

  // Derived values
  const lessonIndex = data.lessons.findIndex((l) => l.id === activeLesson.id);
  const lessonNumber = lessonIndex + 1;
  const totalLessons = data.lessons.length;
  const completedCount = data.lessons.filter((l) => l.isCompleted).length;
  const progressPercent = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
  const quizPassed = activeLesson.quiz
    ? data.passedQuizIds.includes(activeLesson.quiz.id)
    : true;
  const hasVideo = !!(activeLesson.videoUrl || activeLesson.embedCode);

  const sidebarProps = {
    lessons: data.lessons,
    activeLesson,
    completedCount,
    totalLessons,
    progressPercent,
    quizPassed,
    isCompleting,
    onSelect: setActiveLesson,
    onComplete: handleComplete,
  };

  return (
    <div className="min-h-screen bg-slate-50">

      <LearnerNav
        backLabel="My Dashboard"
        backHref="/learner/dashboard"
        centerContent={
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm text-slate-500 truncate max-w-xs">
              {data.course.title}
            </span>
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-32 h-1.5 rounded-full bg-slate-100">
                <div
                  className={`h-1.5 rounded-full transition-all ${
                    progressPercent >= 100
                      ? 'bg-green-400'
                      : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-slate-600">
                {progressPercent}%
              </span>
            </div>
          </div>
        }
      />

      {/* ── Main layout ── */}
      <div className="px-6 py-6 flex gap-6">

        {/* ── Left column (main content) ── */}
        <div className="flex-1 min-w-0 flex flex-col">

          {/* Mobile course content trigger */}
          <div className="lg:hidden flex justify-end px-6 pt-4">
            <Sheet>
              <SheetTrigger className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] border border-[#E2E8F0] px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors">
                <Menu className="h-4 w-4" />
                Course content
              </SheetTrigger>
              <SheetContent side="right" className="w-80 p-0 flex flex-col">
                <SidebarContent {...sidebarProps} />
              </SheetContent>
            </Sheet>
          </div>

          {/* Lesson header */}
          <div className="px-6 py-5 mb-4">
            <h1 className="text-2xl font-bold text-[#0D0F1F] tracking-tight">
              {activeLesson.title}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Lesson {lessonNumber} of {totalLessons}
            </p>
          </div>

          {/* Navigation pills */}
          <div className="flex flex-wrap gap-2 px-6 mb-3">
            {activeLesson.description && (
              <button
                onClick={() => scrollToSection('about')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  openSections.has('about')
                    ? 'bg-slate-100 border-slate-300 text-[#0D0F1F]'
                    : 'bg-white border-[#E2E8F0] text-slate-500 hover:border-slate-300 hover:text-[#0D0F1F]'
                }`}
              >
                <BookOpen className="h-3 w-3" />
                About
              </button>
            )}
            {hasVideo && (
              <button
                onClick={() => scrollToSection('video')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  openSections.has('video')
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-[#E2E8F0] text-slate-500 hover:border-blue-200 hover:text-blue-600'
                }`}
              >
                <PlayCircle className="h-3 w-3" />
                Video
              </button>
            )}
            {activeLesson.resources.length > 0 && (
              <button
                onClick={() => scrollToSection('resources')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  openSections.has('resources')
                    ? 'bg-amber-50 border-amber-200 text-amber-700'
                    : 'bg-white border-[#E2E8F0] text-slate-500 hover:border-amber-200 hover:text-amber-600'
                }`}
              >
                <Paperclip className="h-3 w-3" />
                Resources
              </button>
            )}
            {activeLesson.interactiveUrl && (
              <button
                onClick={() => scrollToSection('interactive')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  openSections.has('interactive')
                    ? 'bg-purple-50 border-purple-200 text-purple-700'
                    : 'bg-white border-[#E2E8F0] text-slate-500 hover:border-purple-200 hover:text-purple-600'
                }`}
              >
                <Box className="h-3 w-3" />
                Interactive
              </button>
            )}
            {activeLesson.quiz && (
              <button
                onClick={() => scrollToSection('quiz')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                  openSections.has('quiz')
                    ? 'bg-green-50 border-green-200 text-green-700'
                    : 'bg-white border-[#E2E8F0] text-slate-500 hover:border-green-200 hover:text-green-600'
                }`}
              >
                <FileQuestion className="h-3 w-3" />
                Quiz
              </button>
            )}
          </div>

          {/* Accordion card */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden">

            {/* Section 1: About this lesson */}
            {activeLesson.description && (
              <AccordionSection
                sectionKey="about"
                title="About this lesson"
                icon={BookOpen}
                iconBg="bg-slate-200"
                iconColor="text-slate-600"
                headerBg="bg-slate-50 hover:bg-slate-100"
                titleColor="text-[#0D0F1F]"
                chevronColor="text-slate-400"
                isOpen={openSections.has('about')}
                onToggle={toggleSection}
                sectionRef={sectionRefs.about}
              >
                <div className="text-base text-slate-600 leading-relaxed space-y-2 max-w-3xl">
                  {activeLesson.description
                    .split('\n')
                    .filter(Boolean)
                    .map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                </div>
              </AccordionSection>
            )}

            {/* Section 2: Video lesson */}
            {hasVideo && (
              <AccordionSection
                sectionKey="video"
                title="Video lesson"
                icon={PlayCircle}
                iconBg="bg-blue-100"
                iconColor="text-[#2563EB]"
                headerBg="bg-blue-50 hover:bg-blue-100"
                titleColor="text-[#1e40af]"
                chevronColor="text-blue-300"
                isOpen={openSections.has('video')}
                onToggle={toggleSection}
                sectionRef={sectionRefs.video}
              >
                <div className="bg-[#0D0F1F] rounded-xl overflow-hidden">
                  <div className="aspect-video w-full relative">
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
                    ) : null}
                  </div>
                </div>
              </AccordionSection>
            )}

            {/* Section 3: Resources */}
            {activeLesson.resources.length > 0 && (
              <AccordionSection
                sectionKey="resources"
                title={`Resources (${activeLesson.resources.length})`}
                icon={Paperclip}
                iconBg="bg-amber-100"
                iconColor="text-amber-600"
                headerBg="bg-amber-50 hover:bg-amber-100"
                titleColor="text-amber-900"
                chevronColor="text-amber-300"
                isOpen={openSections.has('resources')}
                onToggle={toggleSection}
                sectionRef={sectionRefs.resources}
              >
                <div className="flex flex-col gap-2">
                  {activeLesson.resources.map((resource) => (
                    <div
                      key={resource.id}
                      className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] px-4 py-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0D0F1F] truncate">{resource.name}</p>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold tracking-wide">
                          {getFileExtensionLabel(resource.name, resource.fileType)}
                        </span>
                      </div>
                      <button
                        onClick={() => handleDownload(resource)}
                        disabled={downloading === resource.id}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-[#0D0F1F] text-xs font-semibold hover:bg-slate-50 transition-colors disabled:opacity-50"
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
              </AccordionSection>
            )}

            {/* Section 4: Interactive content */}
            {activeLesson.interactiveUrl && (
              <AccordionSection
                sectionKey="interactive"
                title="Interactive content"
                icon={Box}
                iconBg="bg-purple-100"
                iconColor="text-purple-600"
                headerBg="bg-purple-50 hover:bg-purple-100"
                titleColor="text-purple-900"
                chevronColor="text-purple-300"
                isOpen={openSections.has('interactive')}
                onToggle={toggleSection}
                sectionRef={sectionRefs.interactive}
              >
                <div className="w-full rounded-xl overflow-hidden" style={{ minHeight: '500px', height: 'auto' }}>
                  <InteractivePlayer
                    lessonId={activeLesson.id}
                    interactiveUrl={activeLesson.interactiveUrl}
                  />
                </div>
              </AccordionSection>
            )}

            {/* Section 5: Quiz */}
            {activeLesson.quiz && (
              <AccordionSection
                sectionKey="quiz"
                title={`Quiz - ${activeLesson.quiz.title}`}
                icon={FileQuestion}
                iconBg="bg-green-100"
                iconColor="text-green-600"
                headerBg="bg-green-50 hover:bg-green-100"
                titleColor="text-green-900"
                chevronColor="text-green-300"
                isOpen={openSections.has('quiz')}
                onToggle={toggleSection}
                sectionRef={sectionRefs.quiz}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                        {activeLesson.quiz._count.questions} question{activeLesson.quiz._count.questions !== 1 ? 's' : ''}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                        Pass mark: {activeLesson.quiz.passMark}%
                      </span>
                      {quizPassed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-green-50 text-green-700 text-xs font-semibold">
                          <CheckCircle className="h-3 w-3" />
                          Quiz passed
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
                    className={`shrink-0 inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                      quizPassed
                        ? 'border border-[#E2E8F0] text-[#0D0F1F] hover:bg-slate-50'
                        : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                    }`}
                  >
                    {quizPassed ? 'Retake quiz' : 'Start quiz'}
                  </Link>
                </div>
              </AccordionSection>
            )}

          </div>
        </div>

        {/* ── Right sidebar (desktop only) ── */}
        <aside className="hidden lg:flex flex-col w-80 shrink-0">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm flex flex-col h-[calc(100vh-3.5rem-3rem)] sticky top-[calc(3.5rem+1.5rem)]">
            <SidebarContent {...sidebarProps} />
          </div>
        </aside>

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
