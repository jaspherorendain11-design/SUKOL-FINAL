import axios from 'axios';
import { supabase } from '../config/database.js';
import { FileService } from './fileService.js';

export class ProcessingService {
  static jobQueue = new Map();
  static activeJobs = new Map();
  static maxConcurrentJobs = parseInt(process.env.MAX_CONCURRENT_JOBS) || 2;

  static async createJob(projectId, userId, options = {}) {
    try {
      const { data: job, error } = await supabase
        .from('processing_jobs')
        .insert({
          project_id: projectId,
          status: 'pending',
          progress: 0
        })
        .select()
        .single();

      if (error) throw error;

      this.jobQueue.set(job.id, {
        jobId: job.id,
        projectId,
        userId,
        options,
        createdAt: new Date()
      });

      this.processQueue();

      return job;
    } catch (error) {
      console.error('Error creating processing job:', error);
      throw error;
    }
  }

  static async processQueue() {
    if (this.activeJobs.size >= this.maxConcurrentJobs) {
      return;
    }

    const [jobId, jobData] = [...this.jobQueue.entries()][0];
    if (!jobId) return;

    this.jobQueue.delete(jobId);
    this.activeJobs.set(jobId, jobData);

    try {
      await this.processJob(jobId, jobData);
    } catch (error) {
      console.error(`Error processing job ${jobId}:`, error);
    } finally {
      this.activeJobs.delete(jobId);
      if (this.jobQueue.size > 0) {
        this.processQueue();
      }
    }
  }

  static async processJob(jobId, jobData) {
    try {
      await this.updateJobStatus(jobId, 'processing', 0);

      const images = await this.getProjectImages(jobData.projectId);

      if (images.length === 0) {
        throw new Error('No images found for processing');
      }

      await this.updateJobProgress(jobId, 10);

      const processingEngine = process.env.PHOTOGRAMMETRY_ENGINE || 'odm';

      let result;
      if (processingEngine === 'odm') {
        result = await this.processWithODM(jobId, jobData, images);
      } else {
        result = await this.processGeneric(jobId, jobData, images);
      }

      await this.updateJobProgress(jobId, 90);

      if (result.orthomosaicPath) {
        await this.saveOrthomosaic(jobId, jobData.projectId, result);
      }

      await this.updateJobStatus(jobId, 'completed', 100, result.orthomosaicPath);

      return result;
    } catch (error) {
      console.error(`Job ${jobId} failed:`, error);
      await this.updateJobStatus(jobId, 'failed', null, null, error.message);
      throw error;
    }
  }

  static async processWithODM(jobId, jobData, images) {
    const odmUrl = process.env.ODM_API_URL;
    const odmToken = process.env.ODM_API_TOKEN;

    if (!odmUrl) {
      throw new Error('ODM API URL not configured');
    }

    try {
      const formData = new FormData();
      formData.append('name', `Project_${jobData.projectId}_${jobId}`);

      for (const image of images) {
        formData.append('images', image.path);
      }

      await this.updateJobProgress(jobId, 20);

      const response = await axios.post(`${odmUrl}/api/projects`, formData, {
        headers: {
          'Authorization': `Bearer ${odmToken}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      const taskId = response.data.id;

      await this.updateJobProgress(jobId, 30);

      let taskStatus = 'running';
      let attempts = 0;
      const maxAttempts = 360;

      while (taskStatus === 'running' && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 10000));

        const statusResponse = await axios.get(`${odmUrl}/api/projects/${taskId}/status`, {
          headers: { 'Authorization': `Bearer ${odmToken}` }
        });

        taskStatus = statusResponse.data.status;
        const progress = statusResponse.data.progress || 0;

        await this.updateJobProgress(jobId, 30 + (progress * 0.6));

        attempts++;
      }

      if (taskStatus !== 'completed') {
        throw new Error(`Processing failed with status: ${taskStatus}`);
      }

      const downloadResponse = await axios.get(`${odmUrl}/api/projects/${taskId}/download/orthomosaic`, {
        headers: { 'Authorization': `Bearer ${odmToken}` },
        responseType: 'arraybuffer'
      });

      return {
        orthomosaicPath: downloadResponse.data,
        taskId,
        status: 'completed'
      };
    } catch (error) {
      console.error('ODM processing error:', error);
      throw error;
    }
  }

  static async processGeneric(jobId, jobData, images) {
    await this.updateJobProgress(jobId, 30);

    await new Promise(resolve => setTimeout(resolve, 2000));
    await this.updateJobProgress(jobId, 50);

    await new Promise(resolve => setTimeout(resolve, 2000));
    await this.updateJobProgress(jobId, 70);

    return {
      orthomosaicPath: null,
      status: 'completed',
      message: 'Generic processing completed - integrate with your photogrammetry service'
    };
  }

  static async getProjectImages(projectId) {
    try {
      const { data: flights, error: flightsError } = await supabase
        .from('flights')
        .select('id')
        .eq('project_id', projectId);

      if (flightsError) throw flightsError;

      const flightIds = flights.map(f => f.id);

      const { data: images, error: imagesError } = await supabase
        .from('images')
        .select('*')
        .in('flight_id', flightIds);

      if (imagesError) throw imagesError;

      return images || [];
    } catch (error) {
      console.error('Error getting project images:', error);
      return [];
    }
  }

  static async saveOrthomosaic(jobId, projectId, result) {
    try {
      const { data, error } = await supabase
        .from('orthomosaics')
        .insert({
          project_id: projectId,
          processing_job_id: jobId,
          file_path: result.orthomosaicPath,
          resolution: result.resolution || null
        })
        .select()
        .single();

      if (error) throw error;

      return data;
    } catch (error) {
      console.error('Error saving orthomosaic:', error);
      throw error;
    }
  }

  static async updateJobStatus(jobId, status, progress = null, orthomosaicPath = null, errorMessage = null) {
    try {
      const updates = { status };

      if (progress !== null) updates.progress = progress;
      if (orthomosaicPath) updates.orthomosaic_path = orthomosaicPath;
      if (errorMessage) updates.error_message = errorMessage;

      if (status === 'processing') {
        updates.started_at = new Date().toISOString();
      } else if (status === 'completed' || status === 'failed') {
        updates.completed_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from('processing_jobs')
        .update(updates)
        .eq('id', jobId);

      if (error) throw error;
    } catch (error) {
      console.error('Error updating job status:', error);
    }
  }

  static async updateJobProgress(jobId, progress) {
    await this.updateJobStatus(jobId, 'processing', Math.round(progress));
  }

  static async getJobStatus(jobId) {
    try {
      const { data, error } = await supabase
        .from('processing_jobs')
        .select('*')
        .eq('id', jobId)
        .single();

      if (error) throw error;

      return data;
    } catch (error) {
      console.error('Error getting job status:', error);
      throw error;
    }
  }

  static async cancelJob(jobId) {
    try {
      if (this.jobQueue.has(jobId)) {
        this.jobQueue.delete(jobId);
      }

      await this.updateJobStatus(jobId, 'failed', null, null, 'Job cancelled by user');

      return { success: true, message: 'Job cancelled' };
    } catch (error) {
      console.error('Error cancelling job:', error);
      throw error;
    }
  }

  static getQueueStatus() {
    return {
      queuedJobs: this.jobQueue.size,
      activeJobs: this.activeJobs.size,
      maxConcurrent: this.maxConcurrentJobs
    };
  }
}

export default ProcessingService;
