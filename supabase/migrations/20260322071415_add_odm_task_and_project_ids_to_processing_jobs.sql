/*
  # Add WebODM task tracking columns to processing_jobs

  ## Summary
  Adds two new columns to the `processing_jobs` table to store the WebODM
  task ID and project ID after the task is created. This allows the frontend
  to resume polling for job status even if the edge function is killed
  mid-execution (e.g., due to execution time limits).

  ## Changes
  - `odm_project_id` (integer, nullable): The WebODM project ID created for this job
  - `odm_task_id` (text, nullable): The WebODM task UUID for this job

  ## Why
  Previously, the edge function polled WebODM in a long-running background task
  that was killed after ~150 seconds, leaving jobs frozen at partial progress.
  With these columns, the frontend can take over polling after the edge function
  returns the task reference.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'odm_project_id'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN odm_project_id integer;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'odm_task_id'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN odm_task_id text;
  END IF;
END $$;
