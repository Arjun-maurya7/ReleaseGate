import multer from 'multer';
import path from 'node:path';
import { ApiError } from '../utils/ApiError.js';

export const MAX_UPLOAD_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_EXTENSIONS = new Set(['.csv', '.json']);
const ALLOWED_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/json',
  'text/json',
]);

const storage = multer.memoryStorage();

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mime)) {
    return cb(
      new ApiError(
        415,
        'Unsupported file type. Only CSV and JSON metric files are allowed.',
        { originalname: file.originalname, mimetype: file.mimetype },
        'UNSUPPORTED_MEDIA_TYPE'
      )
    );
  }

  return cb(null, true);
};

const uploader = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter,
});

/**
 * Single-file upload middleware that normalizes Multer errors into ApiError responses.
 */
export const uploadMetricsFile = (req, res, next) => {
  uploader.single('file')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new ApiError(
            413,
            `Uploaded file exceeds the maximum allowed size of ${MAX_UPLOAD_FILE_SIZE_BYTES / (1024 * 1024)} MB.`,
            null,
            'PAYLOAD_TOO_LARGE'
          )
        );
      }
      return next(ApiError.badRequest(`File upload error: ${err.message}`));
    }

    return next(err);
  });
};
