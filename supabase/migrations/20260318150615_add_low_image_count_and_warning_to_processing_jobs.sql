/*
  # Add low_image_count and warning_message to processing_jobs

  ## Summary
  Adds two new columns to the `processing_jobs` table to support graceful
  handling of small-dataset UAV image processing.

  ## New Columns

  ### processing_jobs
  - `low_image_count` (boolean, default false) — true when fewer than 10 images
    were submitted for processing. Used to show a quality warning in the UI.
  - `warning_message` (text, nullable) — human-readable warning set when the
    orthomosaic was produced successfully but with caveats (e.g. partial 3D
    failure, low image count, reduced quality).

  ## Notes
  - No existing data is modified.
  - Both columns are safe to add with IF NOT EXISTS guards.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'low_image_count'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN low_image_count boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'warning_message'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN warning_message text;
  END IF;
END $$;
