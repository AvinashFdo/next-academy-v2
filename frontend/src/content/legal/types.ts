// Legal pages are typed data, so the table of contents, anchors and the "In short"
// box all come from one place and a typo in a section cannot break the layout.

export type LegalBlock = { p: string } | { ul: string[] };

export interface LegalSection {
  /** Used for the heading and, slugified, for its anchor (`terms-buying-a-course`). */
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  slug: 'terms' | 'privacy';
  title: string;
  /** ISO date (yyyy-mm-dd). */
  updated: string;
  /** Meta description. */
  summary: string;
  intro: string;
  /** The "In short" box at the top of the article. */
  inShort: string[];
  sections: LegalSection[];
}

export const slugify = (text: string): string =>
  text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const sectionId = (doc: Pick<LegalDoc, 'slug'>, section: Pick<LegalSection, 'title'>): string =>
  `${doc.slug}-${slugify(section.title)}`;
