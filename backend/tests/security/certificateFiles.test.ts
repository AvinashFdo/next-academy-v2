import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../../src/utils/errors';
import { removeCertificateFiles, UPLOAD_DIRS } from '../../src/utils/files';
import { TAG } from '../helpers/db';

// removeCertificateFiles deletes the PDF, thumbnail and share image of certificates that were
// just removed from the database. The ids come from the database, but the path is still built
// from them, so it must never be able to reach outside the certificates folder.

const DIR = UPLOAD_DIRS.certificates;
const SUFFIXES = ['.pdf', '-thumb.png', '-share.png'];
const created = new Set<string>();

const put = (name: string, dir = DIR) => {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, 'test file');
  created.add(file);
  return file;
};
const putAll = (id: string) => SUFFIXES.map((s) => put(`${id}${s}`));

beforeAll(() => fs.mkdirSync(DIR, { recursive: true }));
afterEach(() => {
  for (const file of created) fs.rmSync(file, { force: true, recursive: true });
  created.clear();
});
afterAll(() => {
  for (const file of created) fs.rmSync(file, { force: true, recursive: true });
});

describe('removeCertificateFiles', () => {
  it('removes all three files of a certificate and says how many', () => {
    const files = putAll(`${TAG}-a`);
    expect(removeCertificateFiles([`${TAG}-a`])).toBe(3);
    for (const f of files) expect(fs.existsSync(f)).toBe(false);
  });

  it('handles several certificates, and only touches the ones asked for', () => {
    const a = putAll(`${TAG}-a`);
    const b = putAll(`${TAG}-b`);
    const keep = putAll(`${TAG}-keep`);
    expect(removeCertificateFiles([`${TAG}-a`, `${TAG}-b`])).toBe(6);
    for (const f of [...a, ...b]) expect(fs.existsSync(f)).toBe(false);
    for (const f of keep) expect(fs.existsSync(f)).toBe(true);
  });

  it('counts only what was there: a certificate that never finished rendering has fewer files', () => {
    const [pdf] = putAll(`${TAG}-partial`);
    fs.rmSync(`${pdf.replace(/\.pdf$/, '')}-thumb.png`);
    fs.rmSync(`${pdf.replace(/\.pdf$/, '')}-share.png`);
    expect(removeCertificateFiles([`${TAG}-partial`])).toBe(1);
    expect(fs.existsSync(pdf)).toBe(false);
  });

  it('missing files are fine: nothing to remove is 0, not an error', () => {
    expect(removeCertificateFiles([`${TAG}-never-existed`])).toBe(0);
    expect(removeCertificateFiles([])).toBe(0);
  });

  it('removing twice is fine', () => {
    putAll(`${TAG}-twice`);
    expect(removeCertificateFiles([`${TAG}-twice`])).toBe(3);
    expect(removeCertificateFiles([`${TAG}-twice`])).toBe(0);
  });

  it('leaves files with a similar name alone (only the exact id and suffix)', () => {
    const near = [put(`${TAG}-x.pdf.bak`), put(`${TAG}-x2.pdf`), put(`prefix-${TAG}-x.pdf`)];
    expect(removeCertificateFiles([`${TAG}-x`])).toBe(0);
    for (const f of near) expect(fs.existsSync(f)).toBe(true);
  });
});

describe('an id that tries to reach outside the certificates folder is refused', () => {
  const decoyIn = (dir: string, name: string) => put(name, dir);
  const uploads = path.resolve(DIR, '..');

  it('a parent-folder id: nothing outside is deleted', () => {
    const decoy = decoyIn(uploads, `${TAG}-decoy.pdf`);
    expect(() => removeCertificateFiles([`../${TAG}-decoy`])).toThrowError(AppError);
    expect(() => removeCertificateFiles([`../${TAG}-decoy`])).toThrowError(/Invalid file path/);
    expect(fs.existsSync(decoy)).toBe(true);
  });

  it('deeper traversal, a sibling folder with the same prefix, and an absolute path are all refused', () => {
    const decoy = decoyIn(uploads, `${TAG}-decoy2.pdf`);
    const sibling = path.join(uploads, 'certificates-evil');
    const inSibling = put(`${TAG}-s.pdf`, sibling);
    const attempts = [
      `../../${TAG}-decoy2`,
      `a/../../${TAG}-decoy2`,
      `..\\${TAG}-decoy2`,
      `../certificates-evil/${TAG}-s`,
      `/${TAG}-decoy2`,
    ];
    for (const id of attempts) {
      let outcome: 'refused' | 'removed-nothing-outside' = 'refused';
      try {
        removeCertificateFiles([id]);
        outcome = 'removed-nothing-outside';
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
      }
      expect(['refused', 'removed-nothing-outside']).toContain(outcome);
      expect(fs.existsSync(decoy), `decoy survived ${id}`).toBe(true);
      expect(fs.existsSync(inSibling), `sibling survived ${id}`).toBe(true);
    }
    fs.rmSync(sibling, { recursive: true, force: true });
  });

  it('a bad id in the middle of a list stops the run and still touches nothing outside', () => {
    const decoy = decoyIn(uploads, `${TAG}-decoy3.pdf`);
    expect(() => removeCertificateFiles([`${TAG}-ok`, `../${TAG}-decoy3`])).toThrowError(/Invalid file path/);
    expect(fs.existsSync(decoy)).toBe(true);
  });
});
