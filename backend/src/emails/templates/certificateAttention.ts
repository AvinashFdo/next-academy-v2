import { md } from '../markup';
import type { CertificateAttentionData, TemplateDef } from '../types';

// 4.10 Certificate needs attention (internal: active Admin users only, never a learner)
export const certificateAttention: TemplateDef<CertificateAttentionData> = {
  from: 'alerts',
  subject: (d) => `[Action needed] Certificate ${d.certificateNumber} could not be created`,
  preheader: (d) => `${d.learnerName}'s certificate has characters the certificate fonts can't display.`,
  why: () => md`You're receiving this because you're an Admin on Altitude Learning Lab. Every active Admin gets these alerts.`,
  blocks: (d) => [
    { eyebrow: ['warn', 'NEEDS ATTENTION'] },
    { h1: "A certificate couldn't be created" },
    {
      note: ['warn', md`**No PDF was produced.** The ${d.field} contains characters the certificate fonts can't display: ${d.problemCharacters}. We don't print a broken certificate, so the learner sees "being prepared" until this is fixed.`],
    },
    {
      kv: [
        ['Certificate number', d.certificateNumber],
        ['Learner', `${d.learnerName} · ${d.learnerEmail}`],
        ['Course', d.courseTitle],
        ['Flagged at', d.flaggedAt],
      ],
    },
    { btn: ['Open Certificates', d.adminUrl] },
    { small: md`Fix the learner's name or the course title, then press **Regenerate** on the certificate. The certificate number and verify link stay the same.` },
  ],
};
