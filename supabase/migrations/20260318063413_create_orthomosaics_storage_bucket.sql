/*
  # Create orthomosaics storage bucket

  1. Creates the "orthomosaics" storage bucket if it doesn't exist
  2. Enables public access for downloading orthomosaics
  3. Adds RLS policies for authenticated users to upload and manage their own files
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'orthomosaics',
  'orthomosaics',
  true,
  524288000,
  ARRAY['image/tiff', 'image/tif', 'image/geotiff', 'application/octet-stream', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 524288000;

CREATE POLICY "Authenticated users can upload orthomosaics"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'orthomosaics' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Anyone can view orthomosaics"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'orthomosaics');

CREATE POLICY "Users can delete their own orthomosaics"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'orthomosaics' AND auth.uid()::text = (storage.foldername(name))[1]);
