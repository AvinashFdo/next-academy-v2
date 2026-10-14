import prisma from '../utils/prisma';
import { AppError } from '../utils/errors';
import type { PaymentStatus, Prisma } from '../generated/prisma';

// ─── Course access (Phase 9b) ─────────────────────────────────────────────────
// The ONE place that decides whether a learner may use a course. An enrolment
// row alone is not enough: a refunded enrolment is kept for history (and so its
// lesson progress comes back on a re-purchase) but gives no access.
//
// It is an allow-list: only these payment statuses give access, so a status
// added in future gives none until it is deliberately listed here.
//   FREE           a free course
//   PAID           bought through checkout
//   COMPLIMENTARY  added by an admin on a paid course
export const ACCESS_STATUSES: PaymentStatus[] = ['FREE', 'PAID', 'COMPLIMENTARY'];

/** For Prisma `where` clauses that must only match enrolments that give access. */
export const ACCESS_FILTER = { paymentStatus: { in: ACCESS_STATUSES } } satisfies Prisma.EnrollmentWhereInput;

export const hasAccessStatus = (status: PaymentStatus): boolean => ACCESS_STATUSES.includes(status);

type Db = Prisma.TransactionClient | typeof prisma;

/** The learner's enrolment if (and only if) it gives access, otherwise null. */
export const getCourseAccess = async (userId: string, courseId: string, db: Db = prisma) => {
  const enrollment = await db.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } });
  return enrollment && hasAccessStatus(enrollment.paymentStatus) ? enrollment : null;
};

export const hasCourseAccess = async (userId: string, courseId: string, db: Db = prisma): Promise<boolean> =>
  !!(await getCourseAccess(userId, courseId, db));

/**
 * Returns the enrolment, or throws 403. `notEnrolledMessage` keeps each gate's
 * own wording for the ordinary "not enrolled" case; a refunded enrolment gets a
 * dedicated message and the code COURSE_ACCESS_REFUNDED so the app can explain.
 */
export const assertCourseAccess = async (
  userId: string,
  courseId: string,
  notEnrolledMessage = 'You are not enrolled in this course',
  db: Db = prisma
) => {
  const enrollment = await db.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (!enrollment) throw new AppError(notEnrolledMessage, 403);
  if (enrollment.paymentStatus === 'REFUNDED') {
    // The slug lets the app send the learner to the course page, where they can buy it again.
    const course = await db.course.findUnique({ where: { id: courseId }, select: { slug: true } });
    throw new AppError('Your access ended because this purchase was refunded.', 403, {
      code: 'COURSE_ACCESS_REFUNDED',
      details: { courseSlug: course?.slug ?? null },
    });
  }
  if (!hasAccessStatus(enrollment.paymentStatus)) throw new AppError(notEnrolledMessage, 403);
  return enrollment;
};
