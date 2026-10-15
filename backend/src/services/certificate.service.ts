import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import prisma from '../utils/prisma';
import { Prisma } from '../generated/prisma';
import { AppError } from '../utils/errors';
import { UPLOAD_DIRS, safeResolvePath } from '../utils/files';
import { queueTemplate, sendTemplate } from '../emails/send';
import { appUrl } from '../emails/config';
import { firstNameOf, formatDate } from '../emails/format';
import { hasAccessStatus } from './courseAccess.service';

const ensureDir = (dir: string) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
};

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
  issuedAt: Date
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
  };
};

// ─── PDF generation ─────────────────────────────────────────────────────────────

const LOGO_PATH = path.resolve(__dirname, '../../../frontend/public/brand/altitude-vertical.png');

const generateCertificatePdf = async (params: {
  certificateId: string;
  learnerName: string;
  courseTitle: string;
  certificateNumber: string;
  issuedAt: Date;
}): Promise<string> => {
  ensureDir(UPLOAD_DIRS.certificates);
  const fileName = `${params.certificateId}.pdf`;
  const filePath = path.join(UPLOAD_DIRS.certificates, fileName);

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  const { width, height } = doc.page;

  // Off-white background with an ink border frame
  doc.rect(0, 0, width, height).fill('#F7F9FC');
  doc.rect(24, 24, width - 48, height - 48).lineWidth(2).stroke('#161B26');
  doc.rect(34, 34, width - 68, height - 68).lineWidth(0.75).stroke('#2F6FDB');

  if (fs.existsSync(LOGO_PATH)) {
    doc.image(LOGO_PATH, width / 2 - 45, 60, { width: 90 });
  }

  doc
    .font('Helvetica')
    .fontSize(13)
    .fillColor('#626B7A')
    .text('CERTIFICATE OF COMPLETION', 0, 170, { align: 'center', characterSpacing: 3 });

  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#394152')
    .text('This certifies that', 0, 210, { align: 'center' });

  doc
    .font('Helvetica-Bold')
    .fontSize(38)
    .fillColor('#161B26')
    .text(params.learnerName, 0, 245, { align: 'center' });

  doc
    .font('Helvetica')
    .fontSize(18)
    .fillColor('#394152')
    .text('has successfully completed the course', 0, 305, { align: 'center' });

  doc
    .font('Helvetica-Bold')
    .fontSize(26)
    .fillColor('#2F6FDB')
    .text(params.courseTitle, 60, 340, { align: 'center', width: width - 120 });

  const issuedDate = params.issuedAt.toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#626B7A')
    .text(`Issued ${issuedDate}`, 0, height - 90, { align: 'center' })
    .text(`Certificate No. ${params.certificateNumber}`, 0, height - 74, { align: 'center' });

  doc.end();

  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  return `/uploads/certificates/${fileName}`;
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

  const certificate = await prisma.certificate.create({
    data: { userId, courseId, certificateNumber, issuedAt },
  });

  const fileUrl = await generateCertificatePdf({
    certificateId: certificate.id,
    learnerName: user.name,
    courseTitle: course.title,
    certificateNumber,
    issuedAt,
  });

  const updated = await prisma.certificate.update({ where: { id: certificate.id }, data: { fileUrl } });

  if (user.notifyCertificates) {
    queueTemplate('certificate-issued', user.email, certificateEmailData(user, course.title, certificateNumber, issuedAt), {
      dedupeKey: `certificate-issued:${certificate.id}`,
    });
  }

  return updated;
};

// ─── Learner: my certificates ───────────────────────────────────────────────────

export const getMyCertificates = async (userId: string) => {
  return prisma.certificate.findMany({
    // A revoked certificate is no longer the learner's to show or download.
    where: { userId, revokedAt: null },
    include: { course: { select: { id: true, title: true, slug: true, thumbnail: true } } },
    orderBy: { issuedAt: 'desc' },
  });
};

// ─── Download (owner or ADMIN) ──────────────────────────────────────────────────

export const getCertificateForDownload = async (
  certificateId: string,
  requesterId: string,
  requesterRole: string
) => {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) throw new AppError('Certificate not found', 404);
  if (certificate.userId !== requesterId && requesterRole !== 'ADMIN') {
    throw new AppError('You do not have permission to access this certificate', 403);
  }
  // Revoked certificates look as if they don't exist to the learner. Admins
  // can still fetch the file (e.g. to see what was revoked).
  if (certificate.revokedAt && requesterRole !== 'ADMIN') throw new AppError('Certificate not found', 404);
  if (!certificate.fileUrl) throw new AppError('Certificate file is not ready yet', 404);

  return safeResolvePath(certificate.fileUrl, UPLOAD_DIRS.certificates);
};

// ─── Public: verify by certificate number (hides revoked) ─────────────────────

export const verifyCertificate = async (number: string) => {
  const certificate = await prisma.certificate.findUnique({
    where: { certificateNumber: number },
    include: {
      user: { select: { name: true } },
      course: { select: { title: true } },
    },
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
      courseTitle: certificate.course.title,
    };
  }

  return {
    status: 'VALID' as const,
    certificateNumber: certificate.certificateNumber,
    learnerName: certificate.user.name,
    courseTitle: certificate.course.title,
    issuedAt: certificate.issuedAt,
  };
};

// ─── Admin ──────────────────────────────────────────────────────────────────────

export const getAdminCertificates = async (search?: string, page = 1, limit = 20) => {
  const where: Prisma.CertificateWhereInput | undefined = search
    ? {
        OR: [
          { certificateNumber: { contains: search, mode: 'insensitive' } },
          { user: { name: { contains: search, mode: 'insensitive' } } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
          { course: { title: { contains: search, mode: 'insensitive' } } },
        ],
      }
    : undefined;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [certificates, total, issued, issuedThisMonth, revoked] = await Promise.all([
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
  ]);

  return { certificates, total, page, limit, summary: { issued, issuedThisMonth, revoked } };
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

  const certificate = await prisma.certificate.create({
    data: { userId, courseId, certificateNumber, issuedAt },
  });

  const fileUrl = await generateCertificatePdf({
    certificateId: certificate.id,
    learnerName: user.name,
    courseTitle: course.title,
    certificateNumber,
    issuedAt,
  });

  const issued = await prisma.certificate.update({ where: { id: certificate.id }, data: { fileUrl } });

  // Same email as an automatic issue, and the same preference: a learner who
  // turned certificate emails off does not get it.
  if (user.notifyCertificates) {
    queueTemplate('certificate-issued', user.email, certificateEmailData(user, course.title, certificateNumber, issuedAt), {
      dedupeKey: `certificate-issued:${certificate.id}`,
    });
  }

  return issued;
};

export const resendCertificate = async (certificateId: string) => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: certificateId },
    include: { user: true, course: { select: { title: true } } },
  });
  if (!certificate) throw new AppError('Certificate not found', 404);
  if (certificate.revokedAt) throw new AppError('This certificate has been revoked', 409);

  const result = await sendTemplate(
    'certificate-resend',
    certificate.user.email,
    certificateEmailData(certificate.user, certificate.course.title, certificate.certificateNumber, certificate.issuedAt)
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
