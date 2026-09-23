import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import fs from 'fs';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';

// ─── Add resource to a lesson ─────────────────────────────────────────────────

export const addResource = async (
  lessonId: string,
  file: Express.Multer.File
) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    throw new AppError('Lesson not found', 404);
  }

  return prisma.lessonResource.create({
    data: {
      lessonId,
      name: file.originalname,
      fileUrl: `/uploads/resources/${file.filename}`,
      fileType: file.mimetype,
      fileSize: file.size,
    },
  });
};

// ─── Get resources for a lesson ───────────────────────────────────────────────

export const getResourcesByLesson = async (lessonId: string) => {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) throw new AppError('Lesson not found', 404);

  return prisma.lessonResource.findMany({
    where: { lessonId },
    orderBy: { createdAt: 'asc' },
  });
};

// ─── Delete resource ──────────────────────────────────────────────────────────

export const deleteResource = async (resourceId: string) => {
  const resource = await prisma.lessonResource.findUnique({
    where: { id: resourceId },
  });

  if (!resource) throw new AppError('Resource not found', 404);

  const filePath = safeResolvePath(resource.fileUrl, UPLOAD_DIRS.resources);

  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  await prisma.lessonResource.delete({ where: { id: resourceId } });
};

// ─── Download resource (authenticated + enrollment check) ─────────────────────

export const getResourceForDownload = async (
  resourceId: string,
  userId: string,
  userRole: string
) => {
  const resource = await prisma.lessonResource.findUnique({
    where: { id: resourceId },
    include: {
      lesson: {
        select: { courseId: true },
      },
    },
  });

  if (!resource) throw new AppError('Resource not found', 404);

  // Admins can always download
  if (userRole === 'ADMIN') {
    return resource;
  }

  // Learners must be enrolled in the course
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId: resource.lesson.courseId,
      },
    },
  });

  if (!enrollment) {
    throw new AppError(
      'You must be enrolled in this course to download resources',
      403
    );
  }

  return resource;
};
