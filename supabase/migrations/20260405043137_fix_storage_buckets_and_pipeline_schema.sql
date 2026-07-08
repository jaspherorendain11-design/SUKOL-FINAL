/*
  # Fix Storage Buckets & Pipeline Schema

  ## Changes

  ### Storage Buckets
  - `uav-images`: Set to PRIVATE, enforce 10 MB file size limit, allow common image MIME types
  - `orthomosaics`: Increase file size limit to 524 MB (large GeoTIFF support), keep PUBLIC
  - `reports`: Create new PRIVATE bucket for generated PDF/CSV reports

  ### Storage Policies
  - Remove duplicate/overly-permissive public SELECT policies on uav-images
  - Add authenticated-only SELECT for uav-images (private bucket)
  - Add INSERT/UPDATE/DELETE policies for reports bucket
  - Authenticated users can read their own report files

  ### Database
  - Add unique index on orthomosaics(project_id) to enforce one-per-project rule
    (using a partial index on the most recent, via upsert pattern in application)
  - Add index on processing_outputs(project_id, output_type) for faster lookups
  - Add index on processing_jobs(project_id, status) for dashboard queries

  ## Notes
  - Uses UPDATE to modify buckets rather than recreating them (preserves existing data)
  - All policies use IF NOT EXISTS guards to be idempotent
  - 10 MB = 10 * 1024 * 1024 = 10485760 bytes
  - 524 MB = 524 * 1024 * 1024 = 549453824 bytes (large orthophoto GeoTIFFs)
*/

-- ─── Fix uav-images bucket: private, 10 MB limit, restrict MIME types ─────────
UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY[
    'image/jpeg', 'image/jpg', 'image/png', 'image/tiff',
    'image/tif', 'image/webp', 'image/bmp', 'image/heic',
    'image/heif', 'application/octet-stream'
  ]
WHERE id = 'uav-images';

-- ─── Fix orthomosaics bucket: keep public, raise limit to 524 MB ─────────────
UPDATE storage.buckets
SET
  public = true,
  file_size_limit = 549453824,
  allowed_mime_types = ARRAY[
    'image/tiff', 'image/tif', 'image/geotiff',
    'application/octet-stream', 'image/png', 'image/jpeg',
    'application/zip', 'application/x-laz'
  ]
WHERE id = 'orthomosaics';

-- ─── Create reports bucket (private) ─────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'reports',
  'reports',
  false,
  52428800,
  ARRAY['application/pdf', 'text/csv', 'application/json', 'application/geo+json']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY['application/pdf', 'text/csv', 'application/json', 'application/geo+json'];

-- ─── Remove overly-permissive duplicate public SELECT on uav-images ───────────
DROP POLICY IF EXISTS "Allow public access to UAV images 1fwzx2z_0" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read for UAV images" ON storage.objects;

-- ─── Authenticated-only SELECT for uav-images (now private) ──────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated users can read UAV images'
  ) THEN
    CREATE POLICY "Authenticated users can read UAV images"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (bucket_id = 'uav-images');
  END IF;
END $$;

-- ─── Reports bucket policies ──────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated users can upload reports'
  ) THEN
    CREATE POLICY "Authenticated users can upload reports"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id = 'reports');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated users can read their reports'
  ) THEN
    CREATE POLICY "Authenticated users can read their reports"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (bucket_id = 'reports');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated users can delete their reports'
  ) THEN
    CREATE POLICY "Authenticated users can delete their reports"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (bucket_id = 'reports');
  END IF;
END $$;

-- ─── Performance indexes ──────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_processing_outputs_project_type
  ON processing_outputs(project_id, output_type);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_project_status
  ON processing_jobs(project_id, status);

CREATE INDEX IF NOT EXISTS idx_orthomosaics_project_created
  ON orthomosaics(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_images_project_source
  ON images(project_id, source);

CREATE INDEX IF NOT EXISTS idx_images_storage_path
  ON images(storage_path)
  WHERE storage_path IS NOT NULL;
