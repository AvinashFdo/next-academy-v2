import crypto from 'crypto';
import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';
import { AppError } from '../utils/errors';
import { queueTemplate, sendTemplate } from '../emails/send';
import { appUrl } from '../emails/config';
import { firstNameOf, formatDate } from '../emails/format';
import { hasAccessStatus } from './courseAccess.service';
import { cleanText } from '../certificates';
import { enqueueRender, loadEmailThumbnail, renderNow, renderRevokedCopy, setAfterRender, storedFile } from './certificateRender.service';

// ─── Readable certificate number: ALL-{YYYY}-{6 digits} ──────────────────────

const generateCertificateNumber = async (): Promise<string> => {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 10; attempt++) {
    const digits = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const number = `ALL-${year}-${digits}`;
    const existing = await prisma.certificate.findUnique({ where: { certificateNumber: number } });
    if (!existing) return number;
  }
  throw new AppError('Could not generate a unique certificate number, please try again', 500);
};

// ─── Certificate emails ────────────────────────────────────────────────────────

const linkedInUrl = (courseTitle: string, certificateNumber: string, issuedAt: Date, verifyUrl: string) =>
  'https://www.linkedin.com/profile/add?' +
  new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: courseTitle,
    organizationName: 'Altitude Learning Lab',
    issueYear: String(issuedAt.getFullYear()),
    issueMonth: String(issuedAt.getMonth() + 1),
    certId: certificateNumber,
    certUrl: verifyUrl,
  })
    .toString()
    .replace(/\+/g, '%20');

export const certificateEmailData = (
  user: { name: string; email: string },
  courseTitle: string,
  certificateNumber: string,
  issuedAt: Date,
  thumbnailPng: Buffer | null = null
) => {
  const verifyUrl = `${appUrl()}/certificates/verify/${encodeURIComponent(certificateNumber)}`;
  return {
    firstName: firstNameOf(user.name),
    email: user.email,
    fullName: user.name,
    courseTitle,
    certificateNumber,
    issuedAt: formatDate(issuedAt),
    // The PDF needs a signed-in session, so the button goes to the certificates page.
    certificateUrl: `${appUrl()}/learner/certificates`,
    linkedInUrl: linkedInUrl(courseTitle, certificateNumber, issuedAt, verifyUrl),
    verifyUrl,
    thumbnailPng,
  };
};

// ─── Issue automatically when an enrollment reaches 100% ──────────────────────
// Safe to call unconditionally — no-op if one already exists (unique
// [userId, courseId] constraint) or if progress is below 100.

export const issueCertificateIfEligible = async (userId: string, courseId: string) => {
  const [enrollment, existing] = await Promise.all([
    prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } }),
    prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } }),
  ]);

  // No new certificate for an enrolment that gives no access (e.g. refunded).
  if (!enrollment || !hasAccessStatus(enrollment.paymentStatus) || enrollment.progress < 100 || existing) return existing;

  // If the course's last module has a module assessment, lesson completion
  // alone isn't enough — it must be passed (or waived) first.
  const lastModule = await prisma.module.findFirst({
    where: { courseId },
    orderBy: { order: 'desc' },
    select: { id: true, assessment: { select: { id: true } } },
  });
  if (lastModule?.assessment) {
    const moduleProgress = await prisma.moduleProgress.findUnique({
      where: { enrollmentId_moduleId: { enrollmentId: enrollment.id, moduleId: lastModule.id } },
    });
    if (!moduleProgress?.assessmentPassedAt && !moduleProgress?.waivedAt) return null;
  }

  const [user, course] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.course.findUnique({ where: { id: courseId } }),
  ]);
  if (!user || !course) return null;

  const certificateNumber = await generateCertificateNumber();
  const issuedAt = new Date();

  // What the certificate says is fixed here; the files are rendered in the background.
  let certificate;
  try {
    certificate = await prisma.certificate.create({
      data: {
        userId, courseId, certificateNumber, issuedAt,
        recipientName: cleanText(user.name),
        courseTitleSnapshot: cleanText(course.title),
        designVersion: 2,
      },
    });
  } catch (err) {
    // Two requests finished the course at the same moment and the other one issued it first:
    // that certificate is the answer, and only its creator renders and emails it.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const winner = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
      if (winner) return winner;
    }
    throw err;
  }
  // The issue email goes out once the render has finished, so it can carry the thumbnail.
  enqueueRender(certificate.id);

  return certificate;
};

// ─── Learner: my certificates ───────────────────────────────────────────────────

export const getMyCertificates = async (userId: string) => {
  const rows = await prisma.certificate.findMany({
    // A revoked certificate is no longer the learner's to show or download.
    where: { userId, revokedAt: null },
    include: { course: { select: { id: true, title: true, slug: true, thumbnail: true } } },
    orderBy: { issuedAt: 'desc' },
  });
  // What the certificate says is the snapshot. `ready` is false while the PDF is being
  // prepared (or could not be made: the learner is not told why; an admin is). A certificate with
  // an older-design PDF that cannot be re-rendered keeps it and stays downloadable..
  return rows.map(({ renderError, renderAttentionAt, ...c }) => ({ ...c, ready: !!c.fileUrl }));
};

// ─── Download (owner or ADMIN) ──────────────────────────────────────────────────

export type CertificateDownload =
  | { kind: 'file'; path: string; filename: string }
  | { kind: 'buffer'; data: Buffer; filename: string };

export const getCertificateForDownload = async (
  certificateId: string,
  requesterId: string,
  requesterRole: string
): Promise<CertificateDownload> => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  // Someone else's certificate looks exactly like one that does not exist (an admin may open any).
  if (!certificate || (certificate.userId !== requesterId && requesterRole !== 'ADMIN')) {
    throw new AppError('Certificate not found', 404);
  }
  // Revoked certificates look as if they don't exist to the learner. An admin gets
  // a revoked copy (banner and watermark), never the clean PDF.
  if (certificate.revokedAt) {
    if (requesterRole !== 'ADMIN') throw new AppError('Certificate not found', 404);
    return { kind: 'buffer', data: await renderRevokedCopy(certificate), filename: `REVOKED-${certificate.certificateNumber}.pdf` };
  }

  const file = await storedFile(certificate, 'pdf');
  if (!file) {
    if (certificate.renderError && requesterRole === 'ADMIN') throw new AppError(certificate.renderError, 409);
    throw new AppError('Certificate file is not ready yet', 404);
  }
  return { kind: 'file', path: file, filename: `Certificate-${certificate.certificateNumber}.pdf` };
};

// ─── Admin thumbnail: any status (revoked included), rendered on demand if missing ─

export const getAdminCertificateThumbnail = async (certificateId: string): Promise<string> => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) throw new AppError('Certificate not found', 404);
  const file = await storedFile(certificate, 'thumb');
  if (!file) throw new AppError(certificate.renderError ?? 'The thumbnail is not available', 404);
  return file;
};

// ─── Public images (thumbnail, share image) by certificate number ───────────────

export const getPublicCertificateImage = async (number: string, kind: 'thumb' | 'share'): Promise<string> => {
  const certificate = await prisma.certificate.findUnique({ where: { certificateNumber: number } });
  // A revoked certificate has no public image.
  if (!certificate || certificate.revokedAt) throw new AppError('Not found', 404);
  const file = await storedFile(certificate, kind);
  if (!file) throw new AppError('Not found', 404);
  return file;
};

// ─── Public: verify by certificate number (hides revoked) ─────────────────────

export const verifyCertificate = async (number: string) => {
  const certificate = await prisma.certificate.findUnique({
    where: { certificateNumber: number },
  });

  if (!certificate) {
    throw new AppError('No valid certificate found for this number', 404);
  }

  // A revoked certificate is still reported, so someone checking an old link
  // sees that it is no longer valid. It names the certificate and course only:
  // never the learner.
  if (certificate.revokedAt) {
    return {
      status: 'REVOKED' as const,
      certificateNumber: certificate.certificateNumber,
      courseTitle: certificate.courseTitleSnapshot,
    };
  }

  return {
    status: 'VALID' as const,
    certificateNumber: certificate.certificateNumber,
    learnerName: certificate.recipientName,
    courseTitle: certificate.courseTitleSnapshot,
    issuedAt: certificate.issuedAt,
  };
};

// ─── Admin ──────────────────────────────────────────────────────────────────────

export const getAdminCertificates = async (search?: string, page = 1, limit = 20, onlyNeedsAttention = false) => {
  const searchWhere: Prisma.CertificateWhereInput | undefined = search
    ? {
        OR: [
          { certificateNumber: { contains: search, mode: 'insensitive' } },
          { user: { name: { contains: search, mode: 'insensitive' } } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
          { course: { title: { contains: search, mode: 'insensitive' } } },
          { recipientName: { contains: search, mode: 'insensitive' } },
          { courseTitleSnapshot: { contains: search, mode: 'insensitive' } },
        ],
      }
    : undefined;
  const where: Prisma.CertificateWhereInput | undefined = onlyNeedsAttention
    ? { AND: [searchWhere ?? {}, { renderError: { not: null } }] }
    : searchWhere;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [certificates, total, issued, issuedThisMonth, revoked, needsAttention] = await Promise.all([
    prisma.certificate.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
        revokedBy: { select: { id: true, name: true } },
      },
      orderBy: { issuedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.certificate.count({ where }),
    // Header summary: certificates currently valid (not revoked).
    prisma.certificate.count({ where: { revokedAt: null } }),
    prisma.certificate.count({ where: { revokedAt: null, issuedAt: { gte: startOfMonth } } }),
    prisma.certificate.count({ where: { revokedAt: { not: null } } }),
    prisma.certificate.count({ where: { renderError: { not: null } } }),
  ]);

  return { certificates, total, page, limit, summary: { issued, issuedThisMonth, revoked, needsAttention } };
};

export const manuallyIssueCertificate = async (userId: string, courseId: string, issuedAtInput?: unknown) => {
  // Optional back-dated issue date (yyyy-mm-dd or ISO); never in the future.
  let issuedAt = new Date();
  if (issuedAtInput !== undefined && issuedAtInput !== null && issuedAtInput !== '') {
    const parsed = new Date(String(issuedAtInput));
    if (Number.isNaN(parsed.getTime())) throw new AppError('Enter a valid issue date', 400);
    if (parsed.getTime() > Date.now()) throw new AppError('The issue date cannot be in the future', 400);
    issuedAt = parsed;
  }

  const existing = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (existing) throw new AppError('A certificate already exists for this learner and course', 409);

  const [user, course] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.course.findUnique({ where: { id: courseId } }),
  ]);
  if (!user) throw new AppError('User not found', 404);
  if (!course) throw new AppError('Course not found', 404);

  const certificateNumber = await generateCertificateNumber();

  let issued;
  try {
    issued = await prisma.certificate.create({
      data: {
        userId, courseId, certificateNumber, issuedAt,
        recipientName: cleanText(user.name),
        courseTitleSnapshot: cleanText(course.title),
        designVersion: 2,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('A certificate already exists for this learner and course', 409);
    }
    throw err;
  }
  // The issue email goes out once the render has finished (same preference and dedupe as before).
  enqueueRender(issued.id);

  return issued;
};

export const resendCertificate = async (certificateId: string) => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: certificateId },
    include: { user: true, course: { select: { title: true } } },
  });
  if (!certificate) throw new AppError('Certificate not found', 404);
  if (certificate.revokedAt) throw new AppError('This certificate has been revoked', 409);

  const thumbnail = await loadEmailThumbnail(certificate);
  const result = await sendTemplate(
    'certificate-resend',
    certificate.user.email,
    certificateEmailData({ name: certificate.recipientName, email: certificate.user.email }, certificate.courseTitleSnapshot, certificate.certificateNumber, certificate.issuedAt, thumbnail)
  );
  if (result !== 'sent') throw new AppError('We could not send the email. Please try again.', 502);
};

export const revokeCertificate = async (certificateId: string, reason: unknown, revokedById: string) => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) throw new AppError('Certificate not found', 404);
  if (certificate.revokedAt) throw new AppError('This certificate has already been revoked', 400);

  const trimmed = typeof reason === 'string' ? reason.trim() : '';
  if (!trimmed) throw new AppError('A reason is required to revoke a certificate', 400);
  if (trimmed.length > 500) throw new AppError('The reason must be 500 characters or fewer', 400);

  return prisma.certificate.update({
    where: { id: certificateId },
    data: { revokedAt: new Date(), revokedReason: trimmed, revokedById, revocationSource: 'MANUAL' },
  });
};

// Re-snapshot the learner's current name and the course's current title, render
// again (current signatory) and keep the number, issue date and verify link.
export const regenerateCertificate = async (certificateId: string) => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: certificateId },
    include: { user: { select: { name: true } }, course: { select: { title: true } } },
  });
  if (!certificate) throw new AppError('Certificate not found', 404);

  await prisma.certificate.update({
    where: { id: certificateId },
    data: { recipientName: cleanText(certificate.user.name), courseTitleSnapshot: cleanText(certificate.course.title) },
  });

  const outcome = await renderNow(certificateId);
  if (!outcome.ok) throw new AppError(outcome.message, 422, { code: 'UNSUPPORTED_CHARACTERS' });
  return prisma.certificate.findUniqueOrThrow({ where: { id: certificateId } });
};

// The "you've earned your certificate" email: sent after the render (so the thumbnail is
// inside it), once per certificate (dedupe), only to learners who want certificate emails.
export const sendIssuedEmail = async (certificateId: string): Promise<void> => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId }, include: { user: true } });
  if (!certificate || certificate.revokedAt || !certificate.user.notifyCertificates) return;
  const thumbnail = await loadEmailThumbnail(certificate);
  await sendTemplate(
    'certificate-issued',
    certificate.user.email,
    certificateEmailData({ name: certificate.recipientName, email: certificate.user.email }, certificate.courseTitleSnapshot, certificate.certificateNumber, certificate.issuedAt, thumbnail),
    { dedupeKey: `certificate-issued:${certificate.id}` }
  );
};
setAfterRender(sendIssuedEmail);

/** True when a certificate with this number exists, whether it is valid or revoked. */
export const certificateExists = async (number: string): Promise<boolean> =>
  (await prisma.certificate.count({ where: { certificateNumber: number } })) > 0;
