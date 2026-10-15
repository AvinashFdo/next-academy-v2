import { escapeHtml as esc } from '../utils/html';
import { MdText, mdToHtml, mdToText } from './markup';

// The content blocks and their HTML / plain-text renderers, ported from the
// approved mockup (handoff/mockups/Altitude Emails.dc.html: `R` and `TX`).
// Every plain string below is escaped with escapeHtml; copy that needs bold or
// links is an MdText (see markup.ts).

export type Tone = 'info' | 'success' | 'warn' | 'danger' | 'lilac' | 'butter';
export type KvRow = [label: string, value: string] | [label: string, value: string, emphasis: 'total'];
type Action = [label: string, url: string];

export type Block =
  | { eyebrow: [Tone, string] }
  | { h1: string }
  | { h2: string }
  | { p: MdText }
  | { small: MdText }
  | { btn: Action }
  | { btns: [Action, Action] }
  | { link: Action }
  | { note: [Tone, MdText] }
  | { quote: [who: string, text: string] }
  | { kv: KvRow[] }
  | { course: { title: string; meta: string; img?: string | null } }
  | { cert: { name: string; course: string; date: string; number: string; img?: string | null } }
  | { fallback: string };

export const F = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const ts = (size: number, lh: number, w: number, color: string) =>
  `font-family:${F};font-size:${size}px;line-height:${lh};font-weight:${w};color:${color};`;
export const TBL = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const TONE: Record<Tone, [bg: string, fg: string, cls: string]> = {
  info: ['#EAF2FC', '#1E4F9E', 'e-info'],
  success: ['#DDF1E6', '#1F5A3B', 'e-ok'],
  warn: ['#FFF4DF', '#5C3D00', 'e-warn'],
  danger: ['#FDECEC', '#8F2626', 'e-bad'],
  lilac: ['#E9E4FB', '#4B3AA8', 'e-lil'],
  butter: ['#FFF1D6', '#5C3D00', 'e-but'],
};

// Only web and mail addresses can be button targets.
const safeHref = (url: string): string => (/^(https?:\/\/|mailto:)/i.test(url) ? url : '#');

// Bulletproof button: VML for Outlook desktop, a normal link for everything else.
const button = (label: string, rawHref: string, kind?: 'secondary'): string => {
  const href = safeHref(rawHref);
  const primary = kind !== 'secondary';
  const width = Math.round(label.length * 9.2 + 60);
  const bg = primary ? '#2F6FDB' : '#FFFFFF';
  const fg = primary ? '#FFFFFF' : '#161B26';
  return `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(href)}" style="height:48px;v-text-anchor:middle;width:${width}px;" arcsize="21%" ${primary ? 'stroke="f"' : 'strokecolor="#161B26" strokeweight="1.5px"'} fillcolor="${bg}"><w:anchorlock/><center style="color:${fg};font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${esc(label)}</center></v:roundrect><![endif]--><!--[if !mso]><!--><a href="${esc(href)}" class="${primary ? '' : 'e-btn2'}" style="display:inline-block;background:${bg};color:${fg};font-family:${F};font-size:16px;font-weight:700;line-height:48px;height:48px;padding:0 28px;border-radius:10px;text-decoration:none;${primary ? 'border:0;' : 'border:1.5px solid #161B26;line-height:45px;height:45px;'}mso-hide:all;">${esc(label)}</a><!--<![endif]-->`;
};

const HTML = {
  eyebrow: ([tone, text]: [Tone, string]) => {
    const c = TONE[tone];
    return `<table ${TBL} style="margin:0 0 16px;"><tr><td class="${c[2]}" bgcolor="${c[0]}" style="background:${c[0]};border-radius:999px;padding:6px 12px;${ts(12, 1, 700, c[1])}letter-spacing:0.08em;">${esc(text)}</td></tr></table>`;
  },
  h1: (t: string) => `<h1 class="e-ink e-h1" style="margin:0 0 14px;${ts(28, 1.25, 800, '#161B26')}letter-spacing:-0.02em;">${esc(t)}</h1>`,
  h2: (t: string) => `<h2 class="e-ink" style="margin:32px 0 0;${ts(18, 1.3, 700, '#161B26')}">${esc(t)}</h2>`,
  p: (t: MdText) => `<p class="e-body" style="margin:0 0 16px;${ts(16, 1.6, 400, '#394152')}">${mdToHtml(t)}</p>`,
  small: (t: MdText) => `<p class="e-muted" style="margin:16px 0 0;${ts(14, 1.55, 400, '#626B7A')}">${mdToHtml(t)}</p>`,
  btn: ([label, url]: [string, string]) => `<table ${TBL} style="margin:24px 0 0;"><tr><td>${button(label, url)}</td></tr></table>`,
  btns: ([a, b]: [[string, string], [string, string]]) =>
    `<table ${TBL} style="margin:24px 0 0;"><tr><td class="e-stack" style="padding:0 12px 12px 0;">${button(a[0], a[1])}</td><td class="e-stack" style="padding:0 0 12px 0;">${button(b[0], b[1], 'secondary')}</td></tr></table>`,
  link: ([label, url]: [string, string]) =>
    `<p style="margin:16px 0 0;${ts(15, 1.5, 700, '#2F6FDB')}"><a href="${esc(safeHref(url))}" class="e-link" style="color:#2F6FDB;text-decoration:underline;">${esc(label)}</a></p>`,
  note: ([tone, text]: [Tone, MdText]) => {
    const c = TONE[tone];
    return `<table ${TBL} width="100%" style="margin:24px 0 0;"><tr><td class="${c[2]}" bgcolor="${c[0]}" style="background:${c[0]};border-radius:12px;padding:16px 18px;${ts(15, 1.55, 400, c[1])}">${mdToHtml(text).replace(/class="e-ink" style="color:#161B26;/g, 'style="color:inherit;')}</td></tr></table>`;
  },
  quote: ([who, text]: [string, string]) =>
    `<table ${TBL} width="100%" style="margin:20px 0 0;"><tr><td class="e-off" bgcolor="#F7F9FC" style="background:#F7F9FC;border-radius:12px;padding:16px 18px;"><p class="e-muted" style="margin:0 0 6px;${ts(13, 1.4, 700, '#626B7A')}">Note from ${esc(who)}</p><p class="e-body" style="margin:0;${ts(15, 1.55, 400, '#394152')}">${esc(text)}</p></td></tr></table>`,
  kv: (rows: KvRow[]) =>
    `<table ${TBL} width="100%" class="e-off" bgcolor="#F7F9FC" style="background:#F7F9FC;border-radius:12px;margin:20px 0 0;"><tr><td style="padding:4px 20px;"><table ${TBL} width="100%">${rows
      .map((r, i) => {
        const total = r[2] === 'total';
        const border = i ? `border-top:${total ? '2px' : '1px'} solid #E4EAF2;` : '';
        return `<tr><td class="e-muted e-bd" valign="top" style="padding:12px 12px 12px 0;${border}${ts(total ? 15 : 14, 1.45, total ? 700 : 400, total ? '#161B26' : '#626B7A')}">${esc(r[0])}</td><td class="e-ink e-bd" align="right" valign="top" style="padding:12px 0;${border}${ts(total ? 18 : 14, 1.45, total ? 800 : 600, '#161B26')}word-break:break-word;">${esc(r[1])}</td></tr>`;
      })
      .join('')}</table></td></tr></table>`,
  course: (c: { title: string; meta: string; img?: string | null }) =>
    `<table ${TBL} width="100%" class="e-bd" style="margin:20px 0 0;border:1px solid #E4EAF2;border-radius:12px;"><tr>${
      c.img
        ? `<td width="88" valign="middle" style="padding:14px 0 14px 14px;"><img src="${esc(c.img)}" width="72" height="54" alt="" style="display:block;width:72px;height:54px;border-radius:8px;object-fit:cover;background:#DCEAFB;"></td><td valign="middle" style="padding:14px 16px 14px 4px;">`
        : `<td valign="middle" style="padding:14px 16px;">`
    }<p class="e-ink" style="margin:0;${ts(16, 1.35, 700, '#161B26')}">${esc(c.title)}</p><p class="e-muted" style="margin:4px 0 0;${ts(13, 1.4, 400, '#626B7A')}">${esc(c.meta)}</p></td></tr></table>`,
  // The rendered certificate thumbnail, sent inside the email (src="cid:..."). No border on
  // the image itself (a blocked image then shows its alt text as plain text, not a framed
  // box); it sits on a pale band. The drawn card is the fallback when it is not rendered yet.
  cert: (c: { name: string; course: string; date: string; number: string; img?: string | null }) =>
    c.img
      ? `<table ${TBL} width="100%" style="margin:0 0 28px;"><tr><td class="e-but" bgcolor="#F3F7FC" align="center" style="background:#F3F7FC;border-radius:14px;padding:14px;"><img src="${esc(c.img)}" width="480" alt="Certificate of completion for ${esc(c.name)}, ${esc(c.course)}" style="display:block;width:100%;max-width:480px;height:auto;border:0;border-radius:8px;${ts(13, 1.4, 400, '#626B7A')}"></td></tr></table>`
      : `<table ${TBL} width="100%" style="margin:0 0 28px;"><tr><td class="e-but" bgcolor="#FFF1D6" align="center" style="background:#FFF1D6;border-radius:14px;padding:32px 24px;"><p class="e-but" style="margin:0;${ts(11, 1.3, 700, '#5C3D00')}letter-spacing:0.16em;background:transparent !important;">CERTIFICATE OF COMPLETION</p><p class="e-ink" style="margin:12px 0 0;${ts(26, 1.2, 800, '#161B26')}">${esc(c.name)}</p><p class="e-muted" style="margin:8px 0 0;${ts(14, 1.4, 400, '#5C3D00')}">has successfully completed</p><p class="e-ink" style="margin:4px 0 0;${ts(18, 1.35, 700, '#161B26')}">${esc(c.course)}</p><p class="e-muted" style="margin:16px 0 0;${ts(12, 1.4, 600, '#5C3D00')}">Issued ${esc(c.date)} &middot; ${esc(c.number)}</p></td></tr></table>`,
  fallback: (u: string) =>
    `<p class="e-muted" style="margin:24px 0 0;${ts(13, 1.55, 400, '#626B7A')}">Button not working? Copy this link into your browser:<br><a href="${esc(safeHref(u))}" class="e-link" style="color:#2F6FDB;text-decoration:underline;word-break:break-all;">${esc(u)}</a></p>`,
};

const rule = (char: string, text: string) => `${text}\n${char.repeat(Math.min(text.length, 60))}`;

const TEXT: Record<keyof typeof HTML, (v: never) => string | null> = {
  eyebrow: ([, t]: [Tone, string]) => t,
  h1: (t: string) => rule('=', t),
  h2: (t: string) => rule('-', t),
  p: (t: MdText) => mdToText(t),
  small: (t: MdText) => mdToText(t),
  btn: ([l, u]: [string, string]) => `${l}:\n${u}`,
  btns: ([a, b]: [[string, string], [string, string]]) => `${a[0]}:\n${a[1]}\n\n${b[0]}:\n${b[1]}`,
  link: ([l, u]: [string, string]) => `${l}:\n${u}`,
  note: ([, t]: [Tone, MdText]) => mdToText(t),
  quote: ([who, t]: [string, string]) => `Note from ${who}:\n"${t}"`,
  kv: (rows: KvRow[]) => {
    const width = Math.max(...rows.map((r) => r[0].length)) + 2;
    return rows.map((r) => `${`${r[0]}:`.padEnd(width)}${r[1]}`).join('\n');
  },
  course: (c: { title: string; meta: string }) => `${c.title}\n${c.meta}`,
  cert: (c: { name: string; course: string; date: string; number: string }) =>
    `CERTIFICATE OF COMPLETION\n${c.name} has successfully completed ${c.course}\nIssued ${c.date} · ${c.number}`,
  fallback: () => null,
};

const entry = (block: Block): [keyof typeof HTML, unknown] => {
  const key = Object.keys(block)[0] as keyof typeof HTML;
  return [key, (block as Record<string, unknown>)[key]];
};

export const blocksToHtml = (blocks: Block[]): string =>
  blocks
    .map((b) => {
      const [key, value] = entry(b);
      return (HTML[key] as (v: unknown) => string)(value);
    })
    .join('');

export const blocksToText = (blocks: Block[]): string[] =>
  blocks
    .map((b) => {
      const [key, value] = entry(b);
      return (TEXT[key] as (v: unknown) => string | null)(value);
    })
    .filter((part): part is string => !!part);
