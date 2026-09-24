import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { AppError } from '../utils/errors';

const ensureDir = (dir: string) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
};

// Allowed MIME types per field
const ALLOWED_TYPES: Record<string, string[]> = {
  thumbnail: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
  ],
  photo: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
  ],
  resource: [
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'application/zip',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/wav',
  ],
  interactive: [
    'text/html',
    'application/xhtml+xml',
  ],
};

// Max file sizes per field (in bytes)
const MAX_SIZES: Record<string, number> = {
  thumbnail: 5 * 1024 * 1024,    // 5MB
  photo: 5 * 1024 * 1024,        // 5MB
  resource: 200 * 1024 * 1024,   // 200MB
  interactive: 50 * 1024 * 1024, // 50MB
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let uploadPath = 'uploads/misc';
    if (file.fieldname === 'thumbnail' || file.fieldname === 'photo') {
      uploadPath = 'uploads/thumbnails';
    } else if (file.fieldname === 'resource') {
      uploadPath = 'uploads/resources';
    } else if (file.fieldname === 'interactive') {
      uploadPath = 'uploads/interactive';
    }
    ensureDir(uploadPath);
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const fileFilter = (
  req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowed = ALLOWED_TYPES[file.fieldname];

  if (!allowed) {
    // Unknown field - reject
    cb(new AppError(`Unknown upload field: ${file.fieldname}`, 400));
    return;
  }

  if (!allowed.includes(file.mimetype)) {
    cb(
      new AppError(
        `File type ${file.mimetype} is not allowed for ${file.fieldname} uploads`,
        400
      )
    );
    return;
  }

  cb(null, true);
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 200 * 1024 * 1024, // Global max 200MB
    files: 1,                     // One file per request
  },
});

// Per-field upload helpers with tighter size limits
export const uploadThumbnail = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_SIZES.thumbnail, files: 1 },
});

export const uploadPhoto = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_SIZES.photo, files: 1 },
});

export const uploadResource = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_SIZES.resource, files: 1 },
});

export const uploadInteractiveFile = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_SIZES.interactive, files: 1 },
});
