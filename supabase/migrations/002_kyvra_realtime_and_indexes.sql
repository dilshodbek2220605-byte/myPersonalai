-- KYVRA Versioned Migration 002: Safe Realtime Publications & Favorite Indexes
-- Non-destructive migration preserving all existing tables and user data.

-- Index for fast workspace-scoped favorite message retrieval
CREATE INDEX IF NOT EXISTS idx_messages_user_ws_fav
  ON public.messages(user_id, workspace_id, is_favorite)
  WHERE is_favorite = TRUE;

-- Index for project-scoped task queries
CREATE INDEX IF NOT EXISTS idx_tasks_project_status
  ON public.tasks(project_id, status);

-- Enable Supabase Realtime on live collaborative/telemetry tables safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.provider_health;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.analytics_daily;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
