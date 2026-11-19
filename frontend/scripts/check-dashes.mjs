// `npm run check:dashes`: fails when user-facing copy contains an em dash or an en dash
// (the house style uses a comma, full stop, colon or "to" instead).
//
// It reads the frontend source (strings and JSX text), the legal content, and the email
// templates in the backend. Code comments are ignored on purpose: they are for developers.
// Characters are matched literally and as escapes (–, —, &ndash;, &mdash;).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [
  path.resolve(here, '../src'),
  path.resolve(here, '../../backend/src/emails'),
];
const EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);
const DASH = /[–—]|\\u201[34]|\\u\{201[34]\}|&[mn]dash;|&#820[34];|&#x201[34];/i;

/** Removes // and block comments, leaving strings, template text and JSX text. */
function stripComments(source) {
  let out = '';
  let i = 0;
  let quote = null; // ' " or `
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += next ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '/' && next === '/') {
      // A line comment, unless it is part of a URL in JSX text such as https://
      if (i > 0 && source[i - 1] === ':') { out += c; i++; continue; }
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { if (source[i] === '\n') out += '\n'; i++; }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      // An apostrophe in JSX text ("don't") is not a string. Only start a string for ' when the
      // previous significant character looks like code.
      if (c === "'" && /[A-Za-z]/.test(source[i - 1] ?? '') ) { out += c; i++; continue; }
      quote = c;
    }
    out += c;
    i++;
  }
  return out;
}

function* walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'generated') continue;
      yield* walk(full);
    } else if (EXT.has(path.extname(entry.name))) yield full;
  }
}

let found = 0;
let files = 0;
for (const root of roots) {
  for (const file of walk(root)) {
    files++;
    const source = fs.readFileSync(file, 'utf8');
    const lines = stripComments(source).split('\n');
    lines.forEach((line, idx) => {
      if (DASH.test(line)) {
        found++;
        console.log(`${path.relative(path.resolve(here, '../..'), file)}:${idx + 1}  ${line.trim().slice(0, 140)}`);
      }
    });
  }
}
console.log(found ? `\n${found} line${found === 1 ? '' : 's'} with an em or en dash in user-facing text (${files} files checked).` : `No em or en dashes in user-facing text (${files} files checked).`);
process.exit(found ? 1 : 0);
