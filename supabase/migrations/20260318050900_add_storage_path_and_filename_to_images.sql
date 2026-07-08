/*
  # Add storage_path and filename columns to images table

  1. Changes
    - `images` table:
      - Add `storage_path` (text) - the raw Supabase storage path (bucket/key) used by edge functions to download image bytes
      - Add `filename` (text) - original filename for display and WebODM task naming

  2. Notes
    - Both columns are nullable to maintain backwards compatibility with existing rows
    - storage_path is critical for the WebODM edge function to fetch image bytes via the service role
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'storage_path'
  ) THEN
    ALTER TABLE images ADD COLUMN storage_path text;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'images' AND column_name = 'filename'
  ) THEN
    ALTER TABLE images ADD COLUMN filename text;
  END IF;
END $$;
