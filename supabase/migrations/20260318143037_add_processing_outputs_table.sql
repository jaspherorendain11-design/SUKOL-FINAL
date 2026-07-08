/*
  # Add Processing Outputs Table

  ## Summary
  Adds a `processing_outputs` table to store individual outputs from photogrammetry
  processing jobs (DSM, DTM, Point Cloud, NDVI, Contours, Orthomosaic).
  Also adds `dsm_path`, `dtm_path`, `pointcloud_path`, `ndvi_path` columns to
  `processing_jobs` for quick access to the most important output paths.

  ## New Tables
  - `processing_outputs`
    - `id` (uuid, primary key)
    - `processing_job_id` (uuid, FK to processing_jobs)
    - `project_id` (uuid, FK to projects)
    - `output_type` - one of: orthomosaic, dsm, dtm, pointcloud, ndvi, contours
    - `file_path` (text) - public URL in Supabase storage
    - `storage_path` (text) - internal storage path
    - `file_size_bytes` (bigint, nullable)
    - `mime_type` (text, nullable)
    - `created_at` (timestamptz)

  ## Modified Tables
  - `processing_jobs`: add `dsm_path`, `dtm_path`, `pointcloud_path`, `ndvi_path` columns

  ## Security
  - RLS enabled on `processing_outputs`
  - Authenticated users can only see outputs for their own projects
*/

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

CREATE POLICY "Users can view outputs for their projects"
  ON processing_outputs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_outputs.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert outputs for their projects"
  ON processing_outputs FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_outputs.project_id
        AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete outputs for their projects"
  ON processing_outputs FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = processing_outputs.project_id
        AND projects.user_id = auth.uid()
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'dsm_path'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN dsm_path text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'dtm_path'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN dtm_path text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'pointcloud_path'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN pointcloud_path text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'ndvi_path'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN ndvi_path text;
  END IF;
END $$;
