// `npm run certificates:samples [outputDir]`: renders the edge cases from the Phase 12
// brief (PDFs, PNG previews, thumbnail, share image) and checks what must never
// regress: one A4 landscape page, embedded fonts, selectable text, no network
// requests (even for a hostile name), escaping, and the unsupported-character
// guard. Needs Chromium: set CHROMIUM_EXECUTABLE_PATH to an installed Chrome.
// No database or SMTP.
import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { closeBrowser, renderCertificate, UnsupportedCharactersError, type CertificateData } from '../src/certificates';
import { buildHtml } from '../src/certificates/template';
import { unsupportedCharacters } from '../src/certificates/layout';

const outDir = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'certificate-samples'));
fs.mkdirSync(outDir, { recursive: true });

let failures = 0;
const check = (label: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

const base: CertificateData = {
  recipientName: 'Sarah Mitchell',
  courseTitle: 'Advanced Leadership',
  certificateNumber: 'ALL-2026-004817',
  issuedAt: new Date('2026-09-24T12:00:00Z'),
};

const CASES: [string, Partial<CertificateData>][] = [
  ['default', {}],
  ['long-name-48', { recipientName: 'Maria Alejandra Fernández-Castellanos de la Vega', courseTitle: 'UX Design Foundations', certificateNumber: 'ALL-2026-004506' }],
  ['two-line-course', { recipientName: 'James Okafor', courseTitle: 'Data Analysis with Excel: From Pivot Tables to Dashboards and Forecasting', certificateNumber: 'ALL-2026-004195' }],
  ['short-name', { recipientName: 'Bo Li', courseTitle: 'Python for Beginners', certificateNumber: 'ALL-2026-003884' }],
  ['accents', { recipientName: 'Zoë Ångström-Łukasiewicz', courseTitle: 'Gestão de Projetos: Fundamentos e Prática' }],
  ['cyrillic', { recipientName: 'Александра Петрова-Сидорова', courseTitle: 'Основы управления проектами' }],
  ['greek', { recipientName: 'Αλέξανδρος Παπαδόπουλος', courseTitle: 'Εισαγωγή στη Διοίκηση Έργων' }],
  ['vietnamese', { recipientName: 'Nguyễn Thị Phương Thảo', courseTitle: 'Quản trị dự án cơ bản' }],
  ['long-single-word', { recipientName: 'Wolfeschlegelsteinhausenbergerdorffwelchevoralternwarengewissenhaftschaferswessenschafewarenwohlgepflegeundsorgfaltigkeitbeschutzen' }],
  ['very-long-name', { recipientName: 'Johann Gambolputty von Ausfern-schplenden-schlitter-crasscrenbon-fried-digger-dingle-dangle-dongle-dungle-burstein' }],
  ['hostile', { recipientName: '<script>alert(1)</script> <img src="https://evil.example/x.png" onerror=alert(2)>', courseTitle: '"><b>Bold</b> & Co ' + "'quotes'" }],
];

const pageCount = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
const pngSize = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

// Lays the verify address out in Chromium and returns its visual lines.
const verifyLines = async (): Promise<string[]> => {
  const { chromium } = await import('playwright-core');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  try {
    const page = await b.newPage({ viewport: { width: 1123, height: 794 } });
    await page.setContent(await buildHtml('pdf', base));
    return (await page.evaluate(`(() => {
      const box = [...document.querySelectorAll('div')].find((d) => d.children.length && d.children[0].tagName === 'SPAN' && d.textContent.includes('/certificates'));
      const lines = new Map();
      for (const span of box.querySelectorAll('span')) { const top = Math.round(span.getBoundingClientRect().top); lines.set(top, (lines.get(top) || '') + span.textContent); }
      return [...lines.values()];
    })()`)) as string[];
  } finally { await b.close(); }
};

(async () => {
  console.log(`Output: ${outDir}\n`);
  const blocked: string[] = [];
  const onBlockedRequest = (url: string) => blocked.push(url);

  for (const [name, overrides] of CASES) {
    const data = { ...base, ...overrides };
    const t0 = Date.now();
    const pdf = await renderCertificate('pdf', data, { onBlockedRequest });
    const ms = Date.now() - t0;
    fs.writeFileSync(path.join(outDir, `${name}.pdf`), pdf);
    fs.writeFileSync(path.join(outDir, `${name}.png`), await renderCertificate('pdf', data, { png: true, onBlockedRequest }));
    const text = pdf.toString('latin1');
    check(`${name}: one-page PDF, A4 landscape, fonts embedded, text selectable (${ms} ms, ${(pdf.length / 1024).toFixed(0)} KB)`,
      pdf.subarray(0, 5).toString() === '%PDF-' && pageCount(pdf) === 1 && /\/MediaBox\s*\[\s*0\s+0\s+84[12]\.\d+\s+59[45]\.\d+\s*\]/.test(text) && /\/FontFile/.test(text) && /\/ToUnicode/.test(text),
      { pages: pageCount(pdf), media: /\/MediaBox\s*\[[^\]]*\]/.exec(text)?.[0], fontFile: /\/FontFile/.test(text), toUnicode: /\/ToUnicode/.test(text) });
  }

  // optional blocks: hidden by default; filled with placeholders they show where they go
  const html0 = await buildHtml('pdf', base);
  check('default design has no signature, signatory name or endorsement', !/Signature of|Endorsed by|Eleanor Hart/.test(html0) && !html0.includes('CERT_'));
  const savedEnv = { ...process.env };
  const placeholderLogo = path.join(outDir, 'placeholder-endorsement-logo.svg');
  fs.writeFileSync(placeholderLogo, '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60" viewBox="0 0 200 60"><rect width="200" height="60" rx="10" fill="#EEF2F8"/><circle cx="30" cy="30" r="16" fill="#8FB8F5"/><text x="56" y="36" font-family="Arial" font-size="18" font-weight="700" fill="#394152">Awarding Body</text></svg>');
  process.env.CERT_ENDORSEMENT_TEXT = 'Endorsed by the Example Awarding Body';
  process.env.CERT_ENDORSEMENT_LOGO_PATH = placeholderLogo;
  fs.writeFileSync(path.join(outDir, 'endorsement.pdf'), await renderCertificate('pdf', base, { onBlockedRequest }));
  fs.writeFileSync(path.join(outDir, 'endorsement.png'), await renderCertificate('pdf', base, { png: true, onBlockedRequest }));
  process.env.CERT_SIGNATORY_NAME = 'Sample Person';
  process.env.CERT_SIGNATORY_TITLE = 'Placeholder Title';
  const withBoth = await renderCertificate('pdf', base, { onBlockedRequest });
  fs.writeFileSync(path.join(outDir, 'endorsement-and-signatory.pdf'), withBoth);
  fs.writeFileSync(path.join(outDir, 'endorsement-and-signatory.png'), await renderCertificate('pdf', base, { png: true, onBlockedRequest }));
  check('endorsement + signatory render on one page', pageCount(withBoth) === 1);
  for (const k of ['CERT_ENDORSEMENT_TEXT', 'CERT_ENDORSEMENT_LOGO_PATH', 'CERT_SIGNATORY_NAME', 'CERT_SIGNATORY_TITLE']) delete process.env[k];
  Object.assign(process.env, { FRONTEND_URL: savedEnv.FRONTEND_URL });
  if (savedEnv.FRONTEND_URL === undefined) delete process.env.FRONTEND_URL;

  // long production domain: the verify address never breaks inside the certificate number
  process.env.FRONTEND_URL = 'https://learn.altitudelearninglab.com';
  const longDomain = { ...base, recipientName: 'Maria Alejandra Fernández-Castellanos de la Vega' };
  const ldPng = await renderCertificate('pdf', longDomain, { png: true, onBlockedRequest });
  fs.writeFileSync(path.join(outDir, 'long-domain.png'), ldPng);
  fs.writeFileSync(path.join(outDir, 'long-domain.pdf'), await renderCertificate('pdf', longDomain, { onBlockedRequest }));
  const ldHtml = await buildHtml('pdf', base);
  check('verify address: every part is unbreakable and the number is its own part', ldHtml.includes('<span style="white-space:nowrap">/ALL-2026-004817</span>') && ldHtml.includes('<span style="white-space:nowrap">learn.altitudelearninglab.com</span>'));
  const lines = await verifyLines();
  check('verify address in the browser: number on one line, never split', lines.some((l) => l.includes('ALL-2026-004817')) && !lines.some((l) => /\/AL$|^L-2026/.test(l)), lines);
  if (savedEnv.FRONTEND_URL === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = savedEnv.FRONTEND_URL;

  // black and white, revoked
  fs.writeFileSync(path.join(outDir, 'bw.png'), await renderCertificate('pdf', base, { png: true, grayscale: true, onBlockedRequest }));
  const revoked = await renderCertificate('revoked', { ...base, revokedAt: new Date('2026-09-18T12:00:00Z') }, { onBlockedRequest });
  fs.writeFileSync(path.join(outDir, 'revoked.pdf'), revoked);
  fs.writeFileSync(path.join(outDir, 'revoked.png'), await renderCertificate('revoked', { ...base, revokedAt: new Date('2026-09-18T12:00:00Z') }, { png: true, onBlockedRequest }));
  check('revoked copy: one-page PDF', pageCount(revoked) === 1);

  // thumbnail and share image
  for (const [name, overrides] of [['default', {}], ['long-name-48', CASES[1][1]], ['two-line-course', CASES[2][1]], ['short-name', CASES[3][1]]] as const) {
    const data = { ...base, ...overrides };
    const thumb = await renderCertificate('thumb', data, { onBlockedRequest });
    const share = await renderCertificate('share', data, { onBlockedRequest });
    fs.writeFileSync(path.join(outDir, `${name}-thumb.png`), thumb);
    fs.writeFileSync(path.join(outDir, `${name}-share.png`), share);
    const t = pngSize(thumb), s = pngSize(share);
    check(`${name}: thumbnail 960x678 (480x339 @2x), share image 1200x630`, t.width === 960 && t.height === 678 && s.width === 1200 && s.height === 630, { t, s });
  }

  // security
  check('no network request was even attempted by any render (hostile name included)', blocked.length === 0, blocked);
  const html = await buildHtml('pdf', { ...base, ...CASES[CASES.length - 1][1] });
  check('hostile name and course title are escaped in the HTML', !/<script>alert|<img src="https:\/\/evil|<b>Bold/.test(html) && html.includes('&lt;script&gt;') && html.includes('&lt;b&gt;Bold'));
  check('the HTML forbids scripts and network with a CSP', html.includes("default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"));
  check('no external URL is referenced (fonts, logo, signature, QR are all data URIs)', !/(src|href)=["']https?:/i.test(html) && !/url\(["']?https?:/i.test(html));

  // unsupported characters
  const t1 = Date.now();
  let refused: unknown = null;
  try { await renderCertificate('pdf', { ...base, recipientName: '王小明' }); } catch (e) { refused = e; }
  check('a CJK name is refused before rendering (no broken PDF)', refused instanceof UnsupportedCharactersError && (refused as UnsupportedCharactersError).characters.join('') === '王小明', String(refused));
  check('...instantly (no browser work)', Date.now() - t1 < 500, Date.now() - t1);
  check('character check: Latin, accents, Cyrillic, Greek, Vietnamese pass; Arabic, Hebrew, Thai, Devanagari, emoji fail',
    ['Zoë Ångström', 'Александра', 'Αλέξανδρος', 'Nguyễn Thị Phương Thảo', "O'Brien-Smith Jr.", 'Ana María'].every((s) => unsupportedCharacters(s).length === 0) &&
    ['محمد', 'דוד', 'สมชาย', 'अनिल', 'Sam 😀'].every((s) => unsupportedCharacters(s).length > 0));

  // concurrency: more renders than the limit, all complete
  const t2 = Date.now();
  const many = await Promise.all(Array.from({ length: 6 }, (_, i) => renderCertificate('thumb', { ...base, certificateNumber: `ALL-2026-00${i}` })));
  check(`6 simultaneous renders all complete (limit 2 at a time) in ${Date.now() - t2} ms`, many.every((b) => b.length > 1000));

  await closeBrowser();
  console.log(failures ? `\nFAILURES: ${failures}` : '\nALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(async (err) => {
  console.error(err);
  await closeBrowser();
  process.exit(2);
});
