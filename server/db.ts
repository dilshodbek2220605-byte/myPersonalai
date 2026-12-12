import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type WorkspaceId = 'ENG' | 'CODE' | 'BIZ' | 'RESEARCH';
export type ModelGroupId = 'POWER' | 'FAST';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'kyvra.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const PRIMARY_USER_ID = '00000000-0000-4000-8000-000000000001';

export function initDatabase(): void {
  db.exec(`
    -- 1. profiles
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'KYVRA Owner',
      avatar_url TEXT,
      default_workspace TEXT NOT NULL DEFAULT 'ENG' CHECK (default_workspace IN ('ENG', 'CODE', 'BIZ', 'RESEARCH')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. workspaces
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY CHECK (id IN ('ENG', 'CODE', 'BIZ', 'RESEARCH')),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      primary_color TEXT NOT NULL,
      secondary_color TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. access_credentials
    CREATE TABLE IF NOT EXISTS access_credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Master Access Key',
      key_hash TEXT NOT NULL,
      target_workspace TEXT CHECK (target_workspace IN ('ENG', 'CODE', 'BIZ', 'RESEARCH') OR target_workspace IS NULL),
      is_active INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. conversations
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      module_id TEXT NOT NULL DEFAULT 'chat',
      title TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      routing_mode TEXT NOT NULL DEFAULT 'auto' CHECK (routing_mode IN ('auto', 'fast', 'power')),
      context_window INTEGER NOT NULL DEFAULT 16,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. messages
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      model_used TEXT,
      provider_used TEXT,
      group_used TEXT CHECK (group_used IN ('FAST', 'POWER') OR group_used IS NULL),
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      attachments TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 6. projects
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planning', 'active', 'paused', 'completed')),
      due_date TEXT,
      ai_plan TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. tasks
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      parent_task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
      due_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. memories
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'preference' CHECK (category IN ('preference', 'project', 'instruction', 'vocabulary', 'research')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 9. providers
    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      adapter_type TEXT NOT NULL CHECK (adapter_type IN ('gemini', 'openai_compatible', 'cohere')),
      endpoint_url TEXT NOT NULL,
      secret_env_var TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 10,
      rpm_limit INTEGER NOT NULL DEFAULT 60,
      rpd_limit INTEGER NOT NULL DEFAULT 1500,
      tpm_limit INTEGER NOT NULL DEFAULT 100000,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. model_groups
    CREATE TABLE IF NOT EXISTS model_groups (
      id TEXT PRIMARY KEY CHECK (id IN ('POWER', 'FAST')),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      max_slots INTEGER NOT NULL DEFAULT 10,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 11. models
    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
      group_id TEXT NOT NULL REFERENCES model_groups(id) ON DELETE CASCADE,
      slot_number INTEGER NOT NULL CHECK (slot_number BETWEEN 1 AND 10),
      model_identifier TEXT NOT NULL,
      display_name TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 1,
      rpm_limit INTEGER NOT NULL DEFAULT 30,
      tpm_limit INTEGER NOT NULL DEFAULT 60000,
      input_cost_per_1m REAL NOT NULL DEFAULT 0,
      output_cost_per_1m REAL NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      supports_streaming INTEGER NOT NULL DEFAULT 1,
      supports_vision INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(group_id, slot_number)
    );

    -- 12. workspace_models
    CREATE TABLE IF NOT EXISTS workspace_models (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      preferred_power_model_id TEXT REFERENCES models(id) ON DELETE SET NULL,
      preferred_fast_model_id TEXT REFERENCES models(id) ON DELETE SET NULL,
      default_routing_mode TEXT NOT NULL DEFAULT 'auto' CHECK (default_routing_mode IN ('auto', 'fast', 'power')),
      system_prompt_override TEXT,
      context_window INTEGER NOT NULL DEFAULT 16,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, workspace_id)
    );

    -- 13. usage_logs
    CREATE TABLE IF NOT EXISTS usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL,
      group_id TEXT NOT NULL CHECK (group_id IN ('POWER', 'FAST')),
      task_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('success', 'error', 'fallback')),
      fallback_from_model TEXT,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 14. provider_health
    CREATE TABLE IF NOT EXISTS provider_health (
      provider_id TEXT PRIMARY KEY REFERENCES providers(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'awaiting_credentials' CHECK (status IN ('healthy', 'degraded', 'down', 'awaiting_credentials')),
      last_health_check TEXT,
      last_successful_request TEXT,
      last_error TEXT,
      avg_latency_ms INTEGER NOT NULL DEFAULT 0,
      error_rate REAL NOT NULL DEFAULT 0,
      quota_status TEXT NOT NULL DEFAULT 'Quota information unavailable.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 15. user_settings
    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      language TEXT NOT NULL DEFAULT 'en',
      memory_enabled INTEGER NOT NULL DEFAULT 1,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      daily_request_limit INTEGER NOT NULL DEFAULT 500,
      daily_token_limit INTEGER NOT NULL DEFAULT 1000000,
      monthly_budget_usd REAL NOT NULL DEFAULT 25.00,
      auto_fallback INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 16. files
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      extracted_text TEXT,
      summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 17. agent_runs
    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      agent_name TEXT NOT NULL,
      goal TEXT NOT NULL,
      steps TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'awaiting_confirmation', 'running', 'completed', 'failed')),
      result_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 18. automation_workflows
    CREATE TABLE IF NOT EXISTS automation_workflows (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      prompt_template TEXT NOT NULL,
      requires_confirmation INTEGER NOT NULL DEFAULT 1,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 19. saved_prompts
    CREATE TABLE IF NOT EXISTS saved_prompts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      module_id TEXT NOT NULL,
      title TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 20. analytics_daily
    CREATE TABLE IF NOT EXISTS analytics_daily (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
      requests_count INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      fallback_count INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      total_latency_ms INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      UNIQUE(user_id, day, workspace_id, provider_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('provider_down', 'provider_reconnected', 'pwa_update', 'task_completed', 'file_processed', 'agent_completed', 'usage_threshold')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_path TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vocabulary_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      word TEXT NOT NULL,
      translation TEXT NOT NULL,
      part_of_speech TEXT NOT NULL DEFAULT 'noun',
      ipa TEXT NOT NULL DEFAULT '',
      example_sentence TEXT NOT NULL DEFAULT '',
      mastery_level INTEGER NOT NULL DEFAULT 0 CHECK (mastery_level BETWEEN 0 AND 5),
      review_count INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS code_snippets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'typescript',
      code TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workspace_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      note_type TEXT NOT NULL DEFAULT 'note',
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS research_collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS research_sources (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      collection_id TEXT REFERENCES research_collections(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      credibility_note TEXT NOT NULL DEFAULT '',
      annotation TEXT NOT NULL DEFAULT '',
      citation_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      jti TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      target_workspace TEXT CHECK (target_workspace IN ('ENG', 'CODE', 'BIZ', 'RESEARCH') OR target_workspace IS NULL),
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_user_ws ON conversations(user_id, workspace_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_tasks_user_ws ON tasks(user_id, workspace_id, status);
    CREATE INDEX IF NOT EXISTS idx_memories_user_ws ON memories(user_id, workspace_id, is_enabled);
    CREATE INDEX IF NOT EXISTS idx_usage_logs_user_date ON usage_logs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_analytics_daily_user_day ON analytics_daily(user_id, day DESC);
    CREATE INDEX IF NOT EXISTS idx_files_user_ws ON files(user_id, workspace_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vocab_user_review ON vocabulary_items(user_id, next_review_at ASC);
    CREATE INDEX IF NOT EXISTS idx_snippets_user ON code_snippets(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ws_notes_user_ws ON workspace_notes(user_id, workspace_id, note_type);
    CREATE INDEX IF NOT EXISTS idx_research_sources_user ON research_sources(user_id, collection_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user_exp ON user_sessions(user_id, expires_at DESC);
  `);

  ensureColumn('conversations', 'folder_name', 'TEXT');
  ensureColumn('messages', 'feedback', "TEXT CHECK (feedback IN ('up', 'down') OR feedback IS NULL)");
  ensureColumn('saved_prompts', 'category', "TEXT NOT NULL DEFAULT 'Productivity'");
  ensureColumn('saved_prompts', 'is_favorite', 'INTEGER NOT NULL DEFAULT 0');

  seedInitialConfiguration();
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function seedInitialConfiguration(): void {
  const existingProfile = db.prepare('SELECT id FROM profiles WHERE id = ?').get(PRIMARY_USER_ID);
  if (!existingProfile) {
    db.prepare(
      `INSERT INTO profiles (id, email, display_name, avatar_url, default_workspace)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      PRIMARY_USER_ID,
      'owner@kyvra.local',
      'KYVRA Architect',
      '/src/assets/images/avatar_kyvra_user_1797075969490.jpg',
      'ENG',
    );
  }

  const existingSettings = db.prepare('SELECT user_id FROM user_settings WHERE user_id = ?').get(PRIMARY_USER_ID);
  if (!existingSettings) {
    db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`).run(PRIMARY_USER_ID);
  }

  const workspacesSeed = [
    {
      id: 'ENG',
      name: 'English Workspace',
      description: 'English learning, grammar mastery, speaking drills, and English-Uzbek translation.',
      system_prompt:
        'You are the KYVRA English Language Coach. Explain English grammar clearly with structured examples, translate accurately between English and Uzbek when asked, review writing constructively, generate practical speaking dialogues, and adapt difficulty to the learner level (A1-C2). Be encouraging, concise, and clear.',
      primary_color: '#EAFBFF',
      secondary_color: '#7138E8',
      accent_color: '#F000A8',
    },
    {
      id: 'CODE',
      name: 'Development Workspace',
      description: 'Full-stack architecture, TypeScript, debugging, SQL schemas, and API systems.',
      system_prompt:
        'You are the KYVRA Principal Software Architect. Provide production-grade TypeScript, React, SQL, and API implementations. Use clean fenced code blocks with language labels and file names, identify edge cases, explain architectural trade-offs concisely, and enforce secure-by-default patterns.',
      primary_color: '#123D9B',
      secondary_color: '#EAF2FF',
      accent_color: '#20E4C4',
    },
    {
      id: 'BIZ',
      name: 'Business Workspace',
      description: 'Startup ideation, unit economics, competitor intelligence, and go-to-market execution.',
      system_prompt:
        'You are the KYVRA Venture & Strategy Partner. Evaluate startup concepts rigorously, structure unit economics (CAC, LTV, payback, gross margin), map competitive positioning, identify risks and customer segments, and produce executive-ready business briefs.',
      primary_color: '#F1EEFF',
      secondary_color: '#853DEB',
      accent_color: '#16DDA5',
    },
    {
      id: 'RESEARCH',
      name: 'Research Workspace',
      description: 'Document synthesis, structured citations, literature review, and knowledge management.',
      system_prompt:
        'You are the KYVRA Principal Research Analyst. Analyze documents methodically, extract verifiable facts, distinguish verified evidence from hypotheses or assumptions, cite only provided sources or explicitly verified files, and never fabricate citations or claim web browsing unless a search tool actually ran.',
      primary_color: '#FFFFFF',
      secondary_color: '#5549D9',
      accent_color: '#F47AB9',
    },
  ];

  const insertWorkspace = db.prepare(
    `INSERT OR IGNORE INTO workspaces (id, name, description, system_prompt, primary_color, secondary_color, accent_color)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const w of workspacesSeed) {
    insertWorkspace.run(w.id, w.name, w.description, w.system_prompt, w.primary_color, w.secondary_color, w.accent_color);
  }

  const insertGroup = db.prepare(
    `INSERT OR IGNORE INTO model_groups (id, name, description, max_slots) VALUES (?, ?, ?, ?)`,
  );
  insertGroup.run('POWER', 'POWER AI', '10 configurable slots for deep reasoning, coding, architecture, business strategy, and long-document synthesis.', 10);
  insertGroup.run('FAST', 'FAST AI', '10 configurable slots for rapid Q&A, short translations, vocabulary lookups, and quick summaries.', 10);

  const providersSeed = [
    {
      id: 'google_gemini',
      name: 'Google Gemini',
      adapter_type: 'gemini',
      endpoint_url: 'https://generativelanguage.googleapis.com',
      secret_env_var: 'GEMINI_API_KEY',
      priority: 1,
      rpm_limit: 60,
      rpd_limit: 1500,
      tpm_limit: 1000000,
      is_enabled: 1,
    },
    {
      id: 'groq',
      name: 'Groq',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://api.groq.com/openai/v1/chat/completions',
      secret_env_var: 'GROQ_API_KEY',
      priority: 2,
      rpm_limit: 30,
      rpd_limit: 14400,
      tpm_limit: 60000,
      is_enabled: 1,
    },
    {
      id: 'openrouter',
      name: 'OpenRouter',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://openrouter.ai/api/v1/chat/completions',
      secret_env_var: 'OPENROUTER_API_KEY',
      priority: 3,
      rpm_limit: 20,
      rpd_limit: 1000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
    {
      id: 'sambanova',
      name: 'SambaNova',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://api.sambanova.ai/v1/chat/completions',
      secret_env_var: 'SAMBANOVA_API_KEY',
      priority: 4,
      rpm_limit: 30,
      rpd_limit: 1000,
      tpm_limit: 120000,
      is_enabled: 1,
    },
    {
      id: 'nvidia_nim',
      name: 'NVIDIA NIM',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      secret_env_var: 'NVIDIA_NIM_API_KEY',
      priority: 5,
      rpm_limit: 40,
      rpd_limit: 1000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
    {
      id: 'cloudflare',
      name: 'Cloudflare Workers AI',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1/chat/completions',
      secret_env_var: 'CLOUDFLARE_AI_TOKEN',
      priority: 6,
      rpm_limit: 60,
      rpd_limit: 10000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
    {
      id: 'cohere',
      name: 'Cohere',
      adapter_type: 'cohere',
      endpoint_url: 'https://api.cohere.com/v2/chat',
      secret_env_var: 'COHERE_API_KEY',
      priority: 7,
      rpm_limit: 20,
      rpd_limit: 1000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
    {
      id: 'hyperbolic',
      name: 'Hyperbolic',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://api.hyperbolic.xyz/v1/chat/completions',
      secret_env_var: 'HYPERBOLIC_API_KEY',
      priority: 8,
      rpm_limit: 30,
      rpd_limit: 1000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
    {
      id: 'zai',
      name: 'Z.AI',
      adapter_type: 'openai_compatible',
      endpoint_url: 'https://api.z.ai/api/paas/v4/chat/completions',
      secret_env_var: 'ZAI_API_KEY',
      priority: 9,
      rpm_limit: 30,
      rpd_limit: 1000,
      tpm_limit: 100000,
      is_enabled: 1,
    },
  ];

  const insertProvider = db.prepare(
    `INSERT OR IGNORE INTO providers (id, name, adapter_type, endpoint_url, secret_env_var, priority, rpm_limit, rpd_limit, tpm_limit, is_enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertHealth = db.prepare(
    `INSERT OR IGNORE INTO provider_health (provider_id, status, quota_status) VALUES (?, ?, ?)`,
  );

  for (const p of providersSeed) {
    insertProvider.run(p.id, p.name, p.adapter_type, p.endpoint_url, p.secret_env_var, p.priority, p.rpm_limit, p.rpd_limit, p.tpm_limit, p.is_enabled);
    const hasSecret = Boolean(process.env[p.secret_env_var]?.trim());
    insertHealth.run(
      p.id,
      hasSecret ? 'healthy' : 'awaiting_credentials',
      'Quota information unavailable.',
    );
  }

  // 20 configurable model slots (10 POWER, 10 FAST)
  const modelCount = (db.prepare('SELECT COUNT(*) as cnt FROM models').get() as { cnt: number }).cnt;
  if (modelCount === 0) {
    const modelsSeed = [
      // GROUP A: POWER (10 slots)
      { id: 'slot-power-1', provider_id: 'google_gemini', group_id: 'POWER', slot_number: 1, model_identifier: 'gemini-4-neon', display_name: 'Gemini 4 Neon', priority: 1, input_cost: 1.25, output_cost: 5.0, vision: 1 },
      { id: 'slot-power-2', provider_id: 'google_gemini', group_id: 'POWER', slot_number: 2, model_identifier: 'gemini-4-carbon', display_name: 'Gemini 4 Carbon', priority: 2, input_cost: 2.5, output_cost: 10.0, vision: 1 },
      { id: 'slot-power-3', provider_id: 'google_gemini', group_id: 'POWER', slot_number: 3, model_identifier: 'gemini-4-hydrogen', display_name: 'Gemini 4 Hydrogen (Deep)', priority: 3, input_cost: 0.15, output_cost: 0.6, vision: 1 },
      { id: 'slot-power-4', provider_id: 'groq', group_id: 'POWER', slot_number: 4, model_identifier: 'llama-3.3-70b-versatile', display_name: 'Groq Llama 3.3 70B', priority: 4, input_cost: 0.59, output_cost: 0.79, vision: 0 },
      { id: 'slot-power-5', provider_id: 'openrouter', group_id: 'POWER', slot_number: 5, model_identifier: 'anthropic/claude-sonnet-4', display_name: 'OpenRouter Claude Sonnet 4', priority: 5, input_cost: 3.0, output_cost: 15.0, vision: 1 },
      { id: 'slot-power-6', provider_id: 'sambanova', group_id: 'POWER', slot_number: 6, model_identifier: 'Meta-Llama-3.1-405B-Instruct', display_name: 'SambaNova Llama 3.1 405B', priority: 6, input_cost: 0.0, output_cost: 0.0, vision: 0 },
      { id: 'slot-power-7', provider_id: 'nvidia_nim', group_id: 'POWER', slot_number: 7, model_identifier: 'nvidia/llama-3.1-nemotron-70b-instruct', display_name: 'NVIDIA Nemotron 70B', priority: 7, input_cost: 0.0, output_cost: 0.0, vision: 0 },
      { id: 'slot-power-8', provider_id: 'cohere', group_id: 'POWER', slot_number: 8, model_identifier: 'command-a-03-2025', display_name: 'Cohere Command A', priority: 8, input_cost: 2.5, output_cost: 10.0, vision: 0 },
      { id: 'slot-power-9', provider_id: 'hyperbolic', group_id: 'POWER', slot_number: 9, model_identifier: 'Qwen/Qwen2.5-72B-Instruct', display_name: 'Hyperbolic Qwen 2.5 72B', priority: 9, input_cost: 0.4, output_cost: 0.4, vision: 0 },
      { id: 'slot-power-10', provider_id: 'zai', group_id: 'POWER', slot_number: 10, model_identifier: 'glm-4-plus', display_name: 'Z.AI GLM-4 Plus', priority: 10, input_cost: 0.5, output_cost: 0.5, vision: 0 },

      // GROUP B: FAST (10 slots)
      { id: 'slot-fast-1', provider_id: 'google_gemini', group_id: 'FAST', slot_number: 1, model_identifier: 'gemini-4-hydrogen', display_name: 'Gemini 4 Hydrogen', priority: 1, input_cost: 0.15, output_cost: 0.6, vision: 1 },
      { id: 'slot-fast-2', provider_id: 'google_gemini', group_id: 'FAST', slot_number: 2, model_identifier: 'gemini-3.5-flash-lite', display_name: 'Gemini 3.5 Flash Lite', priority: 2, input_cost: 0.075, output_cost: 0.3, vision: 1 },
      { id: 'slot-fast-3', provider_id: 'groq', group_id: 'FAST', slot_number: 3, model_identifier: 'llama-3.1-8b-instant', display_name: 'Groq Llama 3.1 8B Instant', priority: 3, input_cost: 0.05, output_cost: 0.08, vision: 0 },
      { id: 'slot-fast-4', provider_id: 'openrouter', group_id: 'FAST', slot_number: 4, model_identifier: 'google/gemini-2.5-flash-lite', display_name: 'OpenRouter Flash Lite', priority: 4, input_cost: 0.1, output_cost: 0.4, vision: 0 },
      { id: 'slot-fast-5', provider_id: 'sambanova', group_id: 'FAST', slot_number: 5, model_identifier: 'Meta-Llama-3.1-8B-Instruct', display_name: 'SambaNova Llama 3.1 8B', priority: 5, input_cost: 0.0, output_cost: 0.0, vision: 0 },
      { id: 'slot-fast-6', provider_id: 'cloudflare', group_id: 'FAST', slot_number: 6, model_identifier: '@cf/meta/llama-3.1-8b-instruct-fast', display_name: 'Cloudflare Llama 3.1 Fast', priority: 6, input_cost: 0.0, output_cost: 0.0, vision: 0 },
      { id: 'slot-fast-7', provider_id: 'nvidia_nim', group_id: 'FAST', slot_number: 7, model_identifier: 'meta/llama-3.1-8b-instruct', display_name: 'NVIDIA Llama 3.1 8B', priority: 7, input_cost: 0.0, output_cost: 0.0, vision: 0 },
      { id: 'slot-fast-8', provider_id: 'cohere', group_id: 'FAST', slot_number: 8, model_identifier: 'command-r7b-12-2024', display_name: 'Cohere Command R7B', priority: 8, input_cost: 0.0375, output_cost: 0.15, vision: 0 },
      { id: 'slot-fast-9', provider_id: 'hyperbolic', group_id: 'FAST', slot_number: 9, model_identifier: 'meta-llama/Llama-3.2-3B-Instruct', display_name: 'Hyperbolic Llama 3.2 3B', priority: 9, input_cost: 0.1, output_cost: 0.1, vision: 0 },
      { id: 'slot-fast-10', provider_id: 'zai', group_id: 'FAST', slot_number: 10, model_identifier: 'glm-4-flash', display_name: 'Z.AI GLM-4 Flash', priority: 10, input_cost: 0.0, output_cost: 0.0, vision: 0 },
    ];

    const insertModel = db.prepare(
      `INSERT INTO models (id, provider_id, group_id, slot_number, model_identifier, display_name, priority, input_cost_per_1m, output_cost_per_1m, supports_vision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const m of modelsSeed) {
      insertModel.run(m.id, m.provider_id, m.group_id, m.slot_number, m.model_identifier, m.display_name, m.priority, m.input_cost, m.output_cost, m.vision);
    }
  }

  // Seed default workspace_models mapping
  const insertWsModel = db.prepare(
    `INSERT OR IGNORE INTO workspace_models (id, user_id, workspace_id, preferred_power_model_id, preferred_fast_model_id, default_routing_mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const ws of ['ENG', 'CODE', 'BIZ', 'RESEARCH']) {
    insertWsModel.run(crypto.randomUUID(), PRIMARY_USER_ID, ws, 'slot-power-1', 'slot-fast-1', 'auto');
  }

  // Seed initial automation workflows (real templates that execute through AI Gateway when triggered)
  const wfCount = (db.prepare('SELECT COUNT(*) as cnt FROM automation_workflows').get() as { cnt: number }).cnt;
  if (wfCount === 0) {
    const insertWf = db.prepare(
      `INSERT INTO automation_workflows (id, user_id, workspace_id, title, description, prompt_template, requires_confirmation)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    insertWf.run(
      crypto.randomUUID(),
      PRIMARY_USER_ID,
      'ENG',
      'Weekly IELTS & Vocabulary Study Plan',
      'Generates a 7-day balanced study schedule across grammar, speaking, listening, and Uzbek-English translation drills.',
      'Create a structured 7-day English study plan tailored to my saved memories and current progress. Include daily 30-minute exercises for grammar, active vocabulary, speaking prompts, and short EN-UZ translation drills.',
      1,
    );
    insertWf.run(
      crypto.randomUUID(),
      PRIMARY_USER_ID,
      'CODE',
      'Full-Stack Architecture & Security Review',
      'Breaks down a project specification into database schema, API contracts, component hierarchy, and security checks.',
      'Analyze the current project requirements, design the normalized SQL schema, TypeScript API contract, and highlight potential edge cases and security safeguards.',
      1,
    );
    insertWf.run(
      crypto.randomUUID(),
      PRIMARY_USER_ID,
      'BIZ',
      'Startup Unit Economics & GTM Brief',
      'Evaluates a startup idea across problem validation, ICP, CAC/LTV model, pricing tiers, and 90-day launch plan.',
      'Prepare an executive startup brief covering target ICP, problem urgency, pricing architecture, unit economics assumptions (CAC, LTV, payback), and a 90-day go-to-market plan.',
      1,
    );
    insertWf.run(
      crypto.randomUUID(),
      PRIMARY_USER_ID,
      'RESEARCH',
      'Document Synthesis & Evidence Matrix',
      'Extracts key claims, methodology, limitations, and verifiable citations from uploaded workspace files.',
      'Synthesize the selected research materials into an executive summary, verified claims matrix, open questions, and explicitly separate verified facts from hypotheses.',
      1,
    );
  }
}

export function uid(): string {
  return crypto.randomUUID();
}
