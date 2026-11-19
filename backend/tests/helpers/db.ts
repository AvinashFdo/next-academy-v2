import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../src/utils/prisma';
import { signToken } from '../../src/utils/jwt';
import { deleteUsersAndRecompute } from '../../src/services/courseRating.service';
import type { CourseStatus, CourseType, PaymentStatus, UserRole } from '../../src/generated/prisma';

export { prisma };

// Every row a test creates is tagged, and cleanup removes only tagged rows. The branch also
// holds copied dev data, which is never touched. A tag is "tst" plus random hex; users are
// <tag>-<n>@test.invalid, courses and categories have slugs starting with the tag, and fake
// Stripe event ids start with "evt_<tag>".

export const makeTag = () => `tst${crypto.randomBytes(4).toString('hex')}`;
/** This file's tag. Each test file gets its own copy of this module, so its own tag. */
export const TAG = makeTag();

let counter = 0;
const next = () => ++counter;

export interface TestUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  token: string;
}

export const bearer = (user: Pick<TestUser, 'token'> | string) => ({
  Authorization: `Bearer ${typeof user === 'string' ? user : user.token}`,
});

export const PASSWORD = 'Correct-horse-9';
let hashed: string | null = null;
const passwordHash = async () => (hashed ??= await bcrypt.hash(PASSWORD, 4));

export const createUser = async (
  opts: { role?: UserRole; name?: string; status?: 'ACTIVE' | 'INACTIVE'; password?: string | null; tag?: string; email?: string; googleId?: string } = {}
): Promise<TestUser> => {
  const n = next();
  const email = opts.email ?? `${opts.tag ?? TAG}-${n}@test.invalid`;
  const user = await prisma.user.create({
    data: {
      name: opts.name ?? `Test User ${n}`,
      email,
      role: opts.role ?? 'LEARNER',
      ...(opts.status ? { status: opts.status as never } : {}),
      password: opts.password === null ? null : await passwordHash(),
      ...(opts.googleId ? { googleId: opts.googleId, authProvider: 'GOOGLE' as never } : {}),
    },
  });
  return { id: user.id, email: user.email, name: user.name, role: user.role, token: signToken({ id: user.id, email: user.email, role: user.role }) };
};

export const tokenFor = (user: Pick<TestUser, 'id' | 'email' | 'role'>) => signToken({ id: user.id, email: user.email, role: user.role });

export const createCategory = async (tag = TAG) => {
  const n = next();
  return prisma.category.create({ data: { name: `Category ${n}`, slug: `${tag}-cat-${n}` } });
};

let sharedCategoryId: string | null = null;
const categoryId = async () => (sharedCategoryId ??= (await createCategory()).id);

export interface CourseOptions {
  price?: number;
  compareAtPrice?: number | null;
  type?: CourseType;
  status?: CourseStatus;
  title?: string;
  tag?: string;
}

export const createCourse = async (opts: CourseOptions = {}) => {
  const n = next();
  const type = opts.type ?? 'PAID';
  return prisma.course.create({
    data: {
      title: opts.title ?? `Test Course ${n}`,
      slug: `${opts.tag ?? TAG}-course-${n}`,
      shortDescription: 'A test course',
      description: 'A test course description',
      type,
      price: type === 'FREE' ? 0 : opts.price ?? 49.99,
      compareAtPrice: opts.compareAtPrice ?? null,
      duration: '1 hour',
      status: opts.status ?? 'PUBLISHED',
      categoryId: await categoryId(),
    },
  });
};

/** One module with `count` lessons. Returns the ids in order. */
export const addLessons = async (courseId: string, count = 2) => {
  const module = await prisma.module.create({ data: { courseId, title: 'Module 1', order: 1 } });
  const lessons = [];
  for (let i = 1; i <= count; i++) {
    lessons.push(await prisma.lesson.create({ data: { courseId, moduleId: module.id, title: `Lesson ${i}`, order: i, durationMinutes: 5 } }));
  }
  return { module, lessons };
};

export const enrol = (userId: string, courseId: string, paymentStatus: PaymentStatus = 'PAID', extra: { stripePaymentIntentId?: string } = {}) =>
  prisma.enrollment.create({ data: { userId, courseId, paymentStatus, ...extra } });

/** Waits for fire-and-forget work such as emails queued after a commit. */
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Cleanup ────────────────────────────────────────────────────────────────

/**
 * Deletes everything whose owner carries `tag` (child tables first, because several foreign
 * keys are RESTRICT). Never deletes anything untagged.
 */
export const cleanupTagged = async (tag: string) => {
  const users = await prisma.user.findMany({ where: { email: { startsWith: `${tag}-` } }, select: { id: true } });
  const courses = await prisma.course.findMany({ where: { slug: { startsWith: `${tag}-` } }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  const courseIds = courses.map((c) => c.id);
  const byUser = { userId: { in: userIds } };
  const byCourse = { courseId: { in: courseIds } };
  const either = { OR: [byUser, byCourse] };

  const txs = await prisma.transaction.findMany({ where: either, select: { id: true } });
  const txIds = txs.map((t) => t.id);

  await prisma.emailLog.deleteMany({
    where: { OR: [{ toEmail: { startsWith: `${tag}-` } }, ...txIds.flatMap((id) => [{ dedupeKey: { contains: id } }])] },
  });
  await prisma.stripeEvent.deleteMany({ where: { id: { startsWith: `evt_${tag}` } } });
  await prisma.refund.deleteMany({ where: { transactionId: { in: txIds } } });
  await prisma.quizAttempt.deleteMany({ where: either });
  await prisma.moduleProgress.deleteMany({ where: { enrollment: either } });
  await prisma.lessonProgress.deleteMany({ where: either });
  await prisma.certificate.deleteMany({ where: either });
  await prisma.transaction.deleteMany({ where: either });
  await prisma.enrollment.deleteMany({ where: either });
  await prisma.reviewEvent.deleteMany({ where: { review: either } });
  await prisma.review.deleteMany({ where: either });
  await prisma.contactMessage.deleteMany({ where: { email: { startsWith: `${tag}-` } } });
  if (courseIds.length) {
    const quizzes = await prisma.quiz.findMany({ where: { OR: [{ lesson: { courseId: { in: courseIds } } }, { module: { courseId: { in: courseIds } } }] }, select: { id: true } });
    const quizIds = quizzes.map((q) => q.id);
    await prisma.quizAttempt.deleteMany({ where: { quizId: { in: quizIds } } });
    await prisma.option.deleteMany({ where: { question: { quizId: { in: quizIds } } } });
    await prisma.question.deleteMany({ where: { quizId: { in: quizIds } } });
    await prisma.quiz.deleteMany({ where: { id: { in: quizIds } } });
    await prisma.lessonResource.deleteMany({ where: { lesson: { courseId: { in: courseIds } } } });
    await prisma.lesson.deleteMany({ where: byCourse });
    await prisma.module.deleteMany({ where: byCourse });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
  }
  await prisma.category.deleteMany({ where: { slug: { startsWith: `${tag}-` } } });
  await deleteUsersAndRecompute({ id: { in: userIds } });
};

export const cleanupThisFile = () => cleanupTagged(TAG);
