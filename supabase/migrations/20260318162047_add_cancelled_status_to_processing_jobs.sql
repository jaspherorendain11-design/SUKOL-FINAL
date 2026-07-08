/*
  # Add 'cancelled' status to processing_jobs

  ## Summary
  Extends the processing_jobs status enum to include 'cancelled', allowing jobs
  to be cleanly stopped by the user without being marked as 'failed'.

  ## Changes
  - Alters the status column check constraint to accept 'cancelled' as a valid value
  - Existing data is unaffected
*/

ALTER TABLE processing_jobs
  DROP CONSTRAINT IF EXISTS processing_jobs_status_check;

ALTER TABLE processing_jobs
  ADD CONSTRAINT processing_jobs_status_check
  CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled'));
