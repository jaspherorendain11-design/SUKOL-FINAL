CREATE TABLE IF NOT EXISTS public.gcp_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gcp_id uuid NOT NULL REFERENCES public.ground_control_points(id) ON DELETE CASCADE,
  image_id uuid NOT NULL REFERENCES public.images(id) ON DELETE CASCADE,
  pixel_x numeric NOT NULL,
  pixel_y numeric NOT NULL,
  image_width integer NOT NULL DEFAULT 0,
  image_height integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(gcp_id, image_id)
);

ALTER TABLE public.gcp_observations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own GCP observations"
  ON public.gcp_observations FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE INDEX idx_gcp_observations_project ON public.gcp_observations(project_id);
CREATE INDEX idx_gcp_observations_gcp ON public.gcp_observations(gcp_id);
CREATE INDEX idx_gcp_observations_image ON public.gcp_observations(image_id);
