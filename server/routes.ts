import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import {
  authRateLimit,
  createInitialMasterKey,
  getAuthBootstrapStatus,
  hashAccessKey,
  mintSessionToken,
  requireAuth,
  revokeSessionToken,
  validateCredential,
} from './auth.js';
import {
  classifyTaskComplexity,
  executeGatewayStream,
  isProviderSecretConfigured,
  runOneShotAI,
  testProviderConnection,
  type ImageAttachment,
} from './ai-gateway.js';
import { db, PRIMARY_USER_ID, uid, type WorkspaceId } from './db.js';
import { createNotification } from './notifications.js';
import { checkSupabaseConnection, resetSupabaseClientCache } from './supabase.js';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_ROOT)) {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

const WorkspaceSchema = z.enum(['ENG', 'CODE', 'BIZ', 'RESEARCH']);

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file.bin';
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // --- HEALTH ---
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'kyvra-gateway', timestamp: new Date().toISOString() });
  });

  // --- AUTHENTICATION ---
  router.get('/auth/status', (_req, res) => {
    res.json(getAuthBootstrapStatus());
  });

  router.post('/auth/setup', authRateLimit, (req, res) => {
    const parsed = z
      .object({
        accessKey: z.string().min(6).max(128),
        defaultWorkspace: WorkspaceSchema.optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Access key must be at least 6 characters.' });
      return;
    }

    const ws = parsed.data.defaultWorkspace || 'ENG';
    const result = createInitialMasterKey(parsed.data.accessKey, ws);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }

    const session = mintSessionToken(PRIMARY_USER_ID, ws);
    const profile = db.prepare('SELECT id, email, display_name, avatar_url, default_workspace FROM profiles WHERE id = ?').get(PRIMARY_USER_ID);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      targetWorkspace: ws,
      user: profile,
    });
  });

  router.post('/auth/login', authRateLimit, (req, res) => {
    const parsed = z.object({ accessKey: z.string().min(1).max(256) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter your access key.' });
      return;
    }

    const check = validateCredential(parsed.data.accessKey);
    if (!check.valid || !check.userId) {
      res.status(401).json({ error: 'Invalid access key. Access denied.' });
      return;
    }

    const targetWorkspace = check.targetWorkspace || 'ENG';
    const session = mintSessionToken(check.userId, targetWorkspace);
    const profile = db
      .prepare('SELECT id, email, display_name, avatar_url, default_workspace FROM profiles WHERE id = ?')
      .get(check.userId);

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      targetWorkspace,
      user: profile,
    });
  });

  router.post('/auth/logout', requireAuth, (req, res) => {
    if (req.auth) {
      revokeSessionToken(req.auth.tokenId);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const profile = db
      .prepare('SELECT id, email, display_name, avatar_url, default_workspace FROM profiles WHERE id = ?')
      .get(userId);
    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    res.json({
      user: profile,
      settings,
      targetWorkspace: req.auth!.targetWorkspace,
      expiresAt: req.auth!.expiresAt,
    });
  });

  router.get('/auth/credentials', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT id, label, target_workspace, is_active, last_used_at, expires_at, created_at
         FROM access_credentials WHERE user_id = ? ORDER BY created_at DESC`,
      )
      .all(req.auth!.userId);
    res.json({ credentials: rows });
  });

  router.post('/auth/credentials', requireAuth, (req, res) => {
    const parsed = z
      .object({
        label: z.string().min(1).max(80),
        accessKey: z.string().min(6).max(128),
        targetWorkspace: WorkspaceSchema.nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a label and an access key of at least 6 characters.' });
      return;
    }
    const id = uid();
    db.prepare(
      `INSERT INTO access_credentials (id, user_id, label, key_hash, target_workspace, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
    ).run(id, req.auth!.userId, parsed.data.label, hashAccessKey(parsed.data.accessKey), parsed.data.targetWorkspace ?? null);
    res.status(201).json({ id, label: parsed.data.label, target_workspace: parsed.data.targetWorkspace ?? null });
  });

  router.delete('/auth/credentials/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM access_credentials WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  // --- WORKSPACES ---
  router.get('/workspaces', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const workspaces = db.prepare('SELECT * FROM workspaces ORDER BY CASE id WHEN "ENG" THEN 1 WHEN "CODE" THEN 2 WHEN "BIZ" THEN 3 ELSE 4 END').all();
    const prefs = db.prepare('SELECT * FROM workspace_models WHERE user_id = ?').all(userId) as Array<{
      workspace_id: WorkspaceId;
      preferred_power_model_id: string | null;
      preferred_fast_model_id: string | null;
      default_routing_mode: 'auto' | 'fast' | 'power';
      system_prompt_override: string | null;
      context_window: number;
    }>;

    const counts = db
      .prepare(
        `SELECT w.id as workspace_id,
          (SELECT COUNT(*) FROM conversations c WHERE c.user_id = ? AND c.workspace_id = w.id) as conversations,
          (SELECT COUNT(*) FROM tasks t WHERE t.user_id = ? AND t.workspace_id = w.id AND t.status != 'done') as open_tasks,
          (SELECT COUNT(*) FROM projects p WHERE p.user_id = ? AND p.workspace_id = w.id) as projects,
          (SELECT COUNT(*) FROM memories m WHERE m.user_id = ? AND m.workspace_id = w.id AND m.is_enabled = 1) as memories,
          (SELECT COUNT(*) FROM files f WHERE f.user_id = ? AND f.workspace_id = w.id) as files
         FROM workspaces w`,
      )
      .all(userId, userId, userId, userId, userId);

    res.json({ workspaces, preferences: prefs, counts });
  });

  router.patch('/workspaces/:id', requireAuth, (req, res) => {
    const wsParse = WorkspaceSchema.safeParse(req.params.id);
    if (!wsParse.success) {
      res.status(400).json({ error: 'Invalid workspace ID.' });
      return;
    }
    const parsed = z
      .object({
        preferred_power_model_id: z.string().nullable().optional(),
        preferred_fast_model_id: z.string().nullable().optional(),
        default_routing_mode: z.enum(['auto', 'fast', 'power']).optional(),
        system_prompt_override: z.string().max(4000).nullable().optional(),
        context_window: z.number().int().min(2).max(50).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workspace settings payload.' });
      return;
    }

    const userId = req.auth!.userId;
    const wsId = wsParse.data;
    const current = db
      .prepare('SELECT * FROM workspace_models WHERE user_id = ? AND workspace_id = ?')
      .get(userId, wsId) as Record<string, unknown> | undefined;

    if (!current) {
      db.prepare(
        `INSERT INTO workspace_models (id, user_id, workspace_id, preferred_power_model_id, preferred_fast_model_id, default_routing_mode, system_prompt_override, context_window)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        uid(),
        userId,
        wsId,
        parsed.data.preferred_power_model_id ?? 'slot-power-1',
        parsed.data.preferred_fast_model_id ?? 'slot-fast-1',
        parsed.data.default_routing_mode ?? 'auto',
        parsed.data.system_prompt_override ?? null,
        parsed.data.context_window ?? 16,
      );
    } else {
      db.prepare(
        `UPDATE workspace_models SET
           preferred_power_model_id = COALESCE(?, preferred_power_model_id),
           preferred_fast_model_id = COALESCE(?, preferred_fast_model_id),
           default_routing_mode = COALESCE(?, default_routing_mode),
           system_prompt_override = ?,
           context_window = COALESCE(?, context_window),
           updated_at = datetime('now')
         WHERE user_id = ? AND workspace_id = ?`,
      ).run(
        parsed.data.preferred_power_model_id ?? null,
        parsed.data.preferred_fast_model_id ?? null,
        parsed.data.default_routing_mode ?? null,
        parsed.data.system_prompt_override !== undefined ? parsed.data.system_prompt_override : current.system_prompt_override,
        parsed.data.context_window ?? null,
        userId,
        wsId,
      );
    }

    const updated = db.prepare('SELECT * FROM workspace_models WHERE user_id = ? AND workspace_id = ?').get(userId, wsId);
    res.json({ preference: updated });
  });

  // --- CONVERSATIONS & MESSAGES ---
  router.get('/conversations', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    let sql = `SELECT * FROM conversations WHERE user_id = ?`;
    const params: unknown[] = [userId];
    if (ws.success) {
      sql += ` AND workspace_id = ?`;
      params.push(ws.data);
    }
    if (q) {
      sql += ` AND title LIKE ?`;
      params.push(`%${q}%`);
    }
    sql += ` ORDER BY is_pinned DESC, updated_at DESC LIMIT 100`;

    const conversations = db.prepare(sql).all(...params);
    res.json({ conversations });
  });

  router.post('/conversations', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        moduleId: z.string().min(1).max(60).optional(),
        title: z.string().min(1).max(160).optional(),
        routingMode: z.enum(['auto', 'fast', 'power']).optional(),
        folderName: z.string().max(60).nullable().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation request.' });
      return;
    }

    const id = uid();
    db.prepare(
      `INSERT INTO conversations (id, user_id, workspace_id, module_id, title, routing_mode, folder_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.auth!.userId,
      parsed.data.workspaceId,
      parsed.data.moduleId || 'chat',
      parsed.data.title || 'New Conversation',
      parsed.data.routingMode || 'auto',
      parsed.data.folderName?.trim() || null,
    );
    const created = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
    res.status(201).json({ conversation: created });
  });

  router.patch('/conversations/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160).optional(),
        is_pinned: z.boolean().optional(),
        routing_mode: z.enum(['auto', 'fast', 'power']).optional(),
        context_window: z.number().int().min(2).max(50).optional(),
        folder_name: z.string().max(60).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation update.' });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const nextFolder =
      parsed.data.folder_name !== undefined
        ? (parsed.data.folder_name?.trim() || null)
        : (existing.folder_name as string | null);

    db.prepare(
      `UPDATE conversations SET
         title = COALESCE(?, title),
         is_pinned = COALESCE(?, is_pinned),
         routing_mode = COALESCE(?, routing_mode),
         context_window = COALESCE(?, context_window),
         folder_name = ?,
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      parsed.data.title ?? null,
      parsed.data.is_pinned !== undefined ? (parsed.data.is_pinned ? 1 : 0) : null,
      parsed.data.routing_mode ?? null,
      parsed.data.context_window ?? null,
      nextFolder,
      req.params.id,
      req.auth!.userId,
    );

    const updated = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
    res.json({ conversation: updated });
  });

  router.delete('/conversations/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/conversations/:id/messages', requireAuth, (req, res) => {
    const conv = db
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC')
      .all(req.params.id, req.auth!.userId);
    res.json({ messages });
  });

  router.patch('/messages/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        is_favorite: z.boolean().optional(),
        content: z.string().min(1).optional(),
        feedback: z.enum(['up', 'down']).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message update.' });
      return;
    }
    const existing = db
      .prepare('SELECT feedback FROM messages WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as { feedback: string | null } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const nextFeedback = parsed.data.feedback !== undefined ? parsed.data.feedback : existing.feedback;
    db.prepare(
      `UPDATE messages SET
         is_favorite = COALESCE(?, is_favorite),
         content = COALESCE(?, content),
         feedback = ?,
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      parsed.data.is_favorite !== undefined ? (parsed.data.is_favorite ? 1 : 0) : null,
      parsed.data.content ?? null,
      nextFeedback,
      req.params.id,
      req.auth!.userId,
    );
    const updated = db.prepare('SELECT * FROM messages WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ message: updated });
  });

  router.delete('/messages/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM messages WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/messages/favorites', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    let sql = `
      SELECT m.*, c.title as conversation_title
      FROM messages m
      LEFT JOIN conversations c ON c.id = m.conversation_id
      WHERE m.user_id = ? AND m.is_favorite = 1`;
    const params: unknown[] = [req.auth!.userId];
    if (ws.success) {
      sql += ` AND m.workspace_id = ?`;
      params.push(ws.data);
    }
    sql += ` ORDER BY m.created_at DESC LIMIT 200`;
    const messages = db.prepare(sql).all(...params);
    res.json({ messages });
  });

  router.delete('/conversations/:id/messages/after/:messageId', requireAuth, (req, res) => {
    const target = db
      .prepare('SELECT rowid, id FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?')
      .get(req.params.messageId, req.params.id, req.auth!.userId) as { rowid: number; id: string } | undefined;

    if (!target) {
      res.status(404).json({ error: 'Target message not found.' });
      return;
    }

    const result = db
      .prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND rowid > ?')
      .run(req.params.id, req.auth!.userId, target.rowid);
    res.json({ ok: true, deletedCount: result.changes });
  });

  // --- SMART AI STREAMING CHAT ---
  router.post('/chat/stream', requireAuth, async (req: Request, res: Response) => {
    const parsed = z
      .object({
        conversationId: z.string().min(1),
        workspaceId: WorkspaceSchema,
        moduleId: z.string().optional(),
        prompt: z.string().min(1).max(40000),
        routingMode: z.enum(['auto', 'fast', 'power']).optional(),
        preferredModelId: z.string().optional(),
        attachmentFileIds: z.array(z.string()).max(5).optional(),
        skipUserInsert: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat request.' });
      return;
    }

    const userId = req.auth!.userId;
    const { conversationId, workspaceId, prompt, routingMode, preferredModelId, attachmentFileIds, skipUserInsert } = parsed.data;

    const conv = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ? AND workspace_id = ?')
      .get(conversationId, userId, workspaceId) as
      | { id: string; title: string; routing_mode: 'auto' | 'fast' | 'power'; context_window: number }
      | undefined;

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found in this workspace.' });
      return;
    }

    // Build isolated workspace system prompt + approved memories + optional file context
    const wsRow = db.prepare('SELECT system_prompt FROM workspaces WHERE id = ?').get(workspaceId) as { system_prompt: string };
    const wsPref = db
      .prepare('SELECT system_prompt_override, context_window FROM workspace_models WHERE user_id = ? AND workspace_id = ?')
      .get(userId, workspaceId) as { system_prompt_override: string | null; context_window: number } | undefined;

    const userSettings = db.prepare('SELECT memory_enabled FROM user_settings WHERE user_id = ?').get(userId) as
      | { memory_enabled: number }
      | undefined;

    let memoryBlock = '';
    if (!userSettings || userSettings.memory_enabled === 1) {
      const memories = db
        .prepare('SELECT category, title, content FROM memories WHERE user_id = ? AND workspace_id = ? AND is_enabled = 1 ORDER BY updated_at DESC LIMIT 12')
        .all(userId, workspaceId) as Array<{ category: string; title: string; content: string }>;
      if (memories.length > 0) {
        memoryBlock =
          '\n\n[User-Approved Workspace Memories]\n' +
          memories.map((m) => `- (${m.category}) ${m.title}: ${m.content}`).join('\n');
      }
    }

    let attachmentBlock = '';
    const attachedNames: string[] = [];
    const imageAttachments: ImageAttachment[] = [];
    if (attachmentFileIds && attachmentFileIds.length > 0) {
      const placeholders = attachmentFileIds.map(() => '?').join(',');
      const files = db
        .prepare(
          `SELECT id, name, mime_type, size_bytes, storage_path, extracted_text, summary FROM files WHERE user_id = ? AND workspace_id = ? AND id IN (${placeholders})`,
        )
        .all(userId, workspaceId, ...attachmentFileIds) as Array<{
        id: string;
        name: string;
        mime_type: string;
        size_bytes: number;
        storage_path: string;
        extracted_text: string | null;
        summary: string | null;
      }>;
      for (const f of files) {
        attachedNames.push(f.name);
        const isImage = ['image/png', 'image/jpeg', 'image/webp'].includes(f.mime_type);
        if (isImage) {
          const resolved = path.resolve(f.storage_path);
          if (resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved) && f.size_bytes <= 4 * 1024 * 1024) {
            const b64 = fs.readFileSync(resolved).toString('base64');
            imageAttachments.push({ name: f.name, mimeType: f.mime_type, data: b64 });
            attachmentBlock += `\n\n[Attached Image: ${f.name} (${f.mime_type})]`;
            continue;
          }
        }
        const body = f.extracted_text || f.summary || '(Binary/visual file attached)';
        attachmentBlock += `\n\n[Attached File: ${f.name}]\n${body.slice(0, 6000)}`;
      }
    }

    const basePrompt = wsPref?.system_prompt_override?.trim() || wsRow.system_prompt;
    const moduleHint = parsed.data.moduleId && parsed.data.moduleId !== 'chat'
      ? `\nActive workspace module: ${parsed.data.moduleId}. Tailor formatting and depth accordingly.`
      : '';
    const fullSystemPrompt = `${basePrompt}${moduleHint}${memoryBlock}`;

    const windowSize = conv.context_window || wsPref?.context_window || 16;
    const historyRows = db
      .prepare(
        `SELECT role, content FROM messages
         WHERE conversation_id = ? AND user_id = ?
         ORDER BY created_at DESC, rowid DESC LIMIT ?`,
      )
      .all(conversationId, userId, windowSize) as Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    const history = historyRows.reverse();

    if (skipUserInsert && history.length > 0 && history[history.length - 1].role === 'user') {
      // Avoid duplicating the edited/regenerated user turn at the tail of history
      history.pop();
    }

    if (!skipUserInsert) {
      db.prepare(
        `INSERT INTO messages (id, user_id, conversation_id, workspace_id, role, content, attachments)
         VALUES (?, ?, ?, ?, 'user', ?, ?)`,
      ).run(uid(), userId, conversationId, workspaceId, prompt, JSON.stringify(attachedNames));

      if (conv.title === 'New Conversation') {
        const autoTitle = prompt.replace(/\s+/g, ' ').trim().slice(0, 56);
        db.prepare(`UPDATE conversations SET title = ?, updated_at = datetime('now') WHERE id = ?`).run(
          autoTitle || 'Conversation',
          conversationId,
        );
      } else {
        db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);
      }
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => {
      abortController.abort();
    });

    try {
      const effectivePrompt = attachmentBlock ? `${prompt}${attachmentBlock}` : prompt;
      const result = await executeGatewayStream({
        userId,
        workspaceId,
        prompt: effectivePrompt,
        history,
        systemPrompt: fullSystemPrompt,
        routingMode: routingMode || conv.routing_mode || 'auto',
        preferredModelId,
        hasAttachments: Boolean(attachmentFileIds && attachmentFileIds.length > 0),
        imageAttachments,
        signal: abortController.signal,
        onMeta: (meta) => {
          res.write(`data: ${JSON.stringify({ type: 'meta', ...meta })}\n\n`);
        },
        onChunk: (text) => {
          res.write(`data: ${JSON.stringify({ type: 'chunk', text })}\n\n`);
        },
      });

      const assistantMsgId = uid();
      db.prepare(
        `INSERT INTO messages
         (id, user_id, conversation_id, workspace_id, role, content, model_used, provider_used, group_used, input_tokens, output_tokens, latency_ms)
         VALUES (?, ?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        assistantMsgId,
        userId,
        conversationId,
        workspaceId,
        result.text,
        result.modelIdentifier,
        result.providerId,
        result.group,
        result.inputTokens,
        result.outputTokens,
        result.latencyMs,
      );

      db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);

      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          messageId: assistantMsgId,
          modelUsed: result.modelIdentifier,
          providerUsed: result.providerId,
          groupUsed: result.group,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          latencyMs: result.latencyMs,
          estimatedCostUsd: result.estimatedCostUsd,
          fallbackFrom: result.fallbackFrom,
        })}\n\n`,
      );
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Gateway failure';
      res.write(`data: ${JSON.stringify({ type: 'error', error: msg })}\n\n`);
      res.end();
    }
  });

  // --- ONE-SHOT SPECIALIZED MODULE AI ASSIST ---
  router.post('/workspace/assist', requireAuth, async (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        moduleId: z.string().min(1).max(60),
        prompt: z.string().min(1).max(30000),
        routingMode: z.enum(['auto', 'fast', 'power']).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid module assist request.' });
      return;
    }

    const userId = req.auth!.userId;
    const { workspaceId, moduleId, prompt, routingMode } = parsed.data;
    const wsRow = db.prepare('SELECT system_prompt FROM workspaces WHERE id = ?').get(workspaceId) as { system_prompt: string };

    try {
      const result = await runOneShotAI({
        userId,
        workspaceId,
        prompt,
        systemPrompt: `${wsRow.system_prompt}\nActive module: ${moduleId}. Provide clear, structured output.`,
        routingMode: routingMode || classifyTaskComplexity(prompt, workspaceId, 'auto').group.toLowerCase() as 'fast' | 'power',
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI Gateway failed.' });
    }
  });

  // --- PROVIDERS & 20 MODEL SLOTS ---
  router.get('/providers', requireAuth, (req, res) => {
    const providers = db
      .prepare(
        `SELECT p.*, ph.status as health_status, ph.last_health_check, ph.last_successful_request, ph.last_error, ph.avg_latency_ms, ph.error_rate, ph.quota_status
         FROM providers p
         LEFT JOIN provider_health ph ON ph.provider_id = p.id
         ORDER BY p.priority ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const usageAgg = db
      .prepare(
        `SELECT provider_id,
          COUNT(*) as total_requests,
          SUM(CASE WHEN status = 'fallback' THEN 1 ELSE 0 END) as fallback_count,
          SUM(input_tokens) as total_input_tokens,
          SUM(output_tokens) as total_output_tokens,
          SUM(estimated_cost_usd) as total_cost_usd
         FROM usage_logs
         WHERE user_id = ?
         GROUP BY provider_id`,
      )
      .all(req.auth!.userId) as Array<Record<string, unknown>>;

    const usageMap = new Map(usageAgg.map((u) => [String(u.provider_id), u]));

    const enriched = providers.map((p) => {
      const secretConfigured = isProviderSecretConfigured(String(p.secret_env_var));
      const usage = usageMap.get(String(p.id)) || {
        total_requests: 0,
        fallback_count: 0,
        total_input_tokens: 0,
        total_output_tokens: 0,
        total_cost_usd: 0,
      };
      return {
        ...p,
        secret_configured: secretConfigured,
        health_status: secretConfigured ? p.health_status : 'awaiting_credentials',
        usage,
      };
    });

    res.json({ providers: enriched });
  });

  router.post('/providers', requireAuth, (req, res) => {
    const parsed = z
      .object({
        id: z.string().regex(/^[a-z0-9_]{2,40}$/),
        name: z.string().min(2).max(60),
        adapter_type: z.enum(['gemini', 'openai_compatible', 'cohere']),
        endpoint_url: z.string().url(),
        secret_env_var: z.string().regex(/^[A-Z0-9_]{3,60}$/),
        priority: z.number().int().min(1).max(100).default(15),
        rpm_limit: z.number().int().min(1).max(10000).default(60),
        rpd_limit: z.number().int().min(1).max(1000000).default(1000),
        tpm_limit: z.number().int().min(100).max(10000000).default(100000),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider configuration. Ensure ID is lowercase alphanumeric and secret env var is UPPER_SNAKE_CASE.' });
      return;
    }

    const d = parsed.data;
    db.prepare(
      `INSERT INTO providers (id, name, adapter_type, endpoint_url, secret_env_var, priority, rpm_limit, rpd_limit, tpm_limit, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    ).run(d.id, d.name, d.adapter_type, d.endpoint_url, d.secret_env_var, d.priority, d.rpm_limit, d.rpd_limit, d.tpm_limit);

    const hasSecret = isProviderSecretConfigured(d.secret_env_var);
    db.prepare(
      `INSERT INTO provider_health (provider_id, status, quota_status) VALUES (?, ?, 'Quota information unavailable.')`,
    ).run(d.id, hasSecret ? 'healthy' : 'awaiting_credentials');

    res.status(201).json({ ok: true, id: d.id });
  });

  router.patch('/providers/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        name: z.string().min(2).max(60).optional(),
        endpoint_url: z.string().url().optional(),
        secret_env_var: z.string().regex(/^[A-Z0-9_]{3,60}$/).optional(),
        priority: z.number().int().min(1).max(100).optional(),
        rpm_limit: z.number().int().min(1).max(10000).optional(),
        rpd_limit: z.number().int().min(1).max(1000000).optional(),
        tpm_limit: z.number().int().min(100).max(10000000).optional(),
        is_enabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider update.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE providers SET
         name = COALESCE(?, name),
         endpoint_url = COALESCE(?, endpoint_url),
         secret_env_var = COALESCE(?, secret_env_var),
         priority = COALESCE(?, priority),
         rpm_limit = COALESCE(?, rpm_limit),
         rpd_limit = COALESCE(?, rpd_limit),
         tpm_limit = COALESCE(?, tpm_limit),
         is_enabled = COALESCE(?, is_enabled),
         updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      d.name ?? null,
      d.endpoint_url ?? null,
      d.secret_env_var ?? null,
      d.priority ?? null,
      d.rpm_limit ?? null,
      d.rpd_limit ?? null,
      d.tpm_limit ?? null,
      d.is_enabled !== undefined ? (d.is_enabled ? 1 : 0) : null,
      req.params.id,
    );
    res.json({ ok: true });
  });

  router.delete('/providers/:id', requireAuth, (req, res) => {
    if (req.params.id === 'google_gemini') {
      res.status(400).json({ error: 'Core Google Gemini provider cannot be removed.' });
      return;
    }
    db.prepare('DELETE FROM providers WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.post('/providers/:id/test', requireAuth, async (req, res) => {
    try {
      const result = await testProviderConnection(String(req.params.id));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Test failed' });
    }
  });

  router.get('/models', requireAuth, (_req, res) => {
    const groups = db.prepare('SELECT * FROM model_groups').all();
    const models = db
      .prepare(
        `SELECT m.*, p.name as provider_name, p.secret_env_var
         FROM models m
         JOIN providers p ON p.id = m.provider_id
         ORDER BY m.group_id DESC, m.slot_number ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const enriched = models.map((m) => ({
      ...m,
      secret_configured: isProviderSecretConfigured(String(m.secret_env_var)),
    }));
    res.json({ groups, models: enriched });
  });

  router.put('/models/slot', requireAuth, (req, res) => {
    const parsed = z
      .object({
        group_id: z.enum(['POWER', 'FAST']),
        slot_number: z.number().int().min(1).max(10),
        provider_id: z.string().min(1),
        model_identifier: z.string().min(1).max(120),
        display_name: z.string().min(1).max(100),
        priority: z.number().int().min(1).max(20).default(1),
        rpm_limit: z.number().int().min(1).max(5000).default(30),
        tpm_limit: z.number().int().min(100).max(5000000).default(60000),
        input_cost_per_1m: z.number().min(0).default(0),
        output_cost_per_1m: z.number().min(0).default(0),
        is_enabled: z.boolean().default(true),
        supports_vision: z.boolean().default(false),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid model slot configuration.' });
      return;
    }

    const d = parsed.data;
    const slotId = `slot-${d.group_id.toLowerCase()}-${d.slot_number}`;
    db.prepare(
      `INSERT INTO models (id, provider_id, group_id, slot_number, model_identifier, display_name, priority, rpm_limit, tpm_limit, input_cost_per_1m, output_cost_per_1m, is_enabled, supports_vision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(group_id, slot_number) DO UPDATE SET
         provider_id = excluded.provider_id,
         model_identifier = excluded.model_identifier,
         display_name = excluded.display_name,
         priority = excluded.priority,
         rpm_limit = excluded.rpm_limit,
         tpm_limit = excluded.tpm_limit,
         input_cost_per_1m = excluded.input_cost_per_1m,
         output_cost_per_1m = excluded.output_cost_per_1m,
         is_enabled = excluded.is_enabled,
         supports_vision = excluded.supports_vision,
         updated_at = datetime('now')`,
    ).run(
      slotId,
      d.provider_id,
      d.group_id,
      d.slot_number,
      d.model_identifier,
      d.display_name,
      d.priority,
      d.rpm_limit,
      d.tpm_limit,
      d.input_cost_per_1m,
      d.output_cost_per_1m,
      d.is_enabled ? 1 : 0,
      d.supports_vision ? 1 : 0,
    );

    const updated = db.prepare('SELECT * FROM models WHERE group_id = ? AND slot_number = ?').get(d.group_id, d.slot_number);
    res.json({ model: updated });
  });

  // --- MEMORIES (ISOLATED PER WORKSPACE) ---
  router.get('/memories', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    if (!ws.success) {
      res.status(400).json({ error: 'Valid workspaceId is required.' });
      return;
    }
    const memories = db
      .prepare('SELECT * FROM memories WHERE user_id = ? AND workspace_id = ? ORDER BY updated_at DESC')
      .all(req.auth!.userId, ws.data);
    res.json({ memories });
  });

  router.post('/memories', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        category: z.enum(['preference', 'project', 'instruction', 'vocabulary', 'research']),
        title: z.string().min(1).max(120),
        content: z.string().min(1).max(4000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory entry.' });
      return;
    }
    const id = uid();
    db.prepare(
      `INSERT INTO memories (id, user_id, workspace_id, category, title, content, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
    ).run(id, req.auth!.userId, parsed.data.workspaceId, parsed.data.category, parsed.data.title, parsed.data.content);
    const created = db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
    res.status(201).json({ memory: created });
  });

  router.patch('/memories/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(120).optional(),
        content: z.string().min(1).max(4000).optional(),
        is_enabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid memory update.' });
      return;
    }
    db.prepare(
      `UPDATE memories SET
         title = COALESCE(?, title),
         content = COALESCE(?, content),
         is_enabled = COALESCE(?, is_enabled),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      parsed.data.title ?? null,
      parsed.data.content ?? null,
      parsed.data.is_enabled !== undefined ? (parsed.data.is_enabled ? 1 : 0) : null,
      req.params.id,
      req.auth!.userId,
    );
    const updated = db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ memory: updated });
  });

  router.delete('/memories/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.delete('/memories', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    if (ws.success) {
      db.prepare('DELETE FROM memories WHERE user_id = ? AND workspace_id = ?').run(req.auth!.userId, ws.data);
    } else {
      db.prepare('DELETE FROM memories WHERE user_id = ?').run(req.auth!.userId);
    }
    res.json({ ok: true });
  });

  // --- PROJECTS & TASKS ---
  router.get('/projects', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const projects = ws.success
      ? db.prepare('SELECT * FROM projects WHERE user_id = ? AND workspace_id = ? ORDER BY updated_at DESC').all(req.auth!.userId, ws.data)
      : db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC').all(req.auth!.userId);
    res.json({ projects });
  });

  router.post('/projects', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        title: z.string().min(1).max(160),
        description: z.string().max(4000).default(''),
        status: z.enum(['planning', 'active', 'paused', 'completed']).default('active'),
        due_date: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload.' });
      return;
    }
    const id = uid();
    db.prepare(
      `INSERT INTO projects (id, user_id, workspace_id, title, description, status, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, parsed.data.workspaceId, parsed.data.title, parsed.data.description, parsed.data.status, parsed.data.due_date ?? null);
    const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    res.status(201).json({ project: created });
  });

  router.patch('/projects/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160).optional(),
        description: z.string().max(4000).optional(),
        status: z.enum(['planning', 'active', 'paused', 'completed']).optional(),
        due_date: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project update.' });
      return;
    }
    db.prepare(
      `UPDATE projects SET
         title = COALESCE(?, title),
         description = COALESCE(?, description),
         status = COALESCE(?, status),
         due_date = COALESCE(?, due_date),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(parsed.data.title ?? null, parsed.data.description ?? null, parsed.data.status ?? null, parsed.data.due_date ?? null, req.params.id, req.auth!.userId);
    const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
    res.json({ project: updated });
  });

  router.delete('/projects/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.post('/projects/:id/ai-plan', requireAuth, async (req, res) => {
    const project = db
      .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as
      | { id: string; workspace_id: WorkspaceId; title: string; description: string }
      | undefined;
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    try {
      const result = await runOneShotAI({
        userId: req.auth!.userId,
        workspaceId: project.workspace_id,
        routingMode: 'power',
        systemPrompt: 'You are a meticulous project strategist. Produce a clear, milestone-driven execution plan with concrete deliverables.',
        prompt: `Create an actionable execution plan for this ${project.workspace_id} project.\nTitle: ${project.title}\nDescription: ${project.description || 'No description provided.'}\nInclude 4-6 concrete milestones and immediate next actions.`,
      });

      db.prepare(`UPDATE projects SET ai_plan = ?, updated_at = datetime('now') WHERE id = ?`).run(result.text, project.id);
      const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(project.id);
      res.json({ project: updated });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to generate AI plan.' });
    }
  });

  router.get('/tasks', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
    let sql = 'SELECT * FROM tasks WHERE user_id = ?';
    const params: unknown[] = [req.auth!.userId];
    if (ws.success) {
      sql += ' AND workspace_id = ?';
      params.push(ws.data);
    }
    if (projectId) {
      sql += ' AND project_id = ?';
      params.push(projectId);
    }
    sql += ' ORDER BY created_at DESC';
    const tasks = db.prepare(sql).all(...params);
    res.json({ tasks });
  });

  router.post('/tasks', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        project_id: z.string().nullable().optional(),
        parent_task_id: z.string().nullable().optional(),
        title: z.string().min(1).max(200),
        notes: z.string().max(4000).default(''),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        status: z.enum(['todo', 'in_progress', 'review', 'done']).default('todo'),
        due_date: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task payload.' });
      return;
    }
    const id = uid();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO tasks (id, user_id, workspace_id, project_id, parent_task_id, title, notes, priority, status, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.workspaceId, d.project_id ?? null, d.parent_task_id ?? null, d.title, d.notes, d.priority, d.status, d.due_date ?? null);
    const created = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    res.status(201).json({ task: created });
  });

  router.patch('/tasks/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(200).optional(),
        notes: z.string().max(4000).optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        status: z.enum(['todo', 'in_progress', 'review', 'done']).optional(),
        due_date: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task update.' });
      return;
    }
    const existing = db
      .prepare('SELECT id, workspace_id, title, status, due_date FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as
      | { id: string; workspace_id: WorkspaceId; title: string; status: string; due_date: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const d = parsed.data;
    const nextDue = d.due_date !== undefined ? d.due_date : existing.due_date;
    db.prepare(
      `UPDATE tasks SET
         title = COALESCE(?, title),
         notes = COALESCE(?, notes),
         priority = COALESCE(?, priority),
         status = COALESCE(?, status),
         due_date = ?,
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(d.title ?? null, d.notes ?? null, d.priority ?? null, d.status ?? null, nextDue, req.params.id, req.auth!.userId);

    if (d.status === 'done' && existing.status !== 'done') {
      createNotification({
        userId: req.auth!.userId,
        workspaceId: existing.workspace_id,
        type: 'task_completed',
        title: 'Task completed',
        message: d.title || existing.title,
        linkPath: '/projects',
      });
    }

    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    res.json({ task: updated });
  });

  router.delete('/tasks/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.post('/tasks/ai-plan', requireAuth, async (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        goal: z.string().min(3).max(2000),
        projectId: z.string().nullable().optional(),
        autoCreate: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a clear goal (at least 3 characters).' });
      return;
    }

    const d = parsed.data;
    try {
      const result = await runOneShotAI({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        routingMode: 'power',
        systemPrompt:
          'You are an executive task planner. Return ONLY a JSON array of 4 to 6 concrete actionable tasks. Each item must have: "title" (max 80 chars), "notes" (1 short sentence), "priority" ("low" | "medium" | "high" | "urgent"), and "due_days" (integer 1-30). Do not wrap in prose.',
        prompt: `Break down this ${d.workspaceId} goal into concrete tasks:\n${d.goal}`,
      });

      const jsonMatch = result.text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        res.status(502).json({ error: 'AI did not return a structured task list.' });
        return;
      }

      const rawItems = JSON.parse(jsonMatch[0]) as Array<{
        title?: string;
        notes?: string;
        priority?: string;
        due_days?: number;
      }>;

      const validPriorities = new Set(['low', 'medium', 'high', 'urgent']);
      const createdTasks: unknown[] = [];
      const insertTask = db.prepare(
        `INSERT INTO tasks (id, user_id, workspace_id, project_id, title, notes, priority, status, due_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'todo', ?)`,
      );

      for (const item of rawItems.slice(0, 8)) {
        const title = String(item.title || '').trim().slice(0, 180);
        if (!title) continue;
        const notes = String(item.notes || '').trim().slice(0, 1000);
        const priority = validPriorities.has(String(item.priority)) ? String(item.priority) : 'medium';
        const daysOffset = Math.min(60, Math.max(1, Number(item.due_days) || 3));
        const dueDate = new Date(Date.now() + daysOffset * 86400000).toISOString().slice(0, 10);

        if (d.autoCreate) {
          const taskId = uid();
          insertTask.run(taskId, req.auth!.userId, d.workspaceId, d.projectId ?? null, title, notes, priority, dueDate);
          createdTasks.push(db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId));
        } else {
          createdTasks.push({ title, notes, priority, due_date: dueDate });
        }
      }

      res.status(201).json({ tasks: createdTasks, modelUsed: result.modelIdentifier });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI task planning failed.' });
    }
  });

  // --- FILE INTELLIGENCE ---
  router.get('/files', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    let sql = `SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at, updated_at FROM files WHERE user_id = ?`;
    const params: unknown[] = [req.auth!.userId];
    if (ws.success) {
      sql += ` AND workspace_id = ?`;
      params.push(ws.data);
    }
    if (q) {
      sql += ` AND (name LIKE ? OR extracted_text LIKE ?)`;
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += ` ORDER BY created_at DESC`;
    const files = db.prepare(sql).all(...params);
    res.json({ files });
  });

  router.post('/files/upload', requireAuth, upload.single('file'), (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.body?.workspaceId);
    if (!ws.success) {
      res.status(400).json({ error: 'Valid workspaceId is required.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }

    const allowedExts = new Set(['.txt', '.md', '.csv', '.json', '.pdf', '.docx', '.png', '.jpg', '.jpeg', '.webp']);
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!allowedExts.has(ext)) {
      res.status(400).json({ error: `Unsupported file type "${ext}". Allowed: TXT, MD, CSV, JSON, PDF, DOCX, PNG, JPG, WEBP.` });
      return;
    }

    const userId = req.auth!.userId;
    const workspaceId = ws.data;
    const fileId = uid();
    const safeName = sanitizeFilename(req.file.originalname);
    const userWsDir = path.resolve(UPLOADS_ROOT, userId, workspaceId);
    if (!userWsDir.startsWith(UPLOADS_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid storage path.' });
      return;
    }
    fs.mkdirSync(userWsDir, { recursive: true });

    const destPath = path.resolve(userWsDir, `${fileId}_${safeName}`);
    if (!destPath.startsWith(userWsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }
    fs.writeFileSync(destPath, req.file.buffer);

    let extractedText: string | null = null;
    if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
      extractedText = req.file.buffer.toString('utf8').slice(0, 120000);
    }

    db.prepare(
      `INSERT INTO files (id, user_id, workspace_id, name, mime_type, size_bytes, storage_path, extracted_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(fileId, userId, workspaceId, req.file.originalname, req.file.mimetype || 'application/octet-stream', req.file.size, destPath, extractedText);

    const created = db
      .prepare('SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at FROM files WHERE id = ?')
      .get(fileId);
    res.status(201).json({ file: created });
  });

  router.get('/files/:id/download', requireAuth, (req, res) => {
    const file = db
      .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as { name: string; mime_type: string; storage_path: string } | undefined;
    if (!file) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const resolved = path.resolve(file.storage_path);
    if (!resolved.startsWith(UPLOADS_ROOT + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Stored file missing on disk.' });
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(file.name)}"`);
    res.setHeader('Content-Type', file.mime_type);
    res.sendFile(resolved);
  });

  router.post('/files/:id/analyze', requireAuth, async (req, res) => {
    const file = db
      .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as
      | { id: string; workspace_id: WorkspaceId; name: string; mime_type: string; size_bytes: number; extracted_text: string | null }
      | undefined;
    if (!file) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const contentSnippet = file.extracted_text
      ? file.extracted_text.slice(0, 18000)
      : `File "${file.name}" (${file.mime_type}, ${file.size_bytes} bytes). Binary document uploaded; summarize metadata and suggest structured extraction questions.`;

    try {
      const result = await runOneShotAI({
        userId: req.auth!.userId,
        workspaceId: file.workspace_id,
        routingMode: 'power',
        systemPrompt:
          'Analyze the uploaded file accurately. Summarize core findings, key entities, and structured takeaways. Never fabricate details that are not present in the provided content.',
        prompt: `Analyze file "${file.name}":\n\n${contentSnippet}`,
      });
      db.prepare(`UPDATE files SET summary = ?, updated_at = datetime('now') WHERE id = ?`).run(result.text, file.id);
      createNotification({
        userId: req.auth!.userId,
        workspaceId: file.workspace_id,
        type: 'file_processed',
        title: `Analyzed ${file.name}`,
        message: `AI synthesis completed via ${result.modelIdentifier}.`,
        linkPath: '/files',
      });
      const updated = db
        .prepare('SELECT id, user_id, workspace_id, name, mime_type, size_bytes, summary, created_at FROM files WHERE id = ?')
        .get(file.id);
      res.json({ file: updated });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'File analysis failed.' });
    }
  });

  router.delete('/files/:id', requireAuth, (req, res) => {
    const file = db
      .prepare('SELECT storage_path FROM files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as { storage_path: string } | undefined;
    if (file) {
      const resolved = path.resolve(file.storage_path);
      if (resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
      db.prepare('DELETE FROM files WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    }
    res.json({ ok: true });
  });

  // --- AI AGENTS & AUTOMATION ---
  router.get('/agents/workflows', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const workflows = ws.success
      ? db.prepare('SELECT * FROM automation_workflows WHERE user_id = ? AND workspace_id = ? ORDER BY created_at DESC').all(req.auth!.userId, ws.data)
      : db.prepare('SELECT * FROM automation_workflows WHERE user_id = ? ORDER BY created_at DESC').all(req.auth!.userId);
    res.json({ workflows });
  });

  router.post('/agents/workflows', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        title: z.string().min(2).max(120),
        description: z.string().min(2).max(400),
        prompt_template: z.string().min(4).max(4000),
        requires_confirmation: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workflow payload.' });
      return;
    }
    const id = uid();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO automation_workflows (id, user_id, workspace_id, title, description, prompt_template, requires_confirmation)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.workspaceId, d.title, d.description, d.prompt_template, d.requires_confirmation ? 1 : 0);
    const created = db.prepare('SELECT * FROM automation_workflows WHERE id = ?').get(id);
    res.status(201).json({ workflow: created });
  });

  router.delete('/agents/workflows/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM automation_workflows WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/agents/runs', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const runs = ws.success
      ? db.prepare('SELECT * FROM agent_runs WHERE user_id = ? AND workspace_id = ? ORDER BY created_at DESC LIMIT 30').all(req.auth!.userId, ws.data)
      : db.prepare('SELECT * FROM agent_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.auth!.userId);
    res.json({ runs });
  });

  router.post('/agents/runs', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        agentName: z.string().min(2).max(80),
        goal: z.string().min(3).max(4000),
        requiresConfirmation: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid agent run request.' });
      return;
    }

    const d = parsed.data;
    const steps = [
      { step: 1, title: 'Load workspace context & approved memories', status: 'pending' },
      { step: 2, title: 'Decompose goal via POWER AI router', status: 'pending' },
      { step: 3, title: 'Synthesize structured deliverable', status: 'pending' },
      { step: 4, title: 'Save verified run artifact', status: 'pending' },
    ];
    const id = uid();
    db.prepare(
      `INSERT INTO agent_runs (id, user_id, workspace_id, agent_name, goal, steps, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.workspaceId, d.agentName, d.goal, JSON.stringify(steps), d.requiresConfirmation ? 'awaiting_confirmation' : 'pending');

    const created = db.prepare('SELECT * FROM agent_runs WHERE id = ?').get(id);
    res.status(201).json({ run: created });
  });

  router.post('/agents/runs/:id/execute', requireAuth, async (req, res) => {
    const run = db
      .prepare('SELECT * FROM agent_runs WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as
      | { id: string; workspace_id: WorkspaceId; agent_name: string; goal: string }
      | undefined;
    if (!run) {
      res.status(404).json({ error: 'Agent run not found.' });
      return;
    }

    db.prepare(`UPDATE agent_runs SET status = 'running', updated_at = datetime('now') WHERE id = ?`).run(run.id);

    try {
      const memories = db
        .prepare('SELECT title, content FROM memories WHERE user_id = ? AND workspace_id = ? AND is_enabled = 1 LIMIT 8')
        .all(req.auth!.userId, run.workspace_id) as Array<{ title: string; content: string }>;

      const memoryContext = memories.length
        ? `\nApproved workspace memories:\n${memories.map((m) => `- ${m.title}: ${m.content}`).join('\n')}`
        : '';

      const result = await runOneShotAI({
        userId: req.auth!.userId,
        workspaceId: run.workspace_id,
        routingMode: 'power',
        systemPrompt: `You are KYVRA Agent "${run.agent_name}" operating in ${run.workspace_id}. Break the goal into clear executed analysis steps and deliver concrete outputs. Never claim external side effects that did not happen.`,
        prompt: `Goal: ${run.goal}${memoryContext}`,
      });

      const completedSteps = [
        { step: 1, title: 'Load workspace context & approved memories', status: 'completed' },
        { step: 2, title: `Decompose goal via ${result.modelIdentifier} (${result.group})`, status: 'completed' },
        { step: 3, title: 'Synthesize structured deliverable', status: 'completed' },
        { step: 4, title: 'Save verified run artifact', status: 'completed' },
      ];

      db.prepare(
        `UPDATE agent_runs SET status = 'completed', steps = ?, result_summary = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(JSON.stringify(completedSteps), result.text, run.id);

      createNotification({
        userId: req.auth!.userId,
        workspaceId: run.workspace_id,
        type: 'agent_completed',
        title: `Agent "${run.agent_name}" completed`,
        message: `Run finished via ${result.modelIdentifier}.`,
        linkPath: '/agents',
      });

      const updated = db.prepare('SELECT * FROM agent_runs WHERE id = ?').get(run.id);
      res.json({ run: updated });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Agent execution failed';
      const failedSteps = [
        { step: 1, title: 'Load workspace context & approved memories', status: 'completed' },
        { step: 2, title: 'Execute via AI Gateway', status: 'failed' },
      ];
      db.prepare(
        `UPDATE agent_runs SET status = 'failed', steps = ?, result_summary = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(JSON.stringify(failedSteps), errMsg, run.id);
      res.status(502).json({ error: errMsg });
    }
  });

  router.delete('/agents/runs/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM agent_runs WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  // --- SAVED PROMPTS (LIBRARY 2.0) ---
  router.get('/prompts', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    let sql = 'SELECT * FROM saved_prompts WHERE user_id = ?';
    const params: unknown[] = [req.auth!.userId];
    if (ws.success) {
      sql += ' AND workspace_id = ?';
      params.push(ws.data);
    }
    if (category && category !== 'All') {
      sql += ' AND category = ?';
      params.push(category);
    }
    if (q) {
      sql += ' AND (title LIKE ? OR prompt_text LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY is_favorite DESC, updated_at DESC';
    const prompts = db.prepare(sql).all(...params);
    res.json({ prompts });
  });

  router.post('/prompts', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        moduleId: z.string().min(1).max(60).default('chat'),
        title: z.string().min(1).max(120),
        promptText: z.string().min(1).max(4000),
        category: z.enum(['Coding', 'English', 'Business', 'Research', 'Writing', 'Productivity']).default('Productivity'),
        isFavorite: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid prompt payload.' });
      return;
    }
    const id = uid();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO saved_prompts (id, user_id, workspace_id, module_id, title, prompt_text, category, is_favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.workspaceId, d.moduleId, d.title, d.promptText, d.category, d.isFavorite ? 1 : 0);
    const created = db.prepare('SELECT * FROM saved_prompts WHERE id = ?').get(id);
    res.status(201).json({ prompt: created });
  });

  router.patch('/prompts/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(120).optional(),
        promptText: z.string().min(1).max(4000).optional(),
        category: z.enum(['Coding', 'English', 'Business', 'Research', 'Writing', 'Productivity']).optional(),
        workspaceId: WorkspaceSchema.optional(),
        isFavorite: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid prompt update.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE saved_prompts SET
         title = COALESCE(?, title),
         prompt_text = COALESCE(?, prompt_text),
         category = COALESCE(?, category),
         workspace_id = COALESCE(?, workspace_id),
         is_favorite = COALESCE(?, is_favorite),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(
      d.title ?? null,
      d.promptText ?? null,
      d.category ?? null,
      d.workspaceId ?? null,
      d.isFavorite !== undefined ? (d.isFavorite ? 1 : 0) : null,
      req.params.id,
      req.auth!.userId,
    );
    const updated = db.prepare('SELECT * FROM saved_prompts WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ prompt: updated });
  });

  router.delete('/prompts/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM saved_prompts WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  // --- NOTIFICATION CENTER ---
  router.get('/notifications', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80')
      .all(userId);
    const unreadRow = db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(userId) as { cnt: number };
    res.json({ notifications, unreadCount: unreadRow.cnt });
  });

  router.post('/notifications/read-all', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.auth!.userId);
    res.json({ ok: true });
  });

  router.patch('/notifications/:id', requireAuth, (req, res) => {
    const parsed = z.object({ is_read: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification update.' });
      return;
    }
    db.prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?').run(
      parsed.data.is_read ? 1 : 0,
      req.params.id,
      req.auth!.userId,
    );
    const updated = db.prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ notification: updated });
  });

  router.delete('/notifications/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.delete('/notifications', requireAuth, (req, res) => {
    db.prepare('DELETE FROM notifications WHERE user_id = ?').run(req.auth!.userId);
    res.json({ ok: true });
  });

  // --- GLOBAL SMART SEARCH ---
  router.get('/search', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'all';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 24));

    if (!q) {
      res.json({ results: [], total: 0, page, limit });
      return;
    }

    const pattern = `%${q}%`;
    const wsFilterSql = ws.success ? ' AND workspace_id = ?' : '';
    const wsParam = ws.success ? [ws.data] : [];

    type SearchItem = {
      id: string;
      category: string;
      workspace_id: WorkspaceId;
      title: string;
      snippet: string;
      link_path: string;
      created_at: string;
      meta?: Record<string, unknown>;
    };

    const collected: SearchItem[] = [];
    const want = (cat: string) => category === 'all' || category === cat;

    if (want('conversations')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, module_id, folder_name, updated_at FROM conversations
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR COALESCE(folder_name, '') LIKE ?)
           ORDER BY updated_at DESC LIMIT 30`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        module_id: string;
        folder_name: string | null;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'conversations',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.folder_name ? `Folder: ${r.folder_name} · ${r.module_id}` : `Conversation · ${r.module_id}`,
          link_path: `/chat?conv=${r.id}`,
          created_at: r.updated_at,
          meta: { conversationId: r.id },
        });
      }
    }

    if (want('messages')) {
      const rows = db
        .prepare(
          `SELECT m.id, m.conversation_id, m.workspace_id, m.content, m.role, m.created_at, c.title as conv_title
           FROM messages m
           LEFT JOIN conversations c ON c.id = m.conversation_id
           WHERE m.user_id = ?${ws.success ? ' AND m.workspace_id = ?' : ''} AND m.content LIKE ?
           ORDER BY m.created_at DESC LIMIT 30`,
        )
        .all(userId, ...wsParam, pattern) as Array<{
        id: string;
        conversation_id: string;
        workspace_id: WorkspaceId;
        content: string;
        role: string;
        created_at: string;
        conv_title: string | null;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'messages',
          workspace_id: r.workspace_id,
          title: r.conv_title || 'Chat message',
          snippet: r.content.slice(0, 180),
          link_path: `/chat?conv=${r.conversation_id}`,
          created_at: r.created_at,
          meta: { conversationId: r.conversation_id, role: r.role },
        });
      }
    }

    if (want('projects')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, description, status, updated_at FROM projects
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR description LIKE ?)
           ORDER BY updated_at DESC LIMIT 20`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        description: string;
        status: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'projects',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.description || `Project · ${r.status}`,
          link_path: '/projects',
          created_at: r.updated_at,
        });
      }
    }

    if (want('tasks')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, notes, status, priority, updated_at FROM tasks
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR notes LIKE ?)
           ORDER BY updated_at DESC LIMIT 30`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        notes: string;
        status: string;
        priority: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'tasks',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.notes || `${r.priority} · ${r.status}`,
          link_path: '/projects',
          created_at: r.updated_at,
        });
      }
    }

    if (want('prompts')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, prompt_text, category, updated_at FROM saved_prompts
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR prompt_text LIKE ?)
           ORDER BY updated_at DESC LIMIT 25`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        prompt_text: string;
        category: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'prompts',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.prompt_text.slice(0, 160),
          link_path: '/prompts',
          created_at: r.updated_at,
        });
      }
    }

    if (want('memories')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, content, category, updated_at FROM memories
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR content LIKE ?)
           ORDER BY updated_at DESC LIMIT 25`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        content: string;
        category: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'memories',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: r.content.slice(0, 160),
          link_path: '/memories',
          created_at: r.updated_at,
        });
      }
    }

    if (want('files')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, name, summary, extracted_text, created_at FROM files
           WHERE user_id = ?${wsFilterSql} AND (name LIKE ? OR COALESCE(summary, '') LIKE ? OR COALESCE(extracted_text, '') LIKE ?)
           ORDER BY created_at DESC LIMIT 25`,
        )
        .all(userId, ...wsParam, pattern, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        name: string;
        summary: string | null;
        extracted_text: string | null;
        created_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'files',
          workspace_id: r.workspace_id,
          title: r.name,
          snippet: (r.summary || r.extracted_text || 'Uploaded workspace file').slice(0, 160),
          link_path: '/files',
          created_at: r.created_at,
        });
      }
    }

    if (want('notes')) {
      const rows = db
        .prepare(
          `SELECT id, workspace_id, title, content, note_type, updated_at FROM workspace_notes
           WHERE user_id = ?${wsFilterSql} AND (title LIKE ? OR content LIKE ?)
           ORDER BY updated_at DESC LIMIT 25`,
        )
        .all(userId, ...wsParam, pattern, pattern) as Array<{
        id: string;
        workspace_id: WorkspaceId;
        title: string;
        content: string;
        note_type: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        collected.push({
          id: r.id,
          category: 'notes',
          workspace_id: r.workspace_id,
          title: r.title,
          snippet: (r.content || r.note_type).slice(0, 160),
          link_path: '/intelligence',
          created_at: r.updated_at,
        });
      }
    }

    collected.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    const total = collected.length;
    const offset = (page - 1) * limit;
    const results = collected.slice(offset, offset + limit);
    res.json({ results, total, page, limit });
  });

  router.get('/search/history', requireAuth, (req, res) => {
    const history = db
      .prepare('SELECT id, query, workspace_id, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 12')
      .all(req.auth!.userId);
    res.json({ history });
  });

  router.post('/search/history', requireAuth, (req, res) => {
    const parsed = z
      .object({
        query: z.string().min(1).max(160),
        workspaceId: WorkspaceSchema.nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid search history query.' });
      return;
    }
    const q = parsed.data.query.trim();
    db.prepare('DELETE FROM search_history WHERE user_id = ? AND query = ?').run(req.auth!.userId, q);
    const id = uid();
    db.prepare('INSERT INTO search_history (id, user_id, query, workspace_id) VALUES (?, ?, ?, ?)').run(
      id,
      req.auth!.userId,
      q,
      parsed.data.workspaceId ?? null,
    );
    const created = db.prepare('SELECT id, query, workspace_id, created_at FROM search_history WHERE id = ?').get(id);
    res.status(201).json({ item: created });
  });

  router.delete('/search/history', requireAuth, (req, res) => {
    db.prepare('DELETE FROM search_history WHERE user_id = ?').run(req.auth!.userId);
    res.json({ ok: true });
  });

  // --- WORKSPACE INTELLIGENCE (ENG VOCABULARY, CODE SNIPPETS, WORKSPACE NOTES, RESEARCH COLLECTIONS & SOURCES) ---
  router.get('/intelligence/vocabulary', requireAuth, (req, res) => {
    const items = db
      .prepare('SELECT * FROM vocabulary_items WHERE user_id = ? ORDER BY next_review_at ASC, created_at DESC')
      .all(req.auth!.userId);
    res.json({ items });
  });

  router.post('/intelligence/vocabulary', requireAuth, (req, res) => {
    const parsed = z
      .object({
        word: z.string().min(1).max(120),
        translation: z.string().min(1).max(200),
        part_of_speech: z.string().max(40).default('noun'),
        ipa: z.string().max(80).default(''),
        example_sentence: z.string().max(500).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Word and translation are required.' });
      return;
    }
    const d = parsed.data;
    const id = uid();
    db.prepare(
      `INSERT INTO vocabulary_items (id, user_id, word, translation, part_of_speech, ipa, example_sentence)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.word, d.translation, d.part_of_speech, d.ipa, d.example_sentence);
    const created = db.prepare('SELECT * FROM vocabulary_items WHERE id = ?').get(id);
    res.status(201).json({ item: created });
  });

  router.patch('/intelligence/vocabulary/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        word: z.string().min(1).max(120).optional(),
        translation: z.string().min(1).max(200).optional(),
        mastery_level: z.number().int().min(0).max(5).optional(),
        increment_review: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid vocabulary update.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM vocabulary_items WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.auth!.userId) as { mastery_level: number; review_count: number; next_review_at: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vocabulary item not found.' });
      return;
    }
    const d = parsed.data;
    const nextMastery = d.mastery_level !== undefined ? d.mastery_level : existing.mastery_level;
    const nextReviews = d.increment_review ? existing.review_count + 1 : existing.review_count;
    const intervalHours = [0, 6, 24, 72, 168, 336][nextMastery] || 24;
    const nextReviewAt = d.increment_review
      ? new Date(Date.now() + intervalHours * 3600000).toISOString().replace('T', ' ').slice(0, 19)
      : existing.next_review_at;

    db.prepare(
      `UPDATE vocabulary_items SET
         word = COALESCE(?, word),
         translation = COALESCE(?, translation),
         mastery_level = ?,
         review_count = ?,
         next_review_at = ?,
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(d.word ?? null, d.translation ?? null, nextMastery, nextReviews, nextReviewAt, req.params.id, req.auth!.userId);
    const updated = db.prepare('SELECT * FROM vocabulary_items WHERE id = ?').get(req.params.id);
    res.json({ item: updated });
  });

  router.delete('/intelligence/vocabulary/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM vocabulary_items WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/intelligence/snippets', requireAuth, (req, res) => {
    const snippets = db
      .prepare('SELECT * FROM code_snippets WHERE user_id = ? ORDER BY updated_at DESC')
      .all(req.auth!.userId);
    res.json({ snippets });
  });

  router.post('/intelligence/snippets', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160),
        language: z.string().min(1).max(40).default('typescript'),
        code: z.string().min(1).max(20000),
        notes: z.string().max(2000).default(''),
        tags: z.string().max(200).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Snippet title and code are required.' });
      return;
    }
    const d = parsed.data;
    const id = uid();
    db.prepare(
      `INSERT INTO code_snippets (id, user_id, title, language, code, notes, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.title, d.language, d.code, d.notes, d.tags);
    const created = db.prepare('SELECT * FROM code_snippets WHERE id = ?').get(id);
    res.status(201).json({ snippet: created });
  });

  router.patch('/intelligence/snippets/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160).optional(),
        language: z.string().min(1).max(40).optional(),
        code: z.string().min(1).max(20000).optional(),
        notes: z.string().max(2000).optional(),
        tags: z.string().max(200).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid snippet update.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE code_snippets SET
         title = COALESCE(?, title),
         language = COALESCE(?, language),
         code = COALESCE(?, code),
         notes = COALESCE(?, notes),
         tags = COALESCE(?, tags),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(d.title ?? null, d.language ?? null, d.code ?? null, d.notes ?? null, d.tags ?? null, req.params.id, req.auth!.userId);
    const updated = db.prepare('SELECT * FROM code_snippets WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ snippet: updated });
  });

  router.delete('/intelligence/snippets/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM code_snippets WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/intelligence/notes', requireAuth, (req, res) => {
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
    const noteType = typeof req.query.noteType === 'string' ? req.query.noteType.trim() : '';
    let sql = 'SELECT * FROM workspace_notes WHERE user_id = ?';
    const params: unknown[] = [req.auth!.userId];
    if (ws.success) {
      sql += ' AND workspace_id = ?';
      params.push(ws.data);
    }
    if (noteType) {
      sql += ' AND note_type = ?';
      params.push(noteType);
    }
    sql += ' ORDER BY updated_at DESC';
    const notes = db.prepare(sql).all(...params);
    res.json({ notes });
  });

  router.post('/intelligence/notes', requireAuth, (req, res) => {
    const parsed = z
      .object({
        workspaceId: WorkspaceSchema,
        note_type: z.string().min(1).max(40).default('note'),
        title: z.string().min(1).max(160),
        content: z.string().max(20000).default(''),
        metadata_json: z.string().max(10000).default('{}'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workspace note.' });
      return;
    }
    const d = parsed.data;
    const id = uid();
    db.prepare(
      `INSERT INTO workspace_notes (id, user_id, workspace_id, note_type, title, content, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.workspaceId, d.note_type, d.title, d.content, d.metadata_json);
    const created = db.prepare('SELECT * FROM workspace_notes WHERE id = ?').get(id);
    res.status(201).json({ note: created });
  });

  router.patch('/intelligence/notes/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160).optional(),
        content: z.string().max(20000).optional(),
        note_type: z.string().min(1).max(40).optional(),
        metadata_json: z.string().max(10000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workspace note update.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE workspace_notes SET
         title = COALESCE(?, title),
         content = COALESCE(?, content),
         note_type = COALESCE(?, note_type),
         metadata_json = COALESCE(?, metadata_json),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(d.title ?? null, d.content ?? null, d.note_type ?? null, d.metadata_json ?? null, req.params.id, req.auth!.userId);
    const updated = db.prepare('SELECT * FROM workspace_notes WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ note: updated });
  });

  router.delete('/intelligence/notes/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM workspace_notes WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/intelligence/collections', requireAuth, (req, res) => {
    const collections = db
      .prepare('SELECT * FROM research_collections WHERE user_id = ? ORDER BY updated_at DESC')
      .all(req.auth!.userId);
    res.json({ collections });
  });

  router.post('/intelligence/collections', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(160),
        description: z.string().max(2000).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Collection title is required.' });
      return;
    }
    const id = uid();
    db.prepare('INSERT INTO research_collections (id, user_id, title, description) VALUES (?, ?, ?, ?)').run(
      id,
      req.auth!.userId,
      parsed.data.title,
      parsed.data.description,
    );
    const created = db.prepare('SELECT * FROM research_collections WHERE id = ?').get(id);
    res.status(201).json({ collection: created });
  });

  router.delete('/intelligence/collections/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM research_collections WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  router.get('/intelligence/sources', requireAuth, (req, res) => {
    const collectionId = typeof req.query.collectionId === 'string' ? req.query.collectionId : '';
    const sources = collectionId
      ? db.prepare('SELECT * FROM research_sources WHERE user_id = ? AND collection_id = ? ORDER BY updated_at DESC').all(req.auth!.userId, collectionId)
      : db.prepare('SELECT * FROM research_sources WHERE user_id = ? ORDER BY updated_at DESC').all(req.auth!.userId);
    res.json({ sources });
  });

  router.post('/intelligence/sources', requireAuth, (req, res) => {
    const parsed = z
      .object({
        collection_id: z.string().nullable().optional(),
        title: z.string().min(1).max(200),
        author: z.string().max(160).default(''),
        source_url: z.string().max(500).default(''),
        credibility_note: z.string().max(1000).default(''),
        annotation: z.string().max(4000).default(''),
        citation_text: z.string().max(1000).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Source title is required.' });
      return;
    }
    const d = parsed.data;
    const id = uid();
    db.prepare(
      `INSERT INTO research_sources (id, user_id, collection_id, title, author, source_url, credibility_note, annotation, citation_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.auth!.userId, d.collection_id ?? null, d.title, d.author, d.source_url, d.credibility_note, d.annotation, d.citation_text);
    const created = db.prepare('SELECT * FROM research_sources WHERE id = ?').get(id);
    res.status(201).json({ source: created });
  });

  router.patch('/intelligence/sources/:id', requireAuth, (req, res) => {
    const parsed = z
      .object({
        title: z.string().min(1).max(200).optional(),
        credibility_note: z.string().max(1000).optional(),
        annotation: z.string().max(4000).optional(),
        citation_text: z.string().max(1000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid source update.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE research_sources SET
         title = COALESCE(?, title),
         credibility_note = COALESCE(?, credibility_note),
         annotation = COALESCE(?, annotation),
         citation_text = COALESCE(?, citation_text),
         updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
    ).run(d.title ?? null, d.credibility_note ?? null, d.annotation ?? null, d.citation_text ?? null, req.params.id, req.auth!.userId);
    const updated = db.prepare('SELECT * FROM research_sources WHERE id = ? AND user_id = ?').get(req.params.id, req.auth!.userId);
    res.json({ source: updated });
  });

  router.delete('/intelligence/sources/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM research_sources WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.userId);
    res.json({ ok: true });
  });

  // --- ANALYTICS (REAL DATABASE BACKED) ---
  router.get('/analytics', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : null;
    const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : null;
    const ws = WorkspaceSchema.safeParse(req.query.workspaceId);

    const cutoffDate = from || new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const endDate = to || new Date().toISOString().slice(0, 10);

    let wsFilter = '';
    const baseParams: unknown[] = [userId, cutoffDate, endDate];
    if (ws.success) {
      wsFilter = ' AND workspace_id = ?';
      baseParams.push(ws.data);
    }

    const dailyRows = db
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

    const logRows = db
      .prepare(
        `SELECT provider_id, model_id, group_id, workspace_id, status, input_tokens, output_tokens, latency_ms, estimated_cost_usd, created_at
         FROM usage_logs
         WHERE user_id = ? AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?${wsFilter}
         ORDER BY created_at DESC LIMIT 1000`,
      )
      .all(...baseParams) as Array<{
      provider_id: string;
      model_id: string;
      group_id: 'POWER' | 'FAST';
      workspace_id: WorkspaceId;
      status: string;
      input_tokens: number;
      output_tokens: number;
      latency_ms: number;
      estimated_cost_usd: number;
      created_at: string;
    }>;

    res.json({
      range: { from: cutoffDate, to: endDate, days },
      isDemoData: false,
      daily: dailyRows,
      logs: logRows,
    });
  });

  router.get('/analytics/export', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT created_at, workspace_id, provider_id, model_id, group_id, task_type, status, fallback_from_model, input_tokens, output_tokens, latency_ms, estimated_cost_usd
         FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5000`,
      )
      .all(req.auth!.userId) as Array<Record<string, unknown>>;

    const headers = [
      'created_at',
      'workspace_id',
      'provider_id',
      'model_id',
      'group_id',
      'task_type',
      'status',
      'fallback_from_model',
      'input_tokens',
      'output_tokens',
      'latency_ms',
      'estimated_cost_usd',
    ];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kyvra-analytics.csv"');
    res.send(csvLines.join('\n'));
  });

  // --- SETTINGS & SYSTEM ---
  router.get('/settings', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const profile = db.prepare('SELECT id, email, display_name, avatar_url, default_workspace FROM profiles WHERE id = ?').get(userId);
    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    res.json({ profile, settings });
  });

  router.patch('/settings', requireAuth, (req, res) => {
    const parsed = z
      .object({
        display_name: z.string().min(1).max(80).optional(),
        default_workspace: WorkspaceSchema.optional(),
        theme: z.enum(['light', 'dark']).optional(),
        language: z.string().min(2).max(10).optional(),
        memory_enabled: z.boolean().optional(),
        notifications_enabled: z.boolean().optional(),
        daily_request_limit: z.number().int().min(10).max(50000).optional(),
        daily_token_limit: z.number().int().min(1000).max(100000000).optional(),
        monthly_budget_usd: z.number().min(0).max(100000).optional(),
        auto_fallback: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }

    const d = parsed.data;
    const userId = req.auth!.userId;

    if (d.display_name || d.default_workspace) {
      db.prepare(
        `UPDATE profiles SET
           display_name = COALESCE(?, display_name),
           default_workspace = COALESCE(?, default_workspace),
           updated_at = datetime('now')
         WHERE id = ?`,
      ).run(d.display_name ?? null, d.default_workspace ?? null, userId);
    }

    db.prepare(
      `UPDATE user_settings SET
         theme = COALESCE(?, theme),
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
      d.theme ?? null,
      d.language ?? null,
      d.memory_enabled !== undefined ? (d.memory_enabled ? 1 : 0) : null,
      d.notifications_enabled !== undefined ? (d.notifications_enabled ? 1 : 0) : null,
      d.daily_request_limit ?? null,
      d.daily_token_limit ?? null,
      d.monthly_budget_usd ?? null,
      d.auto_fallback !== undefined ? (d.auto_fallback ? 1 : 0) : null,
      userId,
    );

    const profile = db.prepare('SELECT id, email, display_name, avatar_url, default_workspace FROM profiles WHERE id = ?').get(userId);
    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    res.json({ profile, settings });
  });

  router.get('/system/supabase', requireAuth, async (_req, res) => {
    const status = await checkSupabaseConnection();
    res.json(status);
  });

  router.post('/system/supabase/test', requireAuth, async (_req, res) => {
    resetSupabaseClientCache();
    const status = await checkSupabaseConnection();
    res.json(status);
  });

  router.get('/system/export', requireAuth, (req, res) => {
    const userId = req.auth!.userId;
    const bundle = {
      exportedAt: new Date().toISOString(),
      profile: db.prepare('SELECT id, email, display_name, default_workspace FROM profiles WHERE id = ?').get(userId),
      settings: db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId),
      conversations: db.prepare('SELECT * FROM conversations WHERE user_id = ?').all(userId),
      messages: db.prepare('SELECT * FROM messages WHERE user_id = ?').all(userId),
      projects: db.prepare('SELECT * FROM projects WHERE user_id = ?').all(userId),
      tasks: db.prepare('SELECT * FROM tasks WHERE user_id = ?').all(userId),
      memories: db.prepare('SELECT * FROM memories WHERE user_id = ?').all(userId),
      saved_prompts: db.prepare('SELECT * FROM saved_prompts WHERE user_id = ?').all(userId),
      notifications: db.prepare('SELECT * FROM notifications WHERE user_id = ?').all(userId),
      vocabulary_items: db.prepare('SELECT * FROM vocabulary_items WHERE user_id = ?').all(userId),
      code_snippets: db.prepare('SELECT * FROM code_snippets WHERE user_id = ?').all(userId),
      workspace_notes: db.prepare('SELECT * FROM workspace_notes WHERE user_id = ?').all(userId),
      research_collections: db.prepare('SELECT * FROM research_collections WHERE user_id = ?').all(userId),
      research_sources: db.prepare('SELECT * FROM research_sources WHERE user_id = ?').all(userId),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="kyvra-backup.json"');
    res.send(JSON.stringify(bundle, null, 2));
  });

  return router;
}
