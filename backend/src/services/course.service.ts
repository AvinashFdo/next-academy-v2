import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { CourseStatus, CourseLevel, CourseType, Prisma } from '../generated/prisma';
import { slugify } from '../utils/slugify';
import { toNumber } from '../utils/money';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';
import fs from 'fs';

// ─── Types ────────────────────────────────────────────────────────────────────

type SortOption = 'popular' | 'newest' | 'price_asc' | 'price_desc' | 'rating';

interface CourseFilters {
  search?: string;
  category?: string; // category slug
  subCategory?: string; // sub-category slug
  level?: CourseLevel;
  type?: CourseType;
  status?: CourseStatus;
  featured?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: SortOption;
  page?: number;
  limit?: number;
}

interface CourseData {
  title: string;
  shortDescription: string;
  description: string;
  type: CourseType;
  level: CourseLevel;
  price?: number;
  compareAtPrice?: number | null;
  duration: string;
  thumbnail?: string | null;
  isFeatured?: boolean;
  featuredOrder?: number | null;
  learningOutcomes?: string[];
  highlights?: string[];
  whoIsItFor?: string[];
  entryRequirements?: string[];
  courseIncludes?: string[];
  faqs?: { question: string; answer: string }[];
  status?: CourseStatus;

  // Preferred — direct FK references
  categoryId?: string;
  subCategoryId?: string | null;
  instructorId?: string | null;

  // Legacy — free-text names, kept for the admin course form until it gets
  // category/instructor pickers. Resolved to a Category/Instructor record
  // (creating one if it doesn't exist yet) before writing to the DB.
  category?: string;
  instructor?: string;
}

const COURSE_CARD_SELECT = {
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
  status: true,
  isFeatured: true,
  ratingAvg: true,
  ratingCount: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true, color: true } },
  subCategory: { select: { id: true, name: true, slug: true } },
  instructor: { select: { id: true, name: true } },
  _count: { select: { enrollments: true, lessons: true } },
} satisfies Prisma.CourseSelect;

// Flattens the card select's relation objects into the flat
// `category` / `instructor` strings the pre-Phase-2 frontend expects,
// while still exposing the new structured fields alongside them.
const toCardResponse = (course: Prisma.CourseGetPayload<{ select: typeof COURSE_CARD_SELECT }>) => ({
  ...course,
  category: course.category?.name ?? '',
  categoryDetail: course.category,
  subCategoryDetail: course.subCategory,
  instructor: course.instructor?.name ?? '',
  instructorDetail: course.instructor,
});

// ─── Find-or-create helpers (legacy free-text → relational records) ──────────

const findOrCreateCategory = async (name: string): Promise<string> => {
  const trimmed = name.trim();
  const existing = await prisma.category.findFirst({
    where: { name: { equals: trimmed, mode: 'insensitive' } },
  });
  if (existing) return existing.id;

  const baseSlug = slugify(trimmed);
  let slug = baseSlug;
  let counter = 1;
  while (await prisma.category.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const created = await prisma.category.create({ data: { name: trimmed, slug } });
  return created.id;
};

const findOrCreateInstructor = async (name: string): Promise<string> => {
  const trimmed = name.trim();
  const existing = await prisma.instructor.findFirst({
    where: { name: { equals: trimmed, mode: 'insensitive' } },
  });
  if (existing) return existing.id;

  const created = await prisma.instructor.create({ data: { name: trimmed } });
  return created.id;
};

// Resolves the legacy `category`/`instructor` strings (if present) into
// `categoryId`/`instructorId`, preferring an explicit id when both are given.
const resolveCategoryAndInstructor = async (
  data: Pick<CourseData, 'category' | 'categoryId' | 'instructor' | 'instructorId'>
) => {
  let categoryId = data.categoryId;
  if (!categoryId && data.category) {
    categoryId = await findOrCreateCategory(data.category);
  }

  let instructorId = data.instructorId;
  if (instructorId === undefined && data.instructor) {
    instructorId = await findOrCreateInstructor(data.instructor);
  }

  return { categoryId, instructorId };
};

// ─── Public: get published courses (catalog) ──────────────────────────────────

export const getPublishedCourses = async (filters: CourseFilters = {}) => {
  const {
    search, category, subCategory, level, type,
    featured, minPrice, maxPrice, sort = 'newest',
    page = 1, limit = 12,
  } = filters;

  const where: Prisma.CourseWhereInput = { status: 'PUBLISHED' };

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { shortDescription: { contains: search, mode: 'insensitive' } },
      { instructor: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }

  if (category) where.category = { slug: category };
  if (subCategory) where.subCategory = { slug: subCategory };
  if (level) where.level = level;
  if (type) where.type = type;
  if (featured) where.isFeatured = true;
  if (minPrice != null || maxPrice != null) {
    where.price = {
      ...(minPrice != null && { gte: minPrice }),
      ...(maxPrice != null && { lte: maxPrice }),
    };
  }

  const orderBy: Prisma.CourseOrderByWithRelationInput =
    sort === 'popular' ? { enrollments: { _count: 'desc' } } :
    sort === 'price_asc' ? { price: 'asc' } :
    sort === 'price_desc' ? { price: 'desc' } :
    sort === 'rating' ? { ratingAvg: 'desc' } :
    { createdAt: 'desc' };

  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    prisma.course.findMany({ where, select: COURSE_CARD_SELECT, orderBy, skip, take: limit }),
    prisma.course.count({ where }),
  ]);

  return {
    courses: courses.map(toCardResponse),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

// ─── Public: get single published course by slug ──────────────────────────────

// Shared by getCourseBySlug (public, PUBLISHED only) and getCoursePreviewById
// (admin, any status) — same include, same post-processing, same response
// shape, so both feed the same public-facing course detail UI unmodified.
const COURSE_DETAIL_INCLUDE = {
  category: { select: { id: true, name: true, slug: true, color: true } },
  subCategory: { select: { id: true, name: true, slug: true } },
  instructor: { select: { id: true, name: true, title: true, bio: true, photo: true } },
  modules: {
    orderBy: { order: 'asc' as const },
    include: {
      lessons: {
        orderBy: { order: 'asc' as const },
        select: {
          id: true,
          title: true,
          description: true,
          order: true,
          durationMinutes: true,
          moduleId: true,
          quiz: { select: { id: true, title: true, isHidden: true } },
          // interactiveUrl and the resources count are selected only to
          // derive the hasInteractiveContent/hasDownloadableResources
          // flags below — both are stripped before the response goes
          // out. No content URLs (videoUrl/embedCode/interactiveUrl) or
          // file details reach public catalog visitors, only the
          // outline plus these two platform-wide booleans.
          interactiveUrl: true,
          _count: { select: { resources: true } },
        },
      },
    },
  },
  _count: { select: { enrollments: true } },
} satisfies Prisma.CourseInclude;

function shapeCourseDetail(course: Prisma.CourseGetPayload<{ include: typeof COURSE_DETAIL_INCLUDE }>) {
  const { modules, ...rest } = course;

  const rawLessons = modules.flatMap((m) => m.lessons);
  const totalMinutes = rawLessons.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
  // Hidden quizzes are not part of the public / preview outline.
  const hasQuiz = rawLessons.some((l) => !!l.quiz && !l.quiz.isHidden);
  const hasInteractiveContent = rawLessons.some((l) => !!l.interactiveUrl);
  const hasDownloadableResources = rawLessons.some((l) => l._count.resources > 0);

  // Strip the derivation-only fields before this reaches the client.
  const cleanModules = modules.map((m) => ({
    ...m,
    lessons: m.lessons.map(({ interactiveUrl, _count, quiz, ...lesson }) => ({
      ...lesson,
      quiz: quiz && !quiz.isHidden ? { id: quiz.id, title: quiz.title } : null,
    })),
  }));

  // Flattened, ordered lesson list — kept alongside `modules` so the
  // pre-Phase-2 course detail page (which reads `course.lessons`) keeps
  // working unmodified until the Phase 4 redesign switches to `modules`.
  const lessons = cleanModules.flatMap((m) => m.lessons);

  return {
    ...rest,
    category: rest.category?.name ?? '',
    categoryDetail: rest.category,
    subCategoryDetail: rest.subCategory,
    instructor: rest.instructor?.name ?? '',
    instructorDetail: rest.instructor,
    modules: cleanModules,
    lessons,
    totals: {
      modules: modules.length,
      lessons: lessons.length,
      minutes: totalMinutes,
    },
    hasQuiz,
    hasInteractiveContent,
    hasDownloadableResources,
  };
}

export const getCourseBySlug = async (slug: string) => {
  const course = await prisma.course.findFirst({
    where: { slug, status: 'PUBLISHED' },
    include: COURSE_DETAIL_INCLUDE,
  });

  if (!course) throw new AppError('Course not found', 404);
  return shapeCourseDetail(course);
};

// ─── Admin: preview a course regardless of status (DRAFT/UNPUBLISHED too) ────
// Same include, same post-processing, same response shape as getCourseBySlug
// — the admin preview page reuses the public course detail UI unmodified.

export const getCoursePreviewById = async (id: string) => {
  const course = await prisma.course.findUnique({
    where: { id },
    include: COURSE_DETAIL_INCLUDE,
  });

  if (!course) throw new AppError('Course not found', 404);
  return shapeCourseDetail(course);
};

// ─── Admin: get all courses regardless of status ──────────────────────────────

export const getAllCoursesAdmin = async (filters: CourseFilters = {}) => {
  const { search, category, level, type, status, page = 1, limit = 20 } = filters;

  const where: Prisma.CourseWhereInput = {};

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { instructor: { name: { contains: search, mode: 'insensitive' } } },
      { category: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }

  if (category) where.category = { slug: category };
  if (level) where.level = level;
  if (type) where.type = type;
  if (status) where.status = status;

  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    prisma.course.findMany({
      where,
      select: { ...COURSE_CARD_SELECT, updatedAt: true },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.course.count({ where }),
  ]);

  return {
    courses: courses.map(toCardResponse),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

// ─── Admin: get single course by ID (any status) ──────────────────────────────

export const getCourseById = async (id: string) => {
  const course = await prisma.course.findUnique({
    where: { id },
    include: {
      category: true,
      subCategory: true,
      instructor: true,
      modules: {
        orderBy: { order: 'asc' },
        include: {
          lessons: {
            include: {
              resources: true,
              quiz: {
                include: {
                  questions: {
                    include: { options: { orderBy: { order: 'asc' } } },
                    orderBy: { order: 'asc' },
                  },
                },
              },
            },
            orderBy: { order: 'asc' },
          },
          assessment: {
            select: {
              id: true,
              title: true,
              passMark: true,
              timeLimitMinutes: true,
              _count: { select: { questions: true } },
            },
          },
        },
      },
      lessons: {
        include: {
          resources: true,
          quiz: {
            include: {
              questions: {
                include: { options: { orderBy: { order: 'asc' } } },
                orderBy: { order: 'asc' },
              },
            },
          },
        },
        orderBy: { order: 'asc' },
      },
      _count: { select: { enrollments: true } },
    },
  });

  if (!course) throw new AppError('Course not found', 404);
  return course;
};

// ─── Admin: create course ─────────────────────────────────────────────────────

export const createCourse = async (data: CourseData) => {
  const {
    title, shortDescription, description, type, level,
    price = 0, compareAtPrice, duration, thumbnail,
    isFeatured = false, featuredOrder,
    learningOutcomes = [], highlights = [], whoIsItFor = [],
    entryRequirements = [], courseIncludes = [], faqs = [],
    status = 'DRAFT', subCategoryId,
  } = data;

  const { categoryId, instructorId } = await resolveCategoryAndInstructor(data);
  if (!categoryId) throw new AppError('A category is required', 400);

  const baseSlug = slugify(title);
  let slug = baseSlug;
  let counter = 1;
  while (await prisma.course.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  return prisma.course.create({
    data: {
      title, slug, shortDescription, description, type, level,
      price: type === 'FREE' ? 0 : price,
      compareAtPrice: compareAtPrice ?? null,
      duration, thumbnail,
      isFeatured, featuredOrder: featuredOrder ?? null,
      learningOutcomes, highlights, whoIsItFor, entryRequirements, courseIncludes, faqs,
      status,
      categoryId,
      subCategoryId: subCategoryId ?? null,
      instructorId: instructorId ?? null,
    },
  });
};

// ─── Admin: update course ─────────────────────────────────────────────────────

export const updateCourse = async (id: string, data: Partial<CourseData>) => {
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new AppError('Course not found', 404);

  let slug = course.slug;
  if (data.title && data.title !== course.title) {
    const baseSlug = slugify(data.title);
    slug = baseSlug;
    let counter = 1;
    while (await prisma.course.findUnique({ where: { slug, NOT: { id } } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
  }

  const { categoryId, instructorId } = await resolveCategoryAndInstructor(data);

  const updated = await prisma.course.update({
    where: { id },
    data: {
      ...data,
      category: undefined, // legacy field no longer exists on the model
      instructor: undefined,
      slug,
      price: data.type === 'FREE' ? 0 : (data.price ?? course.price),
      ...(categoryId && { categoryId }),
      ...(instructorId !== undefined && { instructorId: instructorId || null }),
      ...(data.subCategoryId !== undefined && { subCategoryId: data.subCategoryId }),
      ...(data.compareAtPrice !== undefined && { compareAtPrice: data.compareAtPrice }),
      ...(data.highlights !== undefined && { highlights: data.highlights }),
      ...(data.whoIsItFor !== undefined && { whoIsItFor: data.whoIsItFor }),
      ...(data.entryRequirements !== undefined && { entryRequirements: data.entryRequirements }),
      ...(data.courseIncludes !== undefined && { courseIncludes: data.courseIncludes }),
      ...(data.faqs !== undefined && { faqs: data.faqs }),
    },
  });

  // Thumbnail explicitly cleared — remove the orphaned file from disk too.
  if (data.thumbnail === null && course.thumbnail) {
    try {
      const filePath = safeResolvePath(course.thumbnail, UPLOAD_DIRS.thumbnails);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // DB is already updated; a leftover file is harmless.
    }
  }

  return updated;
};

// ─── Admin: delete course ─────────────────────────────────────────────────────

export const deleteCourse = async (id: string) => {
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new AppError('Course not found', 404);
  await prisma.course.delete({ where: { id } });
};

// ─── Admin: publish / unpublish ───────────────────────────────────────────────

export const updateCourseStatus = async (id: string, status: CourseStatus) => {
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new AppError('Course not found', 404);
  return prisma.course.update({ where: { id }, data: { status } });
};

// ─── Admin: toggle featured ────────────────────────────────────────────────────

export const toggleFeatured = async (id: string) => {
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new AppError('Course not found', 404);
  return prisma.course.update({ where: { id }, data: { isFeatured: !course.isFeatured } });
};

// ─── Admin: dashboard stats ───────────────────────────────────────────────────

export const getAdminStats = async () => {
  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalCourses, publishedCourses, totalEnrollments, totalLearners, recentCourses,
    revenueThisMonthAgg, revenueLastMonthAgg,
    newEnrollmentsPaid, newEnrollmentsFree, activeLearners30d,
    draftCourses, pendingReviews, failedPayments, coursesWithoutImage,
    topCoursesRaw, recentEnrollments,
  ] = await Promise.all([
    prisma.course.count(),
    prisma.course.count({ where: { status: 'PUBLISHED' } }),
    prisma.enrollment.count(),
    prisma.user.count({ where: { role: 'LEARNER' } }),
    prisma.course.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, title: true, status: true, createdAt: true,
        category: { select: { name: true } },
        _count: { select: { enrollments: true } },
      },
    }),
    prisma.transaction.aggregate({
      where: { status: 'COMPLETED', createdAt: { gte: startOfThisMonth } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { status: 'COMPLETED', createdAt: { gte: startOfLastMonth, lt: startOfThisMonth } },
      _sum: { amount: true },
    }),
    prisma.enrollment.count({ where: { paymentStatus: 'PAID', enrolledAt: { gte: startOfThisMonth } } }),
    prisma.enrollment.count({ where: { paymentStatus: 'FREE', enrolledAt: { gte: startOfThisMonth } } }),
    prisma.enrollment.findMany({
      where: { updatedAt: { gte: thirtyDaysAgo } },
      distinct: ['userId'],
      select: { userId: true },
    }),
    prisma.course.count({ where: { status: 'DRAFT' } }),
    prisma.review.count({ where: { status: 'PENDING' } }),
    prisma.transaction.count({ where: { status: 'FAILED' } }),
    prisma.course.count({ where: { thumbnail: null } }),
    prisma.course.findMany({
      take: 5,
      orderBy: { enrollments: { _count: 'desc' } },
      select: {
        id: true, title: true, ratingAvg: true,
        _count: { select: { enrollments: true } },
        enrollments: { select: { progress: true } },
        transactions: { where: { status: 'COMPLETED' }, select: { amount: true } },
      },
    }),
    prisma.enrollment.findMany({
      take: 5,
      orderBy: { enrolledAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
    }),
  ]);

  // Weekly enrollments for the last 12 weeks (paid vs free split)
  const twelveWeeksAgo = new Date(now.getTime() - 12 * 7 * 24 * 60 * 60 * 1000);
  const recentEnrollmentsForChart = await prisma.enrollment.findMany({
    where: { enrolledAt: { gte: twelveWeeksAgo } },
    select: { enrolledAt: true, paymentStatus: true },
  });

  const weeklyEnrollments = Array.from({ length: 12 }).map((_, i) => {
    const weekStart = new Date(twelveWeeksAgo.getTime() + i * 7 * 24 * 60 * 60 * 1000);
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const inWeek = recentEnrollmentsForChart.filter(
      (e) => e.enrolledAt >= weekStart && e.enrolledAt < weekEnd
    );
    return {
      weekStart: weekStart.toISOString(),
      paid: inWeek.filter((e) => e.paymentStatus === 'PAID').length,
      free: inWeek.filter((e) => e.paymentStatus !== 'PAID').length,
    };
  });

  const topCourses = topCoursesRaw.map((c) => ({
    id: c.id,
    title: c.title,
    ratingAvg: c.ratingAvg,
    enrolled: c._count.enrollments,
    revenue: c.transactions.reduce((sum, t) => sum + toNumber(t.amount), 0),
    completionRate:
      c.enrollments.length > 0
        ? Math.round(
            (c.enrollments.filter((e) => e.progress >= 100).length / c.enrollments.length) * 100
          )
        : 0,
  }));

  return {
    totalCourses, publishedCourses, totalEnrollments, totalLearners,
    // Flatten category back to a string — matches the shape the admin
    // dashboard page (pre-Phase-2) expects.
    recentCourses: recentCourses.map((c) => ({ ...c, category: c.category?.name ?? '' })),
    revenueThisMonth: toNumber(revenueThisMonthAgg._sum.amount),
    revenueLastMonth: toNumber(revenueLastMonthAgg._sum.amount),
    newEnrollments: { paid: newEnrollmentsPaid, free: newEnrollmentsFree },
    activeLearners30d: activeLearners30d.length,
    weeklyEnrollments,
    attention: { draftCourses, pendingReviews, failedPayments, coursesWithoutImage },
    topCourses,
    recentEnrollments,
  };
};

// ─── Get category names for the legacy catalog filter dropdown ────────────────

export const getCategories = async () => {
  const categories = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    select: { name: true },
  });
  return categories.map((c) => c.name);
};
