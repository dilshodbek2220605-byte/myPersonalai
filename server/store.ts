import { db, PRIMARY_USER_ID, uid, type ModelGroupId, type WorkspaceId } from './db.js';
import { getSupabaseServerClient, isSupabaseConfigured } from './supabase.js';

function boolToInt(val: unknown, fallback = 0): number {
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  return fallback;
}

function intToBool(val: unknown): boolean | undefined {
  if (val === undefined) return undefined;
  return Boolean(Number(val));
}

function jsonToString(val: unknown, fallback: string): string {
  if (typeof val === 'string') return val;
  if (val === null || val === undefined) return fallback;
  try {
    return JSON.stringify(val);
  } catch {
    return fallback;
  }
}

function parseJsonSafe(val: unknown, fallback: unknown): unknown {
  if (typeof val !== 'string') return val ?? fallback;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function num(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normProfile(row: Record<string, unknown> | null | undefined) {
  if (!row) return undefined;
  return {
    id: String(row.id),
    email: String(row.email),
    display_name: String(row.display_name || 'KYVRA Architect'),
    avatar_url: row.avatar_url ? String(row.avatar_url) : null,
    default_workspace: (row.default_workspace as WorkspaceId) || 'ENG',
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normSettings(row: Record<string, unknown> | null | undefined) {
  if (!row) return undefined;
  return {
    user_id: String(row.user_id),
    theme: (row.theme === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
    language: String(row.language || 'en'),
    memory_enabled: boolToInt(row.memory_enabled, 1),
    notifications_enabled: boolToInt(row.notifications_enabled, 1),
    daily_request_limit: num(row.daily_request_limit, 500),
    daily_token_limit: num(row.daily_token_limit, 1000000),
    monthly_budget_usd: num(row.monthly_budget_usd, 25),
    auto_fallback: boolToInt(row.auto_fallback, 1),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normConversation(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    module_id: String(row.module_id || 'chat'),
    title: String(row.title || 'New Conversation'),
    folder_name: row.folder_name ? String(row.folder_name) : null,
    is_pinned: boolToInt(row.is_pinned, 0),
    routing_mode: String(row.routing_mode || 'auto') as 'auto' | 'fast' | 'power',
    context_window: num(row.context_window, 16),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normMessage(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    conversation_id: String(row.conversation_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    role: String(row.role) as 'user' | 'assistant' | 'system',
    content: String(row.content || ''),
    model_used: row.model_used ? String(row.model_used) : null,
    provider_used: row.provider_used ? String(row.provider_used) : null,
    group_used: row.group_used ? (String(row.group_used) as ModelGroupId) : null,
    input_tokens: num(row.input_tokens, 0),
    output_tokens: num(row.output_tokens, 0),
    latency_ms: num(row.latency_ms, 0),
    is_favorite: boolToInt(row.is_favorite, 0),
    feedback: row.feedback === 'up' || row.feedback === 'down' ? row.feedback : null,
    attachments: jsonToString(row.attachments, '[]'),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normProvider(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    adapter_type: String(row.adapter_type) as 'gemini' | 'openai_compatible' | 'cohere',
    endpoint_url: String(row.endpoint_url),
    secret_env_var: String(row.secret_env_var),
    priority: num(row.priority, 10),
    rpm_limit: num(row.rpm_limit, 60),
    rpd_limit: num(row.rpd_limit, 1500),
    tpm_limit: num(row.tpm_limit, 100000),
    is_enabled: boolToInt(row.is_enabled, 1),
  };
}

function normModel(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    provider_id: String(row.provider_id),
    group_id: String(row.group_id) as ModelGroupId,
    slot_number: num(row.slot_number, 1),
    model_identifier: String(row.model_identifier),
    display_name: String(row.display_name),
    priority: num(row.priority, 1),
    rpm_limit: num(row.rpm_limit, 30),
    tpm_limit: num(row.tpm_limit, 60000),
    input_cost_per_1m: num(row.input_cost_per_1m, 0),
    output_cost_per_1m: num(row.output_cost_per_1m, 0),
    is_enabled: boolToInt(row.is_enabled, 1),
    supports_streaming: boolToInt(row.supports_streaming, 1),
    supports_vision: boolToInt(row.supports_vision, 0),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normMemory(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    category: String(row.category || 'preference'),
    title: String(row.title),
    content: String(row.content),
    is_enabled: boolToInt(row.is_enabled, 1),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normProject(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    title: String(row.title),
    description: String(row.description || ''),
    status: String(row.status || 'active'),
    due_date: row.due_date ? String(row.due_date).slice(0, 10) : null,
    ai_plan: row.ai_plan ? String(row.ai_plan) : null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normTask(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    project_id: row.project_id ? String(row.project_id) : null,
    parent_task_id: row.parent_task_id ? String(row.parent_task_id) : null,
    title: String(row.title),
    notes: String(row.notes || ''),
    priority: String(row.priority || 'medium'),
    status: String(row.status || 'todo'),
    due_date: row.due_date ? String(row.due_date).slice(0, 10) : null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normFile(row: Record<string, unknown>, includePrivate = false) {
  const base = {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    name: String(row.name),
    mime_type: String(row.mime_type),
    size_bytes: num(row.size_bytes, 0),
    summary: row.summary ? String(row.summary) : null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
  if (!includePrivate) return base;
  return {
    ...base,
    storage_path: String(row.storage_path || ''),
    extracted_text: row.extracted_text ? String(row.extracted_text) : null,
  };
}

function normWorkflow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    title: String(row.title),
    description: String(row.description),
    prompt_template: String(row.prompt_template),
    requires_confirmation: boolToInt(row.requires_confirmation, 1),
    is_enabled: boolToInt(row.is_enabled, 1),
    last_run_at: row.last_run_at ? String(row.last_run_at) : null,
  };
}

function normAgentRun(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    agent_name: String(row.agent_name),
    goal: String(row.goal),
    steps: jsonToString(row.steps, '[]'),
    status: String(row.status || 'pending'),
    result_summary: row.result_summary ? String(row.result_summary) : null,
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normSavedPrompt(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    module_id: String(row.module_id || 'chat'),
    title: String(row.title),
    prompt_text: String(row.prompt_text),
    category: String(row.category || 'Productivity'),
    is_favorite: boolToInt(row.is_favorite, 0),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function normNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: row.workspace_id ? (String(row.workspace_id) as WorkspaceId) : null,
    type: String(row.type),
    title: String(row.title),
    message: String(row.message),
    link_path: row.link_path ? String(row.link_path) : null,
    is_read: boolToInt(row.is_read, 0),
    created_at: String(row.created_at || ''),
  };
}

function normWorkspaceNote(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id) as WorkspaceId,
    note_type: String(row.note_type || 'note'),
    title: String(row.title),
    content: String(row.content || ''),
    metadata_json: jsonToString(row.metadata_json, '{}'),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function sbOrThrow<T>(res: { data: T | null; error: { message: string } | null }, context: string): NonNullable<T> {
  if (res.error) {
    throw new Error(`Supabase (${context}): ${res.error.message}`);
  }
  return res.data as NonNullable<T>;
}

function useSb() {
  if (!isSupabaseConfigured()) return null;
  return getSupabaseServerClient();
}

export const store = {
  // --- PROFILES & SETTINGS ---
  async getProfile(userId: string) {
    const sb = useSb();
    if (sb) {
      const data = sbOrThrow(
        await sb
          .from('profiles')
          .select('id, email, display_name, avatar_url, default_workspace, created_at, updated_at')
          .eq('id', userId)
          .maybeSingle(),
        'getProfile',
      );
      return normProfile(data as Record<string, unknown> | null);
    }
    const row = db
      .prepare('SELECT id, email, display_name, avatar_url, default_workspace, created_at, updated_at FROM profiles WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    return normProfile(row);
  },

  async updateProfile(userId: string, patch: { display_name?: string; default_workspace?: WorkspaceId; avatar_url?: string | null }) {
    const sb = useSb();
    const updates: Record<string, unknown> = {};
    if (patch.display_name !== undefined) updates.display_name = patch.display_name;
    if (patch.default_workspace !== undefined) updates.default_workspace = patch.default_workspace;
    if (patch.avatar_url !== undefined) updates.avatar_url = patch.avatar_url;

    if (sb) {
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('profiles').update(updates).eq('id', userId), 'updateProfile');
      }
      return this.getProfile(userId);
    }
    db.prepare(
      `UPDATE profiles
       SET display_name = COALESCE(?, display_name),
           default_workspace = COALESCE(?, default_workspace),
           avatar_url = COALESCE(?, avatar_url),
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(patch.display_name ?? null, patch.default_workspace ?? null, patch.avatar_url ?? null, userId);
    return this.getProfile(userId);
  },

  async getUserSettings(userId: string) {
    const sb = useSb();
    if (sb) {
      const data = sbOrThrow(
        await sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
        'getUserSettings',
      );
      return normSettings(data as Record<string, unknown> | null);
    }
    const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
    return normSettings(row);
  },

  async updateUserSettings(
    userId: string,
    patch: {
      theme?: 'light' | 'dark';
      language?: string;
      memory_enabled?: boolean;
      notifications_enabled?: boolean;
      daily_request_limit?: number;
      daily_token_limit?: number;
      monthly_budget_usd?: number;
      auto_fallback?: boolean;
    },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.theme !== undefined) updates.theme = patch.theme;
      if (patch.language !== undefined) updates.language = patch.language;
      if (patch.memory_enabled !== undefined) updates.memory_enabled = patch.memory_enabled;
      if (patch.notifications_enabled !== undefined) updates.notifications_enabled = patch.notifications_enabled;
      if (patch.daily_request_limit !== undefined) updates.daily_request_limit = patch.daily_request_limit;
      if (patch.daily_token_limit !== undefined) updates.daily_token_limit = patch.daily_token_limit;
      if (patch.monthly_budget_usd !== undefined) updates.monthly_budget_usd = patch.monthly_budget_usd;
      if (patch.auto_fallback !== undefined) updates.auto_fallback = patch.auto_fallback;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('user_settings').update(updates).eq('user_id', userId), 'updateUserSettings');
      }
      return this.getUserSettings(userId);
    }

    db.prepare(
      `UPDATE user_settings
       SET theme = COALESCE(?, theme),
           language = COALESCE(?, language),
           memory_enabled = COALESCE(?, memory_enabled),
           notifications_enabled = COALESCE(?, notifications_enabled),
           daily_request_limit = COALESCE(?, daily_request_limit),
           daily_token_limit = COALESCE(?, daily_token_limit),
           monthly_budget_usd = COALESCE(?, monthly_budget_usd),
           auto_fallback = COALESCE(?, auto_fallback),
           updated_at = datetime('now')
       WHERE user_id = ?`,
    ).run(
      patch.theme ?? null,
      patch.language ?? null,
      patch.memory_enabled !== undefined ? (patch.memory_enabled ? 1 : 0) : null,
      patch.notifications_enabled !== undefined ? (patch.notifications_enabled ? 1 : 0) : null,
      patch.daily_request_limit ?? null,
      patch.daily_token_limit ?? null,
      patch.monthly_budget_usd ?? null,
      patch.auto_fallback !== undefined ? (patch.auto_fallback ? 1 : 0) : null,
      userId,
    );
    return this.getUserSettings(userId);
  },

  // --- ACCESS CREDENTIALS & PERSISTENT USER SESSIONS ---
  async getActiveCredentialCount(userId: string): Promise<number> {
    const sb = useSb();
    if (sb) {
      const { count, error } = await sb
        .from('access_credentials')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_active', true);
      if (error) throw new Error(`Supabase (getActiveCredentialCount): ${error.message}`);
      return count || 0;
    }
    const row = db
      .prepare('SELECT COUNT(*) as cnt FROM access_credentials WHERE user_id = ? AND is_active = 1')
      .get(userId) as { cnt: number };
    return row.cnt;
  },

  async listCredentials(userId: string) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('access_credentials')
          .select('id, label, target_workspace, is_active, last_used_at, expires_at, created_at')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('created_at', { ascending: false }),
        'listCredentials',
      );
      return (rows as Record<string, unknown>[]).map((r) => ({
        ...r,
        is_active: boolToInt(r.is_active, 1),
      }));
    }
    return db
      .prepare(
        `SELECT id, label, target_workspace, is_active, last_used_at, expires_at, created_at
         FROM access_credentials
         WHERE user_id = ? AND is_active = 1
         ORDER BY created_at DESC`,
      )
      .all(userId);
  },

  async getActiveCredentials() {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('access_credentials')
          .select('id, user_id, key_hash, target_workspace, expires_at')
          .eq('is_active', true),
        'getActiveCredentials',
      );
      return rows as Array<{
        id: string;
        user_id: string;
        key_hash: string;
        target_workspace: WorkspaceId | null;
        expires_at: string | null;
      }>;
    }
    return db
      .prepare(
        `SELECT id, user_id, key_hash, target_workspace, expires_at
         FROM access_credentials
         WHERE is_active = 1`,
      )
      .all() as Array<{
      id: string;
      user_id: string;
      key_hash: string;
      target_workspace: WorkspaceId | null;
      expires_at: string | null;
    }>;
  },

  async createCredential(input: {
    id?: string;
    userId: string;
    label: string;
    keyHash: string;
    targetWorkspace: WorkspaceId | null;
    expiresAt?: string | null;
  }) {
    const id = input.id || uid();
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('access_credentials').insert({
          id,
          user_id: input.userId,
          label: input.label,
          key_hash: input.keyHash,
          target_workspace: input.targetWorkspace,
          is_active: true,
          expires_at: input.expiresAt ?? null,
        }),
        'createCredential',
      );
      return { id };
    }
    db.prepare(
      `INSERT INTO access_credentials (id, user_id, label, key_hash, target_workspace, expires_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
    ).run(id, input.userId, input.label, input.keyHash, input.targetWorkspace, input.expiresAt ?? null);
    return { id };
  },

  async touchCredentialLastUsed(id: string) {
    const sb = useSb();
    if (sb) {
      await sb.from('access_credentials').update({ last_used_at: new Date().toISOString() }).eq('id', id);
      return;
    }
    db.prepare(`UPDATE access_credentials SET last_used_at = datetime('now') WHERE id = ?`).run(id);
  },

  async revokeCredential(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('access_credentials').update({ is_active: false }).eq('id', id).eq('user_id', userId),
        'revokeCredential',
      );
      return;
    }
    db.prepare('UPDATE access_credentials SET is_active = 0 WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async createUserSession(input: {
    jti: string;
    userId: string;
    targetWorkspace: WorkspaceId | null;
    expiresAtIso: string;
  }) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('user_sessions').insert({
          jti: input.jti,
          user_id: input.userId,
          target_workspace: input.targetWorkspace,
          expires_at: input.expiresAtIso,
        }),
        'createUserSession',
      );
      return;
    }
    db.prepare(
      `INSERT INTO user_sessions (jti, user_id, target_workspace, expires_at)
       VALUES (?, ?, ?, ?)`,
    ).run(input.jti, input.userId, input.targetWorkspace, input.expiresAtIso);
  },

  async getUserSession(jti: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('user_sessions')
          .select('jti, user_id, target_workspace, expires_at, revoked_at')
          .eq('jti', jti)
          .maybeSingle(),
        'getUserSession',
      );
      return row as {
        jti: string;
        user_id: string;
        target_workspace: WorkspaceId | null;
        expires_at: string;
        revoked_at: string | null;
      } | null;
    }
    return (
      (db
        .prepare('SELECT jti, user_id, target_workspace, expires_at, revoked_at FROM user_sessions WHERE jti = ?')
        .get(jti) as
        | {
            jti: string;
            user_id: string;
            target_workspace: WorkspaceId | null;
            expires_at: string;
            revoked_at: string | null;
          }
        | undefined) ?? null
    );
  },

  async revokeUserSession(jti: string) {
    const now = new Date().toISOString();
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('user_sessions').update({ revoked_at: now }).eq('jti', jti),
        'revokeUserSession',
      );
      return;
    }
    db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE jti = ?').run(now, jti);
  },

  async purgeExpiredUserSessions() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const sb = useSb();
    if (sb) {
      await sb.from('user_sessions').delete().lt('expires_at', cutoff);
      return;
    }
    db.prepare('DELETE FROM user_sessions WHERE expires_at < ?').run(cutoff);
  },

  // --- WORKSPACES & PREFERENCES ---
  async listWorkspaces() {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb.from('workspaces').select('*').order('id', { ascending: true }),
        'listWorkspaces',
      );
      return (rows as Record<string, unknown>[]).map((r) => ({
        ...r,
        is_active: boolToInt(r.is_active, 1),
      }));
    }
    return db.prepare('SELECT * FROM workspaces ORDER BY id').all();
  },

  async getWorkspace(id: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(await sb.from('workspaces').select('*').eq('id', id).maybeSingle(), 'getWorkspace');
      if (!row) return undefined;
      return {
        ...(row as Record<string, unknown>),
        is_active: boolToInt((row as Record<string, unknown>).is_active, 1),
      };
    }
    return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  },

  async listWorkspaceModels(userId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb.from('workspace_models').select('*').eq('user_id', userId),
        'listWorkspaceModels',
      );
    }
    return db.prepare('SELECT * FROM workspace_models WHERE user_id = ?').all(userId);
  },

  async getWorkspaceModel(userId: string, workspaceId: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('workspace_models')
          .select('*')
          .eq('user_id', userId)
          .eq('workspace_id', workspaceId)
          .maybeSingle(),
        'getWorkspaceModel',
      ) as Record<string, unknown> | null;
    }
    return (
      (db
        .prepare('SELECT * FROM workspace_models WHERE user_id = ? AND workspace_id = ?')
        .get(userId, workspaceId) as Record<string, unknown> | undefined) ?? null
    );
  },

  async upsertWorkspaceModel(
    userId: string,
    workspaceId: WorkspaceId,
    patch: {
      preferred_power_model_id?: string | null;
      preferred_fast_model_id?: string | null;
      default_routing_mode?: 'auto' | 'fast' | 'power';
      system_prompt_override?: string | null;
      context_window?: number;
    },
  ) {
    const existing = await this.getWorkspaceModel(userId, workspaceId);
    const sb = useSb();
    if (sb) {
      if (!existing) {
        sbOrThrow(
          await sb.from('workspace_models').insert({
            id: uid(),
            user_id: userId,
            workspace_id: workspaceId,
            preferred_power_model_id: patch.preferred_power_model_id ?? 'slot-power-1',
            preferred_fast_model_id: patch.preferred_fast_model_id ?? 'slot-fast-1',
            default_routing_mode: patch.default_routing_mode ?? 'auto',
            system_prompt_override: patch.system_prompt_override ?? null,
            context_window: patch.context_window ?? 16,
          }),
          'upsertWorkspaceModel:insert',
        );
      } else {
        const updates: Record<string, unknown> = {};
        if (patch.preferred_power_model_id !== undefined) updates.preferred_power_model_id = patch.preferred_power_model_id;
        if (patch.preferred_fast_model_id !== undefined) updates.preferred_fast_model_id = patch.preferred_fast_model_id;
        if (patch.default_routing_mode !== undefined) updates.default_routing_mode = patch.default_routing_mode;
        if (patch.system_prompt_override !== undefined) updates.system_prompt_override = patch.system_prompt_override;
        if (patch.context_window !== undefined) updates.context_window = patch.context_window;
        if (Object.keys(updates).length > 0) {
          sbOrThrow(
            await sb
              .from('workspace_models')
              .update(updates)
              .eq('user_id', userId)
              .eq('workspace_id', workspaceId),
            'upsertWorkspaceModel:update',
          );
        }
      }
      return this.getWorkspaceModel(userId, workspaceId);
    }

    if (!existing) {
      db.prepare(
        `INSERT INTO workspace_models (id, user_id, workspace_id, preferred_power_model_id, preferred_fast_model_id, default_routing_mode, system_prompt_override, context_window)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        uid(),
        userId,
        workspaceId,
        patch.preferred_power_model_id ?? 'slot-power-1',
        patch.preferred_fast_model_id ?? 'slot-fast-1',
        patch.default_routing_mode ?? 'auto',
        patch.system_prompt_override ?? null,
        patch.context_window ?? 16,
      );
    } else {
      db.prepare(
        `UPDATE workspace_models
         SET preferred_power_model_id = COALESCE(?, preferred_power_model_id),
             preferred_fast_model_id = COALESCE(?, preferred_fast_model_id),
             default_routing_mode = COALESCE(?, default_routing_mode),
             system_prompt_override = COALESCE(?, system_prompt_override),
             context_window = COALESCE(?, context_window),
             updated_at = datetime('now')
         WHERE user_id = ? AND workspace_id = ?`,
      ).run(
        patch.preferred_power_model_id ?? null,
        patch.preferred_fast_model_id ?? null,
        patch.default_routing_mode ?? null,
        patch.system_prompt_override ?? null,
        patch.context_window ?? null,
        userId,
        workspaceId,
      );
    }
    return this.getWorkspaceModel(userId, workspaceId);
  },

  async getWorkspaceCounts(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      const countTable = async (table: string, extra?: (q: any) => any) => {
        let q = sb.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);
        if (workspaceId) q = q.eq('workspace_id', workspaceId);
        if (extra) q = extra(q);
        const { count, error } = await q;
        if (error) throw new Error(`Supabase (count:${table}): ${error.message}`);
        return count || 0;
      };
      const [conversations, open_tasks, projects, memories, files] = await Promise.all([
        countTable('conversations'),
        countTable('tasks', (q) => q.neq('status', 'done')),
        countTable('projects'),
        countTable('memories', (q) => q.eq('is_enabled', true)),
        countTable('files'),
      ]);
      return { conversations, open_tasks, projects, memories, files };
    }

    const wsFilter = workspaceId ? ' AND workspace_id = ?' : '';
    const args = workspaceId ? [userId, workspaceId] : [userId];
    return {
      conversations: (db.prepare(`SELECT COUNT(*) as c FROM conversations WHERE user_id = ?${wsFilter}`).get(...args) as { c: number }).c,
      open_tasks: (db.prepare(`SELECT COUNT(*) as c FROM tasks WHERE user_id = ?${wsFilter} AND status != 'done'`).get(...args) as { c: number }).c,
      projects: (db.prepare(`SELECT COUNT(*) as c FROM projects WHERE user_id = ?${wsFilter}`).get(...args) as { c: number }).c,
      memories: (db.prepare(`SELECT COUNT(*) as c FROM memories WHERE user_id = ?${wsFilter} AND is_enabled = 1`).get(...args) as { c: number }).c,
      files: (db.prepare(`SELECT COUNT(*) as c FROM files WHERE user_id = ?${wsFilter}`).get(...args) as { c: number }).c,
    };
  },

  async getAllWorkspaceCountsByWs(userId: string) {
    const workspaces: WorkspaceId[] = ['ENG', 'CODE', 'BIZ', 'RESEARCH'];
    const counts = await Promise.all(
      workspaces.map(async (ws) => ({
        workspace_id: ws,
        ...(await this.getWorkspaceCounts(userId, ws)),
      })),
    );
    return counts;
  },

  // --- GATEWAY: PROVIDERS, HEALTH, MODEL GROUPS, MODELS ---
  async listProviders() {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb.from('providers').select('*').order('priority', { ascending: true }),
        'listProviders',
      );
      return (rows as Record<string, unknown>[]).map(normProvider);
    }
    const rows = db.prepare('SELECT * FROM providers ORDER BY priority ASC').all() as Record<string, unknown>[];
    return rows.map(normProvider);
  },

  async getProvider(id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(await sb.from('providers').select('*').eq('id', id).maybeSingle(), 'getProvider');
      return row ? normProvider(row as Record<string, unknown>) : undefined;
    }
    const row = db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? normProvider(row) : undefined;
  },

  async updateProvider(
    id: string,
    patch: {
      priority?: number;
      rpm_limit?: number;
      rpd_limit?: number;
      tpm_limit?: number;
      is_enabled?: number | boolean;
      endpoint_url?: string;
    },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.priority !== undefined) updates.priority = patch.priority;
      if (patch.rpm_limit !== undefined) updates.rpm_limit = patch.rpm_limit;
      if (patch.rpd_limit !== undefined) updates.rpd_limit = patch.rpd_limit;
      if (patch.tpm_limit !== undefined) updates.tpm_limit = patch.tpm_limit;
      if (patch.is_enabled !== undefined) updates.is_enabled = intToBool(patch.is_enabled);
      if (patch.endpoint_url !== undefined) updates.endpoint_url = patch.endpoint_url;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('providers').update(updates).eq('id', id), 'updateProvider');
      }
      return this.getProvider(id);
    }

    db.prepare(
      `UPDATE providers
       SET priority = COALESCE(?, priority),
           rpm_limit = COALESCE(?, rpm_limit),
           rpd_limit = COALESCE(?, rpd_limit),
           tpm_limit = COALESCE(?, tpm_limit),
           is_enabled = COALESCE(?, is_enabled),
           endpoint_url = COALESCE(?, endpoint_url),
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      patch.priority ?? null,
      patch.rpm_limit ?? null,
      patch.rpd_limit ?? null,
      patch.tpm_limit ?? null,
      patch.is_enabled !== undefined ? (patch.is_enabled ? 1 : 0) : null,
      patch.endpoint_url ?? null,
      id,
    );
    return this.getProvider(id);
  },

  async createProvider(input: {
    id: string;
    name: string;
    adapter_type: 'gemini' | 'openai_compatible' | 'cohere';
    endpoint_url: string;
    secret_env_var: string;
    priority: number;
    rpm_limit: number;
    rpd_limit: number;
    tpm_limit: number;
    hasSecret: boolean;
  }) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('providers').insert({
          id: input.id,
          name: input.name,
          adapter_type: input.adapter_type,
          endpoint_url: input.endpoint_url,
          secret_env_var: input.secret_env_var,
          priority: input.priority,
          rpm_limit: input.rpm_limit,
          rpd_limit: input.rpd_limit,
          tpm_limit: input.tpm_limit,
          is_enabled: true,
        }),
        'createProvider',
      );
      await this.upsertProviderHealth(input.id, {
        status: input.hasSecret ? 'healthy' : 'awaiting_credentials',
        quota_status: 'Quota information unavailable.',
      });
      return;
    }
    db.prepare(
      `INSERT INTO providers (id, name, adapter_type, endpoint_url, secret_env_var, priority, rpm_limit, rpd_limit, tpm_limit, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    ).run(
      input.id,
      input.name,
      input.adapter_type,
      input.endpoint_url,
      input.secret_env_var,
      input.priority,
      input.rpm_limit,
      input.rpd_limit,
      input.tpm_limit,
    );
    db.prepare(
      `INSERT INTO provider_health (provider_id, status, quota_status) VALUES (?, ?, 'Quota information unavailable.')`,
    ).run(input.id, input.hasSecret ? 'healthy' : 'awaiting_credentials');
  },

  async deleteProvider(id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('providers').delete().eq('id', id), 'deleteProvider');
      return;
    }
    db.prepare('DELETE FROM providers WHERE id = ?').run(id);
  },

  async listProviderHealth() {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(await sb.from('provider_health').select('*'), 'listProviderHealth') as Array<
        Record<string, unknown>
      >;
    }
    return db.prepare('SELECT * FROM provider_health').all() as Array<Record<string, unknown>>;
  },

  async getProviderHealth(providerId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb.from('provider_health').select('*').eq('provider_id', providerId).maybeSingle(),
        'getProviderHealth',
      ) as Record<string, unknown> | null;
    }
    return (
      (db.prepare('SELECT * FROM provider_health WHERE provider_id = ?').get(providerId) as
        | Record<string, unknown>
        | undefined) ?? null
    );
  },

  async upsertProviderHealth(
    providerId: string,
    patch: {
      status: string;
      last_health_check?: string | null;
      last_successful_request?: string | null;
      last_error?: string | null;
      avg_latency_ms?: number;
      error_rate?: number;
      quota_status?: string;
    },
  ) {
    const now = new Date().toISOString();
    const sb = useSb();
    if (sb) {
      const row: Record<string, unknown> = {
        provider_id: providerId,
        status: patch.status,
        updated_at: now,
      };
      if (patch.last_health_check !== undefined) row.last_health_check = patch.last_health_check;
      if (patch.last_successful_request !== undefined) row.last_successful_request = patch.last_successful_request;
      if (patch.last_error !== undefined) row.last_error = patch.last_error;
      if (patch.avg_latency_ms !== undefined) row.avg_latency_ms = patch.avg_latency_ms;
      if (patch.error_rate !== undefined) row.error_rate = patch.error_rate;
      if (patch.quota_status !== undefined) row.quota_status = patch.quota_status;
      sbOrThrow(
        await sb.from('provider_health').upsert(row, { onConflict: 'provider_id' }),
        'upsertProviderHealth',
      );
      return;
    }

    const existing = db.prepare('SELECT provider_id FROM provider_health WHERE provider_id = ?').get(providerId);
    if (!existing) {
      db.prepare(
        `INSERT INTO provider_health (provider_id, status, last_health_check, last_successful_request, last_error, avg_latency_ms, error_rate, quota_status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        providerId,
        patch.status,
        patch.last_health_check ?? null,
        patch.last_successful_request ?? null,
        patch.last_error ?? null,
        patch.avg_latency_ms ?? 0,
        patch.error_rate ?? 0,
        patch.quota_status ?? 'Quota information unavailable.',
        now,
      );
      return;
    }
    db.prepare(
      `UPDATE provider_health
       SET status = ?,
           last_health_check = COALESCE(?, last_health_check),
           last_successful_request = COALESCE(?, last_successful_request),
           last_error = ?,
           avg_latency_ms = COALESCE(?, avg_latency_ms),
           error_rate = COALESCE(?, error_rate),
           quota_status = COALESCE(?, quota_status),
           updated_at = ?
       WHERE provider_id = ?`,
    ).run(
      patch.status,
      patch.last_health_check ?? null,
      patch.last_successful_request ?? null,
      patch.last_error ?? null,
      patch.avg_latency_ms ?? null,
      patch.error_rate ?? null,
      patch.quota_status ?? null,
      now,
      providerId,
    );
  },

  async listModelGroups() {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(await sb.from('model_groups').select('*').order('id', { ascending: false }), 'listModelGroups');
    }
    return db.prepare('SELECT * FROM model_groups ORDER BY id DESC').all();
  },

  async listModels() {
    const providers = await this.listProviders();
    const providerMap = new Map(providers.map((p) => [p.id, p]));
    const sb = useSb();
    let rows: Record<string, unknown>[];
    if (sb) {
      rows = sbOrThrow(
        await sb
          .from('models')
          .select('*')
          .order('group_id', { ascending: false })
          .order('slot_number', { ascending: true }),
        'listModels',
      ) as Record<string, unknown>[];
    } else {
      rows = db.prepare('SELECT * FROM models ORDER BY group_id DESC, slot_number ASC').all() as Record<
        string,
        unknown
      >[];
    }
    return rows.map((r) => {
      const m = normModel(r);
      const p = providerMap.get(m.provider_id);
      return {
        ...m,
        provider_name: p?.name || m.provider_id,
        secret_env_var: p?.secret_env_var || '',
      };
    });
  },

  async listModelsForGroup(groupId: ModelGroupId) {
    const all = await this.listModels();
    const providers = await this.listProviders();
    const pMap = new Map(providers.map((p) => [p.id, p]));
    return all
      .filter((m) => {
        const p = pMap.get(m.provider_id);
        return m.group_id === groupId && m.is_enabled === 1 && p && p.is_enabled === 1;
      })
      .sort((a, b) => a.priority - b.priority || a.slot_number - b.slot_number)
      .map((m) => {
        const p = pMap.get(m.provider_id)!;
        return {
          ...m,
          provider_name: p.name,
          adapter_type: p.adapter_type,
          endpoint_url: p.endpoint_url,
          secret_env_var: p.secret_env_var,
        };
      });
  },

  async getModel(id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(await sb.from('models').select('*').eq('id', id).maybeSingle(), 'getModel');
      return row ? normModel(row as Record<string, unknown>) : undefined;
    }
    const row = db.prepare('SELECT * FROM models WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? normModel(row) : undefined;
  },

  async upsertModelSlot(input: {
    group_id: ModelGroupId;
    slot_number: number;
    provider_id: string;
    model_identifier: string;
    display_name: string;
    priority: number;
    rpm_limit: number;
    tpm_limit: number;
    input_cost_per_1m: number;
    output_cost_per_1m: number;
    is_enabled: boolean;
    supports_streaming: boolean;
    supports_vision: boolean;
  }) {
    const slotId = `slot-${input.group_id.toLowerCase()}-${input.slot_number}`;
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('models').upsert(
          {
            id: slotId,
            provider_id: input.provider_id,
            group_id: input.group_id,
            slot_number: input.slot_number,
            model_identifier: input.model_identifier,
            display_name: input.display_name,
            priority: input.priority,
            rpm_limit: input.rpm_limit,
            tpm_limit: input.tpm_limit,
            input_cost_per_1m: input.input_cost_per_1m,
            output_cost_per_1m: input.output_cost_per_1m,
            is_enabled: input.is_enabled,
            supports_streaming: input.supports_streaming,
            supports_vision: input.supports_vision,
          },
          { onConflict: 'group_id,slot_number' },
        ),
        'upsertModelSlot',
      );
      return this.getModel(slotId);
    }

    const existing = db
      .prepare('SELECT id FROM models WHERE group_id = ? AND slot_number = ?')
      .get(input.group_id, input.slot_number) as { id: string } | undefined;
    if (existing) {
      db.prepare(
        `UPDATE models
         SET provider_id = ?, model_identifier = ?, display_name = ?, priority = ?,
             rpm_limit = ?, tpm_limit = ?, input_cost_per_1m = ?, output_cost_per_1m = ?,
             is_enabled = ?, supports_streaming = ?, supports_vision = ?, updated_at = datetime('now')
         WHERE id = ?`,
      ).run(
        input.provider_id,
        input.model_identifier,
        input.display_name,
        input.priority,
        input.rpm_limit,
        input.tpm_limit,
        input.input_cost_per_1m,
        input.output_cost_per_1m,
        input.is_enabled ? 1 : 0,
        input.supports_streaming ? 1 : 0,
        input.supports_vision ? 1 : 0,
        existing.id,
      );
      return this.getModel(existing.id);
    }

    db.prepare(
      `INSERT INTO models (id, provider_id, group_id, slot_number, model_identifier, display_name, priority, rpm_limit, tpm_limit, input_cost_per_1m, output_cost_per_1m, is_enabled, supports_streaming, supports_vision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      slotId,
      input.provider_id,
      input.group_id,
      input.slot_number,
      input.model_identifier,
      input.display_name,
      input.priority,
      input.rpm_limit,
      input.tpm_limit,
      input.input_cost_per_1m,
      input.output_cost_per_1m,
      input.is_enabled ? 1 : 0,
      input.supports_streaming ? 1 : 0,
      input.supports_vision ? 1 : 0,
    );
    return this.getModel(slotId);
  },

  async updateModelSlot(
    id: string,
    patch: {
      provider_id?: string;
      model_identifier?: string;
      display_name?: string;
      priority?: number;
      rpm_limit?: number;
      tpm_limit?: number;
      input_cost_per_1m?: number;
      output_cost_per_1m?: number;
      is_enabled?: boolean;
      supports_streaming?: boolean;
      supports_vision?: boolean;
    },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.provider_id !== undefined) updates.provider_id = patch.provider_id;
      if (patch.model_identifier !== undefined) updates.model_identifier = patch.model_identifier;
      if (patch.display_name !== undefined) updates.display_name = patch.display_name;
      if (patch.priority !== undefined) updates.priority = patch.priority;
      if (patch.rpm_limit !== undefined) updates.rpm_limit = patch.rpm_limit;
      if (patch.tpm_limit !== undefined) updates.tpm_limit = patch.tpm_limit;
      if (patch.input_cost_per_1m !== undefined) updates.input_cost_per_1m = patch.input_cost_per_1m;
      if (patch.output_cost_per_1m !== undefined) updates.output_cost_per_1m = patch.output_cost_per_1m;
      if (patch.is_enabled !== undefined) updates.is_enabled = patch.is_enabled;
      if (patch.supports_streaming !== undefined) updates.supports_streaming = patch.supports_streaming;
      if (patch.supports_vision !== undefined) updates.supports_vision = patch.supports_vision;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('models').update(updates).eq('id', id), 'updateModelSlot');
      }
      return this.getModel(id);
    }

    db.prepare(
      `UPDATE models
       SET provider_id = COALESCE(?, provider_id),
           model_identifier = COALESCE(?, model_identifier),
           display_name = COALESCE(?, display_name),
           priority = COALESCE(?, priority),
           rpm_limit = COALESCE(?, rpm_limit),
           tpm_limit = COALESCE(?, tpm_limit),
           input_cost_per_1m = COALESCE(?, input_cost_per_1m),
           output_cost_per_1m = COALESCE(?, output_cost_per_1m),
           is_enabled = COALESCE(?, is_enabled),
           supports_streaming = COALESCE(?, supports_streaming),
           supports_vision = COALESCE(?, supports_vision),
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      patch.provider_id ?? null,
      patch.model_identifier ?? null,
      patch.display_name ?? null,
      patch.priority ?? null,
      patch.rpm_limit ?? null,
      patch.tpm_limit ?? null,
      patch.input_cost_per_1m ?? null,
      patch.output_cost_per_1m ?? null,
      patch.is_enabled !== undefined ? (patch.is_enabled ? 1 : 0) : null,
      patch.supports_streaming !== undefined ? (patch.supports_streaming ? 1 : 0) : null,
      patch.supports_vision !== undefined ? (patch.supports_vision ? 1 : 0) : null,
      id,
    );
    return this.getModel(id);
  },

  // --- USAGE LOGS & DAILY ANALYTICS ---
  async getUsageStatsByProvider(userId: string) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('usage_logs')
          .select('provider_id, status, input_tokens, output_tokens, estimated_cost_usd')
          .eq('user_id', userId),
        'getUsageStatsByProvider',
      ) as Array<Record<string, unknown>>;
      const map = new Map<
        string,
        {
          provider_id: string;
          total_requests: number;
          fallback_count: number;
          total_input_tokens: number;
          total_output_tokens: number;
          total_cost_usd: number;
        }
      >();
      for (const r of rows) {
        const pid = String(r.provider_id);
        const cur = map.get(pid) || {
          provider_id: pid,
          total_requests: 0,
          fallback_count: 0,
          total_input_tokens: 0,
          total_output_tokens: 0,
          total_cost_usd: 0,
        };
        cur.total_requests += 1;
        if (r.status === 'fallback') cur.fallback_count += 1;
        cur.total_input_tokens += num(r.input_tokens);
        cur.total_output_tokens += num(r.output_tokens);
        cur.total_cost_usd += num(r.estimated_cost_usd);
        map.set(pid, cur);
      }
      return Array.from(map.values());
    }
    return db
      .prepare(
        `SELECT provider_id,
                COUNT(*) as total_requests,
                SUM(CASE WHEN status = 'fallback' THEN 1 ELSE 0 END) as fallback_count,
                COALESCE(SUM(input_tokens), 0) as total_input_tokens,
                COALESCE(SUM(output_tokens), 0) as total_output_tokens,
                COALESCE(SUM(estimated_cost_usd), 0) as total_cost_usd
         FROM usage_logs
         WHERE user_id = ?
         GROUP BY provider_id`,
      )
      .all(userId) as Array<{
      provider_id: string;
      total_requests: number;
      fallback_count: number;
      total_input_tokens: number;
      total_output_tokens: number;
      total_cost_usd: number;
    }>;
  },

  async getTodayUsageTotals(userId: string, dayStr: string) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('analytics_daily')
          .select('requests_count, input_tokens, output_tokens')
          .eq('user_id', userId)
          .eq('day', dayStr),
        'getTodayUsageTotals',
      ) as Array<Record<string, unknown>>;
      return rows.reduce<{ requests: number; tokens: number }>(
        (acc, r) => {
          acc.requests += num(r.requests_count);
          acc.tokens += num(r.input_tokens) + num(r.output_tokens);
          return acc;
        },
        { requests: 0, tokens: 0 },
      );
    }
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(requests_count), 0) as requests,
                COALESCE(SUM(input_tokens + output_tokens), 0) as tokens
         FROM analytics_daily
         WHERE user_id = ? AND day = ?`,
      )
      .get(userId, dayStr) as { requests: number; tokens: number };
    return row;
  },

  async insertUsageLog(input: {
    userId: string;
    workspaceId: WorkspaceId;
    providerId: string;
    modelId: string;
    groupId: ModelGroupId;
    taskType: string;
    status: 'success' | 'error' | 'fallback';
    fallbackFromModel: string | null;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    costUsd: number;
    errorMessage: string | null;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('usage_logs').insert({
          id,
          user_id: input.userId,
          workspace_id: input.workspaceId,
          provider_id: input.providerId,
          model_id: input.modelId,
          group_id: input.groupId,
          task_type: input.taskType,
          status: input.status,
          fallback_from_model: input.fallbackFromModel,
          input_tokens: input.inputTokens,
          output_tokens: input.outputTokens,
          latency_ms: input.latencyMs,
          estimated_cost_usd: input.costUsd,
          error_message: input.errorMessage,
        }),
        'insertUsageLog',
      );
      return;
    }
    db.prepare(
      `INSERT INTO usage_logs (id, user_id, workspace_id, provider_id, model_id, group_id, task_type, status, fallback_from_model, input_tokens, output_tokens, latency_ms, estimated_cost_usd, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.userId,
      input.workspaceId,
      input.providerId,
      input.modelId,
      input.groupId,
      input.taskType,
      input.status,
      input.fallbackFromModel,
      input.inputTokens,
      input.outputTokens,
      input.latencyMs,
      input.costUsd,
      input.errorMessage,
    );
  },

  async recordDailyAnalytics(input: {
    userId: string;
    day: string;
    workspaceId: WorkspaceId;
    providerId: string;
    isError: boolean;
    isFallback: boolean;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    costUsd: number;
  }) {
    const sb = useSb();
    if (sb) {
      const { error } = await sb.rpc('kyvra_record_daily_analytics', {
        p_user_id: input.userId,
        p_day: input.day,
        p_workspace_id: input.workspaceId,
        p_provider_id: input.providerId,
        p_error_inc: input.isError ? 1 : 0,
        p_fallback_inc: input.isFallback ? 1 : 0,
        p_input_tokens: input.inputTokens,
        p_output_tokens: input.outputTokens,
        p_latency_ms: input.latencyMs,
        p_cost_usd: input.costUsd,
      });
      if (error) {
        // Fallback non-RPC upsert if user only ran 001-003 without RPC yet
        const { data: existing } = await sb
          .from('analytics_daily')
          .select('*')
          .eq('user_id', input.userId)
          .eq('day', input.day)
          .eq('workspace_id', input.workspaceId)
          .eq('provider_id', input.providerId)
          .maybeSingle();
        if (existing) {
          const ex = existing as Record<string, unknown>;
          sbOrThrow(
            await sb
              .from('analytics_daily')
              .update({
                requests_count: num(ex.requests_count) + 1,
                error_count: num(ex.error_count) + (input.isError ? 1 : 0),
                fallback_count: num(ex.fallback_count) + (input.isFallback ? 1 : 0),
                input_tokens: num(ex.input_tokens) + input.inputTokens,
                output_tokens: num(ex.output_tokens) + input.outputTokens,
                total_latency_ms: num(ex.total_latency_ms) + input.latencyMs,
                estimated_cost_usd: num(ex.estimated_cost_usd) + input.costUsd,
              })
              .eq('id', String(ex.id)),
            'recordDailyAnalytics:fallbackUpdate',
          );
        } else {
          sbOrThrow(
            await sb.from('analytics_daily').insert({
              id: uid(),
              user_id: input.userId,
              day: input.day,
              workspace_id: input.workspaceId,
              provider_id: input.providerId,
              requests_count: 1,
              error_count: input.isError ? 1 : 0,
              fallback_count: input.isFallback ? 1 : 0,
              input_tokens: input.inputTokens,
              output_tokens: input.outputTokens,
              total_latency_ms: input.latencyMs,
              estimated_cost_usd: input.costUsd,
            }),
            'recordDailyAnalytics:fallbackInsert',
          );
        }
      }
      return;
    }

    db.prepare(
      `INSERT INTO analytics_daily (id, user_id, day, workspace_id, provider_id, requests_count, error_count, fallback_count, input_tokens, output_tokens, total_latency_ms, estimated_cost_usd)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, day, workspace_id, provider_id) DO UPDATE SET
         requests_count = requests_count + 1,
         error_count = error_count + excluded.error_count,
         fallback_count = fallback_count + excluded.fallback_count,
         input_tokens = input_tokens + excluded.input_tokens,
         output_tokens = output_tokens + excluded.output_tokens,
         total_latency_ms = total_latency_ms + excluded.total_latency_ms,
         estimated_cost_usd = estimated_cost_usd + excluded.estimated_cost_usd`,
    ).run(
      uid(),
      input.userId,
      input.day,
      input.workspaceId,
      input.providerId,
      input.isError ? 1 : 0,
      input.isFallback ? 1 : 0,
      input.inputTokens,
      input.outputTokens,
      input.latencyMs,
      input.costUsd,
    );
  },

  async getProviderRecentOutcomes(providerId: string, limit = 50) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('usage_logs')
          .select('status, latency_ms')
          .eq('provider_id', providerId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'getProviderRecentOutcomes',
      ) as Array<Record<string, unknown>>;
      return rows.map((r) => ({ status: String(r.status), latency_ms: num(r.latency_ms) }));
    }
    return db
      .prepare('SELECT status, latency_ms FROM usage_logs WHERE provider_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(providerId, limit) as Array<{ status: string; latency_ms: number }>;
  },

  async getAnalyticsOverview(userId: string, days: number, workspaceId?: WorkspaceId) {
    const sinceIso = new Date(Date.now() - days * 86400000).toISOString();
    const sinceDay = sinceIso.slice(0, 10);
    const sb = useSb();

    let logsRows: Array<Record<string, unknown>>;
    let dailyRows: Array<Record<string, unknown>>;
    if (sb) {
      let logsQ = sb
        .from('usage_logs')
        .select('*')
        .eq('user_id', userId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false });
      let dailyQ = sb
        .from('analytics_daily')
        .select('*')
        .eq('user_id', userId)
        .gte('day', sinceDay)
        .order('day', { ascending: true });
      if (workspaceId) {
        logsQ = logsQ.eq('workspace_id', workspaceId);
        dailyQ = dailyQ.eq('workspace_id', workspaceId);
      }
      logsRows = sbOrThrow(await logsQ, 'getAnalyticsOverview:logs') as Array<Record<string, unknown>>;
      dailyRows = sbOrThrow(await dailyQ, 'getAnalyticsOverview:daily') as Array<Record<string, unknown>>;
    } else {
      const sinceSqlite = sinceIso.slice(0, 19).replace('T', ' ');
      const wsClause = workspaceId ? ' AND workspace_id = ?' : '';
      const logArgs = workspaceId ? [userId, sinceSqlite, workspaceId] : [userId, sinceSqlite];
      const dayArgs = workspaceId ? [userId, sinceDay, workspaceId] : [userId, sinceDay];
      logsRows = db
        .prepare(`SELECT * FROM usage_logs WHERE user_id = ? AND created_at >= ?${wsClause} ORDER BY created_at DESC`)
        .all(...logArgs) as Array<Record<string, unknown>>;
      dailyRows = db
        .prepare(`SELECT * FROM analytics_daily WHERE user_id = ? AND day >= ?${wsClause} ORDER BY day ASC`)
        .all(...dayArgs) as Array<Record<string, unknown>>;
    }

    const totalRequests = logsRows.length;
    let totalErrors = 0;
    let totalFallbacks = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalLatency = 0;
    let totalCostUsd = 0;

    const providerAgg = new Map<string, { provider_id: string; requests: number; errors: number; tokens: number; latencySum: number; cost_usd: number }>();
    const wsAgg = new Map<string, { workspace_id: string; requests: number; tokens: number; cost_usd: number }>();

    for (const r of logsRows) {
      const status = String(r.status);
      const inTok = num(r.input_tokens);
      const outTok = num(r.output_tokens);
      const lat = num(r.latency_ms);
      const cost = num(r.estimated_cost_usd);
      if (status === 'error') totalErrors += 1;
      if (status === 'fallback') totalFallbacks += 1;
      totalInputTokens += inTok;
      totalOutputTokens += outTok;
      totalLatency += lat;
      totalCostUsd += cost;

      const pid = String(r.provider_id);
      const pCur = providerAgg.get(pid) || { provider_id: pid, requests: 0, errors: 0, tokens: 0, latencySum: 0, cost_usd: 0 };
      pCur.requests += 1;
      if (status === 'error') pCur.errors += 1;
      pCur.tokens += inTok + outTok;
      pCur.latencySum += lat;
      pCur.cost_usd += cost;
      providerAgg.set(pid, pCur);

      const wid = String(r.workspace_id);
      const wCur = wsAgg.get(wid) || { workspace_id: wid, requests: 0, tokens: 0, cost_usd: 0 };
      wCur.requests += 1;
      wCur.tokens += inTok + outTok;
      wCur.cost_usd += cost;
      wsAgg.set(wid, wCur);
    }

    const dailyAgg = new Map<string, { day: string; requests: number; errors: number; fallbacks: number; input_tokens: number; output_tokens: number; cost_usd: number }>();
    for (const d of dailyRows) {
      const dayKey = String(d.day).slice(0, 10);
      const cur = dailyAgg.get(dayKey) || {
        day: dayKey,
        requests: 0,
        errors: 0,
        fallbacks: 0,
        input_tokens: 0,
        output_tokens: 0,
        cost_usd: 0,
      };
      cur.requests += num(d.requests_count);
      cur.errors += num(d.error_count);
      cur.fallbacks += num(d.fallback_count);
      cur.input_tokens += num(d.input_tokens);
      cur.output_tokens += num(d.output_tokens);
      cur.cost_usd += num(d.estimated_cost_usd);
      dailyAgg.set(dayKey, cur);
    }

    return {
      summary: {
        total_requests: totalRequests,
        total_errors: totalErrors,
        total_fallbacks: totalFallbacks,
        total_input_tokens: totalInputTokens,
        total_output_tokens: totalOutputTokens,
        avg_latency_ms: totalRequests > 0 ? Math.round(totalLatency / totalRequests) : 0,
        total_cost_usd: totalCostUsd,
      },
      daily: Array.from(dailyAgg.values()).sort((a, b) => a.day.localeCompare(b.day)),
      byProvider: Array.from(providerAgg.values())
        .map((p) => ({
          provider_id: p.provider_id,
          requests: p.requests,
          errors: p.errors,
          tokens: p.tokens,
          avg_latency_ms: p.requests > 0 ? Math.round(p.latencySum / p.requests) : 0,
          cost_usd: p.cost_usd,
        }))
        .sort((a, b) => b.requests - a.requests),
      byWorkspace: Array.from(wsAgg.values()),
      recentLogs: logsRows.slice(0, 25).map((r) => ({
        ...r,
        input_tokens: num(r.input_tokens),
        output_tokens: num(r.output_tokens),
        latency_ms: num(r.latency_ms),
        estimated_cost_usd: num(r.estimated_cost_usd),
      })),
    };
  },

  async listUsageLogs(userId: string, limit = 100) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('usage_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'listUsageLogs',
      ) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        ...r,
        input_tokens: num(r.input_tokens),
        output_tokens: num(r.output_tokens),
        latency_ms: num(r.latency_ms),
        estimated_cost_usd: num(r.estimated_cost_usd),
      }));
    }
    return db
      .prepare('SELECT * FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit);
  },

  async getAnalyticsRange(userId: string, fromDate: string, toDate: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let dailyQ = sb
        .from('analytics_daily')
        .select('*')
        .eq('user_id', userId)
        .gte('day', fromDate)
        .lte('day', toDate)
        .order('day', { ascending: true });
      let logQ = sb
        .from('usage_logs')
        .select(
          'provider_id, model_id, group_id, workspace_id, status, input_tokens, output_tokens, latency_ms, estimated_cost_usd, created_at',
        )
        .eq('user_id', userId)
        .gte('created_at', `${fromDate}T00:00:00.000Z`)
        .lte('created_at', `${toDate}T23:59:59.999Z`)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (workspaceId) {
        dailyQ = dailyQ.eq('workspace_id', workspaceId);
        logQ = logQ.eq('workspace_id', workspaceId);
      }
      const rawDaily = sbOrThrow(await dailyQ, 'getAnalyticsRange:daily') as Array<Record<string, unknown>>;
      const rawLogs = sbOrThrow(await logQ, 'getAnalyticsRange:logs') as Array<Record<string, unknown>>;

      const dailyMap = new Map<
        string,
        {
          day: string;
          workspace_id: WorkspaceId;
          provider_id: string;
          requests: number;
          errors: number;
          fallbacks: number;
          input_tokens: number;
          output_tokens: number;
          total_latency_ms: number;
          cost_usd: number;
        }
      >();
      for (const r of rawDaily) {
        const day = String(r.day).slice(0, 10);
        const wsId = String(r.workspace_id) as WorkspaceId;
        const pid = String(r.provider_id);
        const key = `${day}::${wsId}::${pid}`;
        const cur = dailyMap.get(key) || {
          day,
          workspace_id: wsId,
          provider_id: pid,
          requests: 0,
          errors: 0,
          fallbacks: 0,
          input_tokens: 0,
          output_tokens: 0,
          total_latency_ms: 0,
          cost_usd: 0,
        };
        cur.requests += num(r.requests_count);
        cur.errors += num(r.error_count);
        cur.fallbacks += num(r.fallback_count);
        cur.input_tokens += num(r.input_tokens);
        cur.output_tokens += num(r.output_tokens);
        cur.total_latency_ms += num(r.total_latency_ms);
        cur.cost_usd += num(r.estimated_cost_usd);
        dailyMap.set(key, cur);
      }

      const daily = Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day));
      const logs = rawLogs.map((r) => ({
        provider_id: String(r.provider_id),
        model_id: String(r.model_id),
        group_id: String(r.group_id) as ModelGroupId,
        workspace_id: String(r.workspace_id) as WorkspaceId,
        status: String(r.status),
        input_tokens: num(r.input_tokens),
        output_tokens: num(r.output_tokens),
        latency_ms: num(r.latency_ms),
        estimated_cost_usd: num(r.estimated_cost_usd),
        created_at: String(r.created_at),
      }));
      return { daily, logs };
    }

    let wsFilter = '';
    const baseParams: unknown[] = [userId, fromDate, toDate];
    if (workspaceId) {
      wsFilter = ' AND workspace_id = ?';
      baseParams.push(workspaceId);
    }

    const daily = db
      .prepare(
        `SELECT day, workspace_id, provider_id,
                SUM(requests_count) as requests,
                SUM(error_count) as errors,
                SUM(fallback_count) as fallbacks,
                SUM(input_tokens) as input_tokens,
                SUM(output_tokens) as output_tokens,
                SUM(total_latency_ms) as total_latency_ms,
                SUM(estimated_cost_usd) as cost_usd
         FROM analytics_daily
         WHERE user_id = ? AND day >= ? AND day <= ?${wsFilter}
         GROUP BY day, workspace_id, provider_id
         ORDER BY day ASC`,
      )
      .all(...baseParams) as Array<{
      day: string;
      workspace_id: WorkspaceId;
      provider_id: string;
      requests: number;
      errors: number;
      fallbacks: number;
      input_tokens: number;
      output_tokens: number;
      total_latency_ms: number;
      cost_usd: number;
    }>;

    const logs = db
      .prepare(
        `SELECT provider_id, model_id, group_id, workspace_id, status, input_tokens, output_tokens, latency_ms, estimated_cost_usd, created_at
         FROM usage_logs
         WHERE user_id = ? AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?${wsFilter}
         ORDER BY created_at DESC LIMIT 1000`,
      )
      .all(...baseParams) as Array<{
      provider_id: string;
      model_id: string;
      group_id: ModelGroupId;
      workspace_id: WorkspaceId;
      status: string;
      input_tokens: number;
      output_tokens: number;
      latency_ms: number;
      estimated_cost_usd: number;
      created_at: string;
    }>;

    return { daily, logs };
  },

  async exportUsageLogsCsvRows(userId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('usage_logs')
          .select(
            'created_at, workspace_id, provider_id, model_id, group_id, task_type, status, fallback_from_model, input_tokens, output_tokens, latency_ms, estimated_cost_usd',
          )
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(5000),
        'exportUsageLogsCsvRows',
      ) as Array<Record<string, unknown>>;
    }
    return db
      .prepare(
        `SELECT created_at, workspace_id, provider_id, model_id, group_id, task_type, status, fallback_from_model, input_tokens, output_tokens, latency_ms, estimated_cost_usd
         FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5000`,
      )
      .all(userId) as Array<Record<string, unknown>>;
  },

  // --- CONVERSATIONS & MESSAGES ---
  async listConversations(userId: string, workspaceId?: WorkspaceId, q = '', limit = 100) {
    const sb = useSb();
    if (sb) {
      let query = sb
        .from('conversations')
        .select('*')
        .eq('user_id', userId)
        .order('is_pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(limit);
      if (workspaceId) query = query.eq('workspace_id', workspaceId);
      if (q) query = query.ilike('title', `%${q}%`);
      const rows = sbOrThrow(await query, 'listConversations') as Array<Record<string, unknown>>;
      return rows.map(normConversation);
    }

    let sql = 'SELECT * FROM conversations WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (workspaceId) {
      sql += ' AND workspace_id = ?';
      params.push(workspaceId);
    }
    if (q) {
      sql += ' AND title LIKE ?';
      params.push(`%${q}%`);
    }
    sql += ' ORDER BY is_pinned DESC, updated_at DESC LIMIT ?';
    params.push(limit);
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map(normConversation);
  },

  async getConversation(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('conversations').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getConversation',
      );
      return row ? normConversation(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normConversation(row) : undefined;
  },

  async createConversation(input: {
    id?: string;
    userId: string;
    workspaceId: WorkspaceId;
    moduleId: string;
    title: string;
    routingMode: 'auto' | 'fast' | 'power';
    contextWindow: number;
    folderName?: string | null;
  }) {
    const id = input.id || uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('conversations')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            module_id: input.moduleId,
            title: input.title,
            routing_mode: input.routingMode,
            context_window: input.contextWindow,
            folder_name: input.folderName ?? null,
          })
          .select('*')
          .single(),
        'createConversation',
      );
      return normConversation(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO conversations (id, user_id, workspace_id, module_id, title, routing_mode, context_window, folder_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.moduleId, input.title, input.routingMode, input.contextWindow, input.folderName ?? null);
    return (await this.getConversation(input.userId, id))!;
  },

  async updateConversation(
    userId: string,
    id: string,
    patch: {
      title?: string;
      is_pinned?: boolean;
      routing_mode?: 'auto' | 'fast' | 'power';
      context_window?: number;
      folder_name?: string | null;
      touchUpdatedAt?: boolean;
    },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.is_pinned !== undefined) updates.is_pinned = patch.is_pinned;
      if (patch.routing_mode !== undefined) updates.routing_mode = patch.routing_mode;
      if (patch.context_window !== undefined) updates.context_window = patch.context_window;
      if (patch.folder_name !== undefined) updates.folder_name = patch.folder_name;
      if (patch.touchUpdatedAt) updates.updated_at = new Date().toISOString();
      if (Object.keys(updates).length > 0) {
        sbOrThrow(
          await sb.from('conversations').update(updates).eq('id', id).eq('user_id', userId),
          'updateConversation',
        );
      }
      return this.getConversation(userId, id);
    }

    if (patch.folder_name !== undefined) {
      db.prepare(`UPDATE conversations SET folder_name = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`).run(
        patch.folder_name,
        id,
        userId,
      );
    }
    if (
      patch.title !== undefined ||
      patch.is_pinned !== undefined ||
      patch.routing_mode !== undefined ||
      patch.context_window !== undefined ||
      patch.touchUpdatedAt
    ) {
      db.prepare(
        `UPDATE conversations
         SET title = COALESCE(?, title),
             is_pinned = COALESCE(?, is_pinned),
             routing_mode = COALESCE(?, routing_mode),
             context_window = COALESCE(?, context_window),
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      ).run(
        patch.title ?? null,
        patch.is_pinned !== undefined ? (patch.is_pinned ? 1 : 0) : null,
        patch.routing_mode ?? null,
        patch.context_window ?? null,
        id,
        userId,
      );
    }
    return this.getConversation(userId, id);
  },

  async deleteConversation(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('conversations').delete().eq('id', id).eq('user_id', userId), 'deleteConversation');
      return;
    }
    db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listMessages(userId: string, conversationId: string) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .eq('user_id', userId)
          .order('created_at', { ascending: true }),
        'listMessages',
      ) as Array<Record<string, unknown>>;
      return rows.map(normMessage);
    }
    const rows = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC')
      .all(conversationId, userId) as Array<Record<string, unknown>>;
    return rows.map(normMessage);
  },

  async listRecentContextMessages(userId: string, conversationId: string, limit: number) {
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('messages')
          .select('role, content')
          .eq('conversation_id', conversationId)
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'listRecentContextMessages',
      ) as Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
      return rows.reverse();
    }
    const rows = db
      .prepare(
        `SELECT role, content FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(conversationId, userId, limit) as Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    return rows.reverse();
  },

  async getMessage(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('messages').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getMessage',
      );
      return row ? normMessage(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM messages WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normMessage(row) : undefined;
  },

  async insertMessage(input: {
    id?: string;
    userId: string;
    conversationId: string;
    workspaceId: WorkspaceId;
    role: 'user' | 'assistant' | 'system';
    content: string;
    modelUsed?: string | null;
    providerUsed?: string | null;
    groupUsed?: ModelGroupId | null;
    inputTokens?: number;
    outputTokens?: number;
    latencyMs?: number;
    attachmentsJson?: string;
  }) {
    const id = input.id || uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('messages')
          .insert({
            id,
            user_id: input.userId,
            conversation_id: input.conversationId,
            workspace_id: input.workspaceId,
            role: input.role,
            content: input.content,
            model_used: input.modelUsed ?? null,
            provider_used: input.providerUsed ?? null,
            group_used: input.groupUsed ?? null,
            input_tokens: input.inputTokens ?? 0,
            output_tokens: input.outputTokens ?? 0,
            latency_ms: input.latencyMs ?? 0,
            attachments: parseJsonSafe(input.attachmentsJson ?? '[]', []),
          })
          .select('*')
          .single(),
        'insertMessage',
      );
      return normMessage(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO messages (id, user_id, conversation_id, workspace_id, role, content, model_used, provider_used, group_used, input_tokens, output_tokens, latency_ms, attachments)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.userId,
      input.conversationId,
      input.workspaceId,
      input.role,
      input.content,
      input.modelUsed ?? null,
      input.providerUsed ?? null,
      input.groupUsed ?? null,
      input.inputTokens ?? 0,
      input.outputTokens ?? 0,
      input.latencyMs ?? 0,
      input.attachmentsJson ?? '[]',
    );
    return (await this.getMessage(input.userId, id))!;
  },

  async updateMessage(
    userId: string,
    id: string,
    patch: { content?: string; is_favorite?: boolean; feedback?: 'up' | 'down' | null },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.content !== undefined) updates.content = patch.content;
      if (patch.is_favorite !== undefined) updates.is_favorite = patch.is_favorite;
      if (patch.feedback !== undefined) updates.feedback = patch.feedback;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(
          await sb.from('messages').update(updates).eq('id', id).eq('user_id', userId),
          'updateMessage',
        );
      }
      return this.getMessage(userId, id);
    }

    if (patch.feedback !== undefined) {
      db.prepare(`UPDATE messages SET feedback = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`).run(
        patch.feedback,
        id,
        userId,
      );
    }
    if (patch.content !== undefined || patch.is_favorite !== undefined) {
      db.prepare(
        `UPDATE messages
         SET content = COALESCE(?, content),
             is_favorite = COALESCE(?, is_favorite),
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      ).run(
        patch.content ?? null,
        patch.is_favorite !== undefined ? (patch.is_favorite ? 1 : 0) : null,
        id,
        userId,
      );
    }
    return this.getMessage(userId, id);
  },

  async deleteMessage(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('messages').delete().eq('id', id).eq('user_id', userId), 'deleteMessage');
      return;
    }
    db.prepare('DELETE FROM messages WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async deleteMessagesAfter(userId: string, conversationId: string, messageId: string): Promise<{ found: boolean; deletedCount: number }> {
    const sb = useSb();
    if (sb) {
      const target = await this.getMessage(userId, messageId);
      if (!target || target.conversation_id !== conversationId) {
        return { found: false, deletedCount: 0 };
      }
      const deleted = sbOrThrow(
        await sb
          .from('messages')
          .delete()
          .eq('conversation_id', conversationId)
          .eq('user_id', userId)
          .gt('created_at', target.created_at)
          .select('id'),
        'deleteMessagesAfter',
      ) as Array<{ id: string }>;
      return { found: true, deletedCount: deleted.length };
    }

    const target = db
      .prepare('SELECT rowid, id FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?')
      .get(messageId, conversationId, userId) as { rowid: number; id: string } | undefined;
    if (!target) {
      return { found: false, deletedCount: 0 };
    }
    const result = db
      .prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND rowid > ?')
      .run(conversationId, userId, target.rowid);
    return { found: true, deletedCount: result.changes };
  },

  async listFavoriteMessages(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let query = sb
        .from('messages')
        .select('*')
        .eq('user_id', userId)
        .eq('is_favorite', true)
        .order('created_at', { ascending: false })
        .limit(200);
      if (workspaceId) query = query.eq('workspace_id', workspaceId);
      const msgs = sbOrThrow(await query, 'listFavoriteMessages') as Array<Record<string, unknown>>;
      const convIds = Array.from(new Set(msgs.map((m) => String(m.conversation_id))));
      const titleMap = new Map<string, string>();
      if (convIds.length > 0) {
        const convs = sbOrThrow(
          await sb.from('conversations').select('id, title').in('id', convIds),
          'listFavoriteMessages:convs',
        ) as Array<{ id: string; title: string }>;
        for (const c of convs) titleMap.set(c.id, c.title);
      }
      return msgs.map((m) => ({
        ...normMessage(m),
        conversation_title: titleMap.get(String(m.conversation_id)) || null,
      }));
    }
    let sql = `
      SELECT m.*, c.title as conversation_title
      FROM messages m
      LEFT JOIN conversations c ON c.id = m.conversation_id
      WHERE m.user_id = ? AND m.is_favorite = 1`;
    const params: unknown[] = [userId];
    if (workspaceId) {
      sql += ` AND m.workspace_id = ?`;
      params.push(workspaceId);
    }
    sql += ` ORDER BY m.created_at DESC LIMIT 200`;
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...normMessage(r),
      conversation_title: r.conversation_title ? String(r.conversation_title) : null,
    }));
  },

  // --- PROJECTS & TASKS ---
  async listProjects(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('projects').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      return (sbOrThrow(await q, 'listProjects') as Array<Record<string, unknown>>).map(normProject);
    }
    const rows = workspaceId
      ? (db
          .prepare('SELECT * FROM projects WHERE user_id = ? AND workspace_id = ? ORDER BY updated_at DESC')
          .all(userId, workspaceId) as Array<Record<string, unknown>>)
      : (db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as Array<
          Record<string, unknown>
        >);
    return rows.map(normProject);
  },

  async getProject(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('projects').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getProject',
      );
      return row ? normProject(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normProject(row) : undefined;
  },

  async createProject(input: {
    userId: string;
    workspaceId: WorkspaceId;
    title: string;
    description: string;
    status: string;
    dueDate: string | null;
    aiPlan?: string | null;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('projects')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            title: input.title,
            description: input.description,
            status: input.status,
            due_date: input.dueDate || null,
            ai_plan: input.aiPlan ?? null,
          })
          .select('*')
          .single(),
        'createProject',
      );
      return normProject(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO projects (id, user_id, workspace_id, title, description, status, due_date, ai_plan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.title, input.description, input.status, input.dueDate, input.aiPlan ?? null);
    return (await this.getProject(input.userId, id))!;
  },

  async updateProject(
    userId: string,
    id: string,
    patch: { title?: string; description?: string; status?: string; due_date?: string | null; ai_plan?: string | null },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.description !== undefined) updates.description = patch.description;
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.due_date !== undefined) updates.due_date = patch.due_date || null;
      if (patch.ai_plan !== undefined) updates.ai_plan = patch.ai_plan;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('projects').update(updates).eq('id', id).eq('user_id', userId), 'updateProject');
      }
      return this.getProject(userId, id);
    }
    db.prepare(
      `UPDATE projects
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           status = COALESCE(?, status),
           due_date = COALESCE(?, due_date),
           ai_plan = COALESCE(?, ai_plan),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(patch.title ?? null, patch.description ?? null, patch.status ?? null, patch.due_date ?? null, patch.ai_plan ?? null, id, userId);
    return this.getProject(userId, id);
  },

  async deleteProject(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('projects').delete().eq('id', id).eq('user_id', userId), 'deleteProject');
      return;
    }
    db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listTasks(userId: string, filters?: { workspaceId?: WorkspaceId; projectId?: string; status?: string }) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false });
      if (filters?.workspaceId) q = q.eq('workspace_id', filters.workspaceId);
      if (filters?.projectId) q = q.eq('project_id', filters.projectId);
      if (filters?.status) q = q.eq('status', filters.status);
      return (sbOrThrow(await q, 'listTasks') as Array<Record<string, unknown>>).map(normTask);
    }
    let sql = 'SELECT * FROM tasks WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (filters?.workspaceId) {
      sql += ' AND workspace_id = ?';
      params.push(filters.workspaceId);
    }
    if (filters?.projectId) {
      sql += ' AND project_id = ?';
      params.push(filters.projectId);
    }
    if (filters?.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }
    sql += ' ORDER BY created_at DESC';
    return (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(normTask);
  },

  async getTask(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('tasks').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getTask',
      );
      return row ? normTask(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normTask(row) : undefined;
  },

  async createTask(input: {
    userId: string;
    workspaceId: WorkspaceId;
    projectId?: string | null;
    parentTaskId?: string | null;
    title: string;
    notes?: string;
    priority?: string;
    status?: string;
    dueDate?: string | null;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('tasks')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            project_id: input.projectId || null,
            parent_task_id: input.parentTaskId || null,
            title: input.title,
            notes: input.notes ?? '',
            priority: input.priority ?? 'medium',
            status: input.status ?? 'todo',
            due_date: input.dueDate || null,
          })
          .select('*')
          .single(),
        'createTask',
      );
      return normTask(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO tasks (id, user_id, workspace_id, project_id, parent_task_id, title, notes, priority, status, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.userId,
      input.workspaceId,
      input.projectId ?? null,
      input.parentTaskId ?? null,
      input.title,
      input.notes ?? '',
      input.priority ?? 'medium',
      input.status ?? 'todo',
      input.dueDate ?? null,
    );
    return (await this.getTask(input.userId, id))!;
  },

  async updateTask(
    userId: string,
    id: string,
    patch: { title?: string; notes?: string; priority?: string; status?: string; due_date?: string | null; project_id?: string | null },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.notes !== undefined) updates.notes = patch.notes;
      if (patch.priority !== undefined) updates.priority = patch.priority;
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.due_date !== undefined) updates.due_date = patch.due_date || null;
      if (patch.project_id !== undefined) updates.project_id = patch.project_id || null;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('tasks').update(updates).eq('id', id).eq('user_id', userId), 'updateTask');
      }
      return this.getTask(userId, id);
    }
    db.prepare(
      `UPDATE tasks
       SET title = COALESCE(?, title),
           notes = COALESCE(?, notes),
           priority = COALESCE(?, priority),
           status = COALESCE(?, status),
           due_date = COALESCE(?, due_date),
           project_id = COALESCE(?, project_id),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      patch.title ?? null,
      patch.notes ?? null,
      patch.priority ?? null,
      patch.status ?? null,
      patch.due_date ?? null,
      patch.project_id ?? null,
      id,
      userId,
    );
    return this.getTask(userId, id);
  },

  async deleteTask(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('tasks').delete().eq('id', id).eq('user_id', userId), 'deleteTask');
      return;
    }
    db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // --- MEMORIES ---
  async listMemories(userId: string, workspaceId?: WorkspaceId, enabledOnly = false) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('memories').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      if (enabledOnly) q = q.eq('is_enabled', true);
      return (sbOrThrow(await q, 'listMemories') as Array<Record<string, unknown>>).map(normMemory);
    }
    let sql = 'SELECT * FROM memories WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (workspaceId) {
      sql += ' AND workspace_id = ?';
      params.push(workspaceId);
    }
    if (enabledOnly) {
      sql += ' AND is_enabled = 1';
    }
    sql += ' ORDER BY updated_at DESC';
    return (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(normMemory);
  },

  async getMemory(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('memories').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getMemory',
      );
      return row ? normMemory(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normMemory(row) : undefined;
  },

  async createMemory(input: {
    userId: string;
    workspaceId: WorkspaceId;
    category: string;
    title: string;
    content: string;
    isEnabled?: boolean;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('memories')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            category: input.category,
            title: input.title,
            content: input.content,
            is_enabled: input.isEnabled ?? true,
          })
          .select('*')
          .single(),
        'createMemory',
      );
      return normMemory(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO memories (id, user_id, workspace_id, category, title, content, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.category, input.title, input.content, input.isEnabled === false ? 0 : 1);
    return (await this.getMemory(input.userId, id))!;
  },

  async updateMemory(
    userId: string,
    id: string,
    patch: { title?: string; content?: string; category?: string; is_enabled?: boolean },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.content !== undefined) updates.content = patch.content;
      if (patch.category !== undefined) updates.category = patch.category;
      if (patch.is_enabled !== undefined) updates.is_enabled = patch.is_enabled;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('memories').update(updates).eq('id', id).eq('user_id', userId), 'updateMemory');
      }
      return this.getMemory(userId, id);
    }
    db.prepare(
      `UPDATE memories
       SET title = COALESCE(?, title),
           content = COALESCE(?, content),
           category = COALESCE(?, category),
           is_enabled = COALESCE(?, is_enabled),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      patch.title ?? null,
      patch.content ?? null,
      patch.category ?? null,
      patch.is_enabled !== undefined ? (patch.is_enabled ? 1 : 0) : null,
      id,
      userId,
    );
    return this.getMemory(userId, id);
  },

  async deleteMemory(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('memories').delete().eq('id', id).eq('user_id', userId), 'deleteMemory');
      return;
    }
    db.prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async clearMemories(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('memories').delete().eq('user_id', userId);
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      sbOrThrow(await q, 'clearMemories');
      return;
    }
    if (workspaceId) {
      db.prepare('DELETE FROM memories WHERE user_id = ? AND workspace_id = ?').run(userId, workspaceId);
    } else {
      db.prepare('DELETE FROM memories WHERE user_id = ?').run(userId);
    }
  },

  // --- FILES ---
  async listFiles(userId: string, workspaceId?: WorkspaceId, q = '') {
    const sb = useSb();
    if (sb) {
      let query = sb
        .from('files')
        .select('id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (workspaceId) query = query.eq('workspace_id', workspaceId);
      if (q) query = query.or(`name.ilike.%${q}%,extracted_text.ilike.%${q}%`);
      return (sbOrThrow(await query, 'listFiles') as Array<Record<string, unknown>>).map((r) => normFile(r, false));
    }
    let sql = `SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at FROM files WHERE user_id = ?`;
    const params: unknown[] = [userId];
    if (workspaceId) {
      sql += ` AND workspace_id = ?`;
      params.push(workspaceId);
    }
    if (q) {
      sql += ` AND (name LIKE ? OR extracted_text LIKE ?)`;
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += ` ORDER BY created_at DESC`;
    return (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map((r) => normFile(r, false));
  },

  async getFile(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('files').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getFile',
      );
      return row ? (normFile(row as Record<string, unknown>, true) as ReturnType<typeof normFile> & { storage_path: string; extracted_text: string | null }) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? (normFile(row, true) as ReturnType<typeof normFile> & { storage_path: string; extracted_text: string | null }) : undefined;
  },

  async getFilesByIds(userId: string, workspaceId: WorkspaceId, ids: string[]) {
    if (ids.length === 0) return [];
    const sb = useSb();
    if (sb) {
      const rows = sbOrThrow(
        await sb
          .from('files')
          .select('id, name, mime_type, size_bytes, storage_path, extracted_text, summary')
          .eq('user_id', userId)
          .eq('workspace_id', workspaceId)
          .in('id', ids),
        'getFilesByIds',
      ) as Array<{
        id: string;
        name: string;
        mime_type: string;
        size_bytes: number;
        storage_path: string;
        extracted_text: string | null;
        summary: string | null;
      }>;
      return rows;
    }
    const placeholders = ids.map(() => '?').join(',');
    return db
      .prepare(
        `SELECT id, name, mime_type, size_bytes, storage_path, extracted_text, summary FROM files WHERE id IN (${placeholders}) AND user_id = ? AND workspace_id = ?`,
      )
      .all(...ids, userId, workspaceId) as Array<{
      id: string;
      name: string;
      mime_type: string;
      size_bytes: number;
      storage_path: string;
      extracted_text: string | null;
      summary: string | null;
    }>;
  },

  async createFile(input: {
    id: string;
    userId: string;
    workspaceId: WorkspaceId;
    name: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
    extractedText: string | null;
  }) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('files')
          .insert({
            id: input.id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            name: input.name,
            mime_type: input.mimeType,
            size_bytes: input.sizeBytes,
            storage_path: input.storagePath,
            extracted_text: input.extractedText,
          })
          .select('id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at')
          .single(),
        'createFile',
      );
      return normFile(row as Record<string, unknown>, false);
    }
    db.prepare(
      `INSERT INTO files (id, user_id, workspace_id, name, mime_type, size_bytes, storage_path, extracted_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(input.id, input.userId, input.workspaceId, input.name, input.mimeType, input.sizeBytes, input.storagePath, input.extractedText);
    return normFile(
      db
        .prepare('SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at FROM files WHERE id = ?')
        .get(input.id) as Record<string, unknown>,
      false,
    );
  },

  async updateFileSummary(userId: string, id: string, summary: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('files')
          .update({ summary })
          .eq('id', id)
          .eq('user_id', userId)
          .select('id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at')
          .single(),
        'updateFileSummary',
      );
      return normFile(row as Record<string, unknown>, false);
    }
    db.prepare(`UPDATE files SET summary = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`).run(summary, id, userId);
    return normFile(
      db
        .prepare('SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at FROM files WHERE id = ?')
        .get(id) as Record<string, unknown>,
      false,
    );
  },

  async deleteFile(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('files').delete().eq('id', id).eq('user_id', userId), 'deleteFile');
      return;
    }
    db.prepare('DELETE FROM files WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // --- AGENTS & AUTOMATION ---
  async listWorkflows(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('automation_workflows').select('*').eq('user_id', userId).order('workspace_id', { ascending: true });
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      return (sbOrThrow(await q, 'listWorkflows') as Array<Record<string, unknown>>).map(normWorkflow);
    }
    const rows = workspaceId
      ? (db
          .prepare('SELECT * FROM automation_workflows WHERE user_id = ? AND workspace_id = ? ORDER BY created_at ASC')
          .all(userId, workspaceId) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM automation_workflows WHERE user_id = ? ORDER BY workspace_id, created_at ASC')
          .all(userId) as Array<Record<string, unknown>>);
    return rows.map(normWorkflow);
  },

  async getWorkflow(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('automation_workflows').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getWorkflow',
      );
      return row ? normWorkflow(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM automation_workflows WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normWorkflow(row) : undefined;
  },

  async touchWorkflowLastRun(id: string) {
    const sb = useSb();
    if (sb) {
      await sb.from('automation_workflows').update({ last_run_at: new Date().toISOString() }).eq('id', id);
      return;
    }
    db.prepare(`UPDATE automation_workflows SET last_run_at = datetime('now') WHERE id = ?`).run(id);
  },

  async createWorkflow(input: {
    userId: string;
    workspaceId: WorkspaceId;
    title: string;
    description: string;
    promptTemplate: string;
    requiresConfirmation: boolean;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('automation_workflows')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            title: input.title,
            description: input.description,
            prompt_template: input.promptTemplate,
            requires_confirmation: input.requiresConfirmation,
          })
          .select('*')
          .single(),
        'createWorkflow',
      );
      return normWorkflow(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO automation_workflows (id, user_id, workspace_id, title, description, prompt_template, requires_confirmation)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.title, input.description, input.promptTemplate, input.requiresConfirmation ? 1 : 0);
    return (await this.getWorkflow(input.userId, id))!;
  },

  async deleteWorkflow(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('automation_workflows').delete().eq('id', id).eq('user_id', userId), 'deleteWorkflow');
      return;
    }
    db.prepare('DELETE FROM automation_workflows WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listAgentRuns(userId: string, workspaceId?: WorkspaceId) {
    const sb = useSb();
    if (sb) {
      let q = sb
        .from('agent_runs')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40);
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      return (sbOrThrow(await q, 'listAgentRuns') as Array<Record<string, unknown>>).map(normAgentRun);
    }
    const rows = workspaceId
      ? (db
          .prepare('SELECT * FROM agent_runs WHERE user_id = ? AND workspace_id = ? ORDER BY created_at DESC LIMIT 40')
          .all(userId, workspaceId) as Array<Record<string, unknown>>)
      : (db.prepare('SELECT * FROM agent_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 40').all(userId) as Array<
          Record<string, unknown>
        >);
    return rows.map(normAgentRun);
  },

  async getAgentRun(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('agent_runs').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getAgentRun',
      );
      return row ? normAgentRun(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM agent_runs WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normAgentRun(row) : undefined;
  },

  async createAgentRun(input: {
    userId: string;
    workspaceId: WorkspaceId;
    agentName: string;
    goal: string;
    stepsJson: string;
    status: string;
    resultSummary?: string | null;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('agent_runs')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            agent_name: input.agentName,
            goal: input.goal,
            steps: parseJsonSafe(input.stepsJson, []),
            status: input.status,
            result_summary: input.resultSummary ?? null,
          })
          .select('*')
          .single(),
        'createAgentRun',
      );
      return normAgentRun(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO agent_runs (id, user_id, workspace_id, agent_name, goal, steps, status, result_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.agentName, input.goal, input.stepsJson, input.status, input.resultSummary ?? null);
    return (await this.getAgentRun(input.userId, id))!;
  },

  async updateAgentRun(
    userId: string,
    id: string,
    patch: { status?: string; stepsJson?: string; resultSummary?: string | null },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.status !== undefined) updates.status = patch.status;
      if (patch.stepsJson !== undefined) updates.steps = parseJsonSafe(patch.stepsJson, []);
      if (patch.resultSummary !== undefined) updates.result_summary = patch.resultSummary;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('agent_runs').update(updates).eq('id', id).eq('user_id', userId), 'updateAgentRun');
      }
      return this.getAgentRun(userId, id);
    }
    db.prepare(
      `UPDATE agent_runs
       SET status = COALESCE(?, status),
           steps = COALESCE(?, steps),
           result_summary = COALESCE(?, result_summary),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(patch.status ?? null, patch.stepsJson ?? null, patch.resultSummary ?? null, id, userId);
    return this.getAgentRun(userId, id);
  },

  async deleteAgentRun(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('agent_runs').delete().eq('id', id).eq('user_id', userId), 'deleteAgentRun');
      return;
    }
    db.prepare('DELETE FROM agent_runs WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // --- SAVED PROMPTS ---
  async listSavedPrompts(userId: string, filters?: { workspaceId?: WorkspaceId; category?: string; q?: string }) {
    const sb = useSb();
    if (sb) {
      let query = sb
        .from('saved_prompts')
        .select('*')
        .eq('user_id', userId)
        .order('is_favorite', { ascending: false })
        .order('updated_at', { ascending: false });
      if (filters?.workspaceId) query = query.eq('workspace_id', filters.workspaceId);
      if (filters?.category && filters.category !== 'ALL') query = query.eq('category', filters.category);
      if (filters?.q) query = query.or(`title.ilike.%${filters.q}%,prompt_text.ilike.%${filters.q}%`);
      return (sbOrThrow(await query, 'listSavedPrompts') as Array<Record<string, unknown>>).map(normSavedPrompt);
    }

    let sql = 'SELECT * FROM saved_prompts WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (filters?.workspaceId) {
      sql += ' AND workspace_id = ?';
      params.push(filters.workspaceId);
    }
    if (filters?.category && filters.category !== 'ALL') {
      sql += ' AND category = ?';
      params.push(filters.category);
    }
    if (filters?.q) {
      sql += ' AND (title LIKE ? OR prompt_text LIKE ?)';
      params.push(`%${filters.q}%`, `%${filters.q}%`);
    }
    sql += ' ORDER BY is_favorite DESC, updated_at DESC';
    return (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(normSavedPrompt);
  },

  async getSavedPrompt(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('saved_prompts').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getSavedPrompt',
      );
      return row ? normSavedPrompt(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM saved_prompts WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normSavedPrompt(row) : undefined;
  },

  async createSavedPrompt(input: {
    userId: string;
    workspaceId: WorkspaceId;
    moduleId: string;
    title: string;
    promptText: string;
    category: string;
    isFavorite?: boolean;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('saved_prompts')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            module_id: input.moduleId,
            title: input.title,
            prompt_text: input.promptText,
            category: input.category,
            is_favorite: Boolean(input.isFavorite),
          })
          .select('*')
          .single(),
        'createSavedPrompt',
      );
      return normSavedPrompt(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO saved_prompts (id, user_id, workspace_id, module_id, title, prompt_text, category, is_favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.moduleId, input.title, input.promptText, input.category, input.isFavorite ? 1 : 0);
    return (await this.getSavedPrompt(input.userId, id))!;
  },

  async updateSavedPrompt(
    userId: string,
    id: string,
    patch: { title?: string; prompt_text?: string; category?: string; workspace_id?: WorkspaceId; is_favorite?: boolean },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.prompt_text !== undefined) updates.prompt_text = patch.prompt_text;
      if (patch.category !== undefined) updates.category = patch.category;
      if (patch.workspace_id !== undefined) updates.workspace_id = patch.workspace_id;
      if (patch.is_favorite !== undefined) updates.is_favorite = patch.is_favorite;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('saved_prompts').update(updates).eq('id', id).eq('user_id', userId), 'updateSavedPrompt');
      }
      return this.getSavedPrompt(userId, id);
    }
    db.prepare(
      `UPDATE saved_prompts
       SET title = COALESCE(?, title),
           prompt_text = COALESCE(?, prompt_text),
           category = COALESCE(?, category),
           workspace_id = COALESCE(?, workspace_id),
           is_favorite = COALESCE(?, is_favorite),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      patch.title ?? null,
      patch.prompt_text ?? null,
      patch.category ?? null,
      patch.workspace_id ?? null,
      patch.is_favorite !== undefined ? (patch.is_favorite ? 1 : 0) : null,
      id,
      userId,
    );
    return this.getSavedPrompt(userId, id);
  },

  async deleteSavedPrompt(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('saved_prompts').delete().eq('id', id).eq('user_id', userId), 'deleteSavedPrompt');
      return;
    }
    db.prepare('DELETE FROM saved_prompts WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // --- NOTIFICATIONS ---
  async listNotifications(userId: string, filter = 'all', limit = 60) {
    const sb = useSb();
    if (sb) {
      let q = sb
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (filter === 'unread') q = q.eq('is_read', false);
      const rows = sbOrThrow(await q, 'listNotifications') as Array<Record<string, unknown>>;
      const unreadCount = await this.getUnreadNotificationCount(userId);
      return { notifications: rows.map(normNotification), unreadCount };
    }
    let sql = 'SELECT * FROM notifications WHERE user_id = ?';
    if (filter === 'unread') sql += ' AND is_read = 0';
    sql += ' ORDER BY created_at DESC LIMIT ?';
    const rows = db.prepare(sql).all(userId, limit) as Array<Record<string, unknown>>;
    const unreadCount = await this.getUnreadNotificationCount(userId);
    return { notifications: rows.map(normNotification), unreadCount };
  },

  async getUnreadNotificationCount(userId: string): Promise<number> {
    const sb = useSb();
    if (sb) {
      const { count, error } = await sb
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false);
      if (error) throw new Error(`Supabase (getUnreadNotificationCount): ${error.message}`);
      return count || 0;
    }
    return (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(userId) as { c: number }).c;
  },

  async insertNotification(input: {
    userId: string;
    workspaceId?: WorkspaceId | null;
    type: string;
    title: string;
    message: string;
    linkPath?: string | null;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('notifications').insert({
          id,
          user_id: input.userId,
          workspace_id: input.workspaceId ?? null,
          type: input.type,
          title: input.title,
          message: input.message,
          link_path: input.linkPath ?? null,
          is_read: false,
        }),
        'insertNotification',
      );
      return;
    }
    db.prepare(
      `INSERT INTO notifications (id, user_id, workspace_id, type, title, message, link_path, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    ).run(id, input.userId, input.workspaceId ?? null, input.type, input.title, input.message, input.linkPath ?? null);
  },

  async markNotificationRead(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', userId), 'markNotificationRead');
      return;
    }
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async markAllNotificationsRead(userId: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('is_read', false),
        'markAllNotificationsRead',
      );
      return;
    }
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  },

  async deleteNotification(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('notifications').delete().eq('id', id).eq('user_id', userId), 'deleteNotification');
      return;
    }
    db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async clearNotifications(userId: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('notifications').delete().eq('user_id', userId), 'clearNotifications');
      return;
    }
    db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);
  },

  async getNotification(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb.from('notifications').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getNotification',
      );
      return row ? normNotification(row as Record<string, unknown>) : undefined;
    }
    const row = db
      .prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? normNotification(row) : undefined;
  },

  async setNotificationRead(userId: string, id: string, isRead: boolean) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(
        await sb.from('notifications').update({ is_read: isRead }).eq('id', id).eq('user_id', userId),
        'setNotificationRead',
      );
      return this.getNotification(userId, id);
    }
    db.prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?').run(isRead ? 1 : 0, id, userId);
    return this.getNotification(userId, id);
  },

  // --- SEARCH & HISTORY ---
  async listSearchHistory(userId: string, limit = 10) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('search_history')
          .select('id, query, workspace_id, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'listSearchHistory',
      );
    }
    return db
      .prepare('SELECT id, query, workspace_id, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit);
  },

  async addSearchHistory(userId: string, query: string, workspaceId: WorkspaceId | null) {
    const sb = useSb();
    if (sb) {
      await sb.from('search_history').delete().eq('user_id', userId).eq('query', query);
      await sb.from('search_history').insert({
        id: uid(),
        user_id: userId,
        query,
        workspace_id: workspaceId,
      });
      return;
    }
    db.prepare('DELETE FROM search_history WHERE user_id = ? AND query = ?').run(userId, query);
    db.prepare('INSERT INTO search_history (id, user_id, query, workspace_id) VALUES (?, ?, ?, ?)').run(
      uid(),
      userId,
      query,
      workspaceId,
    );
  },

  async clearSearchHistory(userId: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('search_history').delete().eq('user_id', userId), 'clearSearchHistory');
      return;
    }
    db.prepare('DELETE FROM search_history WHERE user_id = ?').run(userId);
  },

  async globalSearch(userId: string, q: string, ws?: WorkspaceId, category = 'all') {
    const results: Array<{
      id: string;
      category: string;
      workspace_id: WorkspaceId;
      title: string;
      snippet: string;
      link_path: string;
      created_at: string;
      meta?: Record<string, unknown>;
    }> = [];
    const sb = useSb();
    const normCat = category.toLowerCase();
    const should = (cat: string) => normCat === 'all' || normCat === cat;

    if (sb) {
      const likePattern = `%${q}%`;
      if (should('conversations')) {
        let query = sb
          .from('conversations')
          .select('id, workspace_id, title, module_id, updated_at')
          .eq('user_id', userId)
          .ilike('title', likePattern)
          .order('updated_at', { ascending: false })
          .limit(10);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:conversations') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'conversations',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: `Module: ${String(r.module_id)}`,
            link_path: `/chat?conv=${String(r.id)}`,
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('messages')) {
        let query = sb
          .from('messages')
          .select('id, conversation_id, workspace_id, content, created_at')
          .eq('user_id', userId)
          .ilike('content', likePattern)
          .order('created_at', { ascending: false })
          .limit(10);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:messages') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'messages',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: 'Chat Message',
            snippet: String(r.content).slice(0, 140),
            link_path: `/chat?conv=${String(r.conversation_id)}`,
            created_at: String(r.created_at),
          });
        }
      }
      if (should('tasks')) {
        let query = sb
          .from('tasks')
          .select('id, workspace_id, title, notes, status, updated_at')
          .eq('user_id', userId)
          .or(`title.ilike.${likePattern},notes.ilike.${likePattern}`)
          .order('updated_at', { ascending: false })
          .limit(10);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:tasks') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'tasks',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: String(r.notes || `Status: ${r.status}`).slice(0, 140),
            link_path: '/projects',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('projects')) {
        let query = sb
          .from('projects')
          .select('id, workspace_id, title, description, updated_at')
          .eq('user_id', userId)
          .or(`title.ilike.${likePattern},description.ilike.${likePattern}`)
          .order('updated_at', { ascending: false })
          .limit(8);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:projects') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'projects',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: String(r.description).slice(0, 140),
            link_path: '/projects',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('files')) {
        let query = sb
          .from('files')
          .select('id, workspace_id, name, summary, created_at')
          .eq('user_id', userId)
          .or(`name.ilike.${likePattern},summary.ilike.${likePattern},extracted_text.ilike.${likePattern}`)
          .order('created_at', { ascending: false })
          .limit(8);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:files') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'files',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.name),
            snippet: String(r.summary || 'Uploaded workspace file').slice(0, 140),
            link_path: '/files',
            created_at: String(r.created_at),
          });
        }
      }
      if (should('memories')) {
        let query = sb
          .from('memories')
          .select('id, workspace_id, title, content, updated_at')
          .eq('user_id', userId)
          .or(`title.ilike.${likePattern},content.ilike.${likePattern}`)
          .order('updated_at', { ascending: false })
          .limit(8);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:memories') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'memories',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: String(r.content).slice(0, 140),
            link_path: '/memories',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('prompts')) {
        let query = sb
          .from('saved_prompts')
          .select('id, workspace_id, title, prompt_text, updated_at')
          .eq('user_id', userId)
          .or(`title.ilike.${likePattern},prompt_text.ilike.${likePattern}`)
          .order('updated_at', { ascending: false })
          .limit(8);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:prompts') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'prompts',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: String(r.prompt_text).slice(0, 140),
            link_path: '/prompts',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('vocabulary') && (!ws || ws === 'ENG')) {
        const rows = sbOrThrow(
          await sb
            .from('vocabulary_items')
            .select('id, word, translation, example_sentence, updated_at')
            .eq('user_id', userId)
            .or(`word.ilike.${likePattern},translation.ilike.${likePattern},example_sentence.ilike.${likePattern}`)
            .limit(8),
          'search:vocab',
        ) as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'vocabulary',
            workspace_id: 'ENG',
            title: `${String(r.word)} — ${String(r.translation)}`,
            snippet: String(r.example_sentence || ''),
            link_path: '/intelligence',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('snippets') && (!ws || ws === 'CODE')) {
        const rows = sbOrThrow(
          await sb
            .from('code_snippets')
            .select('id, title, language, code, updated_at')
            .eq('user_id', userId)
            .or(`title.ilike.${likePattern},code.ilike.${likePattern},notes.ilike.${likePattern},tags.ilike.${likePattern}`)
            .limit(8),
          'search:snippets',
        ) as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'snippets',
            workspace_id: 'CODE',
            title: String(r.title),
            snippet: `${String(r.language)}: ${String(r.code).slice(0, 110)}`,
            link_path: '/intelligence',
            created_at: String(r.updated_at),
          });
        }
      }
      if (should('notes')) {
        let query = sb
          .from('workspace_notes')
          .select('id, workspace_id, title, content, updated_at')
          .eq('user_id', userId)
          .or(`title.ilike.${likePattern},content.ilike.${likePattern}`)
          .limit(8);
        if (ws) query = query.eq('workspace_id', ws);
        const rows = sbOrThrow(await query, 'search:notes') as Array<Record<string, unknown>>;
        for (const r of rows) {
          results.push({
            id: String(r.id),
            category: 'notes',
            workspace_id: String(r.workspace_id) as WorkspaceId,
            title: String(r.title),
            snippet: String(r.content).slice(0, 140),
            link_path: '/intelligence',
            created_at: String(r.updated_at),
          });
        }
      }
      return results.slice(0, 50);
    }

    // SQLite fallback search
    const like = `%${q}%`;
    const wsFilter = ws ? ' AND workspace_id = ?' : '';
    const wsArg = ws ? [ws] : [];

    if (should('conversations')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, module_id, updated_at FROM conversations
           WHERE user_id = ?${wsFilter} AND title LIKE ? ORDER BY updated_at DESC LIMIT 10`,
        )
        .all(userId, ...wsArg, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; module_id: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'conversations',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: `Module: ${r.module_id}`,
          link_path: `/chat?conv=${r.id}`,
          created_at: r.updated_at,
        });
      }
    }
    if (should('messages')) {
      const rows = db
        .prepare(
          `SELECT m.id, m.conversation_id, m.workspace_id, m.content, m.created_at, c.title as conv_title
           FROM messages m LEFT JOIN conversations c ON c.id = m.conversation_id
           WHERE m.user_id = ?${ws ? ' AND m.workspace_id = ?' : ''} AND m.content LIKE ?
           ORDER BY m.created_at DESC LIMIT 10`,
        )
        .all(userId, ...wsArg, like) as Array<{ id: string; conversation_id: string; workspace_id: WorkspaceId; content: string; created_at: string; conv_title: string | null }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'messages',
          workspace_id: r.workspace_id,
          title: r.conv_title || 'Chat Message',
          snippet: r.content.slice(0, 140),
          link_path: `/chat?conv=${r.conversation_id}`,
          created_at: r.created_at,
        });
      }
    }
    if (should('tasks')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, notes, status, updated_at FROM tasks
           WHERE user_id = ?${wsFilter} AND (title LIKE ? OR notes LIKE ?) ORDER BY updated_at DESC LIMIT 10`,
        )
        .all(userId, ...wsArg, like, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; notes: string; status: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'tasks',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.notes || `Status: ${r.status}`,
          link_path: '/projects',
          created_at: r.updated_at,
        });
      }
    }
    if (should('projects')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, description, updated_at FROM projects
           WHERE user_id = ?${wsFilter} AND (title LIKE ? OR description LIKE ?) ORDER BY updated_at DESC LIMIT 8`,
        )
        .all(userId, ...wsArg, like, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; description: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'projects',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.description.slice(0, 140),
          link_path: '/projects',
          created_at: r.updated_at,
        });
      }
    }
    if (should('files')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, name, summary, created_at FROM files
           WHERE user_id = ?${wsFilter} AND (name LIKE ? OR summary LIKE ? OR extracted_text LIKE ?) ORDER BY created_at DESC LIMIT 8`,
        )
        .all(userId, ...wsArg, like, like, like) as Array<{ id: string; workspace_id: WorkspaceId; name: string; summary: string | null; created_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'files',
          workspace_id: r.workspace_id,
          title: r.name,
          snippet: (r.summary || 'Uploaded workspace file').slice(0, 140),
          link_path: '/files',
          created_at: r.created_at,
        });
      }
    }
    if (should('memories')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, content, updated_at FROM memories
           WHERE user_id = ?${wsFilter} AND (title LIKE ? OR content LIKE ?) ORDER BY updated_at DESC LIMIT 8`,
        )
        .all(userId, ...wsArg, like, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; content: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'memories',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.content.slice(0, 140),
          link_path: '/memories',
          created_at: r.updated_at,
        });
      }
    }
    if (should('prompts')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, prompt_text, updated_at FROM saved_prompts
           WHERE user_id = ?${wsFilter} AND (title LIKE ? OR prompt_text LIKE ?) ORDER BY updated_at DESC LIMIT 8`,
        )
        .all(userId, ...wsArg, like, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; prompt_text: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'prompts',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.prompt_text.slice(0, 140),
          link_path: '/prompts',
          created_at: r.updated_at,
        });
      }
    }
    if (should('vocabulary') && (!ws || ws === 'ENG')) {
      const rows = db
        .prepare(
          `SELECT id, word, translation, example_sentence, updated_at FROM vocabulary_items
           WHERE user_id = ? AND (word LIKE ? OR translation LIKE ? OR example_sentence LIKE ?) LIMIT 8`,
        )
        .all(userId, like, like, like) as Array<{ id: string; word: string; translation: string; example_sentence: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'vocabulary',
          workspace_id: 'ENG',
          title: `${r.word} — ${r.translation}`,
          snippet: r.example_sentence || '',
          link_path: '/intelligence',
          created_at: r.updated_at,
        });
      }
    }
    if (should('snippets') && (!ws || ws === 'CODE')) {
      const rows = db
        .prepare(
          `SELECT id, title, language, code, updated_at FROM code_snippets
           WHERE user_id = ? AND (title LIKE ? OR code LIKE ? OR notes LIKE ? OR tags LIKE ?) LIMIT 8`,
        )
        .all(userId, like, like, like, like) as Array<{ id: string; title: string; language: string; code: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'snippets',
          workspace_id: 'CODE',
          title: r.title,
          snippet: `${r.language}: ${r.code.slice(0, 110)}`,
          link_path: '/intelligence',
          created_at: r.updated_at,
        });
      }
    }
    if (should('notes')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, content, updated_at FROM workspace_notes
           WHERE user_id = ?${wsFilter} AND (title LIKE ? OR content LIKE ?) LIMIT 8`,
        )
        .all(userId, ...wsArg, like, like) as Array<{ id: string; workspace_id: WorkspaceId; title: string; content: string; updated_at: string }>;
      for (const r of rows) {
        results.push({
          id: r.id,
          category: 'notes',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.content.slice(0, 140),
          link_path: '/intelligence',
          created_at: r.updated_at,
        });
      }
    }

    return results.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  },

  // --- WORKSPACE INTELLIGENCE ---
  async listVocabulary(userId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('vocabulary_items')
          .select('*')
          .eq('user_id', userId)
          .order('next_review_at', { ascending: true })
          .order('created_at', { ascending: false }),
        'listVocabulary',
      );
    }
    return db.prepare('SELECT * FROM vocabulary_items WHERE user_id = ? ORDER BY next_review_at ASC, created_at DESC').all(userId);
  },

  async getVocabulary(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb.from('vocabulary_items').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getVocabulary',
      ) as Record<string, unknown> | null;
    }
    return (db.prepare('SELECT * FROM vocabulary_items WHERE id = ? AND user_id = ?').get(id, userId) as Record<string, unknown> | undefined) ?? null;
  },

  async createVocabulary(input: {
    userId: string;
    word: string;
    translation: string;
    partOfSpeech: string;
    ipa: string;
    exampleSentence: string;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('vocabulary_items')
          .insert({
            id,
            user_id: input.userId,
            word: input.word,
            translation: input.translation,
            part_of_speech: input.partOfSpeech,
            ipa: input.ipa,
            example_sentence: input.exampleSentence,
          })
          .select('*')
          .single(),
        'createVocabulary',
      );
    }
    db.prepare(
      `INSERT INTO vocabulary_items (id, user_id, word, translation, part_of_speech, ipa, example_sentence)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.word, input.translation, input.partOfSpeech, input.ipa, input.exampleSentence);
    return this.getVocabulary(input.userId, id);
  },

  async updateVocabulary(
    userId: string,
    id: string,
    patch: {
      mastery_level?: number;
      review_count?: number;
      next_review_at?: string;
      word?: string;
      translation?: string;
      example_sentence?: string;
    },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.mastery_level !== undefined) updates.mastery_level = patch.mastery_level;
      if (patch.review_count !== undefined) updates.review_count = patch.review_count;
      if (patch.next_review_at !== undefined) updates.next_review_at = patch.next_review_at;
      if (patch.word !== undefined) updates.word = patch.word;
      if (patch.translation !== undefined) updates.translation = patch.translation;
      if (patch.example_sentence !== undefined) updates.example_sentence = patch.example_sentence;
      if (Object.keys(updates).length > 0) {
        sbOrThrow(await sb.from('vocabulary_items').update(updates).eq('id', id).eq('user_id', userId), 'updateVocabulary');
      }
      return this.getVocabulary(userId, id);
    }
    db.prepare(
      `UPDATE vocabulary_items
       SET mastery_level = COALESCE(?, mastery_level),
           review_count = COALESCE(?, review_count),
           next_review_at = COALESCE(?, next_review_at),
           word = COALESCE(?, word),
           translation = COALESCE(?, translation),
           example_sentence = COALESCE(?, example_sentence),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      patch.mastery_level ?? null,
      patch.review_count ?? null,
      patch.next_review_at ?? null,
      patch.word ?? null,
      patch.translation ?? null,
      patch.example_sentence ?? null,
      id,
      userId,
    );
    return this.getVocabulary(userId, id);
  },

  async deleteVocabulary(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('vocabulary_items').delete().eq('id', id).eq('user_id', userId), 'deleteVocabulary');
      return;
    }
    db.prepare('DELETE FROM vocabulary_items WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listSnippets(userId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb.from('code_snippets').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
        'listSnippets',
      );
    }
    return db.prepare('SELECT * FROM code_snippets WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  },

  async createSnippet(input: { userId: string; title: string; language: string; code: string; notes: string; tags: string }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('code_snippets')
          .insert({
            id,
            user_id: input.userId,
            title: input.title,
            language: input.language,
            code: input.code,
            notes: input.notes,
            tags: input.tags,
          })
          .select('*')
          .single(),
        'createSnippet',
      );
    }
    db.prepare(
      `INSERT INTO code_snippets (id, user_id, title, language, code, notes, tags) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.title, input.language, input.code, input.notes, input.tags);
    return db.prepare('SELECT * FROM code_snippets WHERE id = ?').get(id);
  },

  async updateSnippet(userId: string, id: string, patch: { title?: string; language?: string; code?: string; notes?: string; tags?: string }) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.language !== undefined) updates.language = patch.language;
      if (patch.code !== undefined) updates.code = patch.code;
      if (patch.notes !== undefined) updates.notes = patch.notes;
      if (patch.tags !== undefined) updates.tags = patch.tags;
      return sbOrThrow(
        await sb.from('code_snippets').update(updates).eq('id', id).eq('user_id', userId).select('*').maybeSingle(),
        'updateSnippet',
      );
    }
    db.prepare(
      `UPDATE code_snippets
       SET title = COALESCE(?, title),
           language = COALESCE(?, language),
           code = COALESCE(?, code),
           notes = COALESCE(?, notes),
           tags = COALESCE(?, tags),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(patch.title ?? null, patch.language ?? null, patch.code ?? null, patch.notes ?? null, patch.tags ?? null, id, userId);
    return db.prepare('SELECT * FROM code_snippets WHERE id = ?').get(id);
  },

  async deleteSnippet(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('code_snippets').delete().eq('id', id).eq('user_id', userId), 'deleteSnippet');
      return;
    }
    db.prepare('DELETE FROM code_snippets WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listNotes(userId: string, workspaceId?: WorkspaceId, noteType?: string) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('workspace_notes').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
      if (workspaceId) q = q.eq('workspace_id', workspaceId);
      if (noteType) q = q.eq('note_type', noteType);
      return (sbOrThrow(await q, 'listNotes') as Array<Record<string, unknown>>).map(normWorkspaceNote);
    }
    let sql = 'SELECT * FROM workspace_notes WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (workspaceId) {
      sql += ' AND workspace_id = ?';
      params.push(workspaceId);
    }
    if (noteType) {
      sql += ' AND note_type = ?';
      params.push(noteType);
    }
    sql += ' ORDER BY updated_at DESC';
    return (db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(normWorkspaceNote);
  },

  async createNote(input: {
    userId: string;
    workspaceId: WorkspaceId;
    noteType: string;
    title: string;
    content: string;
    metadataJson: string;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      const row = sbOrThrow(
        await sb
          .from('workspace_notes')
          .insert({
            id,
            user_id: input.userId,
            workspace_id: input.workspaceId,
            note_type: input.noteType,
            title: input.title,
            content: input.content,
            metadata_json: parseJsonSafe(input.metadataJson, {}),
          })
          .select('*')
          .single(),
        'createNote',
      );
      return normWorkspaceNote(row as Record<string, unknown>);
    }
    db.prepare(
      `INSERT INTO workspace_notes (id, user_id, workspace_id, note_type, title, content, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.userId, input.workspaceId, input.noteType, input.title, input.content, input.metadataJson);
    return normWorkspaceNote(db.prepare('SELECT * FROM workspace_notes WHERE id = ?').get(id) as Record<string, unknown>);
  },

  async updateNote(userId: string, id: string, patch: { title?: string; content?: string; metadata_json?: string }) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.content !== undefined) updates.content = patch.content;
      if (patch.metadata_json !== undefined) updates.metadata_json = parseJsonSafe(patch.metadata_json, {});
      const row = sbOrThrow(
        await sb.from('workspace_notes').update(updates).eq('id', id).eq('user_id', userId).select('*').maybeSingle(),
        'updateNote',
      );
      return row ? normWorkspaceNote(row as Record<string, unknown>) : undefined;
    }
    db.prepare(
      `UPDATE workspace_notes
       SET title = COALESCE(?, title),
           content = COALESCE(?, content),
           metadata_json = COALESCE(?, metadata_json),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(patch.title ?? null, patch.content ?? null, patch.metadata_json ?? null, id, userId);
    const row = db.prepare('SELECT * FROM workspace_notes WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? normWorkspaceNote(row) : undefined;
  },

  async deleteNote(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('workspace_notes').delete().eq('id', id).eq('user_id', userId), 'deleteNote');
      return;
    }
    db.prepare('DELETE FROM workspace_notes WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listResearchCollections(userId: string) {
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb.from('research_collections').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
        'listResearchCollections',
      );
    }
    return db.prepare('SELECT * FROM research_collections WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  },

  async createResearchCollection(input: { userId: string; title: string; description: string }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('research_collections')
          .insert({ id, user_id: input.userId, title: input.title, description: input.description })
          .select('*')
          .single(),
        'createResearchCollection',
      );
    }
    db.prepare('INSERT INTO research_collections (id, user_id, title, description) VALUES (?, ?, ?, ?)').run(
      id,
      input.userId,
      input.title,
      input.description,
    );
    return db.prepare('SELECT * FROM research_collections WHERE id = ?').get(id);
  },

  async deleteResearchCollection(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('research_collections').delete().eq('id', id).eq('user_id', userId), 'deleteResearchCollection');
      return;
    }
    db.prepare('DELETE FROM research_collections WHERE id = ? AND user_id = ?').run(id, userId);
  },

  async listResearchSources(userId: string, collectionId?: string) {
    const sb = useSb();
    if (sb) {
      let q = sb.from('research_sources').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
      if (collectionId) q = q.eq('collection_id', collectionId);
      return sbOrThrow(await q, 'listResearchSources');
    }
    return collectionId
      ? db
          .prepare('SELECT * FROM research_sources WHERE user_id = ? AND collection_id = ? ORDER BY updated_at DESC')
          .all(userId, collectionId)
      : db.prepare('SELECT * FROM research_sources WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  },

  async createResearchSource(input: {
    userId: string;
    collectionId: string | null;
    title: string;
    author: string;
    sourceUrl: string;
    credibilityNote: string;
    annotation: string;
    citationText: string;
  }) {
    const id = uid();
    const sb = useSb();
    if (sb) {
      return sbOrThrow(
        await sb
          .from('research_sources')
          .insert({
            id,
            user_id: input.userId,
            collection_id: input.collectionId,
            title: input.title,
            author: input.author,
            source_url: input.sourceUrl,
            credibility_note: input.credibilityNote,
            annotation: input.annotation,
            citation_text: input.citationText,
          })
          .select('*')
          .single(),
        'createResearchSource',
      );
    }
    db.prepare(
      `INSERT INTO research_sources (id, user_id, collection_id, title, author, source_url, credibility_note, annotation, citation_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.userId,
      input.collectionId,
      input.title,
      input.author,
      input.sourceUrl,
      input.credibilityNote,
      input.annotation,
      input.citationText,
    );
    return db.prepare('SELECT * FROM research_sources WHERE id = ?').get(id);
  },

  async updateResearchSource(
    userId: string,
    id: string,
    patch: { title?: string; credibility_note?: string; annotation?: string; citation_text?: string },
  ) {
    const sb = useSb();
    if (sb) {
      const updates: Record<string, unknown> = {};
      if (patch.title !== undefined) updates.title = patch.title;
      if (patch.credibility_note !== undefined) updates.credibility_note = patch.credibility_note;
      if (patch.annotation !== undefined) updates.annotation = patch.annotation;
      if (patch.citation_text !== undefined) updates.citation_text = patch.citation_text;
      if (Object.keys(updates).length > 0) {
        return sbOrThrow(
          await sb.from('research_sources').update(updates).eq('id', id).eq('user_id', userId).select('*').maybeSingle(),
          'updateResearchSource',
        );
      }
      return sbOrThrow(
        await sb.from('research_sources').select('*').eq('id', id).eq('user_id', userId).maybeSingle(),
        'getResearchSource',
      );
    }
    db.prepare(
      `UPDATE research_sources
       SET title = COALESCE(?, title),
           credibility_note = COALESCE(?, credibility_note),
           annotation = COALESCE(?, annotation),
           citation_text = COALESCE(?, citation_text),
           updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      patch.title ?? null,
      patch.credibility_note ?? null,
      patch.annotation ?? null,
      patch.citation_text ?? null,
      id,
      userId,
    );
    return db.prepare('SELECT * FROM research_sources WHERE id = ? AND user_id = ?').get(id, userId);
  },

  async deleteResearchSource(userId: string, id: string) {
    const sb = useSb();
    if (sb) {
      sbOrThrow(await sb.from('research_sources').delete().eq('id', id).eq('user_id', userId), 'deleteResearchSource');
      return;
    }
    db.prepare('DELETE FROM research_sources WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // --- EXPORT ---
  async exportUserBundle(userId: string) {
    const [
      profile,
      settings,
      workspaces,
      workspace_models,
      conversations,
      projects,
      tasks,
      memories,
      saved_prompts,
      notifications,
      vocabulary_items,
      code_snippets,
      workspace_notes,
      research_collections,
      research_sources,
    ] = await Promise.all([
      this.getProfile(userId),
      this.getUserSettings(userId),
      this.listWorkspaces(),
      this.listWorkspaceModels(userId),
      (async () => {
        const sb = useSb();
        if (sb) {
          return (sbOrThrow(await sb.from('conversations').select('*').eq('user_id', userId), 'export:conversations') as Array<Record<string, unknown>>).map(normConversation);
        }
        return (db.prepare('SELECT * FROM conversations WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>).map(normConversation);
      })(),
      this.listProjects(userId),
      this.listTasks(userId),
      this.listMemories(userId),
      this.listSavedPrompts(userId),
      this.listNotifications(userId, 'all', 200),
      this.listVocabulary(userId),
      this.listSnippets(userId),
      this.listNotes(userId),
      this.listResearchCollections(userId),
      this.listResearchSources(userId),
    ]);

    const messages = await (async () => {
      const sb = useSb();
      if (sb) {
        return (sbOrThrow(await sb.from('messages').select('*').eq('user_id', userId), 'export:messages') as Array<Record<string, unknown>>).map(normMessage);
      }
      return (db.prepare('SELECT * FROM messages WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>).map(normMessage);
    })();

    return {
      exportedAt: new Date().toISOString(),
      primaryUserId: PRIMARY_USER_ID,
      profile,
      settings,
      workspaces,
      workspace_models,
      conversations,
      messages,
      projects,
      tasks,
      memories,
      saved_prompts,
      notifications: notifications.notifications,
      vocabulary_items,
      code_snippets,
      workspace_notes,
      research_collections,
      research_sources,
    };
  },
};
