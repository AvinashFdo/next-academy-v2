import { escapeHtml } from '../utils/html';

// ─── Safe inline markup for email copy ────────────────────────────────────────
// Email paragraphs allow two bits of markup, **bold** and [label](url). Anything
// that comes from a user or the database (a learner's name, a course title, a
// note) must never be able to add markup of its own, so copy is written with the
// `md` tag: the literal parts of the template are trusted, every interpolated
// value is escaped (and cannot become bold or a link). Block renderers only
// accept `MdText`, so a bare string cannot be passed by mistake.

export class MdText {
  constructor(readonly raw: string) {}
}

// Characters that mean something to the mini markup language.
const lit = (value: unknown): string => String(value ?? '').replace(/[\\*[\]()]/g, (c) => `\\${c}`);

export const md = (strings: TemplateStringsArray, ...values: unknown[]): MdText =>
  new MdText(
    strings.reduce(
      (out, part, i) => out + part + (i < values.length ? (values[i] instanceof MdText ? (values[i] as MdText).raw : lit(values[i])) : ''),
      ''
    )
  );

/** A link whose label and address are both treated as data. */
export const mdLink = (label: string, url: string): MdText =>
  new MdText(`[${lit(label)}](${url.replace(/[()\s]/g, (c) => encodeURIComponent(c))})`);

// Escaped markup characters are swapped for placeholders while the real markup
// is processed, then put back.
const stash = (s: string) => s.replace(/\\([\\*[\]()])/g, (_, c: string) => `\u0000${c.charCodeAt(0)}\u0000`);
const unstash = (s: string) => s.replace(/\u0000(\d+)\u0000/g, (_, n: string) => String.fromCharCode(Number(n)));

// Only ordinary web and mail links are allowed (never javascript: and friends).
const SAFE_URL = /^(https?:\/\/|mailto:)/i;

export const mdToHtml = (text: MdText): string =>
  unstash(
    escapeHtml(stash(text.raw))
      .replace(/\*\*(.+?)\*\*/g, '<strong class="e-ink" style="color:#161B26;font-weight:700;">$1</strong>')
      .replace(/\[(.+?)\]\((.+?)\)/g, (_m, label: string, url: string) =>
        SAFE_URL.test(url) ? `<a href="${url}" class="e-link" style="color:#2F6FDB;text-decoration:underline;">${label}</a>` : label
      )
  );

export const mdToText = (text: MdText): string =>
  unstash(
    stash(text.raw)
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\[(.+?)\]\((.+?)\)/g, (_m, label: string, url: string) =>
        !SAFE_URL.test(url) || url.toLowerCase().startsWith('mailto:') ? label : `${label} (${url})`
      )
  );

/** Header values (subject) must be one line. */
export const oneLine = (value: string): string => value.replace(/[\r\n]+/g, ' ').trim();
