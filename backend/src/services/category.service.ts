import prisma from '../utils/prisma';
import { ACCESS_FILTER } from './courseAccess.service';
import { AppError } from '../utils/errors';
import { slugify } from '../utils/slugify';
import { bodyObject, HEX_COLOUR, isPlainObject, optionalInt, optionalString, requireString } from '../utils/validate';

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

const parseCategoryInput = (raw: unknown, partial: boolean) => {
  const body = bodyObject(raw);
  const name = partial ? optionalString(body.name, 'Name', { max: 100 }) : requireString(body.name, 'Name', { max: 100 });
  if (partial && name === null) throw new AppError('Name cannot be empty.', 400);
  const description = optionalString(body.description, 'Description', { max: 500, nullable: true });
  const color = optionalString(body.color, 'Colour', { nullable: false });
  if (color !== undefined && color !== null && !HEX_COLOUR.test(color)) throw new AppError('Colour must be a hex value such as #DCEAFB.', 400);
  const order = optionalInt(body.order, 'Order', { min: 0, max: 100000 });
  const parentId = optionalString(body.parentId, 'Parent category', { nullable: true });
  return {
    ...(name !== undefined && { name: name as string }),
    ...(description !== undefined && { description }),
    ...(color !== undefined && { color }),
    ...(order !== undefined && { order }),
    ...(parentId !== undefined && { parentId }),
  };
};

export const createCategory = async (input: unknown) => {
  const data = parseCategoryInput(input, false) as CategoryData;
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

export const updateCategory = async (id: string, input: unknown) => {
  const data = parseCategoryInput(input, true) as Partial<CategoryData>;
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

export const reorderCategories = async (input: unknown) => {
  const raw = isPlainObject(input) ? input.orders : undefined;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) {
    throw new AppError('orders must be a list of up to 500 { id, order } entries.', 400);
  }
  const orders = raw.map((entry) => {
    if (!isPlainObject(entry) || typeof entry.id !== 'string' || !entry.id) throw new AppError('Each entry needs a category id.', 400);
    const order = optionalInt(entry.order, 'Order', { min: 0, max: 100000 });
    if (order === undefined) throw new AppError('Each entry needs an order number.', 400);
    return { id: entry.id, order };
  });
  await Promise.all(
    orders.map(({ id, order }) => prisma.category.update({ where: { id }, data: { order } }))
  );
  return getAllCategoriesAdmin();
};
