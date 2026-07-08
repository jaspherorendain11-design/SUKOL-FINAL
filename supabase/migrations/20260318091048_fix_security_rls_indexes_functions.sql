
/*
  # Fix Security Issues

  1. Add missing index on orthomosaics.processing_job_id (foreign key without covering index)
  2. Optimize RLS policies on all tables to use (select auth.uid()) instead of auth.uid()
     Affected tables: profiles, projects, orthomosaics, processing_jobs, boundaries, survey_results, images
  3. Fix function search_path to be immutable (set search_path = '')
     Affected functions: get_boundaries_geojson (both overloads), get_projects_with_locations,
     create_project, handle_new_user

  Security notes:
  - spatial_ref_sys is a PostGIS system table managed by the extension; RLS is not applicable
  - postgis extension in public schema is a Supabase platform default; cannot be relocated
  - Unused indexes are retained to avoid regressions if queried in future
*/

-- 1. Index for orthomosaics foreign key
CREATE INDEX IF NOT EXISTS idx_orthomosaics_processing_job_id
  ON public.orthomosaics (processing_job_id);

-- 2. Optimized RLS policies

-- profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

-- projects
DROP POLICY IF EXISTS "Users can view own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can create own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete own projects" ON public.projects;

CREATE POLICY "Users can view own projects"
  ON public.projects FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can create own projects"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can update own projects"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can delete own projects"
  ON public.projects FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- orthomosaics
DROP POLICY IF EXISTS "Users can view orthomosaics for own projects" ON public.orthomosaics;
DROP POLICY IF EXISTS "Users can create orthomosaics for own projects" ON public.orthomosaics;
DROP POLICY IF EXISTS "Users can delete orthomosaics for own projects" ON public.orthomosaics;

CREATE POLICY "Users can view orthomosaics for own projects"
  ON public.orthomosaics FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = orthomosaics.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can create orthomosaics for own projects"
  ON public.orthomosaics FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = orthomosaics.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete orthomosaics for own projects"
  ON public.orthomosaics FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = orthomosaics.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

-- processing_jobs
DROP POLICY IF EXISTS "Users can view processing jobs for own projects" ON public.processing_jobs;
DROP POLICY IF EXISTS "Users can create processing jobs for own projects" ON public.processing_jobs;
DROP POLICY IF EXISTS "Users can update processing jobs for own projects" ON public.processing_jobs;

CREATE POLICY "Users can view processing jobs for own projects"
  ON public.processing_jobs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = processing_jobs.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can create processing jobs for own projects"
  ON public.processing_jobs FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = processing_jobs.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can update processing jobs for own projects"
  ON public.processing_jobs FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = processing_jobs.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = processing_jobs.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

-- boundaries
DROP POLICY IF EXISTS "Users can view boundaries for own projects" ON public.boundaries;
DROP POLICY IF EXISTS "Users can create boundaries for own projects" ON public.boundaries;
DROP POLICY IF EXISTS "Users can update boundaries for own projects" ON public.boundaries;
DROP POLICY IF EXISTS "Users can delete boundaries for own projects" ON public.boundaries;

CREATE POLICY "Users can view boundaries for own projects"
  ON public.boundaries FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = boundaries.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can create boundaries for own projects"
  ON public.boundaries FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = boundaries.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can update boundaries for own projects"
  ON public.boundaries FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = boundaries.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = boundaries.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete boundaries for own projects"
  ON public.boundaries FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = boundaries.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

-- survey_results (linked via boundary_id -> boundaries -> project)
DROP POLICY IF EXISTS "Users can view survey results for own projects" ON public.survey_results;
DROP POLICY IF EXISTS "Users can create survey results for own projects" ON public.survey_results;
DROP POLICY IF EXISTS "Users can delete survey results for own projects" ON public.survey_results;

CREATE POLICY "Users can view survey results for own projects"
  ON public.survey_results FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.boundaries b
      JOIN public.projects p ON p.id = b.project_id
      WHERE b.id = survey_results.boundary_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can create survey results for own projects"
  ON public.survey_results FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.boundaries b
      JOIN public.projects p ON p.id = b.project_id
      WHERE b.id = survey_results.boundary_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete survey results for own projects"
  ON public.survey_results FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.boundaries b
      JOIN public.projects p ON p.id = b.project_id
      WHERE b.id = survey_results.boundary_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- images
DROP POLICY IF EXISTS "Users can view own images" ON public.images;
DROP POLICY IF EXISTS "Users can insert own images" ON public.images;
DROP POLICY IF EXISTS "Users can update own images" ON public.images;
DROP POLICY IF EXISTS "Users can delete own images" ON public.images;

CREATE POLICY "Users can view own images"
  ON public.images FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = images.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can insert own images"
  ON public.images FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = images.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can update own images"
  ON public.images FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = images.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = images.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete own images"
  ON public.images FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects
      WHERE projects.id = images.project_id
        AND projects.user_id = (SELECT auth.uid())
    )
  );

-- 3. Fix function search paths (must drop and recreate when return type signature differs)

DROP FUNCTION IF EXISTS public.get_boundaries_geojson(uuid);
CREATE FUNCTION public.get_boundaries_geojson(p_project_id uuid)
RETURNS TABLE(id uuid, name text, area_sqm numeric, geojson text)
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

DROP FUNCTION IF EXISTS public.get_boundaries_geojson(uuid[]);
CREATE FUNCTION public.get_boundaries_geojson(p_project_ids uuid[])
RETURNS TABLE(id uuid, project_id uuid, name text, area_hectares numeric, geometry jsonb)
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

CREATE OR REPLACE FUNCTION public.get_projects_with_locations(p_user_id uuid)
RETURNS TABLE(id uuid, name text, longitude double precision, latitude double precision)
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
