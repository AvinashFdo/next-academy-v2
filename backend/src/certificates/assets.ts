import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { ASSETS_DIR, signatory } from './config';

// Everything the template embeds is read from local files and inlined as data
// URIs, so the renderer never needs the network.

interface ManifestEntry {
  family: string;
  weight: number;
  subset: string;
  file: string;
  unicodeRange: string;
}

const cache = new Map<string, string>();
const once = (key: string, make: () => string): string => {
  let value = cache.get(key);
  if (value === undefined) {
    value = make();
    cache.set(key, value);
  }
  return value;
};

const dataUri = (file: string, mime: string): string => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;

/** @font-face rules for every embedded font file (Plus Jakarta Sans, Noto Sans), as data URIs. */
export const fontFaceCss = (): string =>
  once('fonts', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/manifest.json'), 'utf8')) as ManifestEntry[];
    return manifest
      .map(
        (f) =>
          `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};src:url(${dataUri(path.join(ASSETS_DIR, 'fonts', f.file), 'font/woff2')}) format('woff2');unicode-range:${f.unicodeRange};}`
      )
      .join('\n');
  });

export const logoVertical = (): string => once('logo-v', () => dataUri(path.join(ASSETS_DIR, 'certificate/altitude-vertical.png'), 'image/png'));
export const logoHorizontal = (): string => once('logo-h', () => dataUri(path.join(ASSETS_DIR, 'certificate/altitude-horizontal.png'), 'image/png'));

/** The signature image as a data URI, or null when the file is missing. */
export const signatureImage = (): string | null => {
  const file = signatory().signaturePath;
  if (!fs.existsSync(file)) return null;
  const mime = file.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  return once(`sig:${file}`, () => dataUri(file, mime));
};

/** QR code (SVG, error correction M, no margin: the white tile is the quiet zone) as a data URI. */
export const qrDataUri = async (url: string): Promise<string> => {
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#000000', light: '#00000000' } });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
};
