/*
  # Enhance Survey Schema for Professional Surveyor-Grade Data Collection

  ## Summary
  Adds professional surveyor-grade columns and tables to support:
  - Main boundary vs sub-parcel distinction per orthophoto
  - Feature points (trees, buildings, markers, etc.)
  - Annotations/remarks per boundary
  - Surveyor metadata (name, date recorded)
  - Land classification/type
  - Boundary type labeling

  ## Changes

  ### 1. Modified Tables
  - `survey_boundaries`: Added `is_main_boundary`, `boundary_type`, `land_classification`,
    `notes`, `surveyor_name`, `surveyed_at`, `orthophoto_id` columns

  ### 2. New Tables
  - `survey_feature_points`: Named feature points on the survey map
    (trees, buildings, roads, survey markers, etc.)

  ## Security
  - RLS enabled on `survey_feature_points`
  - Policies mirror `survey_boundaries` pattern
*/

-- Add new columns to survey_boundaries
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='is_main_boundary') THEN
    ALTER TABLE survey_boundaries ADD COLUMN is_main_boundary BOOLEAN NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='boundary_type') THEN
    ALTER TABLE survey_boundaries ADD COLUMN boundary_type TEXT NOT NULL DEFAULT 'sub_parcel';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='land_classification') THEN
    ALTER TABLE survey_boundaries ADD COLUMN land_classification TEXT DEFAULT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='notes') THEN
    ALTER TABLE survey_boundaries ADD COLUMN notes TEXT DEFAULT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='surveyor_name') THEN
    ALTER TABLE survey_boundaries ADD COLUMN surveyor_name TEXT DEFAULT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='surveyed_at') THEN
    ALTER TABLE survey_boundaries ADD COLUMN surveyed_at TIMESTAMPTZ DEFAULT now();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='survey_boundaries' AND column_name='orthophoto_id') THEN
    ALTER TABLE survey_boundaries ADD COLUMN orthophoto_id TEXT DEFAULT NULL;
  END IF;
END $$;

-- Create survey_feature_points table
CREATE TABLE IF NOT EXISTS survey_feature_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  name TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT NULL,
  feature_type TEXT NOT NULL DEFAULT 'marker',
  latitude NUMERIC NOT NULL,
  longitude NUMERIC NOT NULL,
  notes TEXT DEFAULT NULL,
  surveyor_name TEXT DEFAULT NULL,
  surveyed_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE survey_feature_points ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own feature points"
  ON survey_feature_points FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own feature points"
  ON survey_feature_points FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own feature points"
  ON survey_feature_points FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own feature points"
  ON survey_feature_points FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS survey_feature_points_project_id_idx ON survey_feature_points(project_id);
CREATE INDEX IF NOT EXISTS survey_feature_points_user_id_idx ON survey_feature_points(user_id);
