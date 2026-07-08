export interface Project {
  id: string;
  user_id: string;
  name: string;
  location: {
    latitude: number;
    longitude: number;
  } | null;
  description: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Flight {
  id: string;
  project_id: string;
  name: string;
  flight_date: string | null;
  pilot_name: string | null;
  notes: string | null;
  created_at: string;
  image_count?: number;
}

export interface Image {
  id: string;
  project_id: string;
  flight_id: string | null;
  file_path: string;
  storage_path: string | null;
  filename: string | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  captured_at: string | null;
  notes: string | null;
  source: 'manual' | 'drone';
  created_at: string;
}

export interface Boundary {
  id: string;
  project_id: string;
  name: string;
  geometry: unknown;
  area_sqm: number;
  area_hectares: number;
  area_acres: number;
  created_at: string;
}

export interface ProcessingJob {
  id: string;
  project_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  orthomosaic_path: string | null;
  dsm_path: string | null;
  dtm_path: string | null;
  pointcloud_path: string | null;
  ndvi_path: string | null;
  error_message: string | null;
  warning_message: string | null;
  low_image_count: boolean;
  progress: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface ProcessingOutput {
  id: string;
  processing_job_id: string;
  project_id: string;
  output_type: 'orthomosaic' | 'dsm' | 'dtm' | 'pointcloud' | 'ndvi' | 'contours';
  file_path: string;
  storage_path: string | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  created_at: string;
}

export interface SurveyResult {
  id: string;
  boundary_id: string;
  area_sqm: number;
  area_hectares: number;
  area_acres: number;
  technical_description: string | null;
  coordinates_json: unknown;
  created_at: string;
}
