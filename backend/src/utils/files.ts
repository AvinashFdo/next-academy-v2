import fs from 'fs';
import path from 'path';
import { AppError } from './errors';

/**
 * Resolves a stored file path and verifies it stays within
 * the expected base directory. Prevents path traversal attacks
 * where a DB value like '../../../../.env' could escape uploads.
 */
export const safeResolvePath = (
  storedPath: string,
  expectedBaseDir: string
): string => {
  // Normalize to remove any ../ sequences
  const resolved = path.resolve(
    path.join(
      __dirname,
      '../../',
      storedPath.replace(/^\//, '')
    )
  );

  const normalizedBase = path.resolve(expectedBaseDir);

  if (!resolved.startsWith(normalizedBase + path.sep) &&
      resolved !== normalizedBase) {
    throw new AppError('Invalid file path', 400);
  }

  return resolved;
};

export const UPLOAD_DIRS = {
  thumbnails: path.resolve(__dirname, '../../uploads/thumbnails'),
  resources: path.resolve(__dirname, '../../uploads/resources'),
  interactive: path.resolve(__dirname, '../../uploads/interactive'),
  certificates: path.resolve(__dirname, '../../uploads/certificates'),
};

// Files stored for one certificate: the PDF, the thumbnail and the share image.
const CERTIFICATE_FILE_SUFFIXES = ['.pdf', '-thumb.png', '-share.png'];

/**
 * Deletes the stored files of the given certificates (resolved through
 * safeResolvePath) and returns how many files were removed. Call it after the
 * database delete has committed. Missing files are fine.
 */
export const removeCertificateFiles = (certificateIds: string[]): number => {
  let removed = 0;
  for (const id of certificateIds) {
    for (const suffix of CERTIFICATE_FILE_SUFFIXES) {
      const file = safeResolvePath(`/uploads/certificates/${id}${suffix}`, UPLOAD_DIRS.certificates);
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
        removed++;
      }
    }
  }
  return removed;
};
