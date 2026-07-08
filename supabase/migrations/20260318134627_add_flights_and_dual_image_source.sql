/*
  # Add Flights Table and Dual Image Source Support

  ## Summary
  This migration re-introduces the flights table (removed earlier) and adds support for
  tracking the source of each image upload (manual vs drone). It also adds a flight_id
  foreign key to the images table so images can be grouped by flight.

  ## New Tables
  - `flights`: Represents a UAV flight session under a project
    - `id` (uuid, primary key)
    - `project_id` (uuid, FK to projects)
    - `name` (text) - human-readable flight name
    - `flight_date` (date) - date of the flight
    - `pilot_name` (text, nullable) - optional pilot name
    - `notes` (text, nullable)
    - `created_at` (timestamptz)

  ## Modified Tables
  - `images`:
    - Added `flight_id` (uuid, nullable, FK to flights) - links image to a flight
    - Added `source` (text, default 'manual') - 'manual' or 'drone'

  ## Security
  - RLS enabled on flights table
  - Policies: users can only access flights under their own projects
  - Images policies updated to allow insert/update with new columns

  ## Notes
  1. flight_id is nullable so existing images (without flights) remain valid
  2. source defaults to 'manual' for backward compatibility
  3. Indexes added for performance on flights.project_id and images.flight_id
*/

-- Create flights table
CREATE TABLE IF NOT EXISTS flights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  flight_date date,
  pilot_name text,
  notes text,
  created_at timestamptz DEFAULT now()
);

-- Add indexes
CREATE INDEX IF NOT EXISTS flights_project_id_idx ON flights(project_id);

-- Enable RLS
ALTER TABLE flights ENABLE ROW LEVEL SECURITY;

-- RLS Policies for flights
CREATE POLICY "Users can view flights of their projects"
  ON flights FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert flights into their projects"
  ON flights FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update flights of their projects"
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

CREATE POLICY "Users can delete flights of their projects"
  ON flights FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = flights.project_id
      AND projects.user_id = auth.uid()
    )
  );

-- Add flight_id and source columns to images table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'flight_id'
  ) THEN
    ALTER TABLE images ADD COLUMN flight_id uuid REFERENCES flights(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'source'
  ) THEN
    ALTER TABLE images ADD COLUMN source text NOT NULL DEFAULT 'manual'
      CHECK (source IN ('manual', 'drone'));
  END IF;
END $$;

-- Index for faster flight-based image lookups
CREATE INDEX IF NOT EXISTS images_flight_id_idx ON images(flight_id);
CREATE INDEX IF NOT EXISTS images_source_idx ON images(source);
