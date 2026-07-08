/*
  # Create boundary helper function

  1. Purpose
    - Provides a database function to create boundaries with PostGIS polygon geometry
    - Handles proper conversion of coordinate arrays to POLYGON geometry

  2. Function
    - `create_boundary`: Creates a new boundary with geometry as PostGIS POLYGON

  3. Parameters
    - p_project_id: UUID of the project
    - p_name: Boundary name
    - p_coordinates: Array of coordinate objects with lng and lat properties

  4. Returns
    - void (boundary is inserted into database)

  5. Security
    - Function runs with caller's permissions
    - RLS policies still apply
*/

-- Create function to insert boundary with PostGIS geometry
CREATE OR REPLACE FUNCTION create_boundary(
  p_project_id uuid,
  p_name text,
  p_coordinates jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_wkt text;
  v_coord jsonb;
  v_coords text := '';
BEGIN
  -- Build WKT string from coordinates array
  FOR v_coord IN SELECT * FROM jsonb_array_elements(p_coordinates)
  LOOP
    IF v_coords != '' THEN
      v_coords := v_coords || ',';
    END IF;
    v_coords := v_coords || (v_coord->>'lng') || ' ' || (v_coord->>'lat');
  END LOOP;
  
  -- Close the polygon by adding first point at the end
  v_wkt := 'POLYGON((' || v_coords || ',' || 
           (p_coordinates->0->>'lng') || ' ' || 
           (p_coordinates->0->>'lat') || '))';
  
  -- Insert boundary with PostGIS geometry
  INSERT INTO boundaries (project_id, name, geometry)
  VALUES (
    p_project_id,
    p_name,
    ST_GeomFromText(v_wkt, 4326)
  );
END;
$$;
