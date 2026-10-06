// One-off repair: enrolments that were stored at 100% progress before module
// assessments counted towards progress. Any enrolment at 100% whose course has
// a visible assessment that is neither passed nor waived is recomputed with the
// current rules (lessons + assessments) and, if it drops below 100, has its
// completedAt cleared. Enrolments that are genuinely complete are not touched.
//
// Run with: npm run repair:progress
import dotenv from 'dotenv';
dotenv.config();
import prisma from '../src/utils/prisma';
import { recomputeEnrollmentProgress } from '../src/services/moduleProgress.service';

async function repairProgress() {
  console.log('Finding enrolments at 100% with unpassed assessments...');

  const enrolments = await prisma.enrollment.findMany({
    where: { progress: 100 },
    include: {
      user: { select: { email: true } },
      course: {
        select: {
          title: true,
          modules: {
            select: { id: true, assessment: { select: { id: true, isHidden: true } } },
          },
        },
      },
      moduleProgress: { select: { moduleId: true, assessmentPassedAt: true, waivedAt: true } },
    },
  });

  console.log(`${enrolments.length} enrolment(s) currently at 100%.`);

  let fixed = 0;
  let withCertificate = 0;

  for (const enrolment of enrolments) {
    const visibleAssessmentModuleIds = enrolment.course.modules
      .filter((m) => m.assessment && !m.assessment.isHidden)
      .map((m) => m.id);
    if (visibleAssessmentModuleIds.length === 0) continue; // nothing that could be unpassed

    const satisfied = new Set(
      enrolment.moduleProgress.filter((p) => p.assessmentPassedAt || p.waivedAt).map((p) => p.moduleId)
    );
    if (visibleAssessmentModuleIds.every((id) => satisfied.has(id))) continue; // genuinely complete

    const updated = await prisma.$transaction(async (tx) => {
      const recomputed = await recomputeEnrollmentProgress(tx, enrolment.userId, enrolment.courseId);
      if (recomputed.progress < 100 && recomputed.completedAt) {
        return tx.enrollment.update({ where: { id: recomputed.id }, data: { completedAt: null } });
      }
      return recomputed;
    });

    const certificate = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: enrolment.userId, courseId: enrolment.courseId } },
      select: { id: true },
    });
    if (certificate) withCertificate++;

    console.log(
      `Fixed: ${enrolment.user.email} — "${enrolment.course.title}" ` +
        `100% → ${updated.progress}%` +
        (certificate ? ' (a certificate was already issued — left untouched)' : '')
    );
    fixed++;
  }

  console.log(`Done. Fixed ${fixed} enrolment(s).` + (withCertificate ? ` ${withCertificate} already had a certificate.` : ''));
}

repairProgress()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
