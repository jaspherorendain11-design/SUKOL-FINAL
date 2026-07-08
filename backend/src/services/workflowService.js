import { supabase } from '../config/database.js';
import { ProcessingService } from './processingService.js';
import { FileService } from './fileService.js';

export class WorkflowService {
  static async automatedProcessing(projectId, options = {}) {
    try {
      console.log(`Starting automated workflow for project ${projectId}`);

      const workflow = {
        projectId,
        startTime: new Date(),
        steps: [],
        status: 'running'
      };

      workflow.steps.push({
        name: 'validate_project',
        status: 'running',
        startTime: new Date()
      });

      const { data: project, error: projectError } = await supabase
        .from('projects')
        .select('*')
        .eq('id', projectId)
        .single();

      if (projectError || !project) {
        throw new Error('Project not found');
      }

      workflow.steps[0].status = 'completed';
      workflow.steps[0].endTime = new Date();

      workflow.steps.push({
        name: 'collect_images',
        status: 'running',
        startTime: new Date()
      });

      const { data: flights } = await supabase
        .from('flights')
        .select('id')
        .eq('project_id', projectId);

      if (!flights || flights.length === 0) {
        throw new Error('No flights found for this project');
      }

      const flightIds = flights.map(f => f.id);
      const { data: images } = await supabase
        .from('images')
        .select('*')
        .in('flight_id', flightIds);

      if (!images || images.length === 0) {
        throw new Error('No images found for processing');
      }

      workflow.steps[1].status = 'completed';
      workflow.steps[1].endTime = new Date();
      workflow.steps[1].result = { imageCount: images.length };

      workflow.steps.push({
        name: 'start_photogrammetry',
        status: 'running',
        startTime: new Date()
      });

      const processingJob = await ProcessingService.createJob(
        projectId,
        project.user_id,
        {
          autoGenerateBoundary: options.autoGenerateBoundary || false,
          ...options
        }
      );

      workflow.steps[2].status = 'completed';
      workflow.steps[2].endTime = new Date();
      workflow.steps[2].result = { jobId: processingJob.id };

      workflow.status = 'completed';
      workflow.endTime = new Date();
      workflow.jobId = processingJob.id;

      return workflow;
    } catch (error) {
      console.error('Automated workflow error:', error);
      throw error;
    }
  }

  static async onFlightComplete(flightId) {
    try {
      const { data: flight } = await supabase
        .from('flights')
        .select('project_id')
        .eq('id', flightId)
        .single();

      if (!flight) return;

      const { data: images } = await supabase
        .from('images')
        .select('id')
        .eq('flight_id', flightId);

      if (images && images.length > 0) {
        console.log(`Flight ${flightId} has ${images.length} images - ready for processing`);
      }
    } catch (error) {
      console.error('Flight completion hook error:', error);
    }
  }

  static async onProcessingComplete(jobId) {
    try {
      const { data: job } = await supabase
        .from('processing_jobs')
        .select('*')
        .eq('id', jobId)
        .single();

      if (!job || job.status !== 'completed') return;

      console.log(`Processing job ${jobId} completed successfully`);

      if (job.orthomosaic_path) {
        console.log(`Orthomosaic available at: ${job.orthomosaic_path}`);
      }
    } catch (error) {
      console.error('Processing completion hook error:', error);
    }
  }

  static async generateSurveyReport(boundaryId) {
    try {
      const { data: boundary } = await supabase
        .from('boundaries')
        .select('*, projects(*)')
        .eq('id', boundaryId)
        .single();

      if (!boundary) {
        throw new Error('Boundary not found');
      }

      const report = {
        projectName: boundary.projects.name,
        boundaryName: boundary.name,
        area: {
          squareMeters: boundary.area_sqm,
          hectares: boundary.area_hectares,
          acres: boundary.area_acres
        },
        coordinates: this.extractCoordinates(boundary.geometry),
        technicalDescription: this.generateTechnicalDescription(boundary),
        generatedAt: new Date().toISOString()
      };

      const { data: surveyResult, error } = await supabase
        .from('survey_results')
        .insert({
          boundary_id: boundaryId,
          area_sqm: boundary.area_sqm,
          area_hectares: boundary.area_hectares,
          area_acres: boundary.area_acres,
          technical_description: report.technicalDescription,
          coordinates_json: report.coordinates
        })
        .select()
        .single();

      if (error) throw error;

      return { ...report, id: surveyResult.id };
    } catch (error) {
      console.error('Generate survey report error:', error);
      throw error;
    }
  }

  static extractCoordinates(geometryWKT) {
    try {
      const coordsString = geometryWKT
        .replace('POLYGON((', '')
        .replace('))', '');

      const coordinates = coordsString.split(',').map(pair => {
        const [lng, lat] = pair.trim().split(' ');
        return {
          latitude: parseFloat(lat),
          longitude: parseFloat(lng)
        };
      });

      return coordinates;
    } catch (error) {
      console.error('Coordinate extraction error:', error);
      return [];
    }
  }

  static generateTechnicalDescription(boundary) {
    const coords = this.extractCoordinates(boundary.geometry);

    let description = `TECHNICAL DESCRIPTION\n\n`;
    description += `Boundary Name: ${boundary.name}\n`;
    description += `Total Area: ${boundary.area_sqm.toFixed(2)} square meters (${boundary.area_hectares.toFixed(4)} hectares)\n\n`;
    description += `BOUNDARY COORDINATES (WGS84):\n\n`;

    coords.forEach((coord, index) => {
      description += `Point ${index + 1}: `;
      description += `Latitude ${coord.latitude.toFixed(6)}°, `;
      description += `Longitude ${coord.longitude.toFixed(6)}°\n`;
    });

    description += `\nSurvey Date: ${new Date().toLocaleDateString()}\n`;
    description += `Coordinate System: WGS84 (EPSG:4326)\n`;

    return description;
  }

  static async endToEndWorkflow(projectId, flightData, imageFiles) {
    try {
      console.log(`Starting end-to-end workflow for project ${projectId}`);

      const steps = [];

      steps.push({ step: 'create_flight', status: 'running' });
      const { data: flight, error: flightError } = await supabase
        .from('flights')
        .insert({
          project_id: projectId,
          ...flightData
        })
        .select()
        .single();

      if (flightError) throw flightError;
      steps[0].status = 'completed';
      steps[0].result = { flightId: flight.id };

      steps.push({ step: 'upload_images', status: 'running' });
      const savedImages = await FileService.saveImages(imageFiles, projectId, flight.id);
      steps[1].status = 'completed';
      steps[1].result = { imageCount: savedImages.length };

      steps.push({ step: 'start_processing', status: 'running' });
      const processingJob = await this.automatedProcessing(projectId);
      steps[2].status = 'completed';
      steps[2].result = { jobId: processingJob.jobId };

      return {
        success: true,
        flightId: flight.id,
        imageCount: savedImages.length,
        processingJobId: processingJob.jobId,
        steps
      };
    } catch (error) {
      console.error('End-to-end workflow error:', error);
      throw error;
    }
  }
}

export default WorkflowService;
