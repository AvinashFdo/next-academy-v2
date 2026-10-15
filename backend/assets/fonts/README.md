# Certificate fonts

Embedded in every certificate render (never fetched at render time).

- Plus Jakarta Sans 600/700/800: latin, latin-ext, vietnamese (@fontsource/plus-jakarta-sans 5.3.0)
- Noto Sans 600/700/800: cyrillic, cyrillic-ext, greek, greek-ext (@fontsource/noto-sans 5.3.0)

Both are SIL Open Font Licence 1.1 (see OFL.txt in each folder). `manifest.json` lists every file with its unicode-range; the renderer uses it to refuse names containing characters no embedded font covers.
Regenerate with `scripts/copy-certificate-fonts.mjs`.
Not covered: CJK, Arabic, Hebrew, Devanagari, Thai and other scripts.
