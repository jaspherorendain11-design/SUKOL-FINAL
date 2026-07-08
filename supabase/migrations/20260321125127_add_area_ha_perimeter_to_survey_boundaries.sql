/*
  # Add area_ha and perimeter_m to survey_boundaries

  ## Summary
  Adds two missing measurement columns to the survey_boundaries table that the
  frontend requires for displaying ha-based area and perimeter values.

  ## Changes
  - `survey_boundaries`: add `area_ha` (numeric, derived from area_sqm/10000)
  - `survey_boundaries`: add `perimeter_m` (numeric, total perimeter in metres)

  ## Notes
  1. Both columns default to 0 for safety
  2. Existing rows will have 0 in these columns until recalculated by the client
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'survey_boundaries' AND column_name = 'area_ha'
  ) THEN
    ALTER TABLE survey_boundaries ADD COLUMN area_ha numeric NOT NULL DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'survey_boundaries' AND column_name = 'perimeter_m'
  ) THEN
    ALTER TABLE survey_boundaries ADD COLUMN perimeter_m numeric NOT NULL DEFAULT 0;
  END IF;
END $$;

UPDATE survey_boundaries
SET area_ha = area_sqm / 10000
WHERE area_ha = 0 AND area_sqm > 0;
