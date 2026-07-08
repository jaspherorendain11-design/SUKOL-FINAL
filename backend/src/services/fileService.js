import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOAD_BASE = path.join(__dirname, '../../uploads');

export class FileService {
  static async ensureDirectory(dirPath) {
    try {
      await fs.mkdir(dirPath, { recursive: true });
    } catch (error) {
      console.error('Error creating directory:', error);
      throw error;
    }
  }

  static async saveImage(file, projectId) {
    try {
      const projectDir = path.join(UPLOAD_BASE, 'projects', projectId, 'images');
      await this.ensureDirectory(projectDir);

      const ext = path.extname(file.name);
      const filename = `${uuidv4()}${ext}`;
      const filePath = path.join(projectDir, filename);

      await file.mv(filePath);

      return {
        filename,
        path: filePath,
        relativePath: path.relative(UPLOAD_BASE, filePath),
        size: file.size,
        mimetype: file.mimetype
      };
    } catch (error) {
      console.error('Error saving image:', error);
      throw error;
    }
  }

  static async saveImages(files, projectId) {
    const savedFiles = [];

    for (const file of files) {
      const savedFile = await this.saveImage(file, projectId);
      savedFiles.push(savedFile);
    }

    return savedFiles;
  }

  static async deleteImage(filePath) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      console.error('Error deleting image:', error);
      throw error;
    }
  }

  static async getProjectImages(projectId) {
    try {
      const projectDir = path.join(UPLOAD_BASE, 'projects', projectId, 'images');
      const files = await this.listFilesRecursive(projectDir);
      return files;
    } catch (error) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  static async listFilesRecursive(dirPath) {
    const files = [];

    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);

        if (entry.isDirectory()) {
          const subFiles = await this.listFilesRecursive(fullPath);
          files.push(...subFiles);
        } else {
          files.push({
            name: entry.name,
            path: fullPath,
            relativePath: path.relative(UPLOAD_BASE, fullPath)
          });
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }

    return files;
  }

  static async saveOrthomosaic(file, projectId, jobId) {
    try {
      const orthoDir = path.join(UPLOAD_BASE, 'orthomosaics', projectId);
      await this.ensureDirectory(orthoDir);

      const ext = path.extname(file.name);
      const filename = `${jobId}_orthomosaic${ext}`;
      const filePath = path.join(orthoDir, filename);

      await file.mv(filePath);

      return {
        filename,
        path: filePath,
        relativePath: path.relative(UPLOAD_BASE, filePath)
      };
    } catch (error) {
      console.error('Error saving orthomosaic:', error);
      throw error;
    }
  }

  static async getImageMetadata(filePath) {
    try {
      const stats = await fs.stat(filePath);
      return {
        size: stats.size,
        created: stats.birthtime,
        modified: stats.mtime
      };
    } catch (error) {
      console.error('Error getting image metadata:', error);
      return null;
    }
  }

  static async cleanupTempFiles() {
    try {
      const tempDir = path.join(UPLOAD_BASE, 'temp');
      const files = await fs.readdir(tempDir);

      const now = Date.now();
      const maxAge = 24 * 60 * 60 * 1000;

      for (const file of files) {
        const filePath = path.join(tempDir, file);
        const stats = await fs.stat(filePath);

        if (now - stats.mtimeMs > maxAge) {
          await fs.unlink(filePath);
        }
      }
    } catch (error) {
      console.error('Error cleaning up temp files:', error);
    }
  }
}

setInterval(() => FileService.cleanupTempFiles(), 60 * 60 * 1000);

export default FileService;
