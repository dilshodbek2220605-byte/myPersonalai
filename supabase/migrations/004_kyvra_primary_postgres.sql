-- KYVRA Versioned Migration 004: Primary PostgreSQL Compatibility, Persistent Sessions, Atomic Analytics & Seed Data
-- Non-destructive & idempotent. Safe to run after 001, 002, and 003.

-- 1. Decouple profiles.id from auth.users so single-owner KYVRA access-key profiles work alongside Supabase Auth
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;

-- 2. Align models.id and workspace_models FK columns to TEXT for deterministic slot IDs ('slot-power-1'..'slot-fast-10')
DO $$
DECLARE
  models_id_type TEXT;
BEGIN
  SELECT data_type INTO models_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'models' AND column_name = 'id';

  IF models_id_type = 'uuid' THEN
    ALTER TABLE public.workspace_models DROP CONSTRAINT IF EXISTS workspace_models_preferred_power_model_id_fkey;
    ALTER TABLE public.workspace_models DROP CONSTRAINT IF EXISTS workspace_models_preferred_fast_model_id_fkey;

    ALTER TABLE public.models ALTER COLUMN id DROP DEFAULT;
    ALTER TABLE public.models ALTER COLUMN id TYPE TEXT USING id::text;

    ALTER TABLE public.workspace_models
      ALTER COLUMN preferred_power_model_id TYPE TEXT USING preferred_power_model_id::text,
      ALTER COLUMN preferred_fast_model_id TYPE TEXT USING preferred_fast_model_id::text;

    ALTER TABLE public.workspace_models
      ADD CONSTRAINT workspace_models_preferred_power_model_id_fkey
      FOREIGN KEY (preferred_power_model_id) REFERENCES public.models(id) ON DELETE SET NULL;

    ALTER TABLE public.workspace_models
      ADD CONSTRAINT workspace_models_preferred_fast_model_id_fkey
      FOREIGN KEY (preferred_fast_model_id) REFERENCES public.models(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Persistent user sessions table for durable logout revocation and restart-safe token verification
CREATE TABLE IF NOT EXISTS public.user_sessions (
  jti TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_workspace TEXT CHECK (target_workspace IN ('ENG', 'CODE', 'BIZ', 'RESEARCH') OR target_workspace IS NULL),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Additional production indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_exp ON public.user_sessions(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_creds_user_active ON public.access_credentials(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_projects_user_ws ON public.projects(user_id, workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_parent ON public.tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_saved_prompts_user_ws ON public.saved_prompts(user_id, workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_user_ws ON public.agent_runs(user_id, workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vocab_user_word ON public.vocabulary_items(user_id, word);
CREATE INDEX IF NOT EXISTS idx_research_collections_user ON public.research_collections(user_id, updated_at DESC);

-- 5. Enable RLS on catalog & session tables and attach least-privilege policies
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_health ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'workspaces' AND policyname = 'workspaces_authenticated_read') THEN
    CREATE POLICY "workspaces_authenticated_read" ON public.workspaces FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'providers' AND policyname = 'providers_authenticated_read') THEN
    CREATE POLICY "providers_authenticated_read" ON public.providers FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'model_groups' AND policyname = 'model_groups_authenticated_read') THEN
    CREATE POLICY "model_groups_authenticated_read" ON public.model_groups FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'models' AND policyname = 'models_authenticated_read') THEN
    CREATE POLICY "models_authenticated_read" ON public.models FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'provider_health' AND policyname = 'provider_health_authenticated_read') THEN
    CREATE POLICY "provider_health_authenticated_read" ON public.provider_health FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_sessions' AND policyname = 'user_sessions_owner') THEN
    CREATE POLICY "user_sessions_owner" ON public.user_sessions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- 6. Atomic daily analytics rollup RPC (race-free increments under concurrent requests)
CREATE OR REPLACE FUNCTION public.kyvra_record_daily_analytics(
  p_user_id UUID,
  p_day DATE,
  p_workspace_id TEXT,
  p_provider_id TEXT,
  p_error_inc INTEGER,
  p_fallback_inc INTEGER,
  p_input_tokens BIGINT,
  p_output_tokens BIGINT,
  p_latency_ms BIGINT,
  p_cost_usd NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.analytics_daily (
    user_id, day, workspace_id, provider_id,
    requests_count, error_count, fallback_count,
    input_tokens, output_tokens, total_latency_ms, estimated_cost_usd
  )
  VALUES (
    p_user_id, p_day, p_workspace_id, p_provider_id,
    1, p_error_inc, p_fallback_inc,
    p_input_tokens, p_output_tokens, p_latency_ms, p_cost_usd
  )
  ON CONFLICT (user_id, day, workspace_id, provider_id) DO UPDATE SET
    requests_count = public.analytics_daily.requests_count + 1,
    error_count = public.analytics_daily.error_count + EXCLUDED.error_count,
    fallback_count = public.analytics_daily.fallback_count + EXCLUDED.fallback_count,
    input_tokens = public.analytics_daily.input_tokens + EXCLUDED.input_tokens,
    output_tokens = public.analytics_daily.output_tokens + EXCLUDED.output_tokens,
    total_latency_ms = public.analytics_daily.total_latency_ms + EXCLUDED.total_latency_ms,
    estimated_cost_usd = public.analytics_daily.estimated_cost_usd + EXCLUDED.estimated_cost_usd;
END;
$$;

-- 7. Idempotent default seed data for fresh Supabase PostgreSQL instances
INSERT INTO public.profiles (id, email, display_name, avatar_url, default_workspace)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'owner@kyvra.local',
  'KYVRA Architect',
  NULL,
  'ENG'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_settings (user_id)
VALUES ('00000000-0000-4000-8000-000000000001')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.workspaces (id, name, description, system_prompt, primary_color, secondary_color, accent_color)
VALUES
  (
    'ENG',
    'English Workspace',
    'English learning, grammar mastery, speaking drills, and English-Uzbek translation.',
    'You are the KYVRA English Language Coach. Explain English grammar clearly with structured examples, translate accurately between English and Uzbek when asked, review writing constructively, generate practical speaking dialogues, and adapt difficulty to the learner level (A1-C2). Be encouraging, concise, and clear.',
    '#EAFBFF',
    '#7138E8',
    '#F000A8'
  ),
  (
    'CODE',
    'Development Workspace',
    'Full-stack architecture, TypeScript, debugging, SQL schemas, and API systems.',
    'You are the KYVRA Principal Software Architect. Provide production-grade TypeScript, React, SQL, and API implementations. Use clean fenced code blocks with language labels and file names, identify edge cases, explain architectural trade-offs concisely, and enforce secure-by-default patterns.',
    '#123D9B',
    '#EAF2FF',
    '#20E4C4'
  ),
  (
    'BIZ',
    'Business Workspace',
    'Startup ideation, unit economics, competitor intelligence, and go-to-market execution.',
    'You are the KYVRA Venture & Strategy Partner. Evaluate startup concepts rigorously, structure unit economics (CAC, LTV, payback, gross margin), map competitive positioning, identify risks and customer segments, and produce executive-ready business briefs.',
    '#F1EEFF',
    '#853DEB',
    '#16DDA5'
  ),
  (
    'RESEARCH',
    'Research Workspace',
    'Document synthesis, structured citations, literature review, and knowledge management.',
    'You are the KYVRA Principal Research Analyst. Analyze documents methodically, extract verifiable facts, distinguish verified evidence from hypotheses or assumptions, cite only provided sources or explicitly verified files, and never fabricate citations or claim web browsing unless a search tool actually ran.',
    '#FFFFFF',
    '#5549D9',
    '#F47AB9'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.model_groups (id, name, description, max_slots)
VALUES
  ('POWER', 'POWER AI', '10 configurable slots for deep reasoning, coding, architecture, business strategy, and long-document synthesis.', 10),
  ('FAST', 'FAST AI', '10 configurable slots for rapid Q&A, short translations, vocabulary lookups, and quick summaries.', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.providers (id, name, adapter_type, endpoint_url, secret_env_var, priority, rpm_limit, rpd_limit, tpm_limit, is_enabled)
VALUES
  ('google_gemini', 'Google Gemini', 'gemini', 'https://generativelanguage.googleapis.com', 'GEMINI_API_KEY', 1, 60, 1500, 1000000, TRUE),
  ('groq', 'Groq', 'openai_compatible', 'https://api.groq.com/openai/v1/chat/completions', 'GROQ_API_KEY', 2, 30, 14400, 60000, TRUE),
  ('openrouter', 'OpenRouter', 'openai_compatible', 'https://openrouter.ai/api/v1/chat/completions', 'OPENROUTER_API_KEY', 3, 20, 1000, 100000, TRUE),
  ('sambanova', 'SambaNova', 'openai_compatible', 'https://api.sambanova.ai/v1/chat/completions', 'SAMBANOVA_API_KEY', 4, 30, 1000, 120000, TRUE),
  ('nvidia_nim', 'NVIDIA NIM', 'openai_compatible', 'https://integrate.api.nvidia.com/v1/chat/completions', 'NVIDIA_NIM_API_KEY', 5, 40, 1000, 100000, TRUE),
  ('cloudflare', 'Cloudflare Workers AI', 'openai_compatible', 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1/chat/completions', 'CLOUDFLARE_AI_TOKEN', 6, 60, 10000, 100000, TRUE),
  ('cohere', 'Cohere', 'cohere', 'https://api.cohere.com/v2/chat', 'COHERE_API_KEY', 7, 20, 1000, 100000, TRUE),
  ('hyperbolic', 'Hyperbolic', 'openai_compatible', 'https://api.hyperbolic.xyz/v1/chat/completions', 'HYPERBOLIC_API_KEY', 8, 30, 1000, 100000, TRUE),
  ('zai', 'Z.AI', 'openai_compatible', 'https://api.z.ai/api/paas/v4/chat/completions', 'ZAI_API_KEY', 9, 30, 1000, 100000, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.provider_health (provider_id, status, quota_status)
VALUES
  ('google_gemini', 'awaiting_credentials', 'Quota information unavailable.'),
  ('groq', 'awaiting_credentials', 'Quota information unavailable.'),
  ('openrouter', 'awaiting_credentials', 'Quota information unavailable.'),
  ('sambanova', 'awaiting_credentials', 'Quota information unavailable.'),
  ('nvidia_nim', 'awaiting_credentials', 'Quota information unavailable.'),
  ('cloudflare', 'awaiting_credentials', 'Quota information unavailable.'),
  ('cohere', 'awaiting_credentials', 'Quota information unavailable.'),
  ('hyperbolic', 'awaiting_credentials', 'Quota information unavailable.'),
  ('zai', 'awaiting_credentials', 'Quota information unavailable.')
ON CONFLICT (provider_id) DO NOTHING;

INSERT INTO public.models (id, provider_id, group_id, slot_number, model_identifier, display_name, priority, input_cost_per_1m, output_cost_per_1m, supports_vision)
VALUES
  ('slot-power-1', 'google_gemini', 'POWER', 1, 'gemini-4-neon', 'Gemini 4 Neon', 1, 1.25, 5.0, TRUE),
  ('slot-power-2', 'google_gemini', 'POWER', 2, 'gemini-4-carbon', 'Gemini 4 Carbon', 2, 2.5, 10.0, TRUE),
  ('slot-power-3', 'google_gemini', 'POWER', 3, 'gemini-4-hydrogen', 'Gemini 4 Hydrogen (Deep)', 3, 0.15, 0.6, TRUE),
  ('slot-power-4', 'groq', 'POWER', 4, 'llama-3.3-70b-versatile', 'Groq Llama 3.3 70B', 4, 0.59, 0.79, FALSE),
  ('slot-power-5', 'openrouter', 'POWER', 5, 'anthropic/claude-sonnet-4', 'OpenRouter Claude Sonnet 4', 5, 3.0, 15.0, TRUE),
  ('slot-power-6', 'sambanova', 'POWER', 6, 'Meta-Llama-3.1-405B-Instruct', 'SambaNova Llama 3.1 405B', 6, 0.0, 0.0, FALSE),
  ('slot-power-7', 'nvidia_nim', 'POWER', 7, 'nvidia/llama-3.1-nemotron-70b-instruct', 'NVIDIA Nemotron 70B', 7, 0.0, 0.0, FALSE),
  ('slot-power-8', 'cohere', 'POWER', 8, 'command-a-03-2025', 'Cohere Command A', 8, 2.5, 10.0, FALSE),
  ('slot-power-9', 'hyperbolic', 'POWER', 9, 'Qwen/Qwen2.5-72B-Instruct', 'Hyperbolic Qwen 2.5 72B', 9, 0.4, 0.4, FALSE),
  ('slot-power-10', 'zai', 'POWER', 10, 'glm-4-plus', 'Z.AI GLM-4 Plus', 10, 0.5, 0.5, FALSE),
  ('slot-fast-1', 'google_gemini', 'FAST', 1, 'gemini-4-hydrogen', 'Gemini 4 Hydrogen', 1, 0.15, 0.6, TRUE),
  ('slot-fast-2', 'google_gemini', 'FAST', 2, 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', 2, 0.075, 0.3, TRUE),
  ('slot-fast-3', 'groq', 'FAST', 3, 'llama-3.1-8b-instant', 'Groq Llama 3.1 8B Instant', 3, 0.05, 0.08, FALSE),
  ('slot-fast-4', 'openrouter', 'FAST', 4, 'google/gemini-2.5-flash-lite', 'OpenRouter Flash Lite', 4, 0.1, 0.4, FALSE),
  ('slot-fast-5', 'sambanova', 'FAST', 5, 'Meta-Llama-3.1-8B-Instruct', 'SambaNova Llama 3.1 8B', 5, 0.0, 0.0, FALSE),
  ('slot-fast-6', 'cloudflare', 'FAST', 6, '@cf/meta/llama-3.1-8b-instruct-fast', 'Cloudflare Llama 3.1 Fast', 6, 0.0, 0.0, FALSE),
  ('slot-fast-7', 'nvidia_nim', 'FAST', 7, 'meta/llama-3.1-8b-instruct', 'NVIDIA Llama 3.1 8B', 7, 0.0, 0.0, FALSE),
  ('slot-fast-8', 'cohere', 'FAST', 8, 'command-r7b-12-2024', 'Cohere Command R7B', 8, 0.0375, 0.15, FALSE),
  ('slot-fast-9', 'hyperbolic', 'FAST', 9, 'meta-llama/Llama-3.2-3B-Instruct', 'Hyperbolic Llama 3.2 3B', 9, 0.1, 0.1, FALSE),
  ('slot-fast-10', 'zai', 'FAST', 10, 'glm-4-flash', 'Z.AI GLM-4 Flash', 10, 0.0, 0.0, FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.workspace_models (user_id, workspace_id, preferred_power_model_id, preferred_fast_model_id, default_routing_mode)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'ENG', 'slot-power-1', 'slot-fast-1', 'auto'),
  ('00000000-0000-4000-8000-000000000001', 'CODE', 'slot-power-1', 'slot-fast-1', 'auto'),
  ('00000000-0000-4000-8000-000000000001', 'BIZ', 'slot-power-1', 'slot-fast-1', 'auto'),
  ('00000000-0000-4000-8000-000000000001', 'RESEARCH', 'slot-power-1', 'slot-fast-1', 'auto')
ON CONFLICT (user_id, workspace_id) DO NOTHING;

INSERT INTO public.automation_workflows (user_id, workspace_id, title, description, prompt_template, requires_confirmation)
SELECT v.user_id, v.workspace_id, v.title, v.description, v.prompt_template, v.requires_confirmation
FROM (
  VALUES
    (
      '00000000-0000-4000-8000-000000000001'::uuid,
      'ENG',
      'Weekly IELTS & Vocabulary Study Plan',
      'Generates a 7-day balanced study schedule across grammar, speaking, listening, and Uzbek-English translation drills.',
      'Create a structured 7-day English study plan tailored to my saved memories and current progress. Include daily 30-minute exercises for grammar, active vocabulary, speaking prompts, and short EN-UZ translation drills.',
      TRUE
    ),
    (
      '00000000-0000-4000-8000-000000000001'::uuid,
      'CODE',
      'Full-Stack Architecture & Security Review',
      'Breaks down a project specification into database schema, API contracts, component hierarchy, and security checks.',
      'Analyze the current project requirements, design the normalized SQL schema, TypeScript API contract, and highlight potential edge cases and security safeguards.',
      TRUE
    ),
    (
      '00000000-0000-4000-8000-000000000001'::uuid,
      'BIZ',
      'Startup Unit Economics & GTM Brief',
      'Evaluates a startup idea across problem validation, ICP, CAC/LTV model, pricing tiers, and 90-day launch plan.',
      'Prepare an executive startup brief covering target ICP, problem urgency, pricing architecture, unit economics assumptions (CAC, LTV, payback), and a 90-day go-to-market plan.',
      TRUE
    ),
    (
      '00000000-0000-4000-8000-000000000001'::uuid,
      'RESEARCH',
      'Document Synthesis & Evidence Matrix',
      'Extracts key claims, methodology, limitations, and verifiable citations from uploaded workspace files.',
      'Synthesize the selected research materials into an executive summary, verified claims matrix, open questions, and explicitly separate verified facts from hypotheses.',
      TRUE
    )
) AS v(user_id, workspace_id, title, description, prompt_template, requires_confirmation)
WHERE NOT EXISTS (
  SELECT 1 FROM public.automation_workflows aw WHERE aw.user_id = v.user_id
);
