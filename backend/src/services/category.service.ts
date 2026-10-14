import prisma from '../utils/prisma';
import { ACCESS_FILTER } from './courseAccess.service';
import { AppError } from '../utils/errors';
import { slugify } from '../utils/slugify';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CategoryData {
  name: string;
  description?: string;
  color?: string;
  order?: number;
  parentId?: string | null;
}

// ─── Public: category tree (top-level + children, published course counts) ───

export const getCategoryTree = async () => {
  const categories = await prisma.category.findMany({
    where: { parentId: null },
    orderBy: { order: 'asc' },
    include: {
      // Sub-categories are only ever pointed at via subCategoryId, never
      // categoryId — count `subCourses`, not `courses`, for children.
      children: {
        orderBy: { order: 'asc' },
        include: {
          _count: { select: { subCourses: { where: { status: 'PUBLISHED' } } } },
        },
      },
      _count: { select: { courses: { where: { status: 'PUBLISHED' } } } },
    },
  });

  return categories;
};

// ─── Public: single category + sub-categories + published courses ────────────

export const getCategoryBySlug = async (slug: string) => {
  const category = await prisma.category.findUnique({
    where: { slug },
    include: {
      children: { orderBy: { order: 'asc' } },
    },
  });

  if (!category) throw new AppError('Category not found', 404);

  const subCategoryIds = category.children.map((c) => c.id);

  const courses = await prisma.course.findMany({
    where: {
      status: 'PUBLISHED',
      OR: [{ categoryId: category.id }, { subCategoryId: { in: subCategoryIds } }],
    },
    select: {
      id: true,
      title: true,
      slug: true,
      shortDescription: true,
      type: true,
      level: true,
      price: true,
      compareAtPrice: true,
      duration: true,
      thumbnail: true,
      ratingAvg: true,
      ratingCount: true,
      _count: { select: { enrollments: { where: ACCESS_FILTER }, lessons: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return { ...category, courses };
};

// ─── Admin: list (flat, for admin table) ──────────────────────────────────────

export const getAllCategoriesAdmin = async () => {
  return prisma.category.findMany({
    orderBy: [{ parentId: 'asc' }, { order: 'asc' }],
    include: {
      parent: { select: { id: true, name: true } },
      _count: { select: { courses: true, children: true } },
    },
  });
};

// ─── Admin: create ─────────────────────────────────────────────────────────────

export const createCategory = async (data: CategoryData) => {
  const baseSlug = slugify(data.name);
  let slug = baseSlug;
  let counter = 1;
  while (await prisma.category.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  return prisma.category.create({
    data: {
      name: data.name,
      slug,
      description: data.description,
      color: data.color,
      order: data.order ?? 0,
      parentId: data.parentId ?? null,
    },
  });
};

// ─── Admin: update ──────────────────────────────────────────────────────────────

export const updateCategory = async (id: string, data: Partial<CategoryData>) => {
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) throw new AppError('Category not found', 404);

  let slug = category.slug;
  if (data.name && data.name !== category.name) {
    const baseSlug = slugify(data.name);
    slug = baseSlug;
    let counter = 1;
    while (await prisma.category.findUnique({ where: { slug, NOT: { id } } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
  }

  return prisma.category.update({
    where: { id },
    data: { ...data, slug },
  });
};

// ─── Admin: delete (blocked if it still has courses) ──────────────────────────

export const deleteCategory = async (id: string) => {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { courses: true, subCourses: true, children: true } } },
  });
  if (!category) throw new AppError('Category not found', 404);

  if (category._count.courses > 0 || category._count.subCourses > 0) {
    throw new AppError(
      'This category still has courses assigned to it. Move or delete those courses first.',
      409
    );
  }
  if (category._count.children > 0) {
    throw new AppError('This category still has sub-categories. Delete those first.', 409);
  }

  await prisma.category.delete({ where: { id } });
};

// ─── Admin: reorder ─────────────────────────────────────────────────────────────

export const reorderCategories = async (orders: { id: string; order: number }[]) => {
  await Promise.all(
    orders.map(({ id, order }) => prisma.category.update({ where: { id }, data: { order } }))
  );
  return getAllCategoriesAdmin();
};
