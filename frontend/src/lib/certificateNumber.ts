// Certificate numbers look like ALL-2026-004817. People paste them with spaces, odd dashes,
// lower case, or as the whole verify link, so tidy the text first and then check it.

export const CERTIFICATE_NUMBER = /^ALL-\d{4}-\d{6}$/;

export function normaliseCertificateNumber(raw: string): string {
  let s = (raw || '').trim();
  // A pasted verify link: keep only the number at its end.
  const link = s.match(/certificates\/verify\/([^/?#\s]+)/i);
  if (link) s = link[1];
  s = s
    .toUpperCase()
    // spaces and the dash-like characters (U+2010 to U+2015) other than the plain hyphen
    .replace(/[\s‐-―]+/g, '')
    .replace(/[^A-Z0-9-]/g, '');
  // ALL + 10 digits with no dashes: put the dashes in.
  const bare = s.replace(/-/g, '');
  if (/^ALL\d{10}$/.test(bare)) s = `ALL-${bare.slice(3, 7)}-${bare.slice(7)}`;
  return s;
}

export const isCertificateNumber = (s: string): boolean => CERTIFICATE_NUMBER.test(s);
