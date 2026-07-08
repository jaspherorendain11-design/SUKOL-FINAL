import express from 'express';
import {
  uploadImages,
  getProjectImages,
  deleteImage,
  updateImageMetadata
} from '../controllers/imageController.js';
import { authenticate } from '../middleware/auth.js';
import { uploadMiddleware, validateImageUpload } from '../middleware/upload.js';

const router = express.Router();

router.use(authenticate);

router.post('/upload', uploadMiddleware, validateImageUpload, uploadImages);
router.get('/project/:projectId', getProjectImages);
router.put('/:id', updateImageMetadata);
router.delete('/:id', deleteImage);

export default router;
