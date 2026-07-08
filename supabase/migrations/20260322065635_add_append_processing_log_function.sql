/*
  # Add append_processing_log RPC function

  ## Changes
  - Creates a `append_processing_log(job_id uuid, log_line text)` function
    that atomically appends a single log line to processing_jobs.processing_logs
  - Uses array concatenation to avoid race conditions
  - Callable via supabase.rpc() from edge functions

  ## Security
  - SECURITY DEFINER so the edge function (service role) can call it
  - Search path fixed to prevent injection
*/

CREATE OR REPLACE FUNCTION append_processing_log(job_id uuid, log_line text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE processing_jobs
  SET processing_logs = array_append(COALESCE(processing_logs, ARRAY[]::text[]), log_line)
  WHERE id = job_id;
$$;
