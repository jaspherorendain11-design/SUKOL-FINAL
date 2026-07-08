/*
  # Update create_boundary function to return boundary ID

  ## Summary
  Updates the `create_boundary` function to return the UUID of the newly created boundary.
  This enables the frontend to immediately create a survey_result record linked to the boundary.

  ## Changes
  - `create_boundary`: Return type changed from `void` to `uuid`
  - Returns the id of the inserted boundary row
*/

CREATE OR REPLACE FUNCTION create_boundary(
  p_project_id uuid,
  p_name text,
  p_coordinates jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_wkt text;
  v_coord jsonb;
  v_coords text := '';
  v_new_id uuid;
BEGIN
  FOR v_coord IN SELECT * FROM jsonb_array_elements(p_coordinates)
  LOOP
    IF v_coords != '' THEN
      v_coords := v_coords || ',';
    END IF;
    v_coords := v_coords || (v_coord->>'lng') || ' ' || (v_coord->>'lat');
  END LOOP;

  v_wkt := 'POLYGON((' || v_coords || ',' ||
           (p_coordinates->0->>'lng') || ' ' ||
           (p_coordinates->0->>'lat') || '))';

  INSERT INTO boundaries (project_id, name, geometry)
  VALUES (
    p_project_id,
    p_name,
    ST_GeomFromText(v_wkt, 4326)
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;
