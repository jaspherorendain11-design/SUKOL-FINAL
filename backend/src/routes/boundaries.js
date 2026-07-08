import express from 'express';
import { supabase } from '../config/database.js';
import { authenticate, validateProjectAccess } from '../middleware/auth.js';

const router = express.Router();

router.use(authenticate);

router.get('/project/:projectId', validateProjectAccess, async (req, res) => {
  try {
    const { projectId } = req.params;

    const { data, error } = await supabase
      .from('boundaries')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Get boundaries error:', error);
    res.status(500).json({ error: 'Failed to fetch boundaries' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { project_id, name, geometry } = req.body;

    if (!project_id || !name || !geometry) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('user_id')
      .eq('id', project_id)
      .single();

    if (projectError || !project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    if (project.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { data, error } = await supabase
      .from('boundaries')
      .insert({
        project_id,
        name,
        geometry
      })
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({ success: true, data });
  } catch (error) {
    console.error('Create boundary error:', error);
    res.status(500).json({ error: 'Failed to create boundary' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, geometry } = req.body;

    const updates = {};
    if (name) updates.name = name;
    if (geometry) updates.geometry = geometry;

    const { data, error } = await supabase
      .from('boundaries')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    console.error('Update boundary error:', error);
    res.status(500).json({ error: 'Failed to update boundary' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const { error } = await supabase
      .from('boundaries')
      .delete()
      .eq('id', id);

    if (error) throw error;

    res.json({ success: true, message: 'Boundary deleted successfully' });
  } catch (error) {
    console.error('Delete boundary error:', error);
    res.status(500).json({ error: 'Failed to delete boundary' });
  }
});

export default router;
