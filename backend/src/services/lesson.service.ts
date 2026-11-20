import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import fs from 'fs';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LessonData {
  title: string;
  description?: string;
  videoUrl?: string;
  embedCode?: string;
  moduleId?: string;
  durationMinutes?: number;
  keyTakeaways?: string[];
}

// The curriculum builder UI doesn't have a module picker yet (that's a
// later phase), so lessons created without a moduleId fall into a single
// default "Module 1" — created on first use, same shape as the migration
// backfill. Keeps `moduleId` required in the DB with zero frontend changes.
const getOrCreateDefaultModule = async (courseId: string): Promise<string> => {
  const existing = await prisma.module.findFirst({
    where: { courseId },
    orderBy: { order: 'asc' },
  });
  if (existing) return existing.id;

  const created = await prisma.module.create({
    data: { courseId, title: 'Module 1', order: 1 },
  });
  return created.id;
};

// ─── Get all lessons for a course ─────────────────────────────────────────────

export const getLessonsByCourse = async (courseId: string) => {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  return prisma.lesson.findMany({
    where: { courseId },
    include: {
      resources: true,
      quiz: {
        select: {
          id: true,
          title: true,
          passMark: true,
          timeLimitMinutes: true,
          _count: { select: { questions: true } },
        },
      },
    },
    orderBy: { order: 'asc' },
  });
};

// ─── Get single lesson ────────────────────────────────────────────────────────

export const getLessonById = async (lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      resources: true,
      quiz: {
        include: {
          questions: {
            include: {
              options: { orderBy: { order: 'asc' } },
            },
            orderBy: { order: 'asc' },
          },
        },
      },
    },
  });

  if (!lesson) throw new AppError('Lesson not found', 404);
  return lesson;
};

// A lesson's module must be one of ITS course's modules. Without this check a lesson could be
// filed under another course's module (its course never changes), which breaks both curricula.
const assertModuleInCourse = async (moduleId: string, courseId: string) => {
  const module = await prisma.module.findFirst({ where: { id: moduleId, courseId }, select: { id: true } });
  if (!module) throw new AppError('That module does not belong to this course.', 400);
};

// ─── Add lesson ───────────────────────────────────────────────────────────────

export const addLesson = async (courseId: string, data: LessonData) => {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  const lastLesson = await prisma.lesson.findFirst({
    where: { courseId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  const order = lastLesson ? lastLesson.order + 1 : 1;
  if (data.moduleId !== undefined) await assertModuleInCourse(data.moduleId, courseId);
  const moduleId = data.moduleId ?? (await getOrCreateDefaultModule(courseId));

  return prisma.lesson.create({
    data: {
      courseId,
      moduleId,
      title: data.title,
      description: data.description,
      videoUrl: data.videoUrl,
      embedCode: data.embedCode,
      durationMinutes: data.durationMinutes,
      keyTakeaways: data.keyTakeaways ?? [],
      order,
    },
    include: {
      resources: true,
      quiz: true,
    },
  });
};

// ─── Edit lesson ──────────────────────────────────────────────────────────────

export const editLesson = async (lessonId: string, data: Partial<LessonData>) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);
  if (data.moduleId !== undefined) await assertModuleInCourse(data.moduleId, lesson.courseId);

  return prisma.lesson.update({
    where: { id: lessonId },
    data,
    include: {
      resources: true,
      quiz: true,
    },
  });
};

// ─── Delete lesson ────────────────────────────────────────────────────────────

export const deleteLesson = async (lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { resources: true },
  });

  if (!lesson) throw new AppError('Lesson not found', 404);

  for (const resource of lesson.resources) {
    const filePath = safeResolvePath(resource.fileUrl, UPLOAD_DIRS.resources);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  if (lesson.interactiveUrl) {
    const interactivePath = safeResolvePath(
      lesson.interactiveUrl,
      UPLOAD_DIRS.interactive
    );
    if (fs.existsSync(interactivePath)) {
      fs.rmSync(interactivePath, { recursive: true, force: true });
    }
  }

  await prisma.lesson.delete({ where: { id: lessonId } });
};

// ─── Reorder lessons ──────────────────────────────────────────────────────────

// Note: Prisma does not support batch UPDATE with per-row
// values. N parallel updates is the optimal approach without
// raw SQL. Consider raw SQL if this becomes a bottleneck
// with courses that have 50+ lessons.
export const reorderLessons = async (
  courseId: string,
  lessonOrders: { id: string; order: number }[]
) => {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  await Promise.all(
    lessonOrders.map(({ id, order }) =>
      prisma.lesson.update({
        where: { id },
        data: { order },
      })
    )
  );

  return getLessonsByCourse(courseId);
};

// ─── Upload interactive HTML file ─────────────────────────────────────────────

export const uploadInteractive = async (
  lessonId: string,
  file: Express.Multer.File
) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId }
  });
  if (!lesson) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    throw new AppError('Lesson not found', 404);
  }

  // Validate it is an HTML file
  if (!file.originalname.toLowerCase().endsWith('.html')) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    throw new AppError('File must be an HTML file', 400);
  }

  // Delete existing interactive file if any (may be a leftover directory
  // from a lesson that had an old H5P package before this system existed)
  if (lesson.interactiveUrl) {
    const existingPath = safeResolvePath(
      lesson.interactiveUrl,
      UPLOAD_DIRS.interactive
    );
    if (fs.existsSync(existingPath)) {
      fs.rmSync(existingPath, { recursive: true, force: true });
    }
  }

  const interactiveUrl = `/uploads/interactive/${file.filename}`;

  return prisma.lesson.update({
    where: { id: lessonId },
    data: { interactiveUrl },
  });
};

// ─── Delete interactive HTML file ─────────────────────────────────────────────

export const deleteInteractive = async (lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId }
  });
  if (!lesson) throw new AppError('Lesson not found', 404);
  if (!lesson.interactiveUrl) {
    throw new AppError('No interactive content for this lesson', 404);
  }

  const filePath = safeResolvePath(
    lesson.interactiveUrl,
    UPLOAD_DIRS.interactive
  );

  if (fs.existsSync(filePath)) fs.rmSync(filePath, { recursive: true, force: true });

  return prisma.lesson.update({
    where: { id: lessonId },
    data: { interactiveUrl: null },
  });
};
