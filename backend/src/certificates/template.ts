import { escapeHtml as esc } from '../utils/html';
import { formatDate, formatLongDate } from '../emails/format';
import { fontFaceCss, logoHorizontal, imageFile, logoVertical, qrDataUri } from './assets';
import { endorsement, signatory, verifyUrlFor, verifyUrlLabel } from './config';
import { cleanText, courseFontSize, nameFontSize } from './layout';

// One HTML template for every certificate output (Phase 12 §11), ported from the
// approved mockup (handoff/mockups/Altitude Certificate.dc.html, Turn 2):
//   pdf      A4 landscape certificate
//   revoked  the same with the admin-only REVOKED banner and watermark
//   thumb    480 x 339 thumbnail (rendered at 2x)
//   share    1200 x 630 social share image (og:image)
// Plain HTML with inline styles and no framework, so it renders the same in
// Chromium every time. Every dynamic value is escaped; every asset is a data
// URI; a CSP meta tag forbids scripts and any network request.

export type Variant = 'pdf' | 'revoked' | 'thumb' | 'share';

export interface CertificateData {
  recipientName: string;
  courseTitle: string;
  certificateNumber: string;
  issuedAt: Date;
  revokedAt?: Date | null;
}

export const NAME_MAX_LINES = 2;

const FONT_STACK = "'Plus Jakarta Sans','Noto Sans','Helvetica Neue',Arial,sans-serif";

const LABEL = 'font-size:11px;font-weight:800;letter-spacing:.14em;color:#838B99';

/**
 * The verify address as text (no scheme). It may only break after a "/": each
 * part is unbreakable, so the certificate number is never split.
 */
const verifyLabelHtml = (certificateNumber: string): string => {
  const parts = verifyUrlLabel(certificateNumber).split(/(?=\/)/);
  return parts.map((p) => `<span style="white-space:nowrap">${esc(p)}</span>`).join('<wbr>');
};

const clampLines = (lines: number) =>
  `display:-webkit-box;-webkit-line-clamp:${lines};-webkit-box-orient:vertical;overflow:hidden;`;

// Names wrap on spaces only (balanced lines, no hyphenation); `data-fit` marks
// text the renderer shrinks one step at a time if a single long word or too many
// lines would still overflow.
const nameStyle = (size: number, lineHeight: number, letterSpacing: string, marginTop: number, clamp: boolean) =>
  `font-size:${size}px;font-weight:800;line-height:${lineHeight};letter-spacing:${letterSpacing};margin-top:${marginTop}px;text-wrap:balance;hyphens:none;overflow-wrap:normal;word-break:normal;${clamp ? clampLines(2) : ''}`;

// ─── Thumbnail (also shown inside the share image) ───────────────────────────

const thumbMarkup = (d: Required<Pick<CertificateData, 'recipientName' | 'courseTitle' | 'certificateNumber' | 'issuedAt'>>, grayscale = false) => {
  return `<div style="width:480px;height:339px;display:flex;background:#FFFFFF;position:relative;overflow:hidden;font-family:${FONT_STACK};color:#161B26;${grayscale ? 'filter:grayscale(1);' : ''}">
  <div style="flex:none;width:137px;background:#DCEAFB;padding:22px 16px 18px 20px;display:flex;flex-direction:column;position:relative;overflow:hidden">
    <div style="position:absolute;right:-40px;top:108px;width:128px;height:128px;border-radius:50%;border:19px solid #C9DCF7"></div>
    <img src="${logoVertical()}" alt="" style="height:44px;width:auto;display:block;align-self:flex-start;position:relative">
    <div style="flex:1"></div>
    <div style="position:relative;font-size:8px;font-weight:800;letter-spacing:.12em;color:#1E4F9E">CERTIFICATE NO.</div>
    <div style="position:relative;font-size:10px;font-weight:800;margin-top:3px;font-variant-numeric:tabular-nums">${esc(d.certificateNumber)}</div>
  </div>
  <div style="flex:1;min-width:0;padding:24px 26px 18px 26px;display:flex;flex-direction:column">
    <div style="font-size:11px;font-weight:800;letter-spacing:.2em;color:#2F6FDB">CERTIFICATE OF COMPLETION</div>
    <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center">
      <div style="font-size:10px;font-weight:600;color:#626B7A">Awarded to</div>
      <div data-fit="name" data-max-lines="2" data-min-size="12" style="${nameStyle(nameFontSize(d.recipientName, 'thumb'), 1.05, '-0.03em', 4, true)}">${esc(d.recipientName)}</div>
      <div style="width:30px;height:3px;border-radius:2px;background:#2F6FDB;margin-top:10px"></div>
      <div style="font-size:10px;font-weight:600;color:#626B7A;margin-top:9px">for successfully completing</div>
      <div data-fit="course" style="font-size:${courseFontSize(d.courseTitle, 'thumb')}px;font-weight:700;line-height:1.2;letter-spacing:-0.01em;margin-top:3px;text-wrap:balance;hyphens:none;${clampLines(2)}">${esc(d.courseTitle)}</div>
    </div>
    <div style="display:flex;gap:20px;align-items:flex-end;border-top:1px solid #E4EAF2;padding-top:9px">
      <div><div style="font-size:7px;font-weight:800;letter-spacing:.12em;color:#838B99">COMPLETED ON</div><div style="font-size:10px;font-weight:800;margin-top:2px">${esc(formatDate(d.issuedAt))}</div></div>
      <div style="margin-left:auto;text-align:right"><div style="font-size:7px;font-weight:800;letter-spacing:.12em;color:#838B99">ISSUED BY</div><div style="font-size:10px;font-weight:800;margin-top:2px">Altitude Learning Lab</div></div>
    </div>
  </div>
</div>`;
};

// ─── Share image ─────────────────────────────────────────────────────────────

const shareMarkup = (d: CertificateData, grayscale: boolean) => `<div style="width:1200px;height:630px;display:flex;background:#FFFFFF;position:relative;overflow:hidden;font-family:${FONT_STACK};color:#161B26;${grayscale ? 'filter:grayscale(1);' : ''}">
  <div style="flex:1;min-width:0;padding:60px 56px 56px 72px;display:flex;flex-direction:column">
    <img src="${logoHorizontal()}" alt="" style="height:48px;width:auto;display:block;align-self:flex-start">
    <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center">
      <div style="font-size:19px;font-weight:800;letter-spacing:.2em;color:#2F6FDB">CERTIFICATE OF COMPLETION</div>
      <div data-fit="name" data-max-lines="2" data-min-size="28" style="${nameStyle(nameFontSize(d.recipientName, 'share'), 1.04, '-0.035em', 18, true)}">${esc(d.recipientName)}</div>
      <div style="font-size:24px;font-weight:600;color:#626B7A;margin-top:18px">completed</div>
      <div data-fit="course" style="font-size:${courseFontSize(d.courseTitle, 'share')}px;font-weight:700;line-height:1.2;letter-spacing:-0.02em;margin-top:4px;text-wrap:balance;hyphens:none;${clampLines(2)}">${esc(d.courseTitle)}</div>
    </div>
    <div style="display:flex;align-items:center;gap:12px;font-size:20px;font-weight:700;color:#394152"><span style="width:30px;height:30px;border-radius:50%;background:#1F7A4E;color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800">&#10003;</span>Verified at ${esc(verifyUrlLabel('x').split('/')[0])}</div>
  </div>
  <div style="flex:none;width:430px;background:#DCEAFB;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center">
    <div style="position:absolute;right:-120px;top:-80px;width:400px;height:400px;border-radius:50%;border:60px solid #C9DCF7"></div>
    <div style="position:relative;width:336px;height:237px;border-radius:6px;overflow:hidden;box-shadow:0 30px 60px -24px rgba(20,35,70,.45);transform:rotate(-3deg)"><div style="width:480px;height:339px;transform:scale(0.7);transform-origin:0 0">${thumbMarkup(d)}</div></div>
  </div>
</div>`;

// ─── The certificate itself ──────────────────────────────────────────────────

const pdfMarkup = async (d: CertificateData, revoked: boolean, grayscale: boolean) => {
  const sign = signatory();
  const sig = imageFile(sign?.signaturePath ?? null);
  const endorse = endorsement();
  const endorseLogo = imageFile(endorse?.logoPath ?? null);
  const signBlock = sign
    ? `<div style="flex:0 1 250px;min-width:0">
        ${sig ? `<img src="${sig}" alt="Signature of ${esc(sign.name)}" style="height:44px;width:auto;max-width:250px;display:block;margin-top:-10px">` : '<div style="height:34px"></div>'}
        <div style="font-size:14px;font-weight:800;margin-top:6px">${esc(sign.name)}</div>
        ${sign.title ? `<div style="font-size:12px;color:#626B7A;margin-top:2px">${esc(sign.title)}</div>` : ''}
      </div>`
    : '';
  const endorseBlock = endorse
    ? `<div style="display:flex;align-items:center;gap:16px;margin-top:30px">
        ${endorseLogo ? `<img src="${endorseLogo}" alt="" style="height:40px;width:auto;max-width:200px;display:block;flex:none">` : ''}
        ${endorse.text ? `<div style="font-size:15px;font-weight:600;color:#394152;line-height:1.35;max-width:420px">${esc(endorse.text)}</div>` : ''}
      </div>`
    : '';
  const qr = await qrDataUri(verifyUrlFor(d.certificateNumber));
  const revokedDate = d.revokedAt ? formatDate(d.revokedAt).toUpperCase() : '';
  return `<div class="page" style="position:relative;background:#FFFFFF;display:flex;font-family:${FONT_STACK};color:#161B26;${grayscale ? 'filter:grayscale(1);' : ''}">
  <div style="flex:none;width:320px;background:#DCEAFB;padding:56px 44px 52px 52px;display:flex;flex-direction:column;position:relative;overflow:hidden">
    <div style="position:absolute;right:-90px;top:250px;width:300px;height:300px;border-radius:50%;border:44px solid #C9DCF7"></div>
    <img src="${logoVertical()}" alt="Altitude Learning Lab" style="height:96px;width:auto;display:block;align-self:flex-start;position:relative">
    <div style="flex:1"></div>
    <div style="position:relative;background:#fff;border-radius:16px;padding:16px;align-self:flex-start"><img src="${qr}" alt="QR code to verify this certificate" style="width:112px;height:112px;display:block"></div>
    <div style="position:relative;font-size:11px;font-weight:800;letter-spacing:.14em;color:#1E4F9E;margin-top:18px">VERIFY THIS CERTIFICATE</div>
    <div style="position:relative;font-size:16px;font-weight:800;margin-top:6px;font-variant-numeric:tabular-nums">${esc(d.certificateNumber)}</div>
    <div style="position:relative;font-size:12px;color:#394152;margin-top:4px;line-height:1.5">${verifyLabelHtml(d.certificateNumber)}</div>
  </div>
  <div style="flex:1;min-width:0;padding:68px 72px 52px 68px;display:flex;flex-direction:column">
    <div style="font-size:18px;font-weight:800;letter-spacing:.22em;color:#2F6FDB">CERTIFICATE OF COMPLETION</div>
    <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center">
      <div style="font-size:18px;font-weight:600;color:#626B7A">Awarded to</div>
      <div data-fit="name" data-max-lines="${NAME_MAX_LINES}" data-min-size="24" style="${nameStyle(nameFontSize(d.recipientName, 'pdf'), 1.02, '-0.035em', 8, false)}">${esc(d.recipientName)}</div>
      <div style="width:72px;height:6px;border-radius:3px;background:#2F6FDB;margin-top:24px"></div>
      <div style="font-size:18px;font-weight:600;color:#626B7A;margin-top:22px">for successfully completing</div>
      <div data-fit="course" style="font-size:${courseFontSize(d.courseTitle, 'pdf')}px;font-weight:700;line-height:1.18;letter-spacing:-0.02em;margin-top:6px;text-wrap:balance;hyphens:none;${clampLines(2)}">${esc(d.courseTitle)}</div>
      ${endorseBlock}
    </div>
    <div style="display:flex;gap:56px;align-items:flex-end;border-top:1.5px solid #E4EAF2;padding-top:22px">
      <div style="flex:none;white-space:nowrap"><div style="${LABEL}">COMPLETED ON</div><div style="font-size:20px;font-weight:800;margin-top:6px">${esc(formatLongDate(d.issuedAt))}</div></div>
      ${signBlock}
      <div style="flex:none;white-space:nowrap;margin-left:auto;text-align:right"><div style="${LABEL}">ISSUED BY</div><div style="font-size:20px;font-weight:800;margin-top:6px">Altitude Learning Lab</div></div>
    </div>
  </div>
  ${
    revoked
      ? `<div style="position:absolute;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;overflow:hidden"><div style="transform:rotate(-24deg);font-size:220px;font-weight:800;letter-spacing:.06em;line-height:1;color:rgba(194,59,59,.10);-webkit-text-stroke:4px rgba(194,59,59,.55);white-space:nowrap">REVOKED</div></div>
  <div style="position:absolute;left:0;right:0;top:0;height:40px;background:#C23B3B;color:#fff;display:flex;align-items:center;justify-content:center;gap:18px;font-size:13px;font-weight:800;letter-spacing:.12em"><span>REVOKED ${esc(revokedDate)}</span><span style="opacity:.6">&middot;</span><span>NO LONGER VALID</span><span style="opacity:.6">&middot;</span><span>ADMIN COPY, NOT FOR DISTRIBUTION</span></div>`
      : ''
  }
</div>`;
};

// ─── Whole document ──────────────────────────────────────────────────────────

export const VIEWPORTS: Record<Variant, { width: number; height: number; deviceScaleFactor: number }> = {
  pdf: { width: 1123, height: 794, deviceScaleFactor: 1 },
  revoked: { width: 1123, height: 794, deviceScaleFactor: 1 },
  thumb: { width: 480, height: 339, deviceScaleFactor: 2 },
  share: { width: 1200, height: 630, deviceScaleFactor: 1 },
};

export const buildHtml = async (variant: Variant, input: CertificateData, options: { grayscale?: boolean } = {}): Promise<string> => {
  const data: CertificateData = {
    ...input,
    recipientName: cleanText(input.recipientName),
    courseTitle: cleanText(input.courseTitle),
  };
  const grayscale = !!options.grayscale;
  const print = variant === 'pdf' || variant === 'revoked';
  const body =
    print ? await pdfMarkup(data, variant === 'revoked', grayscale)
    : variant === 'thumb' ? thumbMarkup(data, grayscale)
    : shareMarkup(data, grayscale);
  const size = VIEWPORTS[variant];

  return `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<title>Certificate of completion</title>
<style>
${fontFaceCss()}
${print ? '@page{size:A4 landscape;margin:0}' : ''}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:${FONT_STACK};}
${print ? 'html,body{width:297mm;height:210mm;overflow:hidden}.page{width:297mm;height:210mm;overflow:hidden}' : `html,body{width:${size.width}px;height:${size.height}px;overflow:hidden}`}
img{-webkit-user-drag:none}
</style></head>
<body>${body}</body></html>`;
};

/**
 * Runs in the page: shrinks text that overflows (a single long word, too many
 * lines) one step at a time. If even the smallest size is too wide, as a last
 * resort the word may break anywhere, so nothing is ever cut off.
 */
export const FIT_SCRIPT = `(() => {
  const shrink = (el, maxLines, min) => {
    let size = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 0; i < 80; i++) {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      const tooWide = el.scrollWidth > el.clientWidth + 1;
      const tooTall = maxLines > 0 && el.offsetHeight > lineHeight * maxLines + 2;
      if ((!tooWide && !tooTall) || size <= min) return tooWide;
      size -= 2;
      el.style.fontSize = size + 'px';
    }
    return el.scrollWidth > el.clientWidth + 1;
  };
  for (const el of document.querySelectorAll('[data-fit]')) {
    const maxLines = Number(el.dataset.maxLines || 0);
    const min = Number(el.dataset.minSize || 18);
    if (shrink(el, maxLines, min)) {
      el.style.overflowWrap = 'anywhere';
      shrink(el, 0, min);
    }
  }
})()`;
