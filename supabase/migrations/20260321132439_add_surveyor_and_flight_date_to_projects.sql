/*
  # Add surveyor_name and flight_date to projects table

  1. Changes
    - `projects` table: add `surveyor_name` (text, nullable) for project surveyor
    - `projects` table: add `flight_date` (date, nullable) for primary flight date
    - `projects` table: add `gcp_file_path` (text, nullable) for GCP file storage path

  2. Notes
    - All columns are nullable to maintain backward compatibility
    - No RLS changes needed (existing policies cover these columns)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'projects' AND column_name = 'surveyor_name'
  ) THEN
    ALTER TABLE projects ADD COLUMN surveyor_name text;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'projects' AND column_name = 'flight_date'
  ) THEN
    ALTER TABLE projects ADD COLUMN flight_date date;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'projects' AND column_name = 'gcp_file_path'
  ) THEN
    ALTER TABLE projects ADD COLUMN gcp_file_path text;
  END IF;
END $$;
