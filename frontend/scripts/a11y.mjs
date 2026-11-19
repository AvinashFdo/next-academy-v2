// `npm run a11y`: runs axe-core (WCAG 2.0 and 2.1, levels A and AA) on the main pages
// of a running copy of the app and prints what it finds. Exits with 1 when anything
// "serious" or "critical" turns up (change with A11Y_FAIL_ON=moderate|minor|none).
//
// What it needs:
//   - the frontend and the API running (defaults: http://localhost:3000 and http://localhost:5000)
//   - Chrome or Chromium: set CHROMIUM_EXECUTABLE_PATH, or it looks in the usual places
//   - for the signed-in pages, an account per role in the environment (never in the repo):
//       A11Y_LEARNER_EMAIL / A11Y_LEARNER_PASSWORD
//       A11Y_ADMIN_EMAIL   / A11Y_ADMIN_PASSWORD
//       A11Y_FINANCE_EMAIL / A11Y_FINANCE_PASSWORD
//     A role with no account is skipped, and the run says so.
//
// Other settings: A11Y_BASE_URL, A11Y_API_URL, A11Y_COURSE_SLUG (default: the first published
// course), A11Y_VIEWPORT (default 1280x800), A11Y_ONLY (a comma list of path fragments).
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';

const BASE = (process.env.A11Y_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const API = (process.env.A11Y_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const FAIL_ON = process.env.A11Y_FAIL_ON || 'serious';
const [VW, VH] = (process.env.A11Y_VIEWPORT || '1280x800').split('x').map(Number);
const ONLY = (process.env.A11Y_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const IMPACT = ['minor', 'moderate', 'serious', 'critical'];

// Parts of a page axe cannot judge: text laid over a photograph, where the real
// background is the image and not a colour. These are checked by eye instead.
const IGNORE_CONTRAST_ON = ['[data-axe-skip-contrast]'];

function findBrowser() {
  const candidates = [
    process.env.CHROMIUM_EXECUTABLE_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

async function login(role) {
  const email = process.env[`A11Y_${role.toUpperCase()}_EMAIL`];
  const password = process.env[`A11Y_${role.toUpperCase()}_PASSWORD`];
  if (!email || !password) return null;
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Could not sign in as ${role} (${res.status})`);
  const body = await res.json();
  return { token: body.token, user: body.user };
}

async function firstCourseSlug() {
  if (process.env.A11Y_COURSE_SLUG) return process.env.A11Y_COURSE_SLUG;
  try {
    const res = await fetch(`${API}/api/courses?limit=1`);
    return (await res.json()).courses?.[0]?.slug ?? null;
  } catch {
    return null;
  }
}

const slug = await firstCourseSlug();
const PAGES = [
  { role: null, path: '/' },
  { role: null, path: '/catalog' },
  slug && { role: null, path: `/courses/${slug}` },
  { role: null, path: '/about' },
  { role: null, path: '/contact' },
  { role: null, path: '/terms' },
  { role: null, path: '/privacy' },
  { role: null, path: '/certificates/verify' },
  { role: null, path: '/login' },
  { role: null, path: '/register' },
  { role: null, path: '/forgot-password' },
  { role: 'learner', path: '/learner/dashboard' },
  { role: 'learner', path: '/learner/certificates' },
  { role: 'learner', path: '/learner/profile' },
  { role: 'admin', path: '/admin/dashboard' },
  { role: 'admin', path: '/admin/courses' },
  { role: 'admin', path: '/admin/users' },
  { role: 'admin', path: '/admin/enrollments' },
  { role: 'admin', path: '/admin/certificates' },
  { role: 'admin', path: '/admin/reviews' },
  { role: 'finance', path: '/finance/dashboard' },
  { role: 'finance', path: '/finance/transactions' },
]
  .filter(Boolean)
  .filter((p) => !ONLY.length || ONLY.some((o) => p.path.includes(o)));

const executablePath = findBrowser();
if (!executablePath) {
  console.error('No Chrome or Chromium found. Set CHROMIUM_EXECUTABLE_PATH.');
  process.exit(2);
}

const sessions = {};
for (const role of ['learner', 'admin', 'finance']) sessions[role] = await login(role);

const browser = await chromium.launch({ executablePath });
let total = 0;
let failing = 0;
const skipped = new Set();

for (const page of PAGES) {
  if (page.role && !sessions[page.role]) {
    skipped.add(page.role);
    continue;
  }
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  if (page.role) {
    const { token, user } = sessions[page.role];
    await context.addInitScript(([t, u]) => {
      localStorage.setItem('na_token', t);
      localStorage.setItem('na_user', u);
    }, [token, JSON.stringify(user)]);
  }
  const tab = await context.newPage();
  try {
    await tab.goto(BASE + page.path, { waitUntil: 'load', timeout: 30000 });
    await tab.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); // some pages keep a request open
    await tab.waitForTimeout(1200); // client pages finish rendering after their data arrives
    let builder = new AxeBuilder({ page: tab }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    for (const sel of IGNORE_CONTRAST_ON) builder = builder.exclude(sel);
    const { violations } = await builder.analyze();
    const real = violations;
    total += real.length;
    const worst = real.filter((v) => IMPACT.indexOf(v.impact) >= IMPACT.indexOf(FAIL_ON === 'none' ? 'critical' : FAIL_ON));
    if (FAIL_ON !== 'none') failing += worst.length;
    console.log(`${real.length ? (worst.length ? 'FAIL' : 'WARN') : 'ok  '}  ${page.path}${page.role ? `  (${page.role})` : ''}`);
    for (const v of real) {
      console.log(`      ${v.impact.padEnd(8)} ${v.id}: ${v.help}  [${v.nodes.length} element${v.nodes.length === 1 ? '' : 's'}]`);
      for (const n of v.nodes.slice(0, 3)) {
        console.log(`               ${n.target.join(' ').slice(0, 110)}`);
        console.log(`               ${(n.html || '').replace(/\s+/g, ' ').slice(0, 140)}`);
      }
    }
  } catch (err) {
    failing += 1;
    console.log(`ERR   ${page.path}: ${err.message}`);
  } finally {
    await context.close();
  }
}

await browser.close();
if (skipped.size) console.log(`\nSkipped signed-in pages for: ${[...skipped].join(', ')} (set A11Y_<ROLE>_EMAIL and A11Y_<ROLE>_PASSWORD).`);
console.log(`\n${total} violation${total === 1 ? '' : 's'} across ${PAGES.length} pages${failing ? `, ${failing} at or above "${FAIL_ON}"` : ''}.`);
process.exit(failing ? 1 : 0);
