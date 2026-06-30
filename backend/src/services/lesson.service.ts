import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LessonData {
  title: string;
  description?: string;
  videoUrl?: string;
  embedCode?: string;
}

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

  return prisma.lesson.create({
    data: {
      courseId,
      title: data.title,
      description: data.description,
      videoUrl: data.videoUrl,
      embedCode: data.embedCode,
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
    const filePath = path.join(
      __dirname,
      '../../',
      resource.fileUrl.replace(/^\//, '')
    );
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  if (lesson.h5pUrl) {
    const h5pFolder = path.join(
      __dirname,
      '../../uploads/h5p',
      extractH5pFolderName(lesson.h5pUrl)
    );
    if (fs.existsSync(h5pFolder)) {
      fs.rmSync(h5pFolder, { recursive: true, force: true });
    }
  }

  await prisma.lesson.delete({ where: { id: lessonId } });
};

// ─── Reorder lessons ──────────────────────────────────────────────────────────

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

// ─── H5P helpers ─────────────────────────────────────────────────────────────

// Extracts the folder name from either URL format:
//   new: /uploads/h5p/folderName/
//   old: /uploads/h5p/folderName/index.html
function extractH5pFolderName(h5pUrl: string): string {
  const trimmed = h5pUrl.endsWith('/')
    ? h5pUrl.slice(0, -1)
    : h5pUrl.substring(0, h5pUrl.lastIndexOf('/'));
  const segments = trimmed.split('/');
  return segments[segments.length - 1] || '';
}

// ─── H5P upload ───────────────────────────────────────────────────────────────

const createSafeFolderName = (filename: string): string => {
  return filename
    .replace(/\.h5p$/i, '')
    .replace(/[^a-zA-Z0-9-_]/g, '-')
    .toLowerCase();
};

export const uploadH5p = async (lessonId: string, file: Express.Multer.File) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);

  if (!file.originalname.toLowerCase().endsWith('.h5p')) {
    fs.unlinkSync(file.path);
    throw new AppError('File must be a .h5p package', 400);
  }

  if (lesson.h5pUrl) {
    const existingFolder = path.join(
      __dirname,
      '../../uploads/h5p',
      extractH5pFolderName(lesson.h5pUrl)
    );
    if (fs.existsSync(existingFolder)) {
      fs.rmSync(existingFolder, { recursive: true, force: true });
    }
  }

  const folderName = `${createSafeFolderName(file.originalname)}-${Date.now()}`;
  const extractPath = path.join(__dirname, '../../uploads/h5p', folderName);

  try {
    const zip = new AdmZip(file.path);

    const entries = zip.getEntries().map((e) => e.entryName);
    if (!entries.includes('h5p.json')) {
      throw new AppError('Invalid H5P package: missing h5p.json', 400);
    }

    zip.extractAllTo(extractPath, true);
  } catch (error) {
    if (fs.existsSync(extractPath)) {
      fs.rmSync(extractPath, { recursive: true, force: true });
    }
    throw error;
  } finally {
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  }

  const h5pUrl = `/uploads/h5p/${folderName}/`;

  return prisma.lesson.update({
    where: { id: lessonId },
    data: { h5pUrl },
  });
};

// ─── Delete H5P ───────────────────────────────────────────────────────────────

export const deleteH5p = async (lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);

  if (!lesson.h5pUrl) throw new AppError('No H5P content found for this lesson', 404);

  const folderName = extractH5pFolderName(lesson.h5pUrl);
  const h5pFolder = path.join(__dirname, '../../uploads/h5p', folderName);

  if (fs.existsSync(h5pFolder)) {
    fs.rmSync(h5pFolder, { recursive: true, force: true });
  }

  return prisma.lesson.update({
    where: { id: lessonId },
    data: { h5pUrl: null },
  });
};
