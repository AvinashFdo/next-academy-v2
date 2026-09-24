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
