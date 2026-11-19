import prisma from '../utils/prisma';
import { ACCESS_FILTER, ACCESS_STATUSES } from './courseAccess.service';

// Enrolments that give access without a payment (counted as "free" on dashboards).
const FREE_ACCESS_STATUSES = ACCESS_STATUSES.filter((s) => s !== 'PAID');
import { AppError } from '../utils/errors';
import { CourseStatus, CourseLevel, CourseType, Prisma } from '../generated/prisma';
import { slugify } from '../utils/slugify';
import { toNumber, priceProblem } from '../utils/money';
import { getRevenueBetween } from './finance.service';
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
  /** Admin list only: include ARCHIVED courses even when no status is chosen (for pickers). */
  includeArchived?: boolean;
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
  _count: { select: { enrollments: { where: ACCESS_FILTER }, lessons: true } },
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
  _count: { select: { enrollments: { where: ACCESS_FILTER } } },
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
  const { search, category, level, type, status, includeArchived, page = 1, limit = 20 } = filters;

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
  // "All" excludes archived courses; ask for status=ARCHIVED to see them, or
  // status=ALL (pickers) to get every course including archived ones.
  if (status) where.status = status;
  else if (!includeArchived) where.status = { not: 'ARCHIVED' };

  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    prisma.course.findMany({
      where,
      select: {
        ...COURSE_CARD_SELECT,
        updatedAt: true,
        // Lets the admin list explain why Delete is disabled.
        _count: { select: { enrollments: true, lessons: true, transactions: true, certificates: true } },
      },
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
      _count: { select: { enrollments: true, transactions: true, certificates: true } },
    },
  });

  if (!course) throw new AppError('Course not found', 404);
  return course;
};

// ─── Admin: create course ─────────────────────────────────────────────────────

// Price, compare-at price (and so the discount, which is their difference) must fit the
// charge currency: no more decimals than it allows, and not negative. A free course's price is
// forced to 0, so only the values that will be stored are checked.
const assertPricesFit = (data: { type?: string; price?: unknown; compareAtPrice?: unknown }, label = 'Price') => {
  const isFree = data.type === 'FREE';
  const problems = [
    !isFree && data.price !== undefined && data.price !== null ? priceProblem(data.price, label) : null,
    !isFree && data.compareAtPrice !== undefined && data.compareAtPrice !== null ? priceProblem(data.compareAtPrice, 'Compare-at price') : null,
  ].filter((p): p is string => !!p);
  if (problems.length) throw new AppError(problems.join(' '), 400);
};

// Text fields that are used to build the slug and the course page must really be text.
const assertCourseText = (data: Record<string, unknown>, required: boolean) => {
  const fields: [string, string][] = [['title', 'Title'], ['shortDescription', 'Short description'], ['description', 'Description'], ['duration', 'Duration']];
  for (const [key, label] of fields) {
    const value = data[key];
    if (value === undefined && !required) continue;
    if (typeof value !== 'string' || value.trim() === '') throw new AppError(`${label} is required.`, 400);
  }
};

export const createCourse = async (data: CourseData) => {
  assertCourseText(data as unknown as Record<string, unknown>, true);
  assertPricesFit(data);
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
  assertCourseText(data as unknown as Record<string, unknown>, false);
  assertPricesFit({ ...data, type: data.type ?? course.type });

  // Archiving and restoring go through the status endpoint, not the edit form.
  if (data.status && data.status !== course.status && (data.status === 'ARCHIVED' || course.status === 'ARCHIVED')) {
    throw new AppError('Use Archive or Unarchive to change an archived course\'s status', 400);
  }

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

// Hard delete is only for courses nothing depends on: no enrolments, no
// transactions (any status) and no certificates. Anything else must be archived.
// The checks run inside the same Serializable transaction as the deletes so an
// enrolment arriving mid-delete can't be wiped, and the Restrict foreign keys on
// enrollments/transactions/certificates are the last line of defence.
const deleteUploadedFiles = (
  thumbnail: string | null,
  lessons: { interactiveUrl: string | null; resources: { fileUrl: string }[] }[]
) => {
  // The DB rows are already gone; a failure here only leaves an orphaned file,
  // so it is logged and never rethrown.
  const attempt = (label: string, run: () => void) => {
    try {
      run();
    } catch (error) {
      console.error(`Course delete: could not remove ${label}`, error);
    }
  };

  if (thumbnail) {
    attempt(`thumbnail ${thumbnail}`, () => {
      const filePath = safeResolvePath(thumbnail, UPLOAD_DIRS.thumbnails);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    });
  }

  for (const lesson of lessons) {
    for (const resource of lesson.resources) {
      attempt(`resource ${resource.fileUrl}`, () => {
        const filePath = safeResolvePath(resource.fileUrl, UPLOAD_DIRS.resources);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      });
    }
    if (lesson.interactiveUrl) {
      const interactiveUrl = lesson.interactiveUrl;
      attempt(`interactive content ${interactiveUrl}`, () => {
        const dir = safeResolvePath(interactiveUrl, UPLOAD_DIRS.interactive);
        // Never recursively remove the uploads root itself.
        if (dir === UPLOAD_DIRS.interactive) return;
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      });
    }
  }
};

export const deleteCourse = async (id: string) => {
  const course = await prisma.course.findUnique({ where: { id }, select: { id: true, thumbnail: true } });
  if (!course) throw new AppError('Course not found', 404);

  // Gathered before the transaction: once the rows are gone we can't look the paths up.
  const lessons = await prisma.lesson.findMany({
    where: { courseId: id },
    select: { id: true, interactiveUrl: true, resources: { select: { fileUrl: true } } },
  });

  try {
    await prisma.$transaction(
      async (tx) => {
        const [enrolments, transactions, certificates] = [
          await tx.enrollment.count({ where: { courseId: id } }),
          await tx.transaction.count({ where: { courseId: id } }),
          await tx.certificate.count({ where: { courseId: id } }),
        ];
        if (enrolments + transactions + certificates > 0) {
          const parts = [
            enrolments > 0 && `${enrolments} enrolment${enrolments !== 1 ? 's' : ''}`,
            transactions > 0 && `${transactions} payment${transactions !== 1 ? 's' : ''}`,
            certificates > 0 && `${certificates} certificate${certificates !== 1 ? 's' : ''}`,
          ].filter(Boolean);
          throw new AppError(
            `This course has ${parts.join(', ')} and can't be deleted. Archive it instead.`,
            409,
            { code: 'COURSE_HAS_ACTIVITY', details: { enrolments, transactions, certificates } }
          );
        }

        const modules = await tx.module.findMany({ where: { courseId: id }, select: { id: true } });
        const moduleIds = modules.map((m) => m.id);
        const lessonIds = lessons.map((l) => l.id);
        const quizWhere: Prisma.QuizWhereInput = {
          OR: [{ lessonId: { in: lessonIds } }, { moduleId: { in: moduleIds } }],
        };

        // Children before parents, so nothing depends on the cascade rules.
        await tx.quizAttempt.deleteMany({ where: { courseId: id } });
        await tx.option.deleteMany({ where: { question: { quiz: quizWhere } } });
        await tx.question.deleteMany({ where: { quiz: quizWhere } });
        await tx.quiz.deleteMany({ where: quizWhere }); // lesson quizzes + module assessments
        await tx.lessonResource.deleteMany({ where: { lessonId: { in: lessonIds } } });
        await tx.lessonProgress.deleteMany({ where: { courseId: id } });
        await tx.lesson.deleteMany({ where: { courseId: id } });
        await tx.moduleProgress.deleteMany({ where: { moduleId: { in: moduleIds } } });
        await tx.module.deleteMany({ where: { courseId: id } });
        await tx.review.deleteMany({ where: { courseId: id } });
        await tx.course.delete({ where: { id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 }
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'P2003') {
      throw new AppError("This course has enrolments, payments or certificates and can't be deleted. Archive it instead.", 409, { code: 'COURSE_HAS_ACTIVITY' });
    }
    if (code === 'P2034') {
      throw new AppError('The course changed while it was being deleted. Please try again.', 409);
    }
    throw error;
  }

  // Only after the DB delete has committed.
  deleteUploadedFiles(course.thumbnail, lessons);
};

// ─── Admin: publish / unpublish / archive ─────────────────────────────────────

const COURSE_STATUSES: CourseStatus[] = ['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'];

export const updateCourseStatus = async (id: string, status: CourseStatus) => {
  if (!COURSE_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${COURSE_STATUSES.join(', ')}`, 400);
  }
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new AppError('Course not found', 404);

  // An archived course can only be restored to Draft or Published.
  if (course.status === 'ARCHIVED' && status !== 'ARCHIVED' && status !== 'DRAFT' && status !== 'PUBLISHED') {
    throw new AppError('An archived course can only be restored as Draft or Published', 400);
  }

  return prisma.course.update({
    where: { id },
    // Archived courses are hidden, so they shouldn't hold a featured slot.
    data: { status, ...(status === 'ARCHIVED' && { isFeatured: false, featuredOrder: null }) },
  });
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
    revenueThisMonth, revenueLastMonth,
    newEnrollmentsPaid, newEnrollmentsFree, activeLearners30d,
    draftCourses, pendingReviews, coursesWithoutImage,
    topCoursesRaw, recentEnrollments,
  ] = await Promise.all([
    prisma.course.count(),
    prisma.course.count({ where: { status: 'PUBLISHED' } }),
    prisma.enrollment.count({ where: ACCESS_FILTER }),
    prisma.user.count({ where: { role: 'LEARNER' } }),
    prisma.course.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, title: true, status: true, createdAt: true,
        category: { select: { name: true } },
        _count: { select: { enrollments: { where: ACCESS_FILTER } } },
      },
    }),
    // Net of refunds, counted by paid date (see finance.service).
    getRevenueBetween(startOfThisMonth),
    getRevenueBetween(startOfLastMonth, startOfThisMonth),
    prisma.enrollment.count({ where: { paymentStatus: 'PAID', enrolledAt: { gte: startOfThisMonth } } }),
    prisma.enrollment.count({ where: { paymentStatus: { in: FREE_ACCESS_STATUSES }, enrolledAt: { gte: startOfThisMonth } } }),
    prisma.enrollment.findMany({
      where: { updatedAt: { gte: thirtyDaysAgo } },
      distinct: ['userId'],
      select: { userId: true },
    }),
    prisma.course.count({ where: { status: 'DRAFT' } }),
    prisma.review.count({ where: { status: 'PENDING' } }),
    prisma.course.count({ where: { thumbnail: null } }),
    prisma.course.findMany({
      take: 5,
      orderBy: { enrollments: { _count: 'desc' } },
      select: {
        id: true, title: true, ratingAvg: true,
        _count: { select: { enrollments: { where: ACCESS_FILTER } } },
        enrollments: { where: ACCESS_FILTER, select: { progress: true } },
        transactions: { where: { status: 'COMPLETED' }, select: { amount: true, amountRefunded: true } },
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
    where: { ...ACCESS_FILTER, enrolledAt: { gte: twelveWeeksAgo } },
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
      free: inWeek.filter((e) => e.paymentStatus !== 'PAID').length, // (refunded rows are filtered out above)
    };
  });

  const topCourses = topCoursesRaw.map((c) => ({
    id: c.id,
    title: c.title,
    ratingAvg: c.ratingAvg,
    enrolled: c._count.enrollments,
    revenue: c.transactions.reduce((sum, t) => sum + toNumber(t.amount) - toNumber(t.amountRefunded), 0),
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
    revenueThisMonth: revenueThisMonth.net,
    revenueLastMonth: revenueLastMonth.net,
    newEnrollments: { paid: newEnrollmentsPaid, free: newEnrollmentsFree },
    activeLearners30d: activeLearners30d.length,
    weeklyEnrollments,
    attention: { draftCourses, pendingReviews, coursesWithoutImage },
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
