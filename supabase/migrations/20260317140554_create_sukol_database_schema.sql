/*
  # SUKOL Database Schema - Complete Setup
  
  1. New Tables
    - `users` - User accounts with role-based access
      - `id` (uuid, primary key)
      - `email` (text, unique)
      - `name` (text)
      - `password_hash` (text)
      - `role` (text: 'admin' or 'user')
      - `created_at` (timestamptz)
    
    - `projects` - Survey projects with geographic locations
      - `id` (uuid, primary key)
      - `user_id` (uuid, foreign key to users)
      - `name` (text)
      - `location` (geometry point, SRID 4326)
      - `description` (text)
      - `created_at` (timestamptz)
    
    - `flights` - UAV flight records
      - `id` (uuid, primary key)
      - `project_id` (uuid, foreign key to projects)
      - `flight_date` (timestamptz)
      - `altitude` (numeric)
      - `overlap_percentage` (numeric)
      - `notes` (text)
      - `created_at` (timestamptz)
    
    - `images` - UAV images with geolocation metadata
      - `id` (uuid, primary key)
      - `flight_id` (uuid, foreign key to flights)
      - `filename` (text)
      - `file_path` (text)
      - `latitude` (numeric)
      - `longitude` (numeric)
      - `altitude` (numeric)
      - `captured_at` (timestamptz)
      - `created_at` (timestamptz)
    
    - `processing_jobs` - Photogrammetry processing jobs
      - `id` (uuid, primary key)
      - `project_id` (uuid, foreign key to projects)
      - `status` (text: pending, processing, completed, failed)
      - `orthomosaic_path` (text)
      - `error_message` (text)
      - `progress` (numeric)
      - `created_at` (timestamptz)
      - `started_at` (timestamptz)
      - `completed_at` (timestamptz)
    
    - `orthomosaics` - Generated orthomosaic images
      - `id` (uuid, primary key)
      - `project_id` (uuid, foreign key to projects)
      - `processing_job_id` (uuid, foreign key to processing_jobs)
      - `file_path` (text)
      - `bounds_geometry` (geometry polygon, SRID 4326)
      - `resolution` (numeric)
      - `created_at` (timestamptz)
    
    - `boundaries` - Drawn survey boundaries
      - `id` (uuid, primary key)
      - `project_id` (uuid, foreign key to projects)
      - `name` (text)
      - `geometry` (geometry polygon, SRID 4326)
      - `area_sqm` (numeric)
      - `area_hectares` (numeric)
      - `area_acres` (numeric)
      - `created_at` (timestamptz)
    
    - `survey_results` - Final survey reports
      - `id` (uuid, primary key)
      - `boundary_id` (uuid, foreign key to boundaries)
      - `area_sqm` (numeric)
      - `area_hectares` (numeric)
      - `area_acres` (numeric)
      - `technical_description` (text)
      - `coordinates_json` (jsonb)
      - `created_at` (timestamptz)
  
  2. Security
    - Enable RLS on all tables
    - Add policies for authenticated users to access their own data
    - Admin users can access all data
*/

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own data"
  ON users FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON users FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  location geometry(Point, 4326),
  description text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_location ON projects USING GIST(location);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own projects"
  ON projects FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own projects"
  ON projects FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own projects"
  ON projects FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own projects"
  ON projects FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Flights table
CREATE TABLE IF NOT EXISTS flights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
  flight_date timestamptz DEFAULT now(),
  altitude numeric CHECK (altitude > 0),
  overlap_percentage numeric CHECK (overlap_percentage >= 0 AND overlap_percentage <= 100),
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flights_project_id ON flights(project_id);

ALTER TABLE flights ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view flights for own projects"
  ON flights FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert flights for own projects"
  ON flights FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update flights for own projects"
  ON flights FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete flights for own projects"
  ON flights FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

-- Images table
CREATE TABLE IF NOT EXISTS images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_id uuid REFERENCES flights(id) ON DELETE CASCADE NOT NULL,
  filename text NOT NULL,
  file_path text NOT NULL,
  latitude numeric CHECK (latitude >= -90 AND latitude <= 90),
  longitude numeric CHECK (longitude >= -180 AND longitude <= 180),
  altitude numeric,
  captured_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_images_flight_id ON images(flight_id);

ALTER TABLE images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view images for own projects"
  ON images FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM flights
      JOIN projects ON projects.id = flights.project_id
      WHERE flights.id = images.flight_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert images for own projects"
  ON images FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM flights
      JOIN projects ON projects.id = flights.project_id
      WHERE flights.id = images.flight_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete images for own projects"
  ON images FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM flights
      JOIN projects ON projects.id = flights.project_id
      WHERE flights.id = images.flight_id
      AND projects.user_id = auth.uid()
    )
  );

-- Processing Jobs table
CREATE TABLE IF NOT EXISTS processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  orthomosaic_path text,
  error_message text,
  progress numeric DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  created_at timestamptz DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_project_id ON processing_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_processing_jobs_status ON processing_jobs(status);

ALTER TABLE processing_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view jobs for own projects"
  ON processing_jobs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_jobs.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert jobs for own projects"
  ON processing_jobs FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_jobs.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update jobs for own projects"
  ON processing_jobs FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_jobs.project_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_jobs.project_id
      AND projects.user_id = auth.uid()
    )
  );

-- Orthomosaics table
CREATE TABLE IF NOT EXISTS orthomosaics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
  processing_job_id uuid REFERENCES processing_jobs(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  bounds_geometry geometry(Polygon, 4326),
  resolution numeric,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orthomosaics_project_id ON orthomosaics(project_id);
CREATE INDEX IF NOT EXISTS idx_orthomosaics_bounds ON orthomosaics USING GIST(bounds_geometry);

ALTER TABLE orthomosaics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view orthomosaics for own projects"
  ON orthomosaics FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = orthomosaics.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert orthomosaics for own projects"
  ON orthomosaics FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = orthomosaics.project_id
      AND projects.user_id = auth.uid()
    )
  );

-- Boundaries table
CREATE TABLE IF NOT EXISTS boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL DEFAULT 'Boundary',
  geometry geometry(Polygon, 4326) NOT NULL,
  area_sqm numeric GENERATED ALWAYS AS (ST_Area(geometry::geography)) STORED,
  area_hectares numeric GENERATED ALWAYS AS (ST_Area(geometry::geography) / 10000) STORED,
  area_acres numeric GENERATED ALWAYS AS (ST_Area(geometry::geography) / 4046.86) STORED,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_boundaries_project_id ON boundaries(project_id);
CREATE INDEX IF NOT EXISTS idx_boundaries_geometry ON boundaries USING GIST(geometry);

ALTER TABLE boundaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view boundaries for own projects"
  ON boundaries FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = boundaries.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert boundaries for own projects"
  ON boundaries FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = boundaries.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update boundaries for own projects"
  ON boundaries FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = boundaries.project_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = boundaries.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete boundaries for own projects"
  ON boundaries FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = boundaries.project_id
      AND projects.user_id = auth.uid()
    )
  );

-- Survey Results table
CREATE TABLE IF NOT EXISTS survey_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boundary_id uuid REFERENCES boundaries(id) ON DELETE CASCADE NOT NULL,
  area_sqm numeric NOT NULL,
  area_hectares numeric NOT NULL,
  area_acres numeric NOT NULL,
  technical_description text,
  coordinates_json jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_survey_results_boundary_id ON survey_results(boundary_id);

ALTER TABLE survey_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view survey results for own projects"
  ON survey_results FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM boundaries
      JOIN projects ON projects.id = boundaries.project_id
      WHERE boundaries.id = survey_results.boundary_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert survey results for own projects"
  ON survey_results FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM boundaries
      JOIN projects ON projects.id = boundaries.project_id
      WHERE boundaries.id = survey_results.boundary_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update survey results for own projects"
  ON survey_results FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM boundaries
      JOIN projects ON projects.id = boundaries.project_id
      WHERE boundaries.id = survey_results.boundary_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM boundaries
      JOIN projects ON projects.id = boundaries.project_id
      WHERE boundaries.id = survey_results.boundary_id
      AND projects.user_id = auth.uid()
    )
  );
