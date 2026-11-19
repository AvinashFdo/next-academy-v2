/* eslint-disable no-console */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import dotenv from 'dotenv';

dotenv.config();

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL as string });
const prisma = new PrismaClient({ adapter });

// ─── Categories ─────────────────────────────────────────────────────────────

const CATEGORIES: { name: string; description: string; color: string; subs?: string[] }[] = [
  { name: 'Technology', description: 'Software, data and the tools that power modern products.', color: '#DCEAFB', subs: ['Web Development', 'Data Science'] },
  { name: 'Business', description: 'Run teams, projects and companies with more confidence.', color: '#FFF1D6', subs: ['Leadership', 'Marketing'] },
  { name: 'Design', description: 'Craft interfaces and products people love to use.', color: '#E9E4FB', subs: ['UX/UI Design'] },
  { name: 'Personal Development', description: 'Communication, productivity and career growth skills.', color: '#DDF1E6' },
  { name: 'Creative', description: 'Photography, writing and other creative crafts.', color: '#FFF1D6' },
  { name: 'Health & Wellness', description: 'Build habits that support a healthier working life.', color: '#DDF1E6' },
];

// ─── Instructors ────────────────────────────────────────────────────────────

const INSTRUCTORS = [
  { name: 'Elena Martinez', title: 'Senior software engineer · 12 years in industry', bio: 'Elena has shipped products at three startups and now teaches full-stack engineering full time.' },
  { name: 'Marcus Chen', title: 'Leadership coach · 15 years in L&D', bio: 'Marcus spent a decade leading engineering teams before moving into leadership coaching and training.' },
  { name: 'Priya Patel', title: 'Product designer · ex-Figma', bio: 'Priya designs and teaches UX/UI, with a focus on practical, portfolio-ready design skills.' },
  { name: 'Sam Okafor', title: 'Marketing strategist', bio: 'Sam has run growth marketing for consumer and B2B products alike.' },
];

// ─── Courses ────────────────────────────────────────────────────────────────
// Each course lists its category/sub-category/instructor by name (resolved
// to ids below), plus modules → lessons.

const COURSES: {
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  subCategory?: string;
  instructor?: string;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price: number;
  compareAtPrice?: number;
  duration: string;
  isFeatured?: boolean;
  learningOutcomes: string[];
  modules: { title: string; lessons: { title: string; description: string; durationMinutes: number }[] }[];
}[] = [
  {
    title: 'Modern JavaScript Fundamentals',
    shortDescription: 'Build a rock-solid foundation in modern JavaScript, from syntax to async patterns.',
    description: 'This course takes you from JavaScript basics through ES2020+ features, covering closures, promises, async/await and the browser APIs you use every day.',
    category: 'Technology', subCategory: 'Web Development', instructor: 'Elena Martinez',
    type: 'PAID', level: 'BEGINNER', price: 79, compareAtPrice: 129, duration: '6 weeks', isFeatured: true,
    learningOutcomes: ['Write idiomatic modern JavaScript', 'Understand closures and scope', 'Work confidently with async/await', 'Debug real-world code'],
    modules: [
      { title: 'Getting started', lessons: [
        { title: 'Course overview', description: 'What you will build and learn', durationMinutes: 6 },
        { title: 'Variables, types and operators', description: 'The building blocks of JavaScript', durationMinutes: 18 },
      ] },
      { title: 'Functions and scope', lessons: [
        { title: 'Functions and closures', description: 'How scope really works', durationMinutes: 22 },
        { title: 'Arrow functions and this', description: 'Modern function syntax', durationMinutes: 15 },
      ] },
      { title: 'Async JavaScript', lessons: [
        { title: 'Promises', description: 'Handling async results', durationMinutes: 20 },
        { title: 'Async/await', description: 'Cleaner async code', durationMinutes: 18 },
      ] },
    ],
  },
  {
    title: 'React for Production Apps',
    shortDescription: 'Go from React basics to shipping a production-ready application.',
    description: 'Learn component architecture, state management and performance patterns used in real production React applications.',
    category: 'Technology', subCategory: 'Web Development', instructor: 'Elena Martinez',
    type: 'PAID', level: 'INTERMEDIATE', price: 99, compareAtPrice: 149, duration: '8 weeks', isFeatured: true,
    learningOutcomes: ['Structure a production React app', 'Manage state cleanly', 'Optimize rendering performance', 'Test React components'],
    modules: [
      { title: 'Foundations', lessons: [
        { title: 'Component architecture', description: 'Structuring a real app', durationMinutes: 20 },
        { title: 'Props, state and lifting state up', description: 'Data flow in React', durationMinutes: 18 },
      ] },
      { title: 'State management', lessons: [
        { title: 'Context and reducers', description: 'Managing shared state', durationMinutes: 24 },
        { title: 'Data fetching patterns', description: 'Loading, error and success states', durationMinutes: 19 },
      ] },
    ],
  },
  {
    title: 'Data Analysis with Python',
    shortDescription: 'Analyze real datasets using Python, pandas and visualization libraries.',
    description: 'A hands-on introduction to data analysis: cleaning data, exploring it with pandas, and telling a story with charts.',
    category: 'Technology', subCategory: 'Data Science', instructor: 'Elena Martinez',
    type: 'FREE', level: 'BEGINNER', price: 0, duration: '4 weeks',
    learningOutcomes: ['Clean and reshape data with pandas', 'Explore datasets with summary statistics', 'Build clear charts', 'Draw and communicate insights'],
    modules: [
      { title: 'Python & pandas basics', lessons: [
        { title: 'Setting up your environment', description: 'Python, Jupyter and pandas', durationMinutes: 12 },
        { title: 'Loading and cleaning data', description: 'Working with real-world CSVs', durationMinutes: 20 },
      ] },
      { title: 'Analysis and visualization', lessons: [
        { title: 'Exploring data with pandas', description: 'Summary statistics and grouping', durationMinutes: 22 },
        { title: 'Charting your findings', description: 'Turning numbers into a story', durationMinutes: 17 },
      ] },
    ],
  },
  {
    title: 'Leading High-Performing Teams',
    shortDescription: 'Practical leadership skills for new and experienced managers.',
    description: 'Move from individual contributor thinking to leading a team: delegation, feedback, and building trust.',
    category: 'Business', subCategory: 'Leadership', instructor: 'Marcus Chen',
    type: 'PAID', level: 'INTERMEDIATE', price: 119, compareAtPrice: 159, duration: '5 weeks', isFeatured: true,
    learningOutcomes: ['Delegate effectively', 'Give and receive feedback', 'Build psychological safety', 'Run better 1:1s'],
    modules: [
      { title: 'Leadership foundations', lessons: [
        { title: 'From doer to leader', description: 'The mindset shift', durationMinutes: 15 },
        { title: 'Delegation that works', description: 'Handing off ownership, not just tasks', durationMinutes: 18 },
      ] },
      { title: 'Feedback and trust', lessons: [
        { title: 'Giving effective feedback', description: 'Clear, kind, actionable', durationMinutes: 16 },
        { title: 'Building psychological safety', description: 'Making it safe to speak up', durationMinutes: 14 },
      ] },
    ],
  },
  {
    title: 'Growth Marketing Fundamentals',
    shortDescription: 'Learn the growth marketing playbook used by fast-growing startups.',
    description: 'Covers acquisition channels, funnel metrics and experimentation frameworks for sustainable growth.',
    category: 'Business', subCategory: 'Marketing', instructor: 'Sam Okafor',
    type: 'PAID', level: 'BEGINNER', price: 69, duration: '4 weeks',
    learningOutcomes: ['Map an acquisition funnel', 'Run simple growth experiments', 'Read the metrics that matter', 'Prioritize your growth backlog'],
    modules: [
      { title: 'Growth fundamentals', lessons: [
        { title: 'The growth funnel', description: 'Acquisition to retention', durationMinutes: 14 },
        { title: 'Channels overview', description: 'Where growth actually comes from', durationMinutes: 19 },
      ] },
      { title: 'Experimentation', lessons: [
        { title: 'Running experiments', description: 'A simple test-and-learn loop', durationMinutes: 17 },
      ] },
    ],
  },
  {
    title: 'UX/UI Design Foundations',
    shortDescription: 'Learn the fundamentals of user experience and interface design.',
    description: 'From user research to wireframes to polished UI: a practical foundation in product design.',
    category: 'Design', subCategory: 'UX/UI Design', instructor: 'Priya Patel',
    type: 'PAID', level: 'BEGINNER', price: 89, compareAtPrice: 129, duration: '6 weeks',
    learningOutcomes: ['Run lightweight user research', 'Wireframe and prototype', 'Apply visual design principles', 'Build a simple design system'],
    modules: [
      { title: 'Research and structure', lessons: [
        { title: 'Understanding your users', description: 'Lightweight research methods', durationMinutes: 16 },
        { title: 'Information architecture', description: 'Structuring a product', durationMinutes: 18 },
      ] },
      { title: 'Visual design', lessons: [
        { title: 'Layout and typography', description: 'Design fundamentals', durationMinutes: 20 },
        { title: 'Building a mini design system', description: 'Consistent, reusable UI', durationMinutes: 22 },
      ] },
    ],
  },
  {
    title: 'Confident Communication at Work',
    shortDescription: 'Speak up, present clearly, and communicate with confidence at work.',
    description: 'Practical techniques for meetings, presentations and difficult conversations at work.',
    category: 'Personal Development', instructor: 'Marcus Chen',
    type: 'FREE', level: 'BEGINNER', price: 0, duration: '3 weeks',
    learningOutcomes: ['Structure a clear message', 'Present with confidence', 'Handle difficult conversations', 'Speak up in meetings'],
    modules: [
      { title: 'Speaking with clarity', lessons: [
        { title: 'Structuring your message', description: 'Say it clearly, say it once', durationMinutes: 13 },
        { title: 'Presenting with confidence', description: 'Calm, clear delivery', durationMinutes: 17 },
      ] },
    ],
  },
  {
    title: 'Photography Basics for Beginners',
    shortDescription: 'Learn the fundamentals of composition, light and your camera.',
    description: 'A friendly introduction to photography. No fancy gear is required, just your camera or phone.',
    category: 'Creative', instructor: 'Priya Patel',
    type: 'PAID', level: 'BEGINNER', price: 49, duration: '3 weeks',
    learningOutcomes: ['Understand exposure basics', 'Compose stronger shots', 'Use natural light well', 'Edit photos with confidence'],
    modules: [
      { title: 'Camera and composition', lessons: [
        { title: 'Understanding exposure', description: 'Aperture, shutter, ISO', durationMinutes: 15 },
        { title: 'Composition basics', description: 'Rule of thirds and beyond', durationMinutes: 14 },
      ] },
    ],
  },
];

async function main() {
  console.log('Seeding categories...');
  const categoryIds = new Map<string, string>();

  for (const cat of CATEGORIES) {
    const slug = cat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const created = await prisma.category.upsert({
      where: { slug },
      update: { description: cat.description, color: cat.color },
      create: { name: cat.name, slug, description: cat.description, color: cat.color },
    });
    categoryIds.set(cat.name, created.id);

    for (const subName of cat.subs ?? []) {
      const subSlug = subName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const subCreated = await prisma.category.upsert({
        where: { slug: subSlug },
        update: { parentId: created.id },
        create: { name: subName, slug: subSlug, parentId: created.id },
      });
      categoryIds.set(subName, subCreated.id);
    }
  }

  console.log('Seeding instructors...');
  const instructorIds = new Map<string, string>();
  for (const inst of INSTRUCTORS) {
    const existing = await prisma.instructor.findFirst({ where: { name: inst.name } });
    const created = existing
      ? await prisma.instructor.update({ where: { id: existing.id }, data: { title: inst.title, bio: inst.bio } })
      : await prisma.instructor.create({ data: inst });
    instructorIds.set(inst.name, created.id);
  }

  console.log('Seeding a demo learner (for reviews)...');
  const demoPassword = await bcrypt.hash('Password123!', 12);
  const demoLearner = await prisma.user.upsert({
    where: { email: 'demo.learner@example.com' },
    update: {},
    create: {
      name: 'Demo Learner',
      email: 'demo.learner@example.com',
      password: demoPassword,
      role: 'LEARNER',
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    },
  });

  console.log('Seeding courses...');
  const REVIEW_COMMENTS = [
    { status: 'PUBLISHED' as const, rating: 5, comment: 'Clear, practical and well paced. Highly recommend.' },
    { status: 'PENDING' as const, rating: 4, comment: 'Really solid course, still working through the later modules.' },
    { status: 'HIDDEN' as const, rating: 2, comment: 'Too fast for a true beginner in places.' },
  ];

  for (const course of COURSES) {
    const slug = course.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const categoryId = categoryIds.get(course.category);
    const subCategoryId = course.subCategory ? categoryIds.get(course.subCategory) : undefined;
    const instructorId = course.instructor ? instructorIds.get(course.instructor) : undefined;
    if (!categoryId) throw new Error(`Unknown category: ${course.category}`);

    const existing = await prisma.course.findUnique({ where: { slug } });
    const courseRecord = existing
      ? await prisma.course.update({
          where: { slug },
          data: {
            categoryId, subCategoryId, instructorId,
            compareAtPrice: course.compareAtPrice ?? null,
            isFeatured: !!course.isFeatured,
          },
        })
      : await prisma.course.create({
          data: {
            title: course.title,
            slug,
            shortDescription: course.shortDescription,
            description: course.description,
            type: course.type,
            level: course.level,
            price: course.price,
            compareAtPrice: course.compareAtPrice ?? null,
            duration: course.duration,
            status: 'PUBLISHED',
            isFeatured: !!course.isFeatured,
            learningOutcomes: course.learningOutcomes,
            categoryId,
            subCategoryId,
            instructorId,
          },
        });

    // Modules + lessons (only create if this course has none yet)
    const existingModuleCount = await prisma.module.count({ where: { courseId: courseRecord.id } });
    if (existingModuleCount === 0) {
      let moduleOrder = 1;
      for (const mod of course.modules) {
        const createdModule = await prisma.module.create({
          data: { courseId: courseRecord.id, title: mod.title, order: moduleOrder++ },
        });
        let lessonOrder = 1;
        for (const lesson of mod.lessons) {
          await prisma.lesson.create({
            data: {
              courseId: courseRecord.id,
              moduleId: createdModule.id,
              title: lesson.title,
              description: lesson.description,
              durationMinutes: lesson.durationMinutes,
              order: lessonOrder++,
            },
          });
        }
      }
    }

    // One review per status, for a bit of realistic demo content
    const existingReview = await prisma.review.findUnique({
      where: { userId_courseId: { userId: demoLearner.id, courseId: courseRecord.id } },
    });
    if (!existingReview) {
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: demoLearner.id, courseId: courseRecord.id } },
        update: {},
        create: {
          userId: demoLearner.id,
          courseId: courseRecord.id,
          paymentStatus: course.type === 'FREE' ? 'FREE' : 'PAID',
        },
      });

      const pick = REVIEW_COMMENTS[COURSES.indexOf(course) % REVIEW_COMMENTS.length];
      await prisma.review.create({
        data: {
          userId: demoLearner.id,
          courseId: courseRecord.id,
          rating: pick.rating,
          comment: pick.comment,
          status: pick.status,
        },
      });

      if (pick.status === 'PUBLISHED') {
        await prisma.course.update({
          where: { id: courseRecord.id },
          data: { ratingAvg: pick.rating, ratingCount: 1 },
        });
      }
    }
  }

  console.log('Seed complete.');
  console.log(`  Categories: ${await prisma.category.count()}`);
  console.log(`  Instructors: ${await prisma.instructor.count()}`);
  console.log(`  Courses: ${await prisma.course.count()}`);
  console.log(`  Modules: ${await prisma.module.count()}`);
  console.log(`  Reviews: ${await prisma.review.count()}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
