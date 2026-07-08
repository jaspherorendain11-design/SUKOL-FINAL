/*
  # Add Survey Boundaries Table

  ## Summary
  Creates a `survey_boundaries` table that links drawn polygon boundaries to specific
  projects (surveys). This replaces/extends the existing `boundaries` table concept
  to support orthophoto-gated drawing, coordinate JSON, and area in sqm.

  ## New Tables
  - `survey_boundaries`
    - `id` (uuid, primary key)
    - `project_id` (uuid, FK to projects)
    - `user_id` (uuid, FK to auth.users)
    - `name` (text) - boundary label
    - `coordinates` (jsonb) - array of {lat, lng} objects
    - `area_sqm` (numeric) - area in square meters
    - `created_at` (timestamptz)
    - `updated_at` (timestamptz)

  ## Security
  - RLS enabled on `survey_boundaries`
  - Authenticated users can only access their own boundaries (via project ownership)

  ## Notes
  1. Coordinates stored as JSONB array for easy frontend consumption
  2. area_sqm computed on the client using geodesic calculation
  3. updated_at auto-updates via trigger
*/

CREATE TABLE IF NOT EXISTS survey_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  coordinates jsonb NOT NULL DEFAULT '[]',
  area_sqm numeric NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_survey_boundaries_project_id ON survey_boundaries(project_id);
CREATE INDEX IF NOT EXISTS idx_survey_boundaries_user_id ON survey_boundaries(user_id);

ALTER TABLE survey_boundaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own survey boundaries"
  ON survey_boundaries FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert their own survey boundaries"
  ON survey_boundaries FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own survey boundaries"
  ON survey_boundaries FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete their own survey boundaries"
  ON survey_boundaries FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION update_survey_boundaries_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER survey_boundaries_updated_at
  BEFORE UPDATE ON survey_boundaries
  FOR EACH ROW
  EXECUTE FUNCTION update_survey_boundaries_updated_at();
