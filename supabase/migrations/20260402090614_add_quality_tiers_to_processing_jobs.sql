/*
  # Add Quality Tier Fields to Processing Jobs

  ## Summary
  Adds data quality tracking columns to the `processing_jobs` table to support
  graceful degradation based on image count. This enables the system to always
  produce survey outputs while clearly communicating accuracy limitations.

  ## Changes to processing_jobs Table
  - `quality_tier`: Classification (INSUFFICIENT/LOW/REDUCED/STANDARD/HIGH)
  - `accuracy_estimate`: Estimated horizontal accuracy in meters
  - `confidence_level`: Overall confidence (LOW/MEDIUM/HIGH)
  - `warning_flags`: Array of active warning codes
  - `suitable_for_legal`: Whether output is suitable for legal surveys

  ## Quality Tier Thresholds
  - INSUFFICIENT: < 3 images (cannot process)
  - LOW: 3–9 images (~3–5m accuracy)
  - REDUCED: 10–19 images (~1–2m accuracy)
  - STANDARD: 20–49 images (~0.3–1m accuracy)
  - HIGH: 50+ images (<0.3m accuracy)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'quality_tier'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN quality_tier text
      CHECK (quality_tier IN ('INSUFFICIENT', 'LOW', 'REDUCED', 'STANDARD', 'HIGH'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'accuracy_estimate'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN accuracy_estimate numeric;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'confidence_level'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN confidence_level text
      CHECK (confidence_level IN ('LOW', 'MEDIUM', 'HIGH'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'warning_flags'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN warning_flags text[] DEFAULT '{}';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'suitable_for_legal'
  ) THEN
    ALTER TABLE processing_jobs ADD COLUMN suitable_for_legal boolean DEFAULT false;
  END IF;
END $$;
