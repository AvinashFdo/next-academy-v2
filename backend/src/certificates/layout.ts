import fs from 'fs';
import path from 'path';
import { ASSETS_DIR } from './config';

// Sizing rules and text checks for the certificate, from the Phase 12 brief (§7).
// Pure functions: no browser, no database.

/** Collapse runs of spaces and trim (a name is judged and printed in this form). */
export const cleanText = (value: string): string => value.normalize('NFC').replace(/\s+/g, ' ').trim();

/** Characters as people count them (code points, so "é" or an emoji is one). */
export const textLength = (value: string): number => Array.from(value).length;

export type SizeVariant = 'pdf' | 'thumb' | 'share';

/** Font size (px) of the recipient's name. Never scaled up beyond the first step. */
export const nameFontSize = (name: string, variant: SizeVariant): number => {
  const n = textLength(name);
  if (variant === 'pdf') return n <= 16 ? 80 : n <= 24 ? 66 : n <= 34 ? 54 : 46;
  if (variant === 'thumb') return n <= 16 ? 30 : n <= 24 ? 26 : n <= 34 ? 21 : 18;
  return n <= 16 ? 76 : n <= 28 ? 60 : 48;
};

/** Font size (px) of the course title; it is clamped to two lines. */
export const courseFontSize = (title: string, variant: SizeVariant): number => {
  const long = textLength(title) > 40;
  if (variant === 'thumb') return long ? 13 : 15;
  return long ? 28 : 34;
};

// ─── Which characters can the embedded fonts display? ────────────────────────
// Read from the unicode-range of every embedded font file (assets/fonts/manifest.json).

interface ManifestEntry {
  unicodeRange: string;
}

let ranges: [number, number][] | null = null;

const loadRanges = (): [number, number][] => {
  if (ranges) return ranges;
  const manifest = JSON.parse(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/manifest.json'), 'utf8')) as ManifestEntry[];
  const out: [number, number][] = [];
  for (const entry of manifest) {
    for (const part of entry.unicodeRange.split(',')) {
      const [from, to] = part.trim().replace(/^U\+/i, '').split('-');
      const start = parseInt(from, 16);
      out.push([start, to ? parseInt(to, 16) : start]);
    }
  }
  ranges = out;
  return out;
};

/**
 * Characters in `text` that no embedded font can display (CJK, Arabic, Hebrew,
 * Devanagari, Thai, emoji ...). Spaces and the ordinary punctuation inside the
 * Latin range are fine. Empty array = safe to render.
 */
export const unsupportedCharacters = (text: string): string[] => {
  const known = loadRanges();
  const bad = new Set<string>();
  for (const ch of Array.from(text)) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x20 || cp === 0xa0 || cp === 0x2009 || cp === 0x200b) continue; // spaces
    if (!known.some(([from, to]) => cp >= from && cp <= to)) bad.add(ch);
  }
  return [...bad];
};
