import { ProcessingService } from '../services/processingService.js';
import { supabase } from '../config/database.js';

export const startProcessing = async (req, res) => {
  try {
    const { projectId } = req.params;
    const options = req.body.options || {};

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', req.user.id)
      .single();

    if (projectError || !project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const job = await ProcessingService.createJob(projectId, req.user.id, options);

    res.status(201).json({
      success: true,
      message: 'Processing job created and queued',
      data: job
    });
  } catch (error) {
    console.error('Start processing error:', error);
    res.status(500).json({ error: 'Failed to start processing' });
  }
};

export const getProcessingStatus = async (req, res) => {
  try {
    const { jobId } = req.params;

    const status = await ProcessingService.getJobStatus(jobId);

    if (!status) {
      return res.status(404).json({ error: 'Job not found' });
    }

    res.json({ success: true, data: status });
  } catch (error) {
    console.error('Get processing status error:', error);
    res.status(500).json({ error: 'Failed to get processing status' });
  }
};

export const getProjectJobs = async (req, res) => {
  try {
    const { projectId } = req.params;

    const { data, error } = await supabase
      .from('processing_jobs')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Get project jobs error:', error);
    res.status(500).json({ error: 'Failed to fetch processing jobs' });
  }
};

export const getAllJobs = async (req, res) => {
  try {
    const { data: projects, error: projectsError } = await supabase
      .from('projects')
      .select('id')
      .eq('user_id', req.user.id);

    if (projectsError) throw projectsError;

    const projectIds = projects.map(p => p.id);

    if (projectIds.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const { data, error } = await supabase
      .from('processing_jobs')
      .select('*')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Get all jobs error:', error);
    res.status(500).json({ error: 'Failed to fetch processing jobs' });
  }
};

export const cancelJob = async (req, res) => {
  try {
    const { jobId } = req.params;

    const result = await ProcessingService.cancelJob(jobId);

    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Cancel job error:', error);
    res.status(500).json({ error: 'Failed to cancel job' });
  }
};

export const getQueueStatus = async (req, res) => {
  try {
    const status = ProcessingService.getQueueStatus();

    res.json({ success: true, data: status });
  } catch (error) {
    console.error('Get queue status error:', error);
    res.status(500).json({ error: 'Failed to get queue status' });
  }
};

export const getOrthomosaic = async (req, res) => {
  try {
    const { projectId } = req.params;

    const { data, error } = await supabase
      .from('orthomosaics')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error && error.code !== 'PGRST116') {
      throw error;
    }

    if (!data) {
      return res.status(404).json({ error: 'No orthomosaic found for this project' });
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error('Get orthomosaic error:', error);
    res.status(500).json({ error: 'Failed to fetch orthomosaic' });
  }
};
