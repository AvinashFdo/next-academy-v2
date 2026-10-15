import { escapeHtml as esc } from '../utils/html';
import { type Block, blocksToHtml, blocksToText, TBL, ts } from './blocks';
import { MdText, mdToHtml, mdToText } from './markup';

// The shared shell: hidden preheader, logo header, white content card and the
// three-line footer. Ported from the mockup's renderHtml / renderText.

const DARK: Record<string, string> = {
  '.e-page': 'background:#0F131B !important;',
  '.e-card': 'background:#161B26 !important;border-color:#2A3140 !important;',
  '.e-ink': 'color:#F3F5F9 !important;',
  '.e-body': 'color:#C9CFD9 !important;',
  '.e-muted': 'color:#A0A8B6 !important;',
  '.e-bd': 'border-color:#2A3140 !important;',
  '.e-off': 'background:#1D2330 !important;',
  '.e-link': 'color:#8DB6F7 !important;',
  '.e-info': 'background:#16263F !important;color:#BFD7F7 !important;',
  '.e-ok': 'background:#13301F !important;color:#A8DDBF !important;',
  '.e-warn': 'background:#3A2C10 !important;color:#F5D9A8 !important;',
  '.e-bad': 'background:#3A1818 !important;color:#F7C6C6 !important;',
  '.e-lil': 'background:#241E40 !important;color:#CFC6F5 !important;',
  '.e-but': 'background:#33290F !important;color:#F5D9A8 !important;',
  '.e-btn2': 'background:#161B26 !important;color:#F3F5F9 !important;border-color:#F3F5F9 !important;',
  '.e-lt': 'display:none !important;',
  '.e-dk': 'display:block !important;max-height:none !important;width:170px !important;height:auto !important;',
};

const darkCss = (): string => {
  const rules = Object.entries(DARK).map(([k, v]) => `${k}{${v}}`).join('');
  const outlook = Object.entries(DARK).map(([k, v]) => `[data-ogsc] ${k}{${v}}`).join('');
  return `@media (prefers-color-scheme:dark){${rules}}${outlook}`;
};

const CSS = `:root{color-scheme:light dark;supported-color-schemes:light dark;}body{margin:0;padding:0;width:100% !important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0;}img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;}a{text-decoration:underline;}@media (max-width:620px){.e-wrap{width:100% !important;}.e-pad{padding-left:24px !important;padding-right:24px !important;}.e-stack{display:block !important;width:100% !important;padding-right:0 !important;}.e-h1{font-size:24px !important;}}${darkCss()}`;

export interface LayoutInput {
  subject: string;
  preheader: string;
  why: MdText;
  blocks: Block[];
  supportEmail: string;
  assetBase: string;
  year: number;
}

export const renderHtml = ({ subject, preheader, why, blocks, supportEmail, assetBase, year }: LayoutInput): string => {
  const pre = esc(preheader) + '&#8199;&#65279;&#847;'.repeat(40);
  const support = esc(supportEmail);
  return `<!DOCTYPE html><html lang="en-GB" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>${CSS}</style></head>
<body class="e-page" style="margin:0;padding:0;background:#F3F7FC;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#F3F7FC;">${pre}</div>
<table ${TBL} width="100%" class="e-page" bgcolor="#F3F7FC" style="background:#F3F7FC;"><tr><td align="center" style="padding:32px 12px;">
<!--[if mso]><table ${TBL} width="600" align="center"><tr><td><![endif]-->
<table ${TBL} width="600" class="e-wrap" style="width:600px;max-width:600px;">
<tr><td class="e-pad" style="padding:0 44px 20px;"><img class="e-lt" src="${esc(assetBase)}altitude-horizontal.png" width="170" height="40" alt="Altitude Learning Lab" style="display:block;width:170px;height:auto;max-height:40px;${ts(18, 1.2, 800, '#161B26')}"><!--[if !mso]><!--><img class="e-dk" src="${esc(assetBase)}altitude-horizontal-white.png" width="170" height="40" alt="Altitude Learning Lab" style="display:none;max-height:0;width:0;height:auto;overflow:hidden;mso-hide:all;"><!--<![endif]--></td></tr>
<tr><td class="e-card e-pad" bgcolor="#FFFFFF" style="background:#FFFFFF;border:1px solid #E4EAF2;border-radius:16px;padding:40px 44px;">${blocksToHtml(blocks)}</td></tr>
<tr><td class="e-pad" style="padding:24px 44px 8px;">
<p class="e-muted" style="margin:0 0 12px;${ts(13, 1.6, 400, '#626B7A')}">Need help? Email <a href="mailto:${support}" class="e-link" style="color:#2F6FDB;text-decoration:underline;">${support}</a> or reply to this email.</p>
<p class="e-muted" style="margin:0 0 12px;${ts(13, 1.6, 400, '#626B7A')}">${mdToHtml(why)}</p>
<p class="e-muted" style="margin:0;${ts(13, 1.6, 600, '#626B7A')}">&copy; ${year} Altitude Learning Lab</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
};

export const renderText = ({ why, blocks, supportEmail, year }: LayoutInput): string =>
  [
    'ALTITUDE LEARNING LAB',
    '',
    ...blocksToText(blocks).flatMap((part) => [part, '']),
    '--',
    `Need help? Email ${supportEmail} or reply to this email.`,
    '',
    mdToText(why),
    '',
    `© ${year} Altitude Learning Lab`,
  ].join('\n');
