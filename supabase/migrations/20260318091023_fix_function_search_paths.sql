/*
  # Fix Function Search Paths

  Sets an immutable search_path on all public functions to prevent
  search_path injection attacks. Replaces "public, pg_temp" with just "public".

  Functions fixed:
  - handle_new_user
  - get_boundaries_geojson (both overloads)
  - get_projects_with_locations
  - create_project
*/

-- handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, role)
  VALUES (new.id, COALESCE(new.raw_user_meta_data->>'name', 'User'), 'user');
  RETURN new;
END;
$$;

-- get_boundaries_geojson (single project, security definer variant)
CREATE OR REPLACE FUNCTION public.get_boundaries_geojson(p_project_id uuid)
RETURNS TABLE(
  id uuid,
  name text,
  area_sqm numeric,
  geojson text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.projects
    WHERE public.projects.id = p_project_id
    AND public.projects.user_id = auth.uid()
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.name,
    b.area_sqm,
    ST_AsGeoJSON(b.geometry)::text AS geojson
  FROM public.boundaries b
  WHERE b.project_id = p_project_id;
END;
$$;

-- get_boundaries_geojson (multiple projects variant)
CREATE OR REPLACE FUNCTION public.get_boundaries_geojson(p_project_ids uuid[])
RETURNS TABLE(
  id uuid,
  project_id uuid,
  name text,
  area_hectares numeric,
  geometry jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.id,
    b.project_id,
    b.name,
    b.area_hectares,
    ST_AsGeoJSON(b.geometry)::jsonb as geometry
  FROM public.boundaries b
  WHERE b.project_id = ANY(p_project_ids);
END;
$$;

-- get_projects_with_locations
CREATE OR REPLACE FUNCTION public.get_projects_with_locations(p_user_id uuid)
RETURNS TABLE(
  id uuid,
  name text,
  longitude double precision,
  latitude double precision
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.name,
    ST_X(p.location) as longitude,
    ST_Y(p.location) as latitude
  FROM public.projects p
  WHERE p.user_id = p_user_id
  AND p.location IS NOT NULL;
END;
$$;

-- create_project
CREATE OR REPLACE FUNCTION public.create_project(
  p_user_id uuid,
  p_name text,
  p_description text,
  p_longitude double precision,
  p_latitude double precision
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.projects (user_id, name, description, location)
  VALUES (
    p_user_id,
    p_name,
    p_description,
    ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)
  );
END;
$$;
