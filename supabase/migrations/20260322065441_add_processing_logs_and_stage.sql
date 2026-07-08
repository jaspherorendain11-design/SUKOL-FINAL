/*
  # Add processing_logs and current_stage to processing_jobs

  ## Changes
  - Adds `current_stage` (text): tracks the active pipeline stage name
    e.g. "UPLOAD_RECV", "PREPROCESS", "ORTHO_GEN", "QC_CHECK", "COMPLETE"
  - Adds `processing_logs` (text[]): append-only array of timestamped log lines
    written by the backend at each significant step, visible in the UI

  ## Security
  - No new tables — existing RLS on processing_jobs applies
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'current_stage'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN current_stage text DEFAULT NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'processing_logs'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN processing_logs text[] DEFAULT ARRAY[]::text[];
  END IF;
END $$;
