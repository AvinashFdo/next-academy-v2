import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import fs from 'fs';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InstructorData {
  name: string;
  title?: string;
  bio?: string;
  photo?: string;
}

// ─── Admin: list with course count + average rating ───────────────────────────

export const getAllInstructors = async () => {
  const instructors = await prisma.instructor.findMany({
    orderBy: { name: 'asc' },
    include: {
      courses: { select: { ratingAvg: true, ratingCount: true } },
      _count: { select: { courses: true } },
    },
  });

  return instructors.map(({ courses, ...instructor }) => {
    const ratedCourses = courses.filter((c) => c.ratingCount > 0);
    const avgRating =
      ratedCourses.length > 0
        ? ratedCourses.reduce((sum, c) => sum + c.ratingAvg, 0) / ratedCourses.length
        : 0;

    return { ...instructor, avgRating: Math.round(avgRating * 10) / 10 };
  });
};

export const getInstructorById = async (id: string) => {
  const instructor = await prisma.instructor.findUnique({
    where: { id },
    include: { _count: { select: { courses: true } } },
  });
  if (!instructor) throw new AppError('Instructor not found', 404);
  return instructor;
};

// ─── Admin: create ──────────────────────────────────────────────────────────────

export const createInstructor = async (data: InstructorData) => {
  return prisma.instructor.create({ data });
};

// ─── Admin: update ──────────────────────────────────────────────────────────────

export const updateInstructor = async (id: string, data: Partial<InstructorData>) => {
  const instructor = await prisma.instructor.findUnique({ where: { id } });
  if (!instructor) throw new AppError('Instructor not found', 404);

  // Replacing the photo — clean up the old file
  if (data.photo && instructor.photo && data.photo !== instructor.photo) {
    const oldPath = safeResolvePath(instructor.photo, UPLOAD_DIRS.thumbnails);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  return prisma.instructor.update({ where: { id }, data });
};

// ─── Admin: delete (sets instructorId = null on their courses) ───────────────

export const deleteInstructor = async (id: string) => {
  const instructor = await prisma.instructor.findUnique({ where: { id } });
  if (!instructor) throw new AppError('Instructor not found', 404);

  await prisma.$transaction([
    prisma.course.updateMany({ where: { instructorId: id }, data: { instructorId: null } }),
    prisma.instructor.delete({ where: { id } }),
  ]);

  if (instructor.photo) {
    const photoPath = safeResolvePath(instructor.photo, UPLOAD_DIRS.thumbnails);
    if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
  }
};
