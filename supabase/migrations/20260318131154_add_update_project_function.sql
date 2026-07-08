/*
  # Add update_project_location function

  1. New Function
    - `update_project_location(p_id, p_name, p_description, p_longitude, p_latitude)`
      - Updates an existing project's name, description, and geographic location
      - Uses ST_SetSRID + ST_MakePoint to store coordinates as PostGIS geometry
      - Security: SECURITY DEFINER with explicit search_path, checks ownership via RLS

  2. Notes
    - Called from EditProjectModal when user provides lat/lon
    - If no location provided, EditProjectModal falls back to direct update without this RPC
*/

CREATE OR REPLACE FUNCTION public.update_project_location(
  p_id uuid,
  p_name text,
  p_description text DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_latitude double precision DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_longitude IS NOT NULL AND p_latitude IS NOT NULL THEN
    UPDATE projects
    SET
      name = p_name,
      description = p_description,
      location = ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)
    WHERE id = p_id AND user_id = auth.uid();
  ELSE
    UPDATE projects
    SET
      name = p_name,
      description = p_description
    WHERE id = p_id AND user_id = auth.uid();
  END IF;
END;
$$;
