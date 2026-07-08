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

CREATE POLICY "Users can read own data" ON users FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON users FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  location geometry(Point, 4326),
  description text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_location ON projects USING GIST(location);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own projects" ON projects FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can create own projects" ON projects FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can update own projects" ON projects FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can delete own projects" ON projects FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- Flights table
CREATE TABLE IF NOT EXISTS flights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  flight_date date,
  pilot_name text,
  notes text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS flights_project_id_idx ON flights(project_id);
ALTER TABLE flights ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view flights of their projects" ON flights FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = flights.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert flights into their projects" ON flights FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = flights.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can update flights of their projects" ON flights FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = flights.project_id AND projects.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = flights.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete flights of their projects" ON flights FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = flights.project_id AND projects.user_id = auth.uid()));

-- Images table
CREATE TABLE IF NOT EXISTS images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  flight_id uuid REFERENCES flights(id) ON DELETE SET NULL,
  filename text,
  file_path text NOT NULL DEFAULT '',
  storage_path text,
  latitude numeric CHECK (latitude >= -90 AND latitude <= 90),
  longitude numeric CHECK (longitude >= -180 AND longitude <= 180),
  altitude numeric,
  captured_at timestamptz,
  notes text DEFAULT '',
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'drone')),
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_images_project_id ON images(project_id);
CREATE INDEX IF NOT EXISTS images_flight_id_idx ON images(flight_id);
CREATE INDEX IF NOT EXISTS images_source_idx ON images(source);

ALTER TABLE images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own images" ON images FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = images.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can insert own images" ON images FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = images.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can update own images" ON images FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = images.project_id AND projects.user_id = (SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = images.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can delete own images" ON images FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = images.project_id AND projects.user_id = (SELECT auth.uid())));

-- Processing Jobs table
CREATE TABLE IF NOT EXISTS processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
  orthomosaic_path text,
  dsm_path text,
  dtm_path text,
  pointcloud_path text,
  ndvi_path text,
  error_message text,
  warning_message text,
  low_image_count boolean NOT NULL DEFAULT false,
  progress numeric DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  created_at timestamptz DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_project_id ON processing_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_processing_jobs_status ON processing_jobs(status);

ALTER TABLE processing_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view jobs for own projects" ON processing_jobs FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_jobs.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can insert jobs for own projects" ON processing_jobs FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_jobs.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can update jobs for own projects" ON processing_jobs FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_jobs.project_id AND projects.user_id = (SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_jobs.project_id AND projects.user_id = (SELECT auth.uid())));

-- Orthomosaics table
CREATE TABLE IF NOT EXISTS orthomosaics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  processing_job_id uuid REFERENCES processing_jobs(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  bounds_geometry geometry(Polygon, 4326),
  resolution numeric,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orthomosaics_project_id ON orthomosaics(project_id);
CREATE INDEX IF NOT EXISTS idx_orthomosaics_processing_job_id ON orthomosaics(processing_job_id);
CREATE INDEX IF NOT EXISTS idx_orthomosaics_bounds ON orthomosaics USING GIST(bounds_geometry);

ALTER TABLE orthomosaics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view orthomosaics for own projects" ON orthomosaics FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = orthomosaics.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can create orthomosaics for own projects" ON orthomosaics FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = orthomosaics.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can delete orthomosaics for own projects" ON orthomosaics FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = orthomosaics.project_id AND projects.user_id = (SELECT auth.uid())));

-- Boundaries table
CREATE TABLE IF NOT EXISTS boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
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

CREATE POLICY "Users can view boundaries for own projects" ON boundaries FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = boundaries.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can create boundaries for own projects" ON boundaries FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = boundaries.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can update boundaries for own projects" ON boundaries FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = boundaries.project_id AND projects.user_id = (SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = boundaries.project_id AND projects.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can delete boundaries for own projects" ON boundaries FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = boundaries.project_id AND projects.user_id = (SELECT auth.uid())));

-- Survey Results table
CREATE TABLE IF NOT EXISTS survey_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boundary_id uuid NOT NULL REFERENCES boundaries(id) ON DELETE CASCADE,
  area_sqm numeric NOT NULL,
  area_hectares numeric NOT NULL,
  area_acres numeric NOT NULL,
  technical_description text,
  coordinates_json jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_survey_results_boundary_id ON survey_results(boundary_id);
ALTER TABLE survey_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view survey results for own projects" ON survey_results FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM boundaries b JOIN projects p ON p.id = b.project_id WHERE b.id = survey_results.boundary_id AND p.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can create survey results for own projects" ON survey_results FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM boundaries b JOIN projects p ON p.id = b.project_id WHERE b.id = survey_results.boundary_id AND p.user_id = (SELECT auth.uid())));
CREATE POLICY "Users can delete survey results for own projects" ON survey_results FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM boundaries b JOIN projects p ON p.id = b.project_id WHERE b.id = survey_results.boundary_id AND p.user_id = (SELECT auth.uid())));

-- Processing Outputs table
CREATE TABLE IF NOT EXISTS processing_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  processing_job_id uuid NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  output_type text NOT NULL CHECK (output_type IN ('orthomosaic', 'dsm', 'dtm', 'pointcloud', 'ndvi', 'contours')),
  file_path text NOT NULL,
  storage_path text,
  file_size_bytes bigint,
  mime_type text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_processing_outputs_job_id ON processing_outputs(processing_job_id);
CREATE INDEX IF NOT EXISTS idx_processing_outputs_project_id ON processing_outputs(project_id);

ALTER TABLE processing_outputs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view outputs for their projects" ON processing_outputs FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_outputs.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can insert outputs for their projects" ON processing_outputs FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_outputs.project_id AND projects.user_id = auth.uid()));
CREATE POLICY "Users can delete outputs for their projects" ON processing_outputs FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM projects WHERE projects.id = processing_outputs.project_id AND projects.user_id = auth.uid()));

-- Projects view
CREATE OR REPLACE VIEW public.projects_view AS
SELECT id, user_id, name, description, created_at, updated_at, ST_AsText(location) AS location_wkt FROM public.projects;

-- Survey Boundaries table (new, with all measurement fields)
CREATE TABLE IF NOT EXISTS survey_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  coordinates jsonb NOT NULL DEFAULT '[]',
  area_sqm numeric NOT NULL DEFAULT 0,
  area_ha numeric NOT NULL DEFAULT 0,
  perimeter_m numeric NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_survey_boundaries_project_id ON survey_boundaries(project_id);
CREATE INDEX IF NOT EXISTS idx_survey_boundaries_user_id ON survey_boundaries(user_id);

ALTER TABLE survey_boundaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own survey boundaries" ON survey_boundaries FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can insert their own survey boundaries" ON survey_boundaries FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update their own survey boundaries" ON survey_boundaries FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can delete their own survey boundaries" ON survey_boundaries FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION update_survey_boundaries_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER survey_boundaries_updated_at
  BEFORE UPDATE ON survey_boundaries
  FOR EACH ROW EXECUTE FUNCTION update_survey_boundaries_updated_at();
