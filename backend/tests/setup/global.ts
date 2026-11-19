// Runs once in the main process before any test file. It repeats the safety guard (a second
// line of defence), then removes rows left behind by an earlier crashed run. Only tagged rows
// ("tst" prefix, @test.invalid addresses) are ever deleted.
import { prepareTestEnvironment } from './guard';

const sweep = async () => {
  const { cleanupTagged } = await import('../helpers/db');
  // Anything tagged "tst..." from any earlier run: users are tst<hex>-<n>@test.invalid.
  const { default: prisma } = await import('../../src/utils/prisma');
  const users = await prisma.user.findMany({ where: { email: { endsWith: '@test.invalid' } }, select: { email: true } });
  const tags = new Set(users.map((u) => u.email.split('-')[0]).filter((t) => /^tst[0-9a-f]{8}$/.test(t)));
  const courses = await prisma.course.findMany({ where: { slug: { startsWith: 'tst' } }, select: { slug: true } });
  for (const c of courses) {
    const t = c.slug.split('-')[0];
    if (/^tst[0-9a-f]{8}$/.test(t)) tags.add(t);
  }
  for (const tag of tags) await cleanupTagged(tag);
  await prisma.stripeEvent.deleteMany({ where: { id: { startsWith: 'evt_tst' } } });
  await prisma.$disconnect();
};

// The test environment is applied only while sweeping, then removed again: workers inherit
// this process's environment, and each must see the original shell (its own guard compares
// against it).
const withTestEnvironment = async (fn: () => Promise<void>) => {
  const before = { ...process.env };
  prepareTestEnvironment();
  try {
    await fn();
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  }
};

export default async function setup() {
  await withTestEnvironment(sweep);
  return async () => {
    await withTestEnvironment(sweep);
  };
}
