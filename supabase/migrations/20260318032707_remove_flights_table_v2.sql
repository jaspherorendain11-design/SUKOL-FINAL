/*
  # Remove Flights Table and Restructure for Direct Project-Image Relationship

  1. Changes
    - Remove flight_id foreign key from images table
    - Add project_id foreign key to images table
    - Remove flight_id from processing_jobs table
    - Drop flights table completely
    - Add notes field to images table for additional metadata

  2. Migration Strategy
    - Drop dependent policies first
    - Safe migration with IF EXISTS checks
    - Preserves existing data where possible
    - Updates all foreign key relationships
*/

-- Step 1: Drop existing RLS policies on images that depend on flight_id
DROP POLICY IF EXISTS "Users can view images for own projects" ON images;
DROP POLICY IF EXISTS "Users can create images for own projects" ON images;
DROP POLICY IF EXISTS "Users can delete images for own projects" ON images;
DROP POLICY IF EXISTS "Users can view own images" ON images;
DROP POLICY IF EXISTS "Users can insert own images" ON images;
DROP POLICY IF EXISTS "Users can update own images" ON images;
DROP POLICY IF EXISTS "Users can delete own images" ON images;

-- Step 2: Drop foreign key constraints that reference flights
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'images_flight_id_fkey'
  ) THEN
    ALTER TABLE images DROP CONSTRAINT images_flight_id_fkey;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'processing_jobs_flight_id_fkey'
  ) THEN
    ALTER TABLE processing_jobs DROP CONSTRAINT processing_jobs_flight_id_fkey;
  END IF;
END $$;

-- Step 3: Add project_id to images table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'project_id'
  ) THEN
    ALTER TABLE images ADD COLUMN project_id uuid;
  END IF;
END $$;

-- Step 4: Migrate existing data - link images to projects through flights
UPDATE images
SET project_id = (
  SELECT project_id FROM flights WHERE flights.id = images.flight_id
)
WHERE flight_id IS NOT NULL AND project_id IS NULL;

-- Step 5: Make project_id NOT NULL and add foreign key
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'project_id'
  ) THEN
    -- Delete any orphaned images without projects
    DELETE FROM images WHERE project_id IS NULL;
    
    -- Make project_id NOT NULL
    ALTER TABLE images ALTER COLUMN project_id SET NOT NULL;
    
    -- Add foreign key constraint
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'images_project_id_fkey'
    ) THEN
      ALTER TABLE images ADD CONSTRAINT images_project_id_fkey
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- Step 6: Add notes column to images table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'notes'
  ) THEN
    ALTER TABLE images ADD COLUMN notes text DEFAULT '';
  END IF;
END $$;

-- Step 7: Drop flight_id column from images
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'flight_id'
  ) THEN
    ALTER TABLE images DROP COLUMN flight_id CASCADE;
  END IF;
END $$;

-- Step 8: Drop flight_id column from processing_jobs
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'processing_jobs' AND column_name = 'flight_id'
  ) THEN
    ALTER TABLE processing_jobs DROP COLUMN flight_id;
  END IF;
END $$;

-- Step 9: Drop the flights table
DROP TABLE IF EXISTS flights CASCADE;

-- Step 10: Add index on images.project_id for performance
CREATE INDEX IF NOT EXISTS idx_images_project_id ON images(project_id);

-- Step 11: Create new RLS policies for images table
CREATE POLICY "Users can view own images"
  ON images FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = images.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own images"
  ON images FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = images.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update own images"
  ON images FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = images.project_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = images.project_id
      AND projects.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete own images"
  ON images FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = images.project_id
      AND projects.user_id = auth.uid()
    )
  );
