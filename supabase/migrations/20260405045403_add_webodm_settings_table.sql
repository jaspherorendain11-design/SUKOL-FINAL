/*
  # Add webodm_settings table

  ## Purpose
  Persist WebODM server configuration per user so settings survive browser
  clears, device switches, and page refreshes.

  ## New Tables
  - `webodm_settings`
    - `id` (uuid, primary key)
    - `user_id` (uuid, FK to auth.users, unique — one row per user)
    - `server_url` (text) — base URL of the WebODM instance
    - `auth_method` (text) — 'jwt' | 'api_token' | 'none'
    - `username` (text) — used for JWT auth
    - `password` (text) — used for JWT auth (stored server-side only)
    - `api_token` (text) — used for API token auth
    - `updated_at` (timestamptz)

  ## Security
  - RLS enabled
  - Users can only read/write their own row
*/

CREATE TABLE IF NOT EXISTS webodm_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  server_url text NOT NULL DEFAULT '',
  auth_method text NOT NULL DEFAULT 'jwt',
  username text NOT NULL DEFAULT '',
  password text NOT NULL DEFAULT '',
  api_token text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT webodm_settings_user_id_key UNIQUE (user_id)
);

ALTER TABLE webodm_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own webodm settings"
  ON webodm_settings FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own webodm settings"
  ON webodm_settings FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own webodm settings"
  ON webodm_settings FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own webodm settings"
  ON webodm_settings FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
