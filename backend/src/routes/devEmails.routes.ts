import { Router } from 'express';
import { EMAIL_NAMES, renderEmail, type EmailName } from '../emails';
import { buildSamples } from '../emails/samples';
import { renderCertificate } from '../certificates';
import { escapeHtml } from '../utils/html';

// Development only (server.ts does not mount this in production): look at every
// email template with sample data, in a browser, without sending anything.
//   GET /api/dev/emails                       index
//   GET /api/dev/emails/:name?variant=        the HTML email
//   GET /api/dev/emails/:name?format=text     the plain-text part
const router = Router();

// The API's strict security headers would block the logo and course images
// (they live on the web app's origin), so the preview page allows images.
router.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src * data:; style-src 'unsafe-inline'");
  next();
});

router.get('/', (_req, res) => {
  const samples = buildSamples();
  const rows = EMAIL_NAMES.map((name) =>
    Object.keys(samples[name])
      .map((variant) => {
        const base = `/api/dev/emails/${name}?variant=${encodeURIComponent(variant)}`;
        return `<li><b>${escapeHtml(name)}</b> · ${escapeHtml(variant)} — <a href="${base}">HTML</a> · <a href="${base}&format=text">text</a></li>`;
      })
      .join('')
  ).join('');
  res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Email templates</title><body style="font:15px system-ui;max-width:720px;margin:32px auto"><h1>Email templates (dev preview)</h1><ul style="line-height:1.9">${rows}</ul>`);
});

router.get('/:name', async (req, res) => {
  const name = req.params.name as EmailName;
  if (!EMAIL_NAMES.includes(name)) {
    res.status(404).json({ error: `Unknown template. Choose one of: ${EMAIL_NAMES.join(', ')}` });
    return;
  }
  const samples = buildSamples()[name] as Record<string, never>;
  const variant = typeof req.query.variant === 'string' ? req.query.variant : Object.keys(samples)[0];
  if (!samples[variant]) {
    res.status(404).json({ error: `Unknown variant. Choose one of: ${Object.keys(samples).join(', ')}` });
    return;
  }
  const sample = samples[variant] as { thumbnailPng?: Buffer | null; fullName?: string; courseTitle?: string; certificateNumber?: string };
  // Certificate emails: use a real render of the thumbnail when Chromium is available.
  if (sample.thumbnailPng) {
    try {
      sample.thumbnailPng = await renderCertificate('thumb', {
        recipientName: sample.fullName ?? 'Sarah Mitchell',
        courseTitle: sample.courseTitle ?? 'Advanced Leadership',
        certificateNumber: sample.certificateNumber ?? 'ALL-2026-004817',
        issuedAt: new Date(),
      });
    } catch {
      /* keep the placeholder image */
    }
  }
  const email = renderEmail(name, sample as never);
  // The browser cannot resolve cid: links, so the preview shows them as data URIs.
  for (const a of email.attachments ?? []) email.html = email.html.split(`cid:${a.cid}`).join(`data:${a.contentType};base64,${a.content.toString('base64')}`);
  if (req.query.format === 'text') res.type('text/plain').send(`Subject: ${email.subject}\n${email.from ? `From: ${email.from}\n` : ''}\n${email.text}`);
  else res.type('html').send(email.html);
});

export default router;
