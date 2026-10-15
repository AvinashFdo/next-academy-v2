// One-time (re-runnable) helper: copies the woff2 files the certificate renderer
// embeds out of the @fontsource packages into backend/assets/fonts/, with a
// manifest of each file's unicode-range (used to check a name can be displayed)
// and the SIL Open Font Licence text. The packages are NOT dependencies:
//   npm pack @fontsource/plus-jakarta-sans@5.3.0 @fontsource/noto-sans@5.3.0
// then unpack both and run: node scripts/copy-certificate-fonts.mjs <dir with the unpacked packages>
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('usage: node scripts/copy-certificate-fonts.mjs <dir containing fontsource-*/package>');
const out = path.resolve(import.meta.dirname, '../assets/fonts');
const WEIGHTS = [600, 700, 800];
const FAMILIES = [
  { dir: 'fontsource-plus-jakarta-sans-5.3.0', family: 'Plus Jakarta Sans', slug: 'plus-jakarta-sans', subsets: ['latin', 'latin-ext', 'vietnamese'] },
  { dir: 'fontsource-noto-sans-5.3.0', family: 'Noto Sans', slug: 'noto-sans', subsets: ['cyrillic', 'cyrillic-ext', 'greek', 'greek-ext'] },
];

const manifest = [];
for (const fam of FAMILIES) {
  const pkg = path.join(src, fam.dir, 'package');
  fs.mkdirSync(path.join(out, fam.slug), { recursive: true });
  fs.copyFileSync(path.join(pkg, 'LICENSE'), path.join(out, fam.slug, 'OFL.txt'));
  for (const weight of WEIGHTS) {
    const css = fs.readFileSync(path.join(pkg, `${weight}.css`), 'utf8');
    for (const block of css.split('/* ').slice(1)) {
      const name = block.slice(0, block.indexOf(' */'));
      const subset = fam.subsets.find((s) => name === `${fam.slug}-${s}-${weight}-normal`);
      if (!subset) continue;
      const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1].trim();
      const file = `${fam.slug}-${subset}-${weight}.woff2`;
      fs.copyFileSync(path.join(pkg, 'files', `${name}.woff2`), path.join(out, fam.slug, file));
      manifest.push({ family: fam.family, weight, subset, file: `${fam.slug}/${file}`, unicodeRange: range });
    }
  }
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(
  path.join(out, 'README.md'),
  `# Certificate fonts\n\nEmbedded in every certificate render (never fetched at render time).\n\n- Plus Jakarta Sans 600/700/800: latin, latin-ext, vietnamese (@fontsource/plus-jakarta-sans 5.3.0)\n- Noto Sans 600/700/800: cyrillic, cyrillic-ext, greek, greek-ext (@fontsource/noto-sans 5.3.0)\n\nBoth are SIL Open Font Licence 1.1 (see OFL.txt in each folder). \`manifest.json\` lists every file with its unicode-range; the renderer uses it to refuse names containing characters no embedded font covers.\nRegenerate with \`scripts/copy-certificate-fonts.mjs\`.\nNot covered: CJK, Arabic, Hebrew, Devanagari, Thai and other scripts.\n`
);
console.log(`copied ${manifest.length} font files`);
