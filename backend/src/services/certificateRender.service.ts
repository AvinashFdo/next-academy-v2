import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import prisma from '../utils/prisma';
import { UPLOAD_DIRS } from '../utils/files';
import { AppError } from '../utils/errors';
import { appUrl } from '../emails/config';
import { sendTemplate } from '../emails/send';
import { firstNameOf, formatDateTime } from '../emails/format';
import { renderCertificate, UnsupportedCharactersError, unsupportedCharacters, cleanText, type CertificateData } from '../certificates';

// Turns a Certificate row into its stored files: the PDF, a thumbnail and a share
// image (uploads/certificates/<id>.pdf, <id>-thumb.png, <id>-share.png), always
// from the row's snapshot (recipientName, courseTitleSnapshot), never the live
// user or course.
//
//  - Issue paths call enqueueRender(): an in-process queue, one job at a time
//    (the renderer itself also limits Chromium to 2 at once), one retry.
//  - Files are written to temp names and renamed, so a reader never sees half a
//    file; the database row is updated only after all three are in place.
//  - Text the embedded fonts cannot display never produces a PDF: the certificate
//    is flagged (renderError), the problem is logged, and every active Admin gets
//    one email (never Finance or the learner).
//  - renderNow() is the on-demand path (admin Regenerate, and a download or image
//    request when the files are not there yet).

export type CertificateRow = {
  id: string;
  certificateNumber: string;
  recipientName: string;
  courseTitleSnapshot: string;
  issuedAt: Date;
  revokedAt: Date | null;
  fileUrl: string | null;
  thumbnailUrl: string | null;
  shareImageUrl: string | null;
  renderError: string | null;
};

const dataOf = (c: CertificateRow): CertificateData => ({
  recipientName: c.recipientName,
  courseTitle: c.courseTitleSnapshot,
  certificateNumber: c.certificateNumber,
  issuedAt: c.issuedAt,
  revokedAt: c.revokedAt,
});

const urlFor = (id: string, suffix: string) => `/uploads/certificates/${id}${suffix}`;
export const fileFor = (id: string, suffix: string) => path.join(UPLOAD_DIRS.certificates, `${id}${suffix}`);

/** Writes to a temp file now; the returned function moves it into place. */
const writeAtomically = (target: string, bytes: Buffer): (() => void) => {
  const temp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(temp, bytes);
  return () => fs.renameSync(temp, target);
};

export type RenderOutcome = { ok: true } | { ok: false; reason: 'unsupported-characters'; message: string };

const unsupportedMessage = (characters: string[]) =>
  `The name or course title contains characters the certificate fonts can't display: ${characters.join(' ')}`;

// --- Flag a certificate that cannot be rendered, and tell the Admins ---------

const flagForAttention = async (c: CertificateRow, err: UnsupportedCharactersError): Promise<void> => {
  const message = unsupportedMessage(err.characters);
  console.error(`[certificate] ${c.certificateNumber} not rendered: ${message}`);
  const flagged = await prisma.certificate.update({
    where: { id: c.id },
    data: { renderError: message, renderAttentionAt: new Date() },
    include: { user: { select: { email: true } } },
  });

  try {
    const nameBad = unsupportedCharacters(cleanText(c.recipientName)).length > 0;
    const titleBad = unsupportedCharacters(cleanText(c.courseTitleSnapshot)).length > 0;
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { name: true, email: true } });
    for (const admin of admins) {
      await sendTemplate(
        'certificate-attention',
        admin.email,
        {
          firstName: firstNameOf(admin.name),
          email: admin.email,
          certificateNumber: c.certificateNumber,
          learnerName: c.recipientName,
          learnerEmail: flagged.user.email,
          courseTitle: c.courseTitleSnapshot,
          field: nameBad && titleBad ? 'name and course title' : titleBad ? 'course title' : 'name',
          problemCharacters: err.characters.join(' '),
          flaggedAt: formatDateTime(new Date()),
          adminUrl: `${appUrl()}/admin/certificates?search=${encodeURIComponent(c.certificateNumber)}`,
        },
        // Once per certificate and Admin; Regenerate shows its own result on screen.
        { dedupeKey: `certificate-attention:${c.id}:${admin.email.toLowerCase()}` }
      );
    }
  } catch (mailErr) {
    console.error('[certificate] could not send the attention email:', mailErr);
  }
};

// --- Render and store ---------------------------------------------------------

const inFlight = new Map<string, Promise<RenderOutcome>>();

const renderAndStore = async (certificateId: string): Promise<RenderOutcome> => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) throw new AppError('Certificate not found', 404);

  let pdf: Buffer, thumb: Buffer, share: Buffer;
  try {
    // The stored PDF is always the clean design (even for a revoked certificate);
    // the revoked copy is made on demand for admins.
    const clean = { ...dataOf(certificate), revokedAt: null };
    pdf = await renderCertificate('pdf', clean);
    thumb = await renderCertificate('thumb', clean);
    share = await renderCertificate('share', clean);
  } catch (err) {
    if (err instanceof UnsupportedCharactersError) {
      await flagForAttention(certificate, err);
      return { ok: false, reason: 'unsupported-characters', message: unsupportedMessage(err.characters) };
    }
    throw err;
  }

  fs.mkdirSync(UPLOAD_DIRS.certificates, { recursive: true });
  const commit = [
    writeAtomically(fileFor(certificate.id, '.pdf'), pdf),
    writeAtomically(fileFor(certificate.id, '-thumb.png'), thumb),
    writeAtomically(fileFor(certificate.id, '-share.png'), share),
  ];
  commit.forEach((rename) => rename());

  await prisma.certificate.update({
    where: { id: certificate.id },
    data: {
      fileUrl: urlFor(certificate.id, '.pdf'),
      thumbnailUrl: urlFor(certificate.id, '-thumb.png'),
      shareImageUrl: urlFor(certificate.id, '-share.png'),
      designVersion: 2,
      renderError: null,
      renderAttentionAt: null,
    },
  });
  return { ok: true };
};

/** Renders now (shared with any render of the same certificate already running). */
export const renderNow = (certificateId: string): Promise<RenderOutcome> => {
  const running = inFlight.get(certificateId);
  if (running) return running;
  const job = renderAndStore(certificateId).finally(() => inFlight.delete(certificateId));
  inFlight.set(certificateId, job);
  return job;
};

// --- Background queue ---------------------------------------------------------

const queue: string[] = [];
let draining = false;
const RETRY_DELAY_MS = 2000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs after each queued render (success or final failure). The issue email is sent from
// here, so it can carry the rendered thumbnail; set by certificate.service.
let afterRender: ((certificateId: string) => Promise<void>) | null = null;
export const setAfterRender = (fn: (certificateId: string) => Promise<void>): void => {
  afterRender = fn;
};

const drain = async () => {
  if (draining) return;
  draining = true;
  try {
    for (let id = queue.shift(); id; id = queue.shift()) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await renderNow(id);
          break;
        } catch (err) {
          console.error(`[certificate] render of ${id} failed (attempt ${attempt}/2):`, err instanceof Error ? err.message : err);
          if (attempt === 1) await sleep(RETRY_DELAY_MS);
          // After the second failure the files simply stay missing; a download or
          // image request renders on demand, and the admin can press Regenerate.
        }
      }
      try {
        await afterRender?.(id);
      } catch (err) {
        console.error(`[certificate] follow-up for ${id} failed:`, err instanceof Error ? err.message : err);
      }
    }
  } finally {
    draining = false;
  }
};

/** Fire-and-forget: render this certificate in the background. Never throws. */
export const enqueueRender = (certificateId: string): void => {
  if (!queue.includes(certificateId)) queue.push(certificateId);
  void drain();
};

/** On start-up: pick up certificates that were issued but never rendered (e.g. the server restarted). */
export const resumePendingRenders = async (): Promise<void> => {
  try {
    const pending = await prisma.certificate.findMany({
      where: { fileUrl: null, renderError: null, revokedAt: null },
      select: { id: true },
      take: 200,
    });
    pending.forEach((c) => enqueueRender(c.id));
    if (pending.length) console.log(`[certificate] queued ${pending.length} unrendered certificate(s)`);
  } catch (err) {
    console.error('[certificate] could not check for unrendered certificates:', err);
  }
};

// --- On-demand access to the stored files -------------------------------------

export type StoredKind = 'pdf' | 'thumb' | 'share';
const SUFFIX: Record<StoredKind, string> = { pdf: '.pdf', thumb: '-thumb.png', share: '-share.png' };

/**
 * Path of a stored file, rendering the certificate first if it is missing.
 * Returns null when there is nothing to serve (flagged for attention, or the
 * render failed for another reason).
 */
export const storedFile = async (certificate: CertificateRow, kind: StoredKind): Promise<string | null> => {
  const file = fileFor(certificate.id, SUFFIX[kind]);
  if (fs.existsSync(file)) return file;
  if (certificate.renderError) return null;
  try {
    const outcome = await renderNow(certificate.id);
    if (!outcome.ok) return null;
  } catch (err) {
    console.error(`[certificate] on-demand render of ${certificate.certificateNumber} failed:`, err instanceof Error ? err.message : err);
    return null;
  }
  return fs.existsSync(file) ? file : null;
};

/** The admin-only revoked copy (red banner and watermark), made on demand, never stored. */
export const renderRevokedCopy = async (certificate: CertificateRow): Promise<Buffer> => {
  try {
    return await renderCertificate('revoked', dataOf(certificate));
  } catch (err) {
    if (err instanceof UnsupportedCharactersError) throw new AppError(unsupportedMessage(err.characters), 422);
    throw err;
  }
};

// --- Thumbnail for an email -----------------------------------------------------

const MAX_EMAIL_IMAGE_BYTES = 150 * 1024;

/**
 * The stored thumbnail as an email attachment, or null when it is not rendered yet
 * (the email then shows a text card instead of a broken image). A thumbnail over
 * ~150 KB is re-rendered at normal size (480 px wide); if that is still too big, none.
 */
export const loadEmailThumbnail = async (certificate: CertificateRow): Promise<Buffer | null> => {
  const file = fileFor(certificate.id, SUFFIX.thumb);
  if (!fs.existsSync(file)) return null;
  const stored = fs.readFileSync(file);
  if (stored.length <= MAX_EMAIL_IMAGE_BYTES) return stored;
  try {
    const small = await renderCertificate('thumb', { ...dataOf(certificate), revokedAt: null }, { scale: 1 });
    return small.length <= MAX_EMAIL_IMAGE_BYTES ? small : null;
  } catch {
    return null;
  }
};
