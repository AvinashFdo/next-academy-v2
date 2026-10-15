// `npm run certificates:backfill [-- --dry-run] [-- --force]`
//
// Re-renders every certificate issued with the old pdfkit design (designVersion 1)
// in the new design: the PDF, the thumbnail and the share image. Certificate
// numbers, issue dates, verify links and the PDF's file path do not change, and
// the name and course title printed are the stored snapshot (backfilled from the
// learner and course when the snapshot columns were added).
//
// A certificate that cannot be rendered (e.g. a name with characters the fonts
// cannot display) keeps its old PDF; it is flagged for attention and the Admins
// are emailed, exactly as for a new certificate. Safe to run more than once: it
// only touches certificates still on design 1, unless --force is given.
//
//   --dry-run   list what would be done, change nothing
//   --force     also re-render certificates already on the new design
import 'dotenv/config';
import prisma from '../src/utils/prisma';
import { closeBrowser } from '../src/certificates';
import { renderNow } from '../src/services/certificateRender.service';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const force = args.has('--force');

(async () => {
  const certificates = await prisma.certificate.findMany({
    where: force ? {} : { designVersion: { lt: 2 } },
    select: { id: true, certificateNumber: true, recipientName: true, courseTitleSnapshot: true, revokedAt: true },
    orderBy: { issuedAt: 'asc' },
  });
  console.log(`${certificates.length} certificate(s) to ${dryRun ? 'check (dry run)' : 're-render'}${force ? ' (forced)' : ''}`);

  let done = 0, flagged = 0, failed = 0;
  for (const c of certificates) {
    const label = `${c.certificateNumber}  ${c.recipientName} / ${c.courseTitleSnapshot}${c.revokedAt ? '  [revoked]' : ''}`;
    if (dryRun) {
      console.log(`would render  ${label}`);
      continue;
    }
    try {
      const outcome = await renderNow(c.id);
      if (outcome.ok) {
        done++;
        console.log(`rendered      ${label}`);
      } else {
        flagged++;
        console.log(`FLAGGED       ${label}\n              ${outcome.message} (old PDF kept)`);
      }
    } catch (err) {
      failed++;
      console.log(`FAILED        ${label}\n              ${err instanceof Error ? err.message : err} (old PDF kept)`);
    }
  }
  if (!dryRun) console.log(`\nDone: ${done} rendered, ${flagged} flagged for attention, ${failed} failed.`);
  await closeBrowser();
  process.exit(failed ? 1 : 0);
})().catch(async (err) => {
  console.error(err);
  await closeBrowser();
  process.exit(2);
});
