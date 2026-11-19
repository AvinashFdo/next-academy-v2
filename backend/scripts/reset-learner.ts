// Resets one learner's activity (progress, quiz attempts, certificates,
// enrolments, transactions) while keeping their account. Defaults to a dry run.
//
//   npm run reset:learner -- --email learner@example.com
//   npm run reset:learner -- --email learner@example.com --course <slug>
//   add --confirm to actually delete; without it nothing is written
//   add --clear-stripe-events to also empty the stripe_events table
//   add --include-reviews to also delete the learner's reviews (off by default)
//
// Certificate files (PDF, thumbnail, share image) are deleted after the database
// transaction commits.
//
// Never touches the user record, profile photo, courses or other users' data.
// Refuses to run against ADMIN users.
import dotenv from 'dotenv';
dotenv.config();
import fs from 'fs';
import path from 'path';
import prisma from '../src/utils/prisma';
import { removeCertificateFiles, UPLOAD_DIRS } from '../src/utils/files';
import { recomputeCourseRatings } from '../src/services/courseRating.service';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 ? args[i + 1] : undefined;
};

const fail = (message: string): never => {
  console.error(`Error: ${message}`);
  process.exit(1);
};

async function resetLearner() {
  const email = option('email');
  const courseSlug = option('course');
  const confirm = flag('confirm');
  const clearStripeEvents = flag('clear-stripe-events');
  const includeReviews = flag('include-reviews');

  if (!email || email.startsWith('--')) {
    fail('--email is required. Usage: npm run reset:learner -- --email <email> [--course <slug>] [--confirm] [--clear-stripe-events]');
  }
  if (courseSlug !== undefined && (!courseSlug || courseSlug.startsWith('--'))) {
    fail('--course needs a course slug.');
  }

  const user = await prisma.user.findUnique({
    where: { email: email!.trim().toLowerCase() },
    select: { id: true, email: true, role: true },
  });
  if (!user) return fail(`No user found with email "${email}".`);
  if (user.role === 'ADMIN') return fail(`${user.email} is an ADMIN. This script only resets learner accounts.`);

  let courseId: string | undefined;
  if (courseSlug) {
    const course = await prisma.course.findUnique({ where: { slug: courseSlug }, select: { id: true, title: true } });
    if (!course) return fail(`No course found with slug "${courseSlug}".`);
    courseId = course!.id;
  }

  // Every table below is scoped to this user (and course, when given).
  // Deleted in child-before-parent order. ModuleProgress hangs off Enrollment,
  // so it is matched through the enrolment.
  const byUserCourse = { userId: user.id, ...(courseId ? { courseId } : {}) };
  const steps = [
    { label: 'QuizAttempts', count: () => prisma.quizAttempt.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.quizAttempt.deleteMany({ where: byUserCourse }) },
    { label: 'ModuleProgress', count: () => prisma.moduleProgress.count({ where: { enrollment: byUserCourse } }), del: (tx: typeof prisma) => tx.moduleProgress.deleteMany({ where: { enrollment: byUserCourse } }) },
    { label: 'LessonProgress', count: () => prisma.lessonProgress.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.lessonProgress.deleteMany({ where: byUserCourse }) },
    { label: 'Certificates', count: () => prisma.certificate.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.certificate.deleteMany({ where: byUserCourse }) },
    { label: 'Enrollments', count: () => prisma.enrollment.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.enrollment.deleteMany({ where: byUserCourse }) },
    { label: 'Transactions', count: () => prisma.transaction.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.transaction.deleteMany({ where: byUserCourse }) },
  ];
  // Opt-in: reviews are content rather than progress, so they are kept by default.
  if (includeReviews) {
    steps.push({ label: 'Reviews', count: () => prisma.review.count({ where: byUserCourse }), del: (tx: typeof prisma) => tx.review.deleteMany({ where: byUserCourse }) });
  }

  console.log(`${confirm ? 'RESET' : 'DRY RUN'}: ${user.email}${courseSlug ? ` (course: ${courseSlug})` : ' (all courses)'}`);

  const results: { label: string; count: number }[] = [];
  let certificateIds: string[] = [];
  // Deleting reviews changes the courses' cached ratings, so those courses are recalculated afterwards.
  const reviewedCourseIds = includeReviews
    ? (await prisma.review.findMany({ where: byUserCourse, select: { courseId: true }, distinct: ['courseId'] })).map((r) => r.courseId)
    : [];

  if (!confirm) {
    for (const step of steps) results.push({ label: step.label, count: await step.count() });
    certificateIds = (await prisma.certificate.findMany({ where: byUserCourse, select: { id: true } })).map((c) => c.id);
    if (clearStripeEvents) results.push({ label: 'StripeEvents (all)', count: await prisma.stripeEvent.count() });
  } else {
    certificateIds = (await prisma.certificate.findMany({ where: byUserCourse, select: { id: true } })).map((c) => c.id);
    await prisma.$transaction(async (tx) => {
      for (const step of steps) {
        const { count } = await step.del(tx as unknown as typeof prisma);
        results.push({ label: step.label, count });
      }
      if (clearStripeEvents) {
        const { count } = await tx.stripeEvent.deleteMany({});
        results.push({ label: 'StripeEvents (all)', count });
      }
    });
  }

  if (confirm && reviewedCourseIds.length) {
    await recomputeCourseRatings(reviewedCourseIds);
    results.push({ label: 'Course ratings recalculated', count: reviewedCourseIds.length });
  } else if (!confirm && reviewedCourseIds.length) {
    results.push({ label: 'Course ratings to recalculate', count: reviewedCourseIds.length });
  }

  // Files go only after the transaction has committed. In a dry run, count what is on disk.
  const fileCount = confirm
    ? removeCertificateFiles(certificateIds)
    : certificateIds.reduce((n, id) => n + ['.pdf', '-thumb.png', '-share.png'].filter((x) => fs.existsSync(path.join(UPLOAD_DIRS.certificates, `${id}${x}`))).length, 0);
  results.push({ label: 'Certificate files', count: fileCount });

  console.log(confirm ? 'Deleted:' : 'Would delete:');
  for (const r of results) console.log(`  ${r.label.padEnd(20)} ${r.count}`);
  if (!confirm) console.log('\nNothing was deleted. Re-run with --confirm to apply.');
}

resetLearner()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
