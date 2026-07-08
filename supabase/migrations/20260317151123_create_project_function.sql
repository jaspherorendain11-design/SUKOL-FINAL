/*
  # Create project helper function

  1. Purpose
    - Provides a database function to create projects with PostGIS geometry
    - Handles proper conversion of latitude/longitude to POINT geometry

  2. Function
    - `create_project`: Creates a new project with location as PostGIS POINT

  3. Parameters
    - p_user_id: UUID of the user creating the project
    - p_name: Project name
    - p_description: Project description (optional)
    - p_longitude: Longitude coordinate
    - p_latitude: Latitude coordinate

  4. Returns
    - void (project is inserted into database)

  5. Security
    - Function runs with caller's permissions
    - RLS policies still apply
*/

-- Create function to insert project with PostGIS geometry
CREATE OR REPLACE FUNCTION create_project(
  p_user_id uuid,
  p_name text,
  p_description text,
  p_longitude double precision,
  p_latitude double precision
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
  INSERT INTO projects (user_id, name, description, location)
  VALUES (
    p_user_id,
    p_name,
    p_description,
    ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)
  );
END;
$$;
