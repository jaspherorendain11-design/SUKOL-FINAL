/*
  # Create projects location view and seed data

  1. New View
    - `projects_view` - exposes projects with location as WKT text using ST_AsText()
      so the frontend never touches raw WKB binary data.
      Returns: id, user_id, name, description, created_at, updated_at,
               location_wkt (text like "POINT(lon lat)")

  2. Seed Data
    - Inserts 2 sample projects with valid POINT coordinates for Philippines
      (only if they don't already exist to avoid duplicates)

  3. Notes
    - Parse location_wkt with regex: /POINT\(([^ ]+) ([^ ]+)\)/
    - First capture group = longitude, second = latitude
*/

CREATE OR REPLACE VIEW public.projects_view AS
SELECT
  id,
  user_id,
  name,
  description,
  created_at,
  updated_at,
  ST_AsText(location) AS location_wkt
FROM public.projects;

DO $$
DECLARE
  sample_user_id uuid;
BEGIN
  SELECT id INTO sample_user_id FROM auth.users LIMIT 1;

  IF sample_user_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.projects WHERE name = 'Laguna Rice Fields Survey' AND user_id = sample_user_id
    ) THEN
      INSERT INTO public.projects (user_id, name, description, location)
      VALUES (
        sample_user_id,
        'Laguna Rice Fields Survey',
        'UAV survey of rice paddies in Santa Rosa, Laguna for crop health analysis.',
        ST_SetSRID(ST_MakePoint(121.0244, 14.2867), 4326)
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.projects WHERE name = 'Batangas Coastal Mapping' AND user_id = sample_user_id
    ) THEN
      INSERT INTO public.projects (user_id, name, description, location)
      VALUES (
        sample_user_id,
        'Batangas Coastal Mapping',
        'Aerial mapping of the coastline near Nasugbu, Batangas for erosion monitoring.',
        ST_SetSRID(ST_MakePoint(120.6372, 14.0677), 4326)
      );
    END IF;
  END IF;
END $$;
