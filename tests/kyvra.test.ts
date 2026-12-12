import { beforeAll, describe, expect, it } from 'vitest';
import {
  hashAccessKey,
  mintSessionToken,
  revokeSessionToken,
  verifyHashedKey,
  verifySessionToken,
} from '../server/auth';
import {
  classifyProviderError,
  classifyTaskComplexity,
  NonRetryableProviderError,
} from '../server/ai-gateway';
import { db, initDatabase, PRIMARY_USER_ID, uid } from '../server/db';
import { createNotification } from '../server/notifications';

beforeAll(() => {
  initDatabase();
});

describe('KYVRA Security & Access Authentication', () => {
  it('hashes and verifies access keys using scrypt', () => {
    const hash = hashAccessKey('kyvra-secret-pass-2026');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(verifyHashedKey('kyvra-secret-pass-2026', hash)).toBe(true);
    expect(verifyHashedKey('wrong-pass', hash)).toBe(false);
  });

  it('mints, verifies, rejects tampered, and revokes HMAC session tokens', async () => {
    const session = await mintSessionToken(PRIMARY_USER_ID, 'CODE');
    const verified = await verifySessionToken(session.token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe(PRIMARY_USER_ID);
    expect(verified?.targetWorkspace).toBe('CODE');

    const tampered = session.token.slice(0, -3) + 'xxx';
    expect(await verifySessionToken(tampered)).toBeNull();

    await revokeSessionToken(verified!.tokenId);
    expect(await verifySessionToken(session.token)).toBeNull();
  });
});

describe('KYVRA Smart AI Task Router & Error Classification', () => {
  it('routes lightweight greetings and short lookups to FAST AI', () => {
    const res = classifyTaskComplexity('Hello!', 'ENG', 'auto', false);
    expect(res.group).toBe('FAST');
  });

  it('routes complex architecture and analysis prompts to POWER AI', () => {
    const res = classifyTaskComplexity(
      'Design a normalized PostgreSQL schema and TypeScript REST API architecture for multi-tenant analytics.',
      'CODE',
      'auto',
      false,
    );
    expect(res.group).toBe('POWER');
  });

  it('honors manual POWER mode without downgrading short prompts', () => {
    const res = classifyTaskComplexity('Hi', 'BIZ', 'power', false);
    expect(res.group).toBe('POWER');
  });

  it('routes file-attached requests to POWER AI', () => {
    const res = classifyTaskComplexity('Summarize this.', 'RESEARCH', 'auto', true);
    expect(res.group).toBe('POWER');
  });

  it('classifies HTTP 401/403/404 stream errors as non-retryable while preserving transient 503', () => {
    const authErr = classifyProviderError(new Error('HTTP 403 Forbidden from upstream'));
    expect(authErr).toBeInstanceOf(NonRetryableProviderError);
    expect((authErr as NonRetryableProviderError).statusCode).toBe(403);

    const transient = classifyProviderError(new Error('HTTP 503 Service Unavailable'));
    expect(transient).not.toBeInstanceOf(NonRetryableProviderError);
  });
});

describe('KYVRA 2.0 Database Schema, Isolation, Branching & Intelligence Tables', () => {
  it('creates all 28 relational tables and seeds 4 workspaces + 20 model slots', () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    const names = new Set(tables.map((t) => t.name));

    const expectedTables = [
      'profiles',
      'workspaces',
      'access_credentials',
      'user_sessions',
      'conversations',
      'messages',
      'projects',
      'tasks',
      'memories',
      'providers',
      'model_groups',
      'models',
      'workspace_models',
      'usage_logs',
      'provider_health',
      'user_settings',
      'files',
      'agent_runs',
      'automation_workflows',
      'saved_prompts',
      'analytics_daily',
      'notifications',
      'search_history',
      'vocabulary_items',
      'code_snippets',
      'workspace_notes',
      'research_collections',
      'research_sources',
    ];

    for (const t of expectedTables) {
      expect(names.has(t)).toBe(true);
    }

    const workspaces = db.prepare('SELECT id FROM workspaces').all() as Array<{ id: string }>;
    expect(workspaces.map((w) => w.id).sort()).toEqual(['BIZ', 'CODE', 'ENG', 'RESEARCH']);

    const powerSlots = db.prepare("SELECT COUNT(*) as c FROM models WHERE group_id = 'POWER'").get() as { c: number };
    const fastSlots = db.prepare("SELECT COUNT(*) as c FROM models WHERE group_id = 'FAST'").get() as { c: number };
    expect(powerSlots.c).toBe(10);
    expect(fastSlots.c).toBe(10);
  });

  it('adds KYVRA 2.0 columns on conversations, messages, and saved_prompts', () => {
    const convCols = (db.prepare('PRAGMA table_info(conversations)').all() as Array<{ name: string }>).map((c) => c.name);
    const msgCols = (db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>).map((c) => c.name);
    const promptCols = (db.prepare('PRAGMA table_info(saved_prompts)').all() as Array<{ name: string }>).map(
      (c) => c.name,
    );

    expect(convCols).toContain('folder_name');
    expect(msgCols).toContain('feedback');
    expect(promptCols).toContain('category');
    expect(promptCols).toContain('is_favorite');
  });

  it('enforces workspace isolation between ENG and CODE memories', () => {
    const engId = uid();
    const codeId = uid();
    db.prepare(
      `INSERT INTO memories (id, user_id, workspace_id, category, title, content) VALUES (?, ?, 'ENG', 'preference', 'ENG Only', 'IELTS target 8.0')`,
    ).run(engId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO memories (id, user_id, workspace_id, category, title, content) VALUES (?, ?, 'CODE', 'preference', 'CODE Only', 'Prefer TypeScript strict mode')`,
    ).run(codeId, PRIMARY_USER_ID);

    const engMemories = db
      .prepare(`SELECT title FROM memories WHERE user_id = ? AND workspace_id = 'ENG'`)
      .all(PRIMARY_USER_ID) as Array<{ title: string }>;
    expect(engMemories.some((m) => m.title === 'ENG Only')).toBe(true);
    expect(engMemories.some((m) => m.title === 'CODE Only')).toBe(false);

    db.prepare('DELETE FROM memories WHERE id IN (?, ?)').run(engId, codeId);
  });

  it('prunes edited conversation branch deterministically and persists favorites & feedback', () => {
    const convId = uid();
    const m1 = uid();
    const m2 = uid();
    const m3 = uid();

    db.prepare(
      `INSERT INTO conversations (id, user_id, workspace_id, module_id, title, folder_name) VALUES (?, ?, 'RESEARCH', 'chat', 'Branch Test', 'Papers')`,
    ).run(convId, PRIMARY_USER_ID);

    db.prepare(
      `INSERT INTO messages (id, user_id, conversation_id, workspace_id, role, content, is_favorite, feedback) VALUES (?, ?, ?, 'RESEARCH', 'user', 'First Q', 0, NULL)`,
    ).run(m1, PRIMARY_USER_ID, convId);
    db.prepare(
      `INSERT INTO messages (id, user_id, conversation_id, workspace_id, role, content, is_favorite, feedback) VALUES (?, ?, ?, 'RESEARCH', 'assistant', 'Pinned A', 1, 'up')`,
    ).run(m2, PRIMARY_USER_ID, convId);
    db.prepare(
      `INSERT INTO messages (id, user_id, conversation_id, workspace_id, role, content, is_favorite, feedback) VALUES (?, ?, ?, 'RESEARCH', 'user', 'Second Q', 0, NULL)`,
    ).run(m3, PRIMARY_USER_ID, convId);

    const favs = db
      .prepare(`SELECT id, feedback FROM messages WHERE user_id = ? AND workspace_id = 'RESEARCH' AND is_favorite = 1`)
      .all(PRIMARY_USER_ID) as Array<{ id: string; feedback: string | null }>;
    expect(favs.some((f) => f.id === m2 && f.feedback === 'up')).toBe(true);

    const target = db.prepare('SELECT rowid FROM messages WHERE id = ?').get(m1) as { rowid: number };
    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND rowid > ?').run(
      convId,
      PRIMARY_USER_ID,
      target.rowid,
    );

    const remaining = db
      .prepare('SELECT id FROM messages WHERE conversation_id = ?')
      .all(convId) as Array<{ id: string }>;
    expect(remaining.map((r) => r.id)).toEqual([m1]);

    db.prepare('DELETE FROM conversations WHERE id = ?').run(convId);
  });

  it('supports parent_task_id subtasks with cascade delete', () => {
    const parentId = uid();
    const childId = uid();
    db.prepare(
      `INSERT INTO tasks (id, user_id, workspace_id, title, priority, status) VALUES (?, ?, 'BIZ', 'Parent Milestone', 'high', 'in_progress')`,
    ).run(parentId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO tasks (id, user_id, workspace_id, parent_task_id, title, priority, status) VALUES (?, ?, 'BIZ', ?, 'Subtask Item', 'medium', 'todo')`,
    ).run(childId, PRIMARY_USER_ID, parentId);

    const children = db.prepare('SELECT id FROM tasks WHERE parent_task_id = ?').all(parentId) as Array<{ id: string }>;
    expect(children.map((c) => c.id)).toEqual([childId]);

    db.prepare('DELETE FROM tasks WHERE id = ?').run(parentId);
    const afterCascade = db.prepare('SELECT id FROM tasks WHERE id = ?').get(childId);
    expect(afterCascade).toBeUndefined();
  });

  it('persists real notifications only when notifications_enabled is 1', async () => {
    const titlePrefix = `TestNotif-${uid()}`;
    const original = db
      .prepare('SELECT notifications_enabled FROM user_settings WHERE user_id = ?')
      .get(PRIMARY_USER_ID) as { notifications_enabled: number };

    try {
      db.prepare('UPDATE user_settings SET notifications_enabled = 1 WHERE user_id = ?').run(PRIMARY_USER_ID);
      await createNotification({
        userId: PRIMARY_USER_ID,
        workspaceId: 'CODE',
        type: 'task_completed',
        title: `${titlePrefix}-on`,
        message: 'Task done test.',
        linkPath: '/projects',
      });
      const enabledRow = db
        .prepare('SELECT id FROM notifications WHERE user_id = ? AND title = ?')
        .get(PRIMARY_USER_ID, `${titlePrefix}-on`);
      expect(enabledRow).toBeDefined();

      db.prepare('UPDATE user_settings SET notifications_enabled = 0 WHERE user_id = ?').run(PRIMARY_USER_ID);
      await createNotification({
        userId: PRIMARY_USER_ID,
        workspaceId: 'CODE',
        type: 'task_completed',
        title: `${titlePrefix}-off`,
        message: 'Should be suppressed.',
      });
      const disabledRow = db
        .prepare('SELECT id FROM notifications WHERE user_id = ? AND title = ?')
        .get(PRIMARY_USER_ID, `${titlePrefix}-off`);
      expect(disabledRow).toBeUndefined();
    } finally {
      db.prepare('UPDATE user_settings SET notifications_enabled = ? WHERE user_id = ?').run(
        original.notifications_enabled,
        PRIMARY_USER_ID,
      );
      db.prepare('DELETE FROM notifications WHERE user_id = ? AND title LIKE ?').run(
        PRIMARY_USER_ID,
        `${titlePrefix}%`,
      );
    }
  });

  it('stores and cascades workspace intelligence records (vocabulary, snippets, notes, research)', () => {
    const vocabId = uid();
    const snippetId = uid();
    const noteId = uid();
    const colId = uid();
    const sourceId = uid();

    db.prepare(
      `INSERT INTO vocabulary_items (id, user_id, word, translation, part_of_speech, mastery_level) VALUES (?, ?, 'ubiquitous', 'Present everywhere', 'adjective', 2)`,
    ).run(vocabId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO code_snippets (id, user_id, title, language, code, tags) VALUES (?, ?, 'Debounce Hook', 'typescript', 'export const x = 1;', 'hooks')`,
    ).run(snippetId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO workspace_notes (id, user_id, workspace_id, note_type, title, content) VALUES (?, ?, 'BIZ', 'bmc_value', 'Value Proposition', 'Unified personal AI')`,
    ).run(noteId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO research_collections (id, user_id, title, description) VALUES (?, ?, 'LLM Routing Study', 'Latency benchmarks')`,
    ).run(colId, PRIMARY_USER_ID);
    db.prepare(
      `INSERT INTO research_sources (id, user_id, collection_id, title, author, credibility_note) VALUES (?, ?, ?, 'Primary Benchmark Paper', 'KYVRA Lab', 'Peer-reviewed')`,
    ).run(sourceId, PRIMARY_USER_ID, colId);

    const sources = db
      .prepare('SELECT id FROM research_sources WHERE collection_id = ?')
      .all(colId) as Array<{ id: string }>;
    expect(sources.map((s) => s.id)).toEqual([sourceId]);

    db.prepare('DELETE FROM research_collections WHERE id = ?').run(colId);
    const cascadedSource = db.prepare('SELECT id FROM research_sources WHERE id = ?').get(sourceId);
    expect(cascadedSource).toBeUndefined();

    db.prepare('DELETE FROM vocabulary_items WHERE id = ?').run(vocabId);
    db.prepare('DELETE FROM code_snippets WHERE id = ?').run(snippetId);
    db.prepare('DELETE FROM workspace_notes WHERE id = ?').run(noteId);
  });
});
