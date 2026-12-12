// ============================================
// MediMate AI - Multer File Upload Configuration
// ============================================

import '../config/env.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { Request } from 'express';
import { getUploadDir } from '../config/env.js';

const UPLOAD_DIR = getUploadDir();
const MAX_FILE_SIZE_MB = parseInt(process.env.MAX_FILE_SIZE_MB || '', 10);
const MAX_FILE_SIZE =
  !isNaN(MAX_FILE_SIZE_MB) && MAX_FILE_SIZE_MB > 0
    ? MAX_FILE_SIZE_MB * 1024 * 1024
    : parseInt(process.env.MAX_FILE_SIZE || '10485760', 10); // 10MB default

// Allowed MIME types
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/tiff',
  'application/msword', // .doc
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'text/plain', // .txt
];

// Map MIME types to file extensions
const MIME_TO_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/tiff': '.tiff',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
};

const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
};

export function normalizeUploadedMimeType(mimetype: string, originalname: string): string {
  const baseMime = (mimetype || '').split(';')[0].trim().toLowerCase();
  if (baseMime === 'image/pjpeg' || baseMime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_MIME_TYPES.includes(baseMime)) return baseMime;

  const ext = path.extname(originalname || '').toLowerCase();
  if ((baseMime === '' || baseMime === 'application/octet-stream') && EXT_TO_MIME[ext]) {
    return EXT_TO_MIME[ext];
  }
  return baseMime;
}

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
  destination: (_req: Request, _file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req: Request, file: Express.Multer.File, cb: (error: Error | null, filename: string) => void) => {
    const normalizedMime = normalizeUploadedMimeType(file.mimetype, file.originalname);
    file.mimetype = normalizedMime || file.mimetype;
    const ext = MIME_TO_EXT[normalizedMime] || path.extname(file.originalname).toLowerCase() || '';
    const uniqueName = `${uuidv4()}${ext}`;
    cb(null, uniqueName);
  },
});

// File filter
const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const normalizedMime = normalizeUploadedMimeType(file.mimetype, file.originalname);
  if (ALLOWED_MIME_TYPES.includes(normalizedMime)) {
    file.mimetype = normalizedMime;
    cb(null, true);
  } else {
    cb(new Error(`File type not allowed: ${file.mimetype}. Allowed types: PDF, DOC, DOCX, TXT, JPEG, PNG, GIF, WEBP, BMP, TIFF`));
  }
};

/**
 * Multer instance configured for document/report uploads.
 */
export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
});

export const uploadSingle = upload.single('file');

export { UPLOAD_DIR, ALLOWED_MIME_TYPES };
