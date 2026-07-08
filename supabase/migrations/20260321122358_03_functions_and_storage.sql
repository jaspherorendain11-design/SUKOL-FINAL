-- create_project function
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

-- update_project_location function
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
    SET name = p_name, description = p_description,
        location = ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)
    WHERE id = p_id AND user_id = auth.uid();
  ELSE
    UPDATE projects SET name = p_name, description = p_description
    WHERE id = p_id AND user_id = auth.uid();
  END IF;
END;
$$;

-- get_projects_with_location function
CREATE OR REPLACE FUNCTION public.get_projects_with_location(p_user_id uuid)
RETURNS TABLE (id uuid, latitude double precision, longitude double precision)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, ST_Y(p.location::geometry) AS latitude, ST_X(p.location::geometry) AS longitude
  FROM projects p
  WHERE p.user_id = p_user_id;
$$;

-- create_boundary function
CREATE OR REPLACE FUNCTION public.create_boundary(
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
    IF v_coords != '' THEN v_coords := v_coords || ','; END IF;
    v_coords := v_coords || (v_coord->>'lng') || ' ' || (v_coord->>'lat');
  END LOOP;
  v_wkt := 'POLYGON((' || v_coords || ',' || (p_coordinates->0->>'lng') || ' ' || (p_coordinates->0->>'lat') || '))';
  INSERT INTO boundaries (project_id, name, geometry)
  VALUES (p_project_id, p_name, ST_GeomFromText(v_wkt, 4326))
  RETURNING id INTO v_new_id;
  RETURN v_new_id;
END;
$$;

-- Storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'orthomosaics', 'orthomosaics', true, 524288000,
  ARRAY['image/tiff', 'image/tif', 'image/geotiff', 'application/octet-stream', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 524288000;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('uav-images', 'uav-images', false, 104857600)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can upload orthomosaics"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'orthomosaics' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Anyone can view orthomosaics"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'orthomosaics');

CREATE POLICY "Users can delete their own orthomosaics"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'orthomosaics' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Authenticated users can upload UAV images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'uav-images');

CREATE POLICY "Authenticated users can update UAV images"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'uav-images') WITH CHECK (bucket_id = 'uav-images');

CREATE POLICY "Authenticated users can delete UAV images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'uav-images');
