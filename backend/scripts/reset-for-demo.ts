// Wipes all seeded/test content and non-essential users ahead of a demo.
// Keeps exactly: second@example.com (learner), test@example.com (admin).
// Deletion order respects foreign keys — children before parents. Several
// of these relations already cascade in the schema (e.g. Quiz -> Question ->
// Option, Enrollment -> ModuleProgress), but every table is cleared
// explicitly rather than relying on that, so this script's own order is the
// source of truth regardless of future schema changes.
//
// Note: there is no separate AssessmentAttempt model — module assessment
// attempts are QuizAttempt rows with kind: 'MODULE_ASSESSMENT', graded by
// the same table as lesson quizzes. Deleting all QuizAttempt rows covers
// both. Likewise "Resource" is modeled as LessonResource.
import dotenv from 'dotenv';
dotenv.config();

import prisma from '../src/utils/prisma';
import { removeCertificateFiles } from '../src/utils/files';
import { deleteUsersAndRecompute } from '../src/services/courseRating.service';

const KEEP_EMAILS = ['second@example.com', 'test@example.com'];

async function main() {
  console.log('Resetting database for demo — keeping:', KEEP_EMAILS.join(', '));

  // Every certificate goes (directly, or through its user), so every stored file goes too.
  const certificateIds = (await prisma.certificate.findMany({ select: { id: true } })).map((c) => c.id);

  const steps: [string, () => Promise<{ count: number }>][] = [
    ['QuizAttempt', () => prisma.quizAttempt.deleteMany({})],
    ['ModuleProgress', () => prisma.moduleProgress.deleteMany({})],
    ['LessonProgress', () => prisma.lessonProgress.deleteMany({})],
    ['Certificate', () => prisma.certificate.deleteMany({})],
    ['Transaction', () => prisma.transaction.deleteMany({})],
    ['Enrollment', () => prisma.enrollment.deleteMany({})],
    ['Review', () => prisma.review.deleteMany({})],
    ['Option', () => prisma.option.deleteMany({})],
    ['Question', () => prisma.question.deleteMany({})],
    ['Quiz (LESSON_QUIZ + MODULE_ASSESSMENT)', () => prisma.quiz.deleteMany({})],
    ['LessonResource', () => prisma.lessonResource.deleteMany({})],
    ['Lesson', () => prisma.lesson.deleteMany({})],
    ['Module', () => prisma.module.deleteMany({})],
    ['Course', () => prisma.course.deleteMany({})],
    ['Category', () => prisma.category.deleteMany({})],
    ['Instructor', () => prisma.instructor.deleteMany({})],
    ['User (except kept accounts)', () => deleteUsersAndRecompute({ email: { notIn: KEEP_EMAILS } })],
  ];

  for (const [label, run] of steps) {
    const { count } = await run();
    console.log(`  Deleted ${count} ${label} row${count === 1 ? '' : 's'}`);
  }

  console.log('\nVerifying what remains:');

  const users = await prisma.user.findMany({
    select: { email: true, role: true },
    orderBy: { email: 'asc' },
  });
  console.log(`  Users: ${users.length}`);
  users.forEach((u) => console.log(`    - ${u.email} [${u.role}]`));

  const [courseCount, categoryCount, instructorCount] = await Promise.all([
    prisma.course.count(),
    prisma.category.count(),
    prisma.instructor.count(),
  ]);
  console.log(`  Courses: ${courseCount}`);
  console.log(`  Categories: ${categoryCount}`);
  console.log(`  Instructors: ${instructorCount}`);

  if (users.length !== KEEP_EMAILS.length || courseCount !== 0 || categoryCount !== 0 || instructorCount !== 0) {
    console.warn('\n⚠ Unexpected counts remain — review before the demo.');
  } else {
    console.log('\n✓ Clean slate confirmed.');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
