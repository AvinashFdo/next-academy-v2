import { chromium, type Browser } from 'playwright-core';
import { unsupportedCharacters, cleanText } from './layout';
import { buildHtml, FIT_SCRIPT, VIEWPORTS, type CertificateData, type Variant } from './template';

// renderCertificate(variant, data) -> PDF or PNG bytes, from the one HTML template.
//
// Headless Chromium (playwright-core), with these guardrails:
//  • ONE shared browser, started on first use and closed after it has been idle
//    for 5 minutes (so it does not sit on ~200 MB when nothing is rendering);
//    relaunched automatically if it crashes.
//  • At most MAX_CONCURRENT renders at once; the rest wait their turn.
//  • Every render has its own isolated context, a page timeout and an overall timeout.
//  • Offline and local only: the page is built from a string (never navigated to
//    a URL), every request that is not a data: URI is aborted, service workers
//    are blocked, and a Content-Security-Policy forbids scripts and network.
//
// Environment: CHROMIUM_EXECUTABLE_PATH (use an installed Chrome/Chromium instead
// of Playwright's own download; e.g. on a development machine), CHROMIUM_NO_SANDBOX=true
// (containers that run as root).

const MAX_CONCURRENT = 2;
const IDLE_CLOSE_MS = 5 * 60 * 1000;
const PAGE_TIMEOUT_MS = 15_000;
const RENDER_TIMEOUT_MS = 30_000;

/** The name or course title contains characters the embedded fonts cannot display. */
export class UnsupportedCharactersError extends Error {
  constructor(readonly characters: string[]) {
    super(`The certificate text contains characters that cannot be displayed: ${characters.join(' ')}`);
    this.name = 'UnsupportedCharactersError';
  }
}

let browser: Promise<Browser> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let running = 0;
const waiting: (() => void)[] = [];

const launchBrowser = (): Promise<Browser> => {
  const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || undefined;
  const promise = chromium
    .launch({
      executablePath,
      timeout: 20_000,
      args: [
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--disable-extensions',
        ...(process.env.CHROMIUM_NO_SANDBOX === 'true' ? ['--no-sandbox'] : []),
      ],
    })
    .then((b) => {
      b.on('disconnected', () => {
        if (browser === promise) browser = null;
      });
      return b;
    })
    .catch((err: Error) => {
      browser = null;
      throw new Error(
        `Could not start Chromium (${err.message.split('\n')[0]}). Set CHROMIUM_EXECUTABLE_PATH to an installed Chrome, or run "npx playwright-core install chromium".`
      );
    });
  browser = promise;
  return promise;
};

const getBrowser = async (): Promise<Browser> => {
  if (browser) {
    const existing = await browser;
    if (existing.isConnected()) return existing;
    browser = null;
  }
  return launchBrowser();
};

const touchIdleTimer = () => {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => void closeBrowser(), IDLE_CLOSE_MS);
  idleTimer.unref?.();
};

/** Closes the shared browser (idle timeout, tests, server shutdown). */
export const closeBrowser = async (): Promise<void> => {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  const current = browser;
  browser = null;
  if (current) await (await current.catch(() => null))?.close().catch(() => undefined);
};

const acquire = async (): Promise<void> => {
  if (running < MAX_CONCURRENT) {
    running++;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
};
const release = () => {
  running--;
  waiting.shift()?.();
};

export interface RenderOptions {
  /** Test only: render in greyscale to check black-and-white printing. */
  grayscale?: boolean;
  /** Preview only: a PNG screenshot of the PDF layout instead of a PDF. */
  png?: boolean;
  /** Output scale (device pixel ratio); the thumbnail defaults to 2, an email-sized copy uses 1. */
  scale?: number;
  /** Test only: called with the URL of every network request the page tried (all are blocked). */
  onBlockedRequest?: (url: string) => void;
}

const withTimeout = <T>(work: Promise<T>, ms: number, what: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });

/**
 * Renders one certificate output. `pdf` and `revoked` give a PDF buffer;
 * `thumb` (480x339 at 2x) and `share` (1200x630) give a PNG buffer.
 * Throws UnsupportedCharactersError, before any browser work, if the name or
 * course title has characters no embedded font can display.
 */
export const renderCertificate = async (variant: Variant, data: CertificateData, options: RenderOptions = {}): Promise<Buffer> => {
  const unsupported = unsupportedCharacters(`${cleanText(data.recipientName)}${cleanText(data.courseTitle)}`);
  if (unsupported.length) throw new UnsupportedCharactersError(unsupported);

  const html = await buildHtml(variant, data, { grayscale: options.grayscale });

  await acquire();
  try {
    return await withTimeout(renderHtml(variant, html, options), RENDER_TIMEOUT_MS, 'Certificate render');
  } finally {
    release();
    touchIdleTimer();
  }
};

const renderHtml = async (variant: Variant, html: string, options: RenderOptions): Promise<Buffer> => {
  const b = await getBrowser();
  const viewport = VIEWPORTS[variant];
  const context = await b.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: options.scale ?? viewport.deviceScaleFactor,
    offline: true,
    serviceWorkers: 'block',
    acceptDownloads: false,
    bypassCSP: false,
  });
  try {
    // Nothing but data: URIs may load.
    await context.route('**/*', (route) => {
      options.onBlockedRequest?.(route.request().url());
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(PAGE_TIMEOUT_MS);
    await page.setContent(html, { waitUntil: 'load', timeout: PAGE_TIMEOUT_MS });
    await page.evaluate('document.fonts.ready.then(() => undefined)');
    await page.evaluate(FIT_SCRIPT);
    await page.evaluate('new Promise((resolve) => requestAnimationFrame(() => resolve()))');

    if ((variant === 'pdf' || variant === 'revoked') && !options.png) {
      return Buffer.from(await page.pdf({ format: 'A4', landscape: true, printBackground: true, preferCSSPageSize: true }));
    }
    return Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: viewport.width, height: viewport.height } }));
  } finally {
    await context.close().catch(() => undefined);
  }
};
