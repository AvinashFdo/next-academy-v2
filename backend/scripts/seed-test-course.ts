/* eslint-disable no-console */
// One-off script — creates a single, fully-populated test course so every
// section of the public course-detail page can be exercised in the browser.
// Safe to re-run: upserts the course and skips module/lesson/review creation
// if they already exist.
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import dotenv from 'dotenv';

dotenv.config();

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL as string });
const prisma = new PrismaClient({ adapter });

const COURSE_SLUG = 'complete-guide-to-modern-web-development';

async function main() {
  const category = await prisma.category.findUnique({ where: { slug: 'technology' } });
  if (!category) throw new Error('Technology category not found — run `npm run prisma:seed` first.');

  const subCategory = await prisma.category.findUnique({ where: { slug: 'web-development' } });
  if (!subCategory) throw new Error('Web Development sub-category not found — run `npm run prisma:seed` first.');

  const instructor = await prisma.instructor.findFirst({ where: { name: 'Jane Smith' } });
  if (!instructor) throw new Error('Instructor "Jane Smith" not found — run `npm run prisma:seed` first.');

  // Reuse an existing seeded course thumbnail rather than inventing a new asset.
  const donorCourse = await prisma.course.findFirst({
    where: { thumbnail: { not: null } },
    select: { thumbnail: true },
  });

  console.log('Creating test course...');
  const course = await prisma.course.upsert({
    where: { slug: COURSE_SLUG },
    update: {
      categoryId: category.id,
      subCategoryId: subCategory.id,
      instructorId: instructor.id,
      status: 'PUBLISHED',
      isFeatured: true,
    },
    create: {
      title: 'Complete Guide to Modern Web Development',
      slug: COURSE_SLUG,
      shortDescription: 'A complete, project-based path from HTML fundamentals to shipping a modern, full-stack web application.',
      description:
        "Whether you're starting from scratch or filling gaps in your knowledge, this course walks through the entire modern web stack — markup, styling, JavaScript, and the tools professional teams use every day.\n\n" +
        "You'll start with the fundamentals of HTML, CSS and JavaScript, then move into component-based UI development, state management, and working with real APIs. Every module pairs short video lessons with hands-on exercises so concepts stick.\n\n" +
        "By the second half of the course, you'll be building a complete application from the ground up — including authentication, data fetching, and deployment — using the same patterns and tools used in production codebases.\n\n" +
        'You will finish with a portfolio-ready project, a solid mental model of how the pieces of a modern web app fit together, and the confidence to keep learning on your own.',
      category: { connect: { id: category.id } },
      subCategory: { connect: { id: subCategory.id } },
      instructor: { connect: { id: instructor.id } },
      type: 'PAID',
      level: 'INTERMEDIATE',
      price: 99,
      compareAtPrice: 149,
      duration: '10 weeks',
      thumbnail: donorCourse?.thumbnail ?? null,
      status: 'PUBLISHED',
      isFeatured: true,
      learningOutcomes: [
        'Build responsive layouts with modern CSS (Flexbox and Grid)',
        'Write clean, idiomatic modern JavaScript',
        'Build component-based UIs and manage application state',
        'Fetch, cache and display data from a real API',
        'Implement authentication in a front-end application',
        'Deploy a full-stack web app to production',
      ],
      highlights: [
        '40+ video lessons covering the full modern web stack',
        'A complete portfolio project built module by module',
        'Real API integration, not just toy examples',
        'Downloadable code samples and starter files for every module',
      ],
      whoIsItFor: [
        'Beginners who know some HTML/CSS and want a structured path forward',
        'Bootcamp grads looking to solidify fundamentals before job hunting',
        'Backend developers who want to become comfortable with the front end',
      ],
      entryRequirements: [
        'Basic familiarity with HTML and CSS',
        'A computer capable of running a modern code editor and browser',
        'Around 4-6 hours a week to watch lessons and complete exercises',
      ],
      courseIncludes: [
        '40+ video lessons (10+ hrs)',
        'Downloadable starter files and code samples',
        'Lifetime access',
        'Hands-on portfolio project',
        'Certificate of completion',
        'Mobile & desktop access',
      ],
      faqs: [
        { question: 'Do I need any prior coding experience?', answer: 'Basic HTML/CSS familiarity helps, but every fundamental is covered from first principles before we build on it.' },
        { question: 'What will I have built by the end?', answer: 'A complete, deployed full-stack web application you can add to your portfolio, plus the smaller exercise projects from each module.' },
        { question: 'How long do I have access to the course?', answer: 'Lifetime access. You can revisit every lesson, resource and future update whenever you like.' },
        { question: 'Do I get a certificate?', answer: 'Yes — complete every module and pass the quizzes to receive a downloadable certificate of completion.' },
      ],
    },
  });

  console.log('Creating modules and lessons...');
  const existingModuleCount = await prisma.module.count({ where: { courseId: course.id } });

  if (existingModuleCount === 0) {
    const moduleDefs = [
      {
        title: 'Front-end foundations',
        lessons: [
          { title: 'Modern CSS layout with Flexbox and Grid', description: 'Building responsive layouts without the hacks.', durationMinutes: 22 },
          { title: 'Writing idiomatic modern JavaScript', description: 'Syntax, scope, and the patterns you will use constantly.', durationMinutes: 25, withResource: true },
          { title: 'Component-based UI thinking', description: 'Breaking a screen down into reusable pieces.', durationMinutes: 19 },
        ],
      },
      {
        title: 'Building a real application',
        lessons: [
          { title: 'Fetching and displaying real API data', description: 'Loading, error and success states done right.', durationMinutes: 21 },
          { title: 'Adding authentication', description: 'Sign-up, login and protected routes.', durationMinutes: 24, withQuiz: true },
          { title: 'Deploying to production', description: 'Shipping your project so anyone can use it.', durationMinutes: 16 },
        ],
      },
    ];

    let moduleOrder = 1;
    for (const mod of moduleDefs) {
      const createdModule = await prisma.module.create({
        data: { courseId: course.id, title: mod.title, order: moduleOrder++ },
      });
      let lessonOrder = 1;
      for (const lesson of mod.lessons) {
        const createdLesson = await prisma.lesson.create({
          data: {
            courseId: course.id,
            moduleId: createdModule.id,
            title: lesson.title,
            description: lesson.description,
            durationMinutes: lesson.durationMinutes,
            order: lessonOrder++,
          },
        });

        if ('withResource' in lesson && lesson.withResource) {
          await prisma.lessonResource.create({
            data: {
              lessonId: createdLesson.id,
              name: 'Module starter files.zip',
              fileUrl: '/uploads/resources/placeholder-starter-files.zip',
              fileType: 'application/zip',
              fileSize: 245_000,
            },
          });
        }

        if ('withQuiz' in lesson && lesson.withQuiz) {
          const quiz = await prisma.quiz.create({
            data: { lessonId: createdLesson.id, title: 'Authentication check', passMark: 70 },
          });
          const q1 = await prisma.question.create({
            data: { quizId: quiz.id, text: 'What HTTP status code typically indicates a successful login?', type: 'MCQ', order: 1 },
          });
          await prisma.option.createMany({
            data: [
              { questionId: q1.id, text: '200 OK', isCorrect: true, order: 1 },
              { questionId: q1.id, text: '404 Not Found', isCorrect: false, order: 2 },
              { questionId: q1.id, text: '500 Internal Server Error', isCorrect: false, order: 3 },
            ],
          });
          const q2 = await prisma.question.create({
            data: { quizId: quiz.id, text: 'Where should an auth token generally NOT be stored for a production app?', type: 'MCQ', order: 2 },
          });
          await prisma.option.createMany({
            data: [
              { questionId: q2.id, text: 'A plain global JavaScript variable exposed on window', isCorrect: true, order: 1 },
              { questionId: q2.id, text: 'An httpOnly cookie', isCorrect: false, order: 2 },
              { questionId: q2.id, text: 'Secure browser storage managed by an auth library', isCorrect: false, order: 3 },
            ],
          });
          const q3 = await prisma.question.create({
            data: { quizId: quiz.id, text: 'A protected route should redirect an unauthenticated user to which page?', type: 'MCQ', order: 3 },
          });
          await prisma.option.createMany({
            data: [
              { questionId: q3.id, text: 'The login page', isCorrect: true, order: 1 },
              { questionId: q3.id, text: 'A random 404 page', isCorrect: false, order: 2 },
              { questionId: q3.id, text: 'The same protected page, reloaded', isCorrect: false, order: 3 },
            ],
          });
        }
      }
    }
  } else {
    console.log('  Modules already exist — skipping.');
  }

  console.log('Seeding reviewer accounts and reviews...');
  const REVIEWERS = [
    { name: 'Demo Learner', email: 'demo.learner@example.com', rating: 5, comment: 'Exactly what I needed — went from patchy knowledge to feeling genuinely confident building real projects.' },
    { name: 'Jordan Ellis', email: 'jordan.ellis.reviewer@example.com', rating: 4, comment: 'Really solid course. The authentication module especially was worth the price on its own.' },
    { name: 'Casey Morgan', email: 'casey.morgan.reviewer@example.com', rating: 3, comment: "Good content overall, though a couple of the later lessons moved faster than I'd have liked." },
  ];

  const reviewerPassword = await bcrypt.hash('Password123!', 12);
  let publishedRatingSum = 0;
  let publishedRatingCount = 0;

  for (const reviewer of REVIEWERS) {
    const user = await prisma.user.upsert({
      where: { email: reviewer.email },
      update: {},
      create: {
        name: reviewer.name,
        email: reviewer.email,
        password: reviewerPassword,
        role: 'LEARNER',
        status: 'ACTIVE',
        authProvider: 'LOCAL',
      },
    });

    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
      update: {},
      create: { userId: user.id, courseId: course.id, paymentStatus: 'PAID' },
    });

    await prisma.review.upsert({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
      update: { rating: reviewer.rating, comment: reviewer.comment, status: 'PUBLISHED' },
      create: {
        userId: user.id,
        courseId: course.id,
        rating: reviewer.rating,
        comment: reviewer.comment,
        status: 'PUBLISHED',
      },
    });

    publishedRatingSum += reviewer.rating;
    publishedRatingCount += 1;
  }

  await prisma.course.update({
    where: { id: course.id },
    data: {
      ratingAvg: Math.round((publishedRatingSum / publishedRatingCount) * 10) / 10,
      ratingCount: publishedRatingCount,
    },
  });

  console.log('Done.');
  console.log(`  Course: ${course.title} (${course.slug})`);
  console.log(`  Modules: ${await prisma.module.count({ where: { courseId: course.id } })}`);
  console.log(`  Lessons: ${await prisma.lesson.count({ where: { courseId: course.id } })}`);
  console.log(`  Reviews: ${await prisma.review.count({ where: { courseId: course.id } })}`);
  console.log(`  URL: /courses/${course.slug}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
