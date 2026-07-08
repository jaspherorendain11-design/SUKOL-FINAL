import express from 'express';
import {
  startProcessing,
  getProcessingStatus,
  getProjectJobs,
  getAllJobs,
  cancelJob,
  getQueueStatus,
  getOrthomosaic
} from '../controllers/processingController.js';
import { authenticate, validateProjectAccess } from '../middleware/auth.js';

const router = express.Router();

router.use(authenticate);

router.post('/process/:projectId', validateProjectAccess, startProcessing);
router.get('/status/:jobId', getProcessingStatus);
router.get('/jobs', getAllJobs);
router.get('/jobs/:projectId', validateProjectAccess, getProjectJobs);
router.post('/cancel/:jobId', cancelJob);
router.get('/queue/status', getQueueStatus);
router.get('/orthomosaic/:projectId', validateProjectAccess, getOrthomosaic);

export default router;
