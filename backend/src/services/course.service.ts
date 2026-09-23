import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import { CourseStatus, CourseLevel, CourseType } from '../generated/prisma';
import { slugify } from '../utils/slugify';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CourseFilters {
  search?: string;
  category?: string;
  level?: CourseLevel;
  type?: CourseType;
  status?: CourseStatus;
  page?: number;
  limit?: number;
}

interface CourseData {
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  type: CourseType;
  level: CourseLevel;
  price?: number;
  duration: string;
  instructor: string;
  thumbnail?: string;
  learningOutcomes?: string[];
  highlights?: string[];
  whoIsItFor?: string[];
  entryRequirements?: string[];
  courseIncludes?: string[];
  faqs?: { question: string; answer: string }[];
  status?: CourseStatus;
}

// ─── Public: get published courses only ───────────────────────────────────────

export const getPublishedCourses = async (filters: CourseFilters = {}) => {
  const { search, category, level, type, page = 1, limit = 12 } = filters;

  const where: Record<string, unknown> = { status: 'PUBLISHED' };

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { shortDescription: { contains: search, mode: 'insensitive' } },
      { instructor: { contains: search, mode: 'insensitive' } },
    ];
  }

  if (category) where.category = { equals: category, mode: 'insensitive' };
  if (level) where.level = level;
  if (type) where.type = type;

  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    prisma.course.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        shortDescription: true,
        category: true,
        type: true,
        level: true,
        price: true,
        duration: true,
        instructor: true,
        thumbnail: true,
        status: true,
        createdAt: true,
        _count: { select: { enrollments: true, lessons: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.course.count({ where }),
  ]);

  return { courses, total, page, limit, totalPages: Math.ceil(total / limit) };
};

// ─── Public: get single published course by slug ──────────────────────────────

export const getCourseBySlug = async (slug: string) => {
  const course = await prisma.course.findFirst({
    where: { slug, status: 'PUBLISHED' },
    select: {
      id: true,
      title: true,
      slug: true,
      shortDescription: true,
      description: true,
      category: true,
      type: true,
      level: true,
      price: true,
      duration: true,
      instructor: true,
      thumbnail: true,
      status: true,
      learningOutcomes: true,
      highlights: true,
      whoIsItFor: true,
      entryRequirements: true,
      courseIncludes: true,
      faqs: true,
      createdAt: true,
      lessons: {
        select: {
          id: true,
          title: true,
          description: true,
          order: true,
          quiz: { select: { id: true, title: true } },
        },
        orderBy: { order: 'asc' },
      },
      _count: { select: { enrollments: true } },
    },
  });

  if (!course) throw new AppError('Course not found', 404);
  return course;
};

// ─── Admin: get all courses regardless of status ──────────────────────────────

export const getAllCoursesAdmin = async (filters: CourseFilters = {}) => {
  const { search, category, level, type, status, page = 1, limit = 20 } = filters;

  const where: Record<string, unknown> = {};

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { instructor: { contains: search, mode: 'insensitive' } },
      { category: { contains: search, mode: 'insensitive' } },
    ];
  }

  if (category) where.category = { equals: category, mode: 'insensitive' };
  if (level) where.level = level;
  if (type) where.type = type;
  if (status) where.status = status;

  const skip = (page - 1) * limit;

  const [courses, total] = await Promise.all([
    prisma.course.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        shortDescription: true,
        category: true,
        type: true,
        level: true,
        price: true,
        duration: true,
        instructor: true,
        thumbnail: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { enrollments: true, lessons: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.course.count({ where }),
  ]);

  return { courses, total, page, limit, totalPages: Math.ceil(total / limit) };
};

// ─── Admin: get single course by ID (any status) ──────────────────────────────

export const getCourseById = async (id: string) => {
  const course = await prisma.course.findUnique({
    where: { id },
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
      _count: { select: { enrollments: true } },
    },
  });

  if (!course) throw new AppError('Course not found', 404);
  return course;
};

// ─── Admin: create course ─────────────────────────────────────────────────────

export const createCourse = async (data: CourseData) => {
  const {
    title,
    shortDescription,
    description,
    category,
    type,
    level,
    price = 0,
    duration,
    instructor,
    thumbnail,
    learningOutcomes = [],
    highlights = [],
    whoIsItFor = [],
    entryRequirements = [],
    courseIncludes = [],
    faqs = [],
    status = 'DRAFT',
  } = data;

  const baseSlug = slugify(title);
  let slug = baseSlug;
  let counter = 1;

  while (await prisma.course.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  return prisma.course.create({
    data: {
      title,
      slug,
      shortDescription,
      description,
      category,
      type,
      level,
      price: type === 'FREE' ? 0 : price,
      duration,
      instructor,
      thumbnail,
      learningOutcomes,
      highlights,
      whoIsItFor,
      entryRequirements,
      courseIncludes,
      faqs,
      status,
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

  return prisma.course.update({
    where: { id },
    data: {
      ...data,
      slug,
      price: data.type === 'FREE' ? 0 : (data.price ?? course.price),
      // Explicitly handle array/json fields so they update correctly
      ...(data.highlights !== undefined && {
        highlights: data.highlights,
      }),
      ...(data.whoIsItFor !== undefined && {
        whoIsItFor: data.whoIsItFor,
      }),
      ...(data.entryRequirements !== undefined && {
        entryRequirements: data.entryRequirements,
      }),
      ...(data.courseIncludes !== undefined && {
        courseIncludes: data.courseIncludes,
      }),
      ...(data.faqs !== undefined && {
        faqs: data.faqs,
      }),
    },
  });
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

// ─── Admin: dashboard stats ───────────────────────────────────────────────────

export const getAdminStats = async () => {
  const [totalCourses, publishedCourses, totalEnrollments, totalLearners, recentCourses] =
    await Promise.all([
      prisma.course.count(),
      prisma.course.count({ where: { status: 'PUBLISHED' } }),
      prisma.enrollment.count(),
      prisma.user.count({ where: { role: 'LEARNER' } }),
      prisma.course.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          status: true,
          category: true,
          createdAt: true,
          _count: { select: { enrollments: true } },
        },
      }),
    ]);

  return { totalCourses, publishedCourses, totalEnrollments, totalLearners, recentCourses };
};

// ─── Get distinct categories from published courses ───────────────────────────

export const getCategories = async () => {
  const courses = await prisma.course.findMany({
    where: { status: 'PUBLISHED' },
    select: { category: true },
    distinct: ['category'],
    orderBy: { category: 'asc' },
  });

  return courses.map((c) => c.category);
};
