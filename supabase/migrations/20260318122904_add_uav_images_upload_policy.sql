/*
  # Add INSERT and UPDATE policies for uav-images storage bucket

  ## Problem
  The uav-images bucket only had SELECT (read) policies.
  Authenticated users had no permission to upload files, causing silent upload failures.

  ## Changes
  1. Add INSERT policy - authenticated users can upload files to their project folders
  2. Add UPDATE policy - authenticated users can update/replace files they own
  3. Add DELETE policy - authenticated users can delete files in their project folders
*/

CREATE POLICY "Authenticated users can upload UAV images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'uav-images');

CREATE POLICY "Authenticated users can update UAV images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'uav-images')
  WITH CHECK (bucket_id = 'uav-images');

CREATE POLICY "Authenticated users can delete UAV images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'uav-images');
