// `npm run emails:check`: renders every email template and variant and checks the
// things that must never regress: escaping (a hostile name or course title cannot
// add markup, links or scripts), a clean plain-text part, one-line subjects, safe
// links, and the formatting helpers. Sends nothing and needs no database or SMTP.
import { EMAIL_NAMES, renderEmail, type EmailName } from '../src/emails';
import { buildSamples } from '../src/emails/samples';
import { describeDevice, firstNameOf, formatDate, formatDateTime, maskEmail } from '../src/emails/format';

let failures = 0;
const check = (label: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

const HOSTILE = `<script>alert(1)</script> "q" 'a' & **bold** [click](javascript:alert(1)) <img src=x onerror=alert(2)>`;
// Fields that are addresses, enums or numbers (not free text) keep their values.
const KEEP = /(Url|kind|source|roleLabel|changedBy|expiresIn|expiresAt|Amount|amountPaid|cardLast4|changedAt|flaggedAt|paidAt|refundedAt|issuedAt|deactivatedAt|certificateNumber|orderRef|stripePaymentIntentId)$/i;

const hostile = (value: unknown, key = ''): unknown => {
  if (typeof value === 'string') return KEEP.test(key) ? value : HOSTILE;
  if (Array.isArray(value)) return value.map((v) => hostile(v, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hostile(v, k)]));
  return value;
};

const count = (haystack: string, re: RegExp) => (haystack.match(re) ?? []).length;

const samples = buildSamples();
for (const name of EMAIL_NAMES) {
  for (const [variant, data] of Object.entries(samples[name]) as [string, never][]) {
    const label = `${name}/${variant}`;
    const mail = renderEmail(name as EmailName, data);

    check(`${label}: subject is one non-empty line`, !!mail.subject && !/[\r\n]/.test(mail.subject), mail.subject);
    check(`${label}: HTML shell (lang, tables, preheader, footer)`, /<html lang="en-GB"/.test(mail.html) && mail.html.includes('role="presentation"') && mail.html.includes('Need help? Email'));
    check(`${label}: no leaked placeholders in HTML or text`, !/undefined|\[object|NaN|>null</.test(mail.html + mail.text), mail.text.match(/.{0,30}(undefined|NaN|null).{0,30}/)?.[0]);
    check(`${label}: plain text is clean (no entities, no tags)`, mail.text.length > 50 && !/&(amp|lt|gt|quot|#\d+);|<\/?[a-z][^>]*>/i.test(mail.text), mail.text.match(/.{0,20}(&\w+;|<[a-z][^>]*>).{0,20}/i)?.[0]);
    const hrefs = [...mail.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    check(`${label}: every link is http(s), mailto or #`, hrefs.every((h) => /^(https?:\/\/|mailto:|#)/.test(h)), hrefs.filter((h) => !/^(https?:\/\/|mailto:|#)/.test(h)));
    check(`${label}: every image has alt and width`, [...mail.html.matchAll(/<img [^>]*>/g)].every((m) => /alt="/.test(m[0]) && /width="/.test(m[0])));

    // A hostile name / title / note must not change the markup at all.
    const evil = renderEmail(name as EmailName, hostile(data) as never);
    check(
      `${label}: hostile text adds no script, handler, javascript: link or markup`,
      !/<script|<img src=x|href="javascript:/i.test(evil.html) &&
        count(evil.html, /<strong/g) === count(mail.html, /<strong/g) &&
        count(evil.html, /<a /g) === count(mail.html, /<a /g),
      { strong: [count(mail.html, /<strong/g), count(evil.html, /<strong/g)], a: [count(mail.html, /<a /g), count(evil.html, /<a /g)] }
    );
    check(`${label}: hostile subject stays on one line`, !/[\r\n]/.test(evil.subject));

    const pre = (/color:#F3F7FC;">(.*?)&#8199;/.exec(mail.html)?.[1] ?? '').replace(/&#39;/g, "'");
    if (pre.length < 40 || pre.length > 110) console.log(`WARN  ${label}: preheader is ${pre.length} characters (brief aims for 40–110)`);
  }
}

// Hostile URL fields (an address with quotes) are escaped inside attributes.
{
  const data = { ...(samples['password-reset'].default as object), resetUrl: 'https://x.test/a?b=1&c="><script>alert(1)</script>' } as never;
  const mail = renderEmail('password-reset', data);
  check('attribute values are escaped (hostile URL)', !mail.html.includes('"><script>') && mail.html.includes('&quot;&gt;&lt;script&gt;'));
  const bad = renderEmail('password-reset', { ...(samples['password-reset'].default as object), resetUrl: 'javascript:alert(1)' } as never);
  check('a non-web URL can never become a button target', !/href="javascript:/i.test(bad.html));
}

// Formatting helpers
check('maskEmail keeps first character + *** + domain', maskEmail('sarah@gmail.com') === 's***@gmail.com');
check('maskEmail with a 1-character local part', maskEmail('a@b.co') === 'a***@b.co');
check('maskEmail with no local part or no @', maskEmail('@x.com') === '***' && maskEmail('nope') === '***');
check('maskEmail uses the last @', maskEmail('a@b@c.com') === 'a***@c.com');
check('formatDate: d MMM yyyy in UK time, "Sep" not "Sept"', formatDate(new Date('2026-09-24T12:00:00Z')) === '24 Sep 2026', formatDate(new Date('2026-09-24T12:00:00Z')));
check('formatDate: just after midnight UK summer time is the next day', formatDate(new Date('2026-06-30T23:30:00Z')) === '1 Jul 2026', formatDate(new Date('2026-06-30T23:30:00Z')));
check('formatDateTime: BST in summer', formatDateTime(new Date('2026-07-01T10:00:00Z')) === '1 Jul 2026, 11:00 BST', formatDateTime(new Date('2026-07-01T10:00:00Z')));
check('formatDateTime: GMT in winter', formatDateTime(new Date('2026-01-15T10:05:00Z')) === '15 Jan 2026, 10:05 GMT', formatDateTime(new Date('2026-01-15T10:05:00Z')));
check('firstNameOf', firstNameOf('  Ada Lovelace ') === 'Ada' && firstNameOf('') === 'there' && firstNameOf(null) === 'there');
check('describeDevice', describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36') === 'Chrome on macOS' && describeDevice('') === null);

console.log(failures ? `\nFAILURES: ${failures}` : '\nALL PASS');
process.exit(failures ? 1 : 0);
