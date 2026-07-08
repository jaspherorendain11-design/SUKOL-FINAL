/*
  # Add get_projects_with_location function

  Creates a helper function that returns projects with their location
  coordinates extracted from the PostGIS geometry column as plain
  latitude/longitude floats, avoiding WKB binary format issues in the client.

  1. New Functions
    - `get_projects_with_location(p_user_id uuid)` - returns project id, latitude, longitude
  2. Security
    - Function runs with SECURITY DEFINER but checks user_id ownership
*/

CREATE OR REPLACE FUNCTION public.get_projects_with_location(p_user_id uuid)
RETURNS TABLE (
  id uuid,
  latitude double precision,
  longitude double precision
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    ST_Y(p.location::geometry) AS latitude,
    ST_X(p.location::geometry) AS longitude
  FROM projects p
  WHERE p.user_id = p_user_id;
$$;
