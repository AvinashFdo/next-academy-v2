// `npm run ratings:recompute`: repairs every course's cached ratingAvg and ratingCount from
// its PUBLISHED reviews. A dry run by default: it prints the stored values next to the
// calculated ones and changes nothing. Add --confirm to write them.
//
//   npm run ratings:recompute               (dry run)
//   npm run ratings:recompute -- --confirm  (apply)
import dotenv from 'dotenv';
dotenv.config();
import prisma from '../src/utils/prisma';
import { compareAllRatings, recomputeCourseRating } from '../src/services/courseRating.service';

const confirm = process.argv.includes('--confirm');

async function main() {
  console.log(`${confirm ? 'RECOMPUTE' : 'DRY RUN'}: course ratings from published reviews\n`);
  const rows = await compareAllRatings();
  const fmt = (v: { ratingAvg: number; ratingCount: number }) => `${v.ratingAvg.toFixed(1)} (${v.ratingCount})`;
  for (const r of rows) {
    console.log(`  ${r.changed ? 'CHANGE' : 'ok    '}  ${r.slug.slice(0, 42).padEnd(42)}  ${fmt(r.before).padEnd(10)} ->  ${fmt(r.after)}`);
  }
  const changed = rows.filter((r) => r.changed);
  console.log(`\n${rows.length} courses, ${changed.length} ${changed.length === 1 ? 'differs' : 'differ'}.`);
  if (!confirm) {
    console.log(changed.length ? 'Nothing was written. Re-run with --confirm to apply.' : 'Nothing to change.');
    return;
  }
  for (const r of changed) await recomputeCourseRating(r.id);
  console.log(`Updated ${changed.length} course${changed.length === 1 ? '' : 's'}.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
