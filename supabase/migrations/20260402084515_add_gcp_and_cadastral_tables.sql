/*
  # Add Ground Control Points and Cadastral Data Tables

  ## New Tables

  ### `ground_control_points`
  Stores GCP data for WebODM photogrammetry processing with Philippine PRS92 and WGS84 coordinates.

  ### `cadastral_data`
  Stores Philippine cadastral / title data for parcels linked to projects.

  ## Security
  - RLS enabled on both tables
  - Users can only access their own records via user_id
*/

-- ─────────────────────────────────────────────────────────────
-- Helper: auto-update updated_at (if not already exists)
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- ─────────────────────────────────────────────────────────────
-- GROUND CONTROL POINTS
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ground_control_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  point_id text NOT NULL,
  description text,
  easting numeric,
  northing numeric,
  elevation numeric,
  latitude numeric CHECK (latitude >= -90 AND latitude <= 90),
  longitude numeric CHECK (longitude >= -180 AND longitude <= 180),
  accuracy_horizontal numeric,
  accuracy_vertical numeric,
  monument_type text DEFAULT 'PS',
  date_established date,
  established_by text,
  surveyor_name text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE ground_control_points ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own GCPs"
  ON ground_control_points FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own GCPs"
  ON ground_control_points FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own GCPs"
  ON ground_control_points FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own GCPs"
  ON ground_control_points FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_gcps_project_id ON ground_control_points(project_id);
CREATE INDEX IF NOT EXISTS idx_gcps_user_id ON ground_control_points(user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'gcps_updated_at'
  ) THEN
    CREATE TRIGGER gcps_updated_at
      BEFORE UPDATE ON ground_control_points
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────
-- CADASTRAL DATA
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cadastral_data (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parcel_id text,
  lot_no text,
  block_no text,
  survey_no text,
  title_no text,
  registered_owner text,
  registration_date date,
  survey_authority text,
  previous_survey_no text,
  adjoining_owners jsonb DEFAULT '[]'::jsonb,
  barangay text,
  municipality text,
  province text,
  island text,
  land_classification text,
  land_use text,
  tax_declaration_no text,
  assessed_value numeric,
  reference_documents jsonb DEFAULT '[]'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE cadastral_data ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own cadastral data"
  ON cadastral_data FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own cadastral data"
  ON cadastral_data FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own cadastral data"
  ON cadastral_data FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own cadastral data"
  ON cadastral_data FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_cadastral_project_id ON cadastral_data(project_id);
CREATE INDEX IF NOT EXISTS idx_cadastral_user_id ON cadastral_data(user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'cadastral_updated_at'
  ) THEN
    CREATE TRIGGER cadastral_updated_at
      BEFORE UPDATE ON cadastral_data
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;
