import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

import projectRoutes from './routes/projects.js';
import imageRoutes from './routes/images.js';
import processingRoutes from './routes/processing.js';
import boundaryRoutes from './routes/boundaries.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));

app.use(morgan('dev'));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.get('/', (req, res) => {
  res.json({
    name: 'SUKOL Backend API',
    version: '1.0.0',
    description: 'UAV-based Land Survey System - Backend Server',
    endpoints: {
      projects: '/api/projects',
      images: '/api/images',
      processing: '/api/processing',
      boundaries: '/api/boundaries',
      health: '/health'
    }
  });
});

app.use('/api/projects', projectRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/processing', processingRoutes);
app.use('/api/boundaries', boundaryRoutes);

app.use('/api/upload-images', imageRoutes);
app.use('/api/process', processingRoutes);
app.use('/api/process-status', processingRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════╗
║                                                        ║
║   SUKOL Backend API Server                            ║
║   UAV-based Land Survey System                        ║
║                                                        ║
║   Status: Running                                     ║
║   Port: ${PORT}                                          ║
║   Environment: ${process.env.NODE_ENV || 'development'}                              ║
║                                                        ║
║   API Base: http://localhost:${PORT}                     ║
║   Health Check: http://localhost:${PORT}/health          ║
║                                                        ║
╚════════════════════════════════════════════════════════╝
  `);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT signal received: closing HTTP server');
  process.exit(0);
});

export default app;
