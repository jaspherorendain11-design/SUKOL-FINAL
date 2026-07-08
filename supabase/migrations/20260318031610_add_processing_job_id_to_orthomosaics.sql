/*
  # Add Processing Job Reference to Orthomosaics

  1. Changes
    - Add `processing_job_id` column to link orthomosaics to their processing jobs
  
  2. Notes
    - Allows tracking which processing job created each orthomosaic
    - Helpful for debugging and audit trails
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orthomosaics' AND column_name = 'processing_job_id'
  ) THEN
    ALTER TABLE orthomosaics ADD COLUMN processing_job_id uuid REFERENCES processing_jobs(id);
  END IF;
END $$;