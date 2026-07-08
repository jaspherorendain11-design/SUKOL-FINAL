import fileUpload from 'express-fileupload';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE) || 52428800;
const ALLOWED_TYPES = (process.env.ALLOWED_IMAGE_TYPES || 'image/jpeg,image/jpg,image/png,image/tiff').split(',');

export const uploadMiddleware = fileUpload({
  limits: { fileSize: MAX_FILE_SIZE },
  abortOnLimit: true,
  createParentPath: true,
  useTempFiles: true,
  tempFileDir: path.join(__dirname, '../../uploads/temp'),
  debug: process.env.NODE_ENV === 'development'
});

export const validateImageUpload = (req, res, next) => {
  if (!req.files || Object.keys(req.files).length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }

  const files = Array.isArray(req.files.images) ? req.files.images : [req.files.images];

  for (const file of files) {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return res.status(400).json({
        error: `Invalid file type: ${file.mimetype}. Allowed types: ${ALLOWED_TYPES.join(', ')}`
      });
    }

    if (file.size > MAX_FILE_SIZE) {
      return res.status(400).json({
        error: `File too large: ${file.name}. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`
      });
    }
  }

  req.validatedFiles = files;
  next();
};
