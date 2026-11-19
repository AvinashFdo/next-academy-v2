// A small word-level diff for comparing two versions of a review. Words are compared
// case-insensitively and ignoring the space after them, so only real changes are marked.

export interface DiffPart {
  text: string;
  /** True when this part is not in the other version. */
  changed: boolean;
}

const words = (s: string): string[] => s.match(/\S+\s*/g) ?? [];
const key = (w: string) => w.trim().toLowerCase();

/** Returns the two versions split into parts, with the words that differ marked. */
export function wordDiff(before: string, after: string): { before: DiffPart[]; after: DiffPart[] } {
  const a = words(before);
  const b = words(after);

  // Longest common subsequence table
  const rows = a.length + 1;
  const cols = b.length + 1;
  const lcs: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = key(a[i]) === key(b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const outA: DiffPart[] = [];
  const outB: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (key(a[i]) === key(b[j])) {
      outA.push({ text: a[i], changed: false });
      outB.push({ text: b[j], changed: false });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      outA.push({ text: a[i++], changed: true });
    } else {
      outB.push({ text: b[j++], changed: true });
    }
  }
  while (i < a.length) outA.push({ text: a[i++], changed: true });
  while (j < b.length) outB.push({ text: b[j++], changed: true });
  return { before: outA, after: outB };
}
