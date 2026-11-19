import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { bearer, cleanupThisFile, createUser, type TestUser } from '../helpers/db';
import { listRoutes, type RouteInfo } from '../helpers/routes';
import { AUTH_MATRIX, type Role } from './authMatrix';

afterAll(cleanupThisFile);

// Every route that takes a body is sent an empty body, wrong-typed bodies, an array and broken
// JSON, as the role that is allowed to call it. Whatever is wrong with the input, the answer is
// a 4xx: a 500 means the handler trusted its input and crashed.

const FIELDS = [
  'name', 'email', 'password', 'currentPassword', 'newPassword', 'token', 'code', 'idToken', 'title',
  'description', 'shortDescription', 'slug', 'courseId', 'lessonId', 'moduleId', 'quizId', 'userId', 'id',
  'status', 'role', 'type', 'level', 'price', 'compareAtPrice', 'rating', 'comment', 'orders', 'order',
  'items', 'text', 'question', 'answer', 'options', 'isCorrect', 'amount', 'reason', 'note', 'eventId',
  'from', 'to', 'url', 'videoUrl', 'duration', 'durationMinutes', 'categoryId', 'subCategoryId',
  'instructorId', 'color', 'parentId', 'topic', 'message', 'website', 'answers', 'selectedOptionIds',
  'optionId', 'questionId', 'passMark', 'timeLimit', 'issuedAt', 'learnerId', 'bio', 'learningOutcomes',
  'keyTakeaways', 'highlights', 'faqs', 'lessons', 'modules', 'ids',
];

const filled = (value: unknown) => JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, value])));

const BODIES: { label: string; raw: string }[] = [
  { label: 'empty object', raw: '{}' },
  { label: 'numbers', raw: filled(123) },
  { label: 'objects', raw: filled({ a: 1 }) },
  { label: 'arrays', raw: filled([1, 'x', null]) },
  { label: 'nulls', raw: filled(null) },
  { label: 'booleans', raw: filled(true) },
  { label: 'long strings', raw: filled('x'.repeat(3000)) },
  { label: 'a bare array', raw: '[]' },
  { label: 'a bare string', raw: '"text"' },
  { label: 'broken JSON', raw: '{"name": ' },
];

type Actor = 'guest' | Role;
const actorFor = (key: string): Actor => {
  const access = AUTH_MATRIX[key];
  if (access === 'public' || access === 'signature' || access === 'token') return 'guest';
  if (access === 'authenticated') return 'LEARNER';
  return access[0];
};

let people: Record<Role, TestUser>;
beforeAll(async () => {
  people = {
    LEARNER: await createUser({ role: 'LEARNER' }),
    FINANCE: await createUser({ role: 'FINANCE' }),
    ADMIN: await createUser({ role: 'ADMIN' }),
  };
});

const writes: RouteInfo[] = listRoutes().filter(
  (r) => ['POST', 'PUT', 'PATCH'].includes(r.method) && r.key !== 'POST /api/payments/webhook' && AUTH_MATRIX[r.key] !== undefined
);

describe('no body can make a route crash', () => {
  it('covers every route that takes a body', () => {
    expect(writes.length).toBeGreaterThan(60);
  });

  for (const route of writes) {
    it(`${route.key}`, async () => {
      const actor = actorFor(route.key);
      const url = route.path.replace(/:[A-Za-z]+/g, 'zz-no-such-id');
      const crashed: string[] = [];
      for (const body of BODIES) {
        let req = request(app)[route.method.toLowerCase() as 'post' | 'put' | 'patch'](url).set('Content-Type', 'application/json');
        if (actor !== 'guest') req = req.set(bearer(people[actor]));
        const res = await req.send(body.raw);
        if (res.status >= 500) crashed.push(`${body.label} -> ${res.status} ${JSON.stringify(res.body).slice(0, 110)}`);
      }
      expect(crashed, `${route.key} as ${actor} answered 5xx:\n${crashed.join('\n')}`).toEqual([]);
    });
  }
});
