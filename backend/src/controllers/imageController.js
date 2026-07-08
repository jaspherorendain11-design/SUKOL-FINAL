import { supabase } from '../config/database.js';
import { FileService } from '../services/fileService.js';

export const uploadImages = async (req, res) => {
  try {
    const { projectId } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id, user_id')
      .eq('id', projectId)
      .single();

    if (projectError || !project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    if (project.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const files = req.validatedFiles;
    const savedFiles = await FileService.saveImages(files, projectId);

    const { flightId, source } = req.body;

    const imageRecords = savedFiles.map(file => ({
      project_id: projectId,
      flight_id: flightId || null,
      source: source === 'drone' ? 'drone' : 'manual',
      filename: file.filename,
      file_path: file.relativePath,
      latitude: null,
      longitude: null,
      altitude: null,
      captured_at: new Date().toISOString()
    }));

    const { data, error } = await supabase
      .from('images')
      .insert(imageRecords)
      .select();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: `${savedFiles.length} images uploaded successfully`,
      data
    });
  } catch (error) {
    console.error('Upload images error:', error);
    res.status(500).json({ error: 'Failed to upload images' });
  }
};

export const getProjectImages = async (req, res) => {
  try {
    const { projectId } = req.params;

    const { data, error } = await supabase
      .from('images')
      .select('*')
      .eq('project_id', projectId)
      .order('captured_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Get project images error:', error);
    res.status(500).json({ error: 'Failed to fetch images' });
  }
};

export const deleteImage = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: image, error: fetchError } = await supabase
      .from('images')
      .select('file_path')
      .eq('id', id)
      .single();

    if (fetchError || !image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    const { error } = await supabase
      .from('images')
      .delete()
      .eq('id', id);

    if (error) throw error;

    try {
      await FileService.deleteImage(image.file_path);
    } catch (fileError) {
      console.warn('Failed to delete file from disk:', fileError);
    }

    res.json({ success: true, message: 'Image deleted successfully' });
  } catch (error) {
    console.error('Delete image error:', error);
    res.status(500).json({ error: 'Failed to delete image' });
  }
};

export const updateImageMetadata = async (req, res) => {
  try {
    const { id } = req.params;
    const { latitude, longitude, altitude, captured_at } = req.body;

    const updates = {};
    if (latitude !== undefined) updates.latitude = latitude;
    if (longitude !== undefined) updates.longitude = longitude;
    if (altitude !== undefined) updates.altitude = altitude;
    if (captured_at) updates.captured_at = captured_at;

    const { data, error } = await supabase
      .from('images')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Update image metadata error:', error);
    res.status(500).json({ error: 'Failed to update image metadata' });
  }
};
