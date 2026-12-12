import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { checkSupabaseConnection, getSupabaseServerClient } from '../server/supabase.js';

const SQLITE_PATH = path.resolve(process.cwd(), 'data', 'kyvra.db');

function toBool(v: unknown, fallback = true): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return fallback;
}

function toJson(v: unknown, fallback: unknown): unknown {
  if (typeof v !== 'string') return v ?? fallback;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}

function toIsoOrNull(v: unknown): string | null {
  if (!v || typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T') + 'Z');
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toDateOrNull(v: unknown): string | null {
  if (!v || typeof v !== 'string') return null;
  const trimmed = v.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

async function runMigration(): Promise<void> {
  if (!fs.existsSync(SQLITE_PATH)) {
    console.error(`Local SQLite file not found at ${SQLITE_PATH}. Nothing to migrate.`);
    process.exit(1);
  }

  const status = await checkSupabaseConnection();
  if (status.status !== 'connected') {
    console.error(`Cannot migrate: ${status.message}`);
    console.error(
      'Ensure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set and migrations 001 through 004 have been applied.',
    );
    process.exit(1);
  }

  const sb = getSupabaseServerClient();
  if (!sb) {
    console.error('Supabase server client could not be initialized.');
    process.exit(1);
  }

  const sqlite = new Database(SQLITE_PATH, { readonly: true });

  const tableExists = (table: string): boolean => {
    const row = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(table) as { name: string } | undefined;
    return Boolean(row);
  };

  async function upsertTable(
    table: string,
    rows: Record<string, unknown>[],
    onConflict: string,
    transform: (row: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void> {
    if (rows.length === 0) {
      console.log(`  - ${table}: 0 rows (skipped)`);
      return;
    }
    const payload = rows.map(transform);
    const chunkSize = 200;
    for (let i = 0; i < payload.length; i += chunkSize) {
      const slice = payload.slice(i, i + chunkSize);
      const { error } = await sb!.from(table).upsert(slice, { onConflict });
      if (error) {
        throw new Error(`Failed migrating "${table}" (batch ${i}): ${error.message}`);
      }
    }
    const { count, error: countErr } = await sb!.from(table).select('*', { count: 'exact', head: true });
    if (countErr) {
      console.log(`  - ${table}: migrated ${rows.length} rows (count verification unavailable: ${countErr.message})`);
    } else {
      console.log(`  - ${table}: migrated ${rows.length} SQLite rows -> ${count} total in Supabase`);
    }
  }

  const readAll = (table: string, orderBy?: string): Record<string, unknown>[] => {
    if (!tableExists(table)) return [];
    const sql = orderBy ? `SELECT * FROM ${table} ORDER BY ${orderBy}` : `SELECT * FROM ${table}`;
    return sqlite.prepare(sql).all() as Record<string, unknown>[];
  };

  console.log('Starting non-destructive SQLite -> Supabase PostgreSQL migration...');

  await upsertTable('profiles', readAll('profiles'), 'id', (r) => ({
    id: r.id,
    email: r.email,
    display_name: r.display_name,
    avatar_url: r.avatar_url || null,
    default_workspace: r.default_workspace,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('workspaces', readAll('workspaces'), 'id', (r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    system_prompt: r.system_prompt,
    primary_color: r.primary_color,
    secondary_color: r.secondary_color,
    accent_color: r.accent_color,
    is_active: toBool(r.is_active, true),
  }));

  await upsertTable('user_settings', readAll('user_settings'), 'user_id', (r) => ({
    user_id: r.user_id,
    theme: r.theme,
    language: r.language,
    memory_enabled: toBool(r.memory_enabled, true),
    notifications_enabled: toBool(r.notifications_enabled, true),
    daily_request_limit: Number(r.daily_request_limit) || 500,
    daily_token_limit: Number(r.daily_token_limit) || 1000000,
    monthly_budget_usd: Number(r.monthly_budget_usd) || 25,
    auto_fallback: toBool(r.auto_fallback, true),
  }));

  await upsertTable('access_credentials', readAll('access_credentials'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    label: r.label,
    key_hash: r.key_hash,
    target_workspace: r.target_workspace || null,
    is_active: toBool(r.is_active, true),
    last_used_at: toIsoOrNull(r.last_used_at),
    expires_at: toIsoOrNull(r.expires_at),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  await upsertTable('user_sessions', readAll('user_sessions'), 'jti', (r) => ({
    jti: r.jti,
    user_id: r.user_id,
    target_workspace: r.target_workspace || null,
    expires_at: toIsoOrNull(r.expires_at) ?? new Date().toISOString(),
    revoked_at: toIsoOrNull(r.revoked_at),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  await upsertTable('providers', readAll('providers'), 'id', (r) => ({
    id: r.id,
    name: r.name,
    adapter_type: r.adapter_type,
    endpoint_url: r.endpoint_url,
    secret_env_var: r.secret_env_var,
    priority: Number(r.priority) || 10,
    rpm_limit: Number(r.rpm_limit) || 60,
    rpd_limit: Number(r.rpd_limit) || 1500,
    tpm_limit: Number(r.tpm_limit) || 100000,
    is_enabled: toBool(r.is_enabled, true),
  }));

  await upsertTable('model_groups', readAll('model_groups'), 'id', (r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    max_slots: Number(r.max_slots) || 10,
  }));

  await upsertTable('models', readAll('models'), 'id', (r) => ({
    id: r.id,
    provider_id: r.provider_id,
    group_id: r.group_id,
    slot_number: Number(r.slot_number),
    model_identifier: r.model_identifier,
    display_name: r.display_name,
    priority: Number(r.priority) || 1,
    rpm_limit: Number(r.rpm_limit) || 30,
    tpm_limit: Number(r.tpm_limit) || 60000,
    input_cost_per_1m: Number(r.input_cost_per_1m) || 0,
    output_cost_per_1m: Number(r.output_cost_per_1m) || 0,
    is_enabled: toBool(r.is_enabled, true),
    supports_streaming: toBool(r.supports_streaming, true),
    supports_vision: toBool(r.supports_vision, false),
  }));

  await upsertTable('workspace_models', readAll('workspace_models'), 'user_id,workspace_id', (r) => ({
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    preferred_power_model_id: r.preferred_power_model_id || null,
    preferred_fast_model_id: r.preferred_fast_model_id || null,
    default_routing_mode: r.default_routing_mode || 'auto',
    system_prompt_override: r.system_prompt_override || null,
    context_window: Number(r.context_window) || 16,
  }));

  await upsertTable('provider_health', readAll('provider_health'), 'provider_id', (r) => ({
    provider_id: r.provider_id,
    status: r.status || 'awaiting_credentials',
    last_health_check: toIsoOrNull(r.last_health_check),
    last_successful_request: toIsoOrNull(r.last_successful_request),
    last_error: r.last_error || null,
    avg_latency_ms: Number(r.avg_latency_ms) || 0,
    error_rate: Number(r.error_rate) || 0,
    quota_status: r.quota_status || 'Quota information unavailable.',
  }));

  await upsertTable('conversations', readAll('conversations'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    module_id: r.module_id,
    title: r.title,
    folder_name: r.folder_name || null,
    is_pinned: toBool(r.is_pinned, false),
    routing_mode: r.routing_mode || 'auto',
    context_window: Number(r.context_window) || 16,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('messages', readAll('messages'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    conversation_id: r.conversation_id,
    workspace_id: r.workspace_id,
    role: r.role,
    content: r.content,
    model_used: r.model_used || null,
    provider_used: r.provider_used || null,
    group_used: r.group_used || null,
    input_tokens: Number(r.input_tokens) || 0,
    output_tokens: Number(r.output_tokens) || 0,
    latency_ms: Number(r.latency_ms) || 0,
    is_favorite: toBool(r.is_favorite, false),
    feedback: r.feedback || null,
    attachments: toJson(r.attachments, []),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('projects', readAll('projects'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    title: r.title,
    description: r.description || '',
    status: r.status || 'active',
    due_date: toDateOrNull(r.due_date),
    ai_plan: r.ai_plan || null,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable(
    'tasks',
    readAll('tasks', 'CASE WHEN parent_task_id IS NULL THEN 0 ELSE 1 END ASC, created_at ASC'),
    'id',
    (r) => ({
      id: r.id,
      user_id: r.user_id,
      workspace_id: r.workspace_id,
      project_id: r.project_id || null,
      parent_task_id: r.parent_task_id || null,
      title: r.title,
      notes: r.notes || '',
      priority: r.priority || 'medium',
      status: r.status || 'todo',
      due_date: toDateOrNull(r.due_date),
      created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
      updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
    }),
  );

  await upsertTable('memories', readAll('memories'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    category: r.category || 'preference',
    title: r.title,
    content: r.content,
    is_enabled: toBool(r.is_enabled, true),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('files', readAll('files'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    name: r.name,
    mime_type: r.mime_type,
    size_bytes: Number(r.size_bytes) || 0,
    storage_path: r.storage_path,
    extracted_text: r.extracted_text || null,
    summary: r.summary || null,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('usage_logs', readAll('usage_logs'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    provider_id: r.provider_id,
    model_id: r.model_id,
    group_id: r.group_id,
    task_type: r.task_type,
    status: r.status,
    fallback_from_model: r.fallback_from_model || null,
    input_tokens: Number(r.input_tokens) || 0,
    output_tokens: Number(r.output_tokens) || 0,
    latency_ms: Number(r.latency_ms) || 0,
    estimated_cost_usd: Number(r.estimated_cost_usd) || 0,
    error_message: r.error_message || null,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  await upsertTable('analytics_daily', readAll('analytics_daily'), 'user_id,day,workspace_id,provider_id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    day: toDateOrNull(r.day) ?? new Date().toISOString().slice(0, 10),
    workspace_id: r.workspace_id,
    provider_id: r.provider_id,
    requests_count: Number(r.requests_count) || 0,
    error_count: Number(r.error_count) || 0,
    fallback_count: Number(r.fallback_count) || 0,
    input_tokens: Number(r.input_tokens) || 0,
    output_tokens: Number(r.output_tokens) || 0,
    total_latency_ms: Number(r.total_latency_ms) || 0,
    estimated_cost_usd: Number(r.estimated_cost_usd) || 0,
  }));

  await upsertTable('agent_runs', readAll('agent_runs'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    agent_name: r.agent_name,
    goal: r.goal,
    steps: toJson(r.steps, []),
    status: r.status,
    result_summary: r.result_summary || null,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('automation_workflows', readAll('automation_workflows'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    title: r.title,
    description: r.description,
    prompt_template: r.prompt_template,
    requires_confirmation: toBool(r.requires_confirmation, true),
    is_enabled: toBool(r.is_enabled, true),
    last_run_at: toIsoOrNull(r.last_run_at),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('saved_prompts', readAll('saved_prompts'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    module_id: r.module_id,
    title: r.title,
    prompt_text: r.prompt_text,
    category: r.category || 'Productivity',
    is_favorite: toBool(r.is_favorite, false),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('notifications', readAll('notifications'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id || null,
    type: r.type,
    title: r.title,
    message: r.message,
    link_path: r.link_path || null,
    is_read: toBool(r.is_read, false),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  await upsertTable('search_history', readAll('search_history'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    query: r.query,
    workspace_id: r.workspace_id || null,
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  }));

  await upsertTable('vocabulary_items', readAll('vocabulary_items'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    word: r.word,
    translation: r.translation,
    part_of_speech: r.part_of_speech || 'noun',
    ipa: r.ipa || '',
    example_sentence: r.example_sentence || '',
    mastery_level: Number(r.mastery_level) || 0,
    review_count: Number(r.review_count) || 0,
    next_review_at: toIsoOrNull(r.next_review_at) ?? new Date().toISOString(),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('code_snippets', readAll('code_snippets'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    title: r.title,
    language: r.language || 'typescript',
    code: r.code,
    notes: r.notes || '',
    tags: r.tags || '',
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('workspace_notes', readAll('workspace_notes'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    workspace_id: r.workspace_id,
    note_type: r.note_type || 'note',
    title: r.title,
    content: r.content || '',
    metadata_json: toJson(r.metadata_json, {}),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('research_collections', readAll('research_collections'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    title: r.title,
    description: r.description || '',
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  await upsertTable('research_sources', readAll('research_sources'), 'id', (r) => ({
    id: r.id,
    user_id: r.user_id,
    collection_id: r.collection_id || null,
    title: r.title,
    author: r.author || '',
    source_url: r.source_url || '',
    credibility_note: r.credibility_note || '',
    annotation: r.annotation || '',
    citation_text: r.citation_text || '',
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
    updated_at: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
  }));

  sqlite.close();
  console.log('Migration complete. Local SQLite file preserved intact.');
}

runMigration().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
