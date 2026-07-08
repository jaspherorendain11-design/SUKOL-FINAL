/*
  # Add Progress Tracking Fields to Processing Jobs

  1. Changes
    - Add `progress` column (integer) to track job completion percentage (0-100)
    - Add `started_at` column (timestamp) to track when processing actually started
  
  2. Notes
    - `progress` helps display real-time processing status to users
    - `started_at` is different from `created_at` - job can be queued before processing starts
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'progress'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN progress integer DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'started_at'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN started_at timestamptz;
  END IF;
END $$;