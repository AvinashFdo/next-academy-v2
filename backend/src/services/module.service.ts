import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CurriculumReorderInput {
  modules: {
    id: string;
    order: number;
    lessons: { id: string; order: number }[];
  }[];
}

// ─── Add a module to a course ─────────────────────────────────────────────────

export const addModule = async (courseId: string, title: string) => {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  const lastModule = await prisma.module.findFirst({
    where: { courseId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  return prisma.module.create({
    data: { courseId, title, order: lastModule ? lastModule.order + 1 : 1 },
  });
};

// ─── Edit a module ──────────────────────────────────────────────────────────────

export const editModule = async (moduleId: string, title: string) => {
  const mod = await prisma.module.findUnique({ where: { id: moduleId } });
  if (!mod) throw new AppError('Module not found', 404);

  return prisma.module.update({ where: { id: moduleId }, data: { title } });
};

// ─── Delete a module (empty, or cascade the lessons into another module) ─────

export const deleteModule = async (moduleId: string, cascade: boolean) => {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    include: { lessons: { select: { id: true } }, course: { select: { id: true } } },
  });
  if (!mod) throw new AppError('Module not found', 404);

  if (mod.lessons.length > 0 && !cascade) {
    throw new AppError(
      'This module still has lessons in it. Move them first, or pass ?cascade=true to delete them too.',
      409
    );
  }

  if (mod.lessons.length > 0 && cascade) {
    const remainingModule = await prisma.module.findFirst({
      where: { courseId: mod.course.id, NOT: { id: moduleId } },
      orderBy: { order: 'asc' },
    });

    if (!remainingModule) {
      throw new AppError(
        'Cannot delete the only module in this course while it still has lessons.',
        409
      );
    }

    await prisma.lesson.updateMany({
      where: { moduleId },
      data: { moduleId: remainingModule.id },
    });
  }

  await prisma.module.delete({ where: { id: moduleId } });
};

// ─── Reorder curriculum — modules and lessons together, supports moving ──────
// ─── lessons between modules ───────────────────────────────────────────────────

export const reorderCurriculum = async (courseId: string, input: CurriculumReorderInput) => {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError('Course not found', 404);

  await prisma.$transaction(async (tx) => {
    for (const mod of input.modules) {
      await tx.module.update({ where: { id: mod.id }, data: { order: mod.order } });
      for (const lesson of mod.lessons) {
        await tx.lesson.update({
          where: { id: lesson.id },
          data: { order: lesson.order, moduleId: mod.id },
        });
      }
    }
  });

  return prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    include: { lessons: { orderBy: { order: 'asc' } } },
  });
};
