import express, { type NextFunction, type Request, type Response } from 'express';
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
import { PRIMARY_USER_ID, uid, type WorkspaceId } from './db.js';
import { createNotification } from './notifications.js';
import { store } from './store.js';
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
const WORKSPACE_ORDER: Record<string, number> = { ENG: 1, CODE: 2, BIZ: 3, RESEARCH: 4 };

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file.bin';
}

function ah(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // --- HEALTH ---
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'kyvra-gateway', timestamp: new Date().toISOString() });
  });

  // --- AUTHENTICATION ---
  router.get(
    '/auth/status',
    ah(async (_req, res) => {
      res.json(await getAuthBootstrapStatus());
    }),
  );

  router.post(
    '/auth/setup',
    authRateLimit,
    ah(async (req, res) => {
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
      const result = await createInitialMasterKey(parsed.data.accessKey, ws);
      if (!result.ok) {
        res.status(409).json({ error: result.error });
        return;
      }

      const session = await mintSessionToken(PRIMARY_USER_ID, ws);
      const profile = await store.getProfile(PRIMARY_USER_ID);
      res.status(201).json({
        token: session.token,
        expiresAt: session.expiresAt,
        targetWorkspace: ws,
        user: profile,
      });
    }),
  );

  router.post(
    '/auth/login',
    authRateLimit,
    ah(async (req, res) => {
      const parsed = z.object({ accessKey: z.string().min(1).max(256) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter your access key.' });
        return;
      }

      const check = await validateCredential(parsed.data.accessKey);
      if (!check.valid || !check.userId) {
        res.status(401).json({ error: 'Invalid access key. Access denied.' });
        return;
      }

      const targetWorkspace = check.targetWorkspace || 'ENG';
      const session = await mintSessionToken(check.userId, targetWorkspace);
      const profile = await store.getProfile(check.userId);

      res.json({
        token: session.token,
        expiresAt: session.expiresAt,
        targetWorkspace,
        user: profile,
      });
    }),
  );

  router.post(
    '/auth/logout',
    requireAuth,
    ah(async (req, res) => {
      if (req.auth) {
        await revokeSessionToken(req.auth.tokenId);
      }
      res.json({ ok: true });
    }),
  );

  router.get(
    '/auth/me',
    requireAuth,
    ah(async (req, res) => {
      const userId = req.auth!.userId;
      const [profile, settings] = await Promise.all([
        store.getProfile(userId),
        store.getUserSettings(userId),
      ]);
      res.json({
        user: profile,
        settings,
        targetWorkspace: req.auth!.targetWorkspace,
        expiresAt: req.auth!.expiresAt,
      });
    }),
  );

  router.get(
    '/auth/credentials',
    requireAuth,
    ah(async (req, res) => {
      const credentials = await store.listCredentials(req.auth!.userId);
      res.json({ credentials });
    }),
  );

  router.post(
    '/auth/credentials',
    requireAuth,
    ah(async (req, res) => {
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
      const created = await store.createCredential({
        userId: req.auth!.userId,
        label: parsed.data.label,
        keyHash: hashAccessKey(parsed.data.accessKey),
        targetWorkspace: parsed.data.targetWorkspace ?? null,
      });
      res.status(201).json({
        id: created.id,
        label: parsed.data.label,
        target_workspace: parsed.data.targetWorkspace ?? null,
      });
    }),
  );

  router.delete(
    '/auth/credentials/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.revokeCredential(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  // --- WORKSPACES ---
  router.get(
    '/workspaces',
    requireAuth,
    ah(async (req, res) => {
      const userId = req.auth!.userId;
      const [rawWorkspaces, preferences, counts] = await Promise.all([
        store.listWorkspaces(),
        store.listWorkspaceModels(userId),
        store.getAllWorkspaceCountsByWs(userId),
      ]);
      const workspaces = [...rawWorkspaces].sort(
        (a, b) => (WORKSPACE_ORDER[String((a as { id?: string }).id)] || 99) - (WORKSPACE_ORDER[String((b as { id?: string }).id)] || 99),
      );
      res.json({ workspaces, preferences, counts });
    }),
  );

  router.patch(
    '/workspaces/:id',
    requireAuth,
    ah(async (req, res) => {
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

      const preference = await store.upsertWorkspaceModel(req.auth!.userId, wsParse.data, parsed.data);
      res.json({ preference });
    }),
  );

  // --- CONVERSATIONS & MESSAGES ---
  router.get(
    '/conversations',
    requireAuth,
    ah(async (req, res) => {
      const userId = req.auth!.userId;
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const conversations = await store.listConversations(userId, ws.success ? ws.data : undefined, q, 100);
      res.json({ conversations });
    }),
  );

  router.post(
    '/conversations',
    requireAuth,
    ah(async (req, res) => {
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

      const wsPref = await store.getWorkspaceModel(req.auth!.userId, parsed.data.workspaceId);
      const conversation = await store.createConversation({
        userId: req.auth!.userId,
        workspaceId: parsed.data.workspaceId,
        moduleId: parsed.data.moduleId || 'chat',
        title: parsed.data.title || 'New Conversation',
        routingMode: parsed.data.routingMode || 'auto',
        contextWindow: Number(wsPref?.context_window) || 16,
        folderName: parsed.data.folderName?.trim() || null,
      });
      res.status(201).json({ conversation });
    }),
  );

  router.patch(
    '/conversations/:id',
    requireAuth,
    ah(async (req, res) => {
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

      const id = String(req.params.id);
      const existing = await store.getConversation(req.auth!.userId, id);
      if (!existing) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }

      const nextFolder =
        parsed.data.folder_name !== undefined
          ? (parsed.data.folder_name?.trim() || null)
          : existing.folder_name;

      const updated = await store.updateConversation(req.auth!.userId, id, {
        title: parsed.data.title,
        is_pinned: parsed.data.is_pinned,
        routing_mode: parsed.data.routing_mode,
        context_window: parsed.data.context_window,
        folder_name: nextFolder,
      });
      res.json({ conversation: updated });
    }),
  );

  router.delete(
    '/conversations/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteConversation(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/conversations/:id/messages',
    requireAuth,
    ah(async (req, res) => {
      const id = String(req.params.id);
      const conv = await store.getConversation(req.auth!.userId, id);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      const messages = await store.listMessages(req.auth!.userId, id);
      res.json({ messages });
    }),
  );

  router.patch(
    '/messages/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const id = String(req.params.id);
      const existing = await store.getMessage(req.auth!.userId, id);
      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const updated = await store.updateMessage(req.auth!.userId, id, parsed.data);
      res.json({ message: updated });
    }),
  );

  router.delete(
    '/messages/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteMessage(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/messages/favorites',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const messages = await store.listFavoriteMessages(req.auth!.userId, ws.success ? ws.data : undefined);
      res.json({ messages });
    }),
  );

  router.delete(
    '/conversations/:id/messages/after/:messageId',
    requireAuth,
    ah(async (req, res) => {
      const result = await store.deleteMessagesAfter(
        req.auth!.userId,
        String(req.params.id),
        String(req.params.messageId),
      );
      if (!result.found) {
        res.status(404).json({ error: 'Target message not found.' });
        return;
      }
      res.json({ ok: true, deletedCount: result.deletedCount });
    }),
  );

  // --- SMART AI STREAMING CHAT ---
  router.post(
    '/chat/stream',
    requireAuth,
    ah(async (req: Request, res: Response) => {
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
      const { conversationId, workspaceId, prompt, routingMode, preferredModelId, attachmentFileIds, skipUserInsert } =
        parsed.data;

      const conv = await store.getConversation(userId, conversationId);
      if (!conv || conv.workspace_id !== workspaceId) {
        res.status(404).json({ error: 'Conversation not found in this workspace.' });
        return;
      }

      const [wsRow, wsPref, userSettings] = await Promise.all([
        store.getWorkspace(workspaceId),
        store.getWorkspaceModel(userId, workspaceId),
        store.getUserSettings(userId),
      ]);

      let memoryBlock = '';
      if (!userSettings || userSettings.memory_enabled === 1) {
        const memories = (await store.listMemories(userId, workspaceId, true)).slice(0, 12);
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
        const files = await store.getFilesByIds(userId, workspaceId, attachmentFileIds);
        for (const f of files) {
          attachedNames.push(f.name);
          const isImage = ['image/png', 'image/jpeg', 'image/webp'].includes(f.mime_type);
          if (isImage && f.storage_path) {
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

      const basePrompt =
        (wsPref?.system_prompt_override ? String(wsPref.system_prompt_override).trim() : '') ||
        String(wsRow?.system_prompt || '');
      const moduleHint =
        parsed.data.moduleId && parsed.data.moduleId !== 'chat'
          ? `\nActive workspace module: ${parsed.data.moduleId}. Tailor formatting and depth accordingly.`
          : '';
      const fullSystemPrompt = `${basePrompt}${moduleHint}${memoryBlock}`;

      const windowSize = conv.context_window || Number(wsPref?.context_window) || 16;
      const history = await store.listRecentContextMessages(userId, conversationId, windowSize);

      if (skipUserInsert && history.length > 0 && history[history.length - 1].role === 'user') {
        history.pop();
      }

      if (!skipUserInsert) {
        await store.insertMessage({
          userId,
          conversationId,
          workspaceId,
          role: 'user',
          content: prompt,
          attachmentsJson: JSON.stringify(attachedNames),
        });

        if (conv.title === 'New Conversation') {
          const autoTitle = prompt.replace(/\s+/g, ' ').trim().slice(0, 56);
          await store.updateConversation(userId, conversationId, {
            title: autoTitle || 'Conversation',
            touchUpdatedAt: true,
          });
        } else {
          await store.updateConversation(userId, conversationId, { touchUpdatedAt: true });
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

        const insertedAssistant = await store.insertMessage({
          userId,
          conversationId,
          workspaceId,
          role: 'assistant',
          content: result.text,
          modelUsed: result.modelIdentifier,
          providerUsed: result.providerId,
          groupUsed: result.group,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          latencyMs: result.latencyMs,
        });

        await store.updateConversation(userId, conversationId, { touchUpdatedAt: true });

        res.write(
          `data: ${JSON.stringify({
            type: 'done',
            messageId: insertedAssistant.id,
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
    }),
  );

  // --- ONE-SHOT SPECIALIZED MODULE AI ASSIST ---
  router.post(
    '/workspace/assist',
    requireAuth,
    ah(async (req, res) => {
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
      const wsRow = await store.getWorkspace(workspaceId);

      try {
        const result = await runOneShotAI({
          userId,
          workspaceId,
          prompt,
          systemPrompt: `${String(wsRow?.system_prompt || '')}\nActive module: ${moduleId}. Provide clear, structured output.`,
          routingMode:
            routingMode ||
            (classifyTaskComplexity(prompt, workspaceId, 'auto').group.toLowerCase() as 'fast' | 'power'),
        });
        res.json(result);
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'AI Gateway failed.' });
      }
    }),
  );

  // --- PROVIDERS & 20 MODEL SLOTS ---
  router.get(
    '/providers',
    requireAuth,
    ah(async (req, res) => {
      const [providers, healthRows, usageAgg] = await Promise.all([
        store.listProviders(),
        store.listProviderHealth(),
        store.getUsageStatsByProvider(req.auth!.userId),
      ]);

      const healthMap = new Map(healthRows.map((h) => [String(h.provider_id), h]));
      const usageMap = new Map(usageAgg.map((u) => [String(u.provider_id), u]));

      const enriched = providers.map((p) => {
        const health = healthMap.get(p.id);
        const secretConfigured = isProviderSecretConfigured(p.secret_env_var);
        const usage = usageMap.get(p.id) || {
          total_requests: 0,
          fallback_count: 0,
          total_input_tokens: 0,
          total_output_tokens: 0,
          total_cost_usd: 0,
        };
        return {
          ...p,
          health_status: secretConfigured ? (health?.status || 'healthy') : 'awaiting_credentials',
          last_health_check: health?.last_health_check ?? null,
          last_successful_request: health?.last_successful_request ?? null,
          last_error: health?.last_error ?? null,
          avg_latency_ms: health?.avg_latency_ms ?? 0,
          error_rate: health?.error_rate ?? 0,
          quota_status: health?.quota_status ?? 'Quota information unavailable.',
          secret_configured: secretConfigured,
          usage,
        };
      });

      res.json({ providers: enriched });
    }),
  );

  router.post(
    '/providers',
    requireAuth,
    ah(async (req, res) => {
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
        res.status(400).json({
          error: 'Invalid provider configuration. Ensure ID is lowercase alphanumeric and secret env var is UPPER_SNAKE_CASE.',
        });
        return;
      }

      const d = parsed.data;
      await store.createProvider({
        ...d,
        hasSecret: isProviderSecretConfigured(d.secret_env_var),
      });
      res.status(201).json({ ok: true, id: d.id });
    }),
  );

  router.patch(
    '/providers/:id',
    requireAuth,
    ah(async (req, res) => {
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
      await store.updateProvider(String(req.params.id), parsed.data);
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/providers/:id',
    requireAuth,
    ah(async (req, res) => {
      const id = String(req.params.id);
      if (id === 'google_gemini') {
        res.status(400).json({ error: 'Core Google Gemini provider cannot be removed.' });
        return;
      }
      await store.deleteProvider(id);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/providers/:id/test',
    requireAuth,
    ah(async (req, res) => {
      try {
        const result = await testProviderConnection(String(req.params.id));
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Test failed' });
      }
    }),
  );

  router.get(
    '/models',
    requireAuth,
    ah(async (_req, res) => {
      const [groups, models] = await Promise.all([store.listModelGroups(), store.listModels()]);
      const enriched = models.map((m) => ({
        ...m,
        secret_configured: isProviderSecretConfigured(String(m.secret_env_var)),
      }));
      res.json({ groups, models: enriched });
    }),
  );

  router.put(
    '/models/slot',
    requireAuth,
    ah(async (req, res) => {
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
      const model = await store.upsertModelSlot({
        ...d,
        supports_streaming: true,
      });
      res.json({ model });
    }),
  );

  // --- MEMORIES (ISOLATED PER WORKSPACE) ---
  router.get(
    '/memories',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      if (!ws.success) {
        res.status(400).json({ error: 'Valid workspaceId is required.' });
        return;
      }
      const memories = await store.listMemories(req.auth!.userId, ws.data);
      res.json({ memories });
    }),
  );

  router.post(
    '/memories',
    requireAuth,
    ah(async (req, res) => {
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
      const memory = await store.createMemory({
        userId: req.auth!.userId,
        workspaceId: parsed.data.workspaceId,
        category: parsed.data.category,
        title: parsed.data.title,
        content: parsed.data.content,
      });
      res.status(201).json({ memory });
    }),
  );

  router.patch(
    '/memories/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const memory = await store.updateMemory(req.auth!.userId, String(req.params.id), parsed.data);
      res.json({ memory });
    }),
  );

  router.delete(
    '/memories/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteMemory(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/memories',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      await store.clearMemories(req.auth!.userId, ws.success ? ws.data : undefined);
      res.json({ ok: true });
    }),
  );

  // --- PROJECTS & TASKS ---
  router.get(
    '/projects',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const projects = await store.listProjects(req.auth!.userId, ws.success ? ws.data : undefined);
      res.json({ projects });
    }),
  );

  router.post(
    '/projects',
    requireAuth,
    ah(async (req, res) => {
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
      const project = await store.createProject({
        userId: req.auth!.userId,
        workspaceId: parsed.data.workspaceId,
        title: parsed.data.title,
        description: parsed.data.description,
        status: parsed.data.status,
        dueDate: parsed.data.due_date ?? null,
      });
      res.status(201).json({ project });
    }),
  );

  router.patch(
    '/projects/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const project = await store.updateProject(req.auth!.userId, String(req.params.id), parsed.data);
      res.json({ project });
    }),
  );

  router.delete(
    '/projects/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteProject(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.post(
    '/projects/:id/ai-plan',
    requireAuth,
    ah(async (req, res) => {
      const project = await store.getProject(req.auth!.userId, String(req.params.id));
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      try {
        const result = await runOneShotAI({
          userId: req.auth!.userId,
          workspaceId: project.workspace_id,
          routingMode: 'power',
          systemPrompt:
            'You are a meticulous project strategist. Produce a clear, milestone-driven execution plan with concrete deliverables.',
          prompt: `Create an actionable execution plan for this ${project.workspace_id} project.\nTitle: ${project.title}\nDescription: ${project.description || 'No description provided.'}\nInclude 4-6 concrete milestones and immediate next actions.`,
        });

        const updated = await store.updateProject(req.auth!.userId, project.id, { ai_plan: result.text });
        res.json({ project: updated });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to generate AI plan.' });
      }
    }),
  );

  router.get(
    '/tasks',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
      const tasks = await store.listTasks(req.auth!.userId, {
        workspaceId: ws.success ? ws.data : undefined,
        projectId: projectId || undefined,
      });
      res.json({ tasks });
    }),
  );

  router.post(
    '/tasks',
    requireAuth,
    ah(async (req, res) => {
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
      const d = parsed.data;
      const task = await store.createTask({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        projectId: d.project_id ?? null,
        parentTaskId: d.parent_task_id ?? null,
        title: d.title,
        notes: d.notes,
        priority: d.priority,
        status: d.status,
        dueDate: d.due_date ?? null,
      });
      res.status(201).json({ task });
    }),
  );

  router.patch(
    '/tasks/:id',
    requireAuth,
    ah(async (req, res) => {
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

      const id = String(req.params.id);
      const existing = await store.getTask(req.auth!.userId, id);
      if (!existing) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }

      const d = parsed.data;
      const nextDue = d.due_date !== undefined ? d.due_date : existing.due_date;
      const updated = await store.updateTask(req.auth!.userId, id, {
        title: d.title,
        notes: d.notes,
        priority: d.priority,
        status: d.status,
        due_date: nextDue,
      });

      if (d.status === 'done' && existing.status !== 'done') {
        await createNotification({
          userId: req.auth!.userId,
          workspaceId: existing.workspace_id,
          type: 'task_completed',
          title: 'Task completed',
          message: d.title || existing.title,
          linkPath: '/projects',
        });
      }

      res.json({ task: updated });
    }),
  );

  router.delete(
    '/tasks/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteTask(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.post(
    '/tasks/ai-plan',
    requireAuth,
    ah(async (req, res) => {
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

        for (const item of rawItems.slice(0, 8)) {
          const title = String(item.title || '').trim().slice(0, 180);
          if (!title) continue;
          const notes = String(item.notes || '').trim().slice(0, 1000);
          const priority = validPriorities.has(String(item.priority)) ? String(item.priority) : 'medium';
          const daysOffset = Math.min(60, Math.max(1, Number(item.due_days) || 3));
          const dueDate = new Date(Date.now() + daysOffset * 86400000).toISOString().slice(0, 10);

          if (d.autoCreate) {
            const task = await store.createTask({
              userId: req.auth!.userId,
              workspaceId: d.workspaceId,
              projectId: d.projectId ?? null,
              title,
              notes,
              priority,
              status: 'todo',
              dueDate,
            });
            createdTasks.push(task);
          } else {
            createdTasks.push({ title, notes, priority, due_date: dueDate });
          }
        }

        res.status(201).json({ tasks: createdTasks, modelUsed: result.modelIdentifier });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'AI task planning failed.' });
      }
    }),
  );

  // --- FILE INTELLIGENCE ---
  router.get(
    '/files',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const files = await store.listFiles(req.auth!.userId, ws.success ? ws.data : undefined, q);
      res.json({ files });
    }),
  );

  router.post(
    '/files/upload',
    requireAuth,
    upload.single('file'),
    ah(async (req, res) => {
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
        res.status(400).json({
          error: `Unsupported file type "${ext}". Allowed: TXT, MD, CSV, JSON, PDF, DOCX, PNG, JPG, WEBP.`,
        });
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

      const file = await store.createFile({
        id: fileId,
        userId,
        workspaceId,
        name: req.file.originalname,
        mimeType: req.file.mimetype || 'application/octet-stream',
        sizeBytes: req.file.size,
        storagePath: destPath,
        extractedText,
      });

      res.status(201).json({ file });
    }),
  );

  router.get(
    '/files/:id/download',
    requireAuth,
    ah(async (req, res) => {
      const file = await store.getFile(req.auth!.userId, String(req.params.id));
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
    }),
  );

  router.post(
    '/files/:id/analyze',
    requireAuth,
    ah(async (req, res) => {
      const file = await store.getFile(req.auth!.userId, String(req.params.id));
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
        const updated = await store.updateFileSummary(req.auth!.userId, file.id, result.text);
        await createNotification({
          userId: req.auth!.userId,
          workspaceId: file.workspace_id,
          type: 'file_processed',
          title: `Analyzed ${file.name}`,
          message: `AI synthesis completed via ${result.modelIdentifier}.`,
          linkPath: '/files',
        });
        res.json({ file: updated });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'File analysis failed.' });
      }
    }),
  );

  router.delete(
    '/files/:id',
    requireAuth,
    ah(async (req, res) => {
      const id = String(req.params.id);
      const file = await store.getFile(req.auth!.userId, id);
      if (file) {
        const resolved = path.resolve(file.storage_path);
        if (resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
        await store.deleteFile(req.auth!.userId, id);
      }
      res.json({ ok: true });
    }),
  );

  // --- AI AGENTS & AUTOMATION ---
  router.get(
    '/agents/workflows',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const workflows = await store.listWorkflows(req.auth!.userId, ws.success ? ws.data : undefined);
      res.json({ workflows });
    }),
  );

  router.post(
    '/agents/workflows',
    requireAuth,
    ah(async (req, res) => {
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
      const d = parsed.data;
      const workflow = await store.createWorkflow({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        title: d.title,
        description: d.description,
        promptTemplate: d.prompt_template,
        requiresConfirmation: d.requires_confirmation,
      });
      res.status(201).json({ workflow });
    }),
  );

  router.delete(
    '/agents/workflows/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteWorkflow(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/agents/runs',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const runs = await store.listAgentRuns(req.auth!.userId, ws.success ? ws.data : undefined);
      res.json({ runs });
    }),
  );

  router.post(
    '/agents/runs',
    requireAuth,
    ah(async (req, res) => {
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
      const run = await store.createAgentRun({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        agentName: d.agentName,
        goal: d.goal,
        stepsJson: JSON.stringify(steps),
        status: d.requiresConfirmation ? 'awaiting_confirmation' : 'pending',
      });
      res.status(201).json({ run });
    }),
  );

  router.post(
    '/agents/runs/:id/execute',
    requireAuth,
    ah(async (req, res) => {
      const run = await store.getAgentRun(req.auth!.userId, String(req.params.id));
      if (!run) {
        res.status(404).json({ error: 'Agent run not found.' });
        return;
      }

      await store.updateAgentRun(req.auth!.userId, run.id, { status: 'running' });

      try {
        const memories = (await store.listMemories(req.auth!.userId, run.workspace_id, true)).slice(0, 8);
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

        const updated = await store.updateAgentRun(req.auth!.userId, run.id, {
          status: 'completed',
          stepsJson: JSON.stringify(completedSteps),
          resultSummary: result.text,
        });

        await createNotification({
          userId: req.auth!.userId,
          workspaceId: run.workspace_id,
          type: 'agent_completed',
          title: `Agent "${run.agent_name}" completed`,
          message: `Run finished via ${result.modelIdentifier}.`,
          linkPath: '/agents',
        });

        res.json({ run: updated });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Agent execution failed';
        const failedSteps = [
          { step: 1, title: 'Load workspace context & approved memories', status: 'completed' },
          { step: 2, title: 'Execute via AI Gateway', status: 'failed' },
        ];
        await store.updateAgentRun(req.auth!.userId, run.id, {
          status: 'failed',
          stepsJson: JSON.stringify(failedSteps),
          resultSummary: errMsg,
        });
        res.status(502).json({ error: errMsg });
      }
    }),
  );

  router.delete(
    '/agents/runs/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteAgentRun(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  // --- SAVED PROMPTS (LIBRARY 2.0) ---
  router.get(
    '/prompts',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const prompts = await store.listSavedPrompts(req.auth!.userId, {
        workspaceId: ws.success ? ws.data : undefined,
        category: category && category !== 'All' ? category : undefined,
        q: q || undefined,
      });
      res.json({ prompts });
    }),
  );

  router.post(
    '/prompts',
    requireAuth,
    ah(async (req, res) => {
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
      const d = parsed.data;
      const prompt = await store.createSavedPrompt({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        moduleId: d.moduleId,
        title: d.title,
        promptText: d.promptText,
        category: d.category,
        isFavorite: d.isFavorite,
      });
      res.status(201).json({ prompt });
    }),
  );

  router.patch(
    '/prompts/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const prompt = await store.updateSavedPrompt(req.auth!.userId, String(req.params.id), {
        title: d.title,
        prompt_text: d.promptText,
        category: d.category,
        workspace_id: d.workspaceId,
        is_favorite: d.isFavorite,
      });
      res.json({ prompt });
    }),
  );

  router.delete(
    '/prompts/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteSavedPrompt(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  // --- NOTIFICATION CENTER ---
  router.get(
    '/notifications',
    requireAuth,
    ah(async (req, res) => {
      const data = await store.listNotifications(req.auth!.userId, 'all', 80);
      res.json(data);
    }),
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    ah(async (req, res) => {
      await store.markAllNotificationsRead(req.auth!.userId);
      res.json({ ok: true });
    }),
  );

  router.patch(
    '/notifications/:id',
    requireAuth,
    ah(async (req, res) => {
      const parsed = z.object({ is_read: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid notification update.' });
        return;
      }
      const notification = await store.setNotificationRead(
        req.auth!.userId,
        String(req.params.id),
        parsed.data.is_read,
      );
      res.json({ notification });
    }),
  );

  router.delete(
    '/notifications/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteNotification(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/notifications',
    requireAuth,
    ah(async (req, res) => {
      await store.clearNotifications(req.auth!.userId);
      res.json({ ok: true });
    }),
  );

  // --- GLOBAL SMART SEARCH ---
  router.get(
    '/search',
    requireAuth,
    ah(async (req, res) => {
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

      const collected = await store.globalSearch(userId, q, ws.success ? ws.data : undefined, category);
      const total = collected.length;
      const offset = (page - 1) * limit;
      const results = collected.slice(offset, offset + limit);
      res.json({ results, total, page, limit });
    }),
  );

  router.get(
    '/search/history',
    requireAuth,
    ah(async (req, res) => {
      const history = await store.listSearchHistory(req.auth!.userId, 12);
      res.json({ history });
    }),
  );

  router.post(
    '/search/history',
    requireAuth,
    ah(async (req, res) => {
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
      await store.addSearchHistory(req.auth!.userId, q, parsed.data.workspaceId ?? null);
      const history = await store.listSearchHistory(req.auth!.userId, 1);
      res.status(201).json({ item: history[0] || null });
    }),
  );

  router.delete(
    '/search/history',
    requireAuth,
    ah(async (req, res) => {
      await store.clearSearchHistory(req.auth!.userId);
      res.json({ ok: true });
    }),
  );

  // --- WORKSPACE INTELLIGENCE ---
  router.get(
    '/intelligence/vocabulary',
    requireAuth,
    ah(async (req, res) => {
      const items = await store.listVocabulary(req.auth!.userId);
      res.json({ items });
    }),
  );

  router.post(
    '/intelligence/vocabulary',
    requireAuth,
    ah(async (req, res) => {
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
      const item = await store.createVocabulary({
        userId: req.auth!.userId,
        word: d.word,
        translation: d.translation,
        partOfSpeech: d.part_of_speech,
        ipa: d.ipa,
        exampleSentence: d.example_sentence,
      });
      res.status(201).json({ item });
    }),
  );

  router.patch(
    '/intelligence/vocabulary/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const id = String(req.params.id);
      const existing = (await store.getVocabulary(req.auth!.userId, id)) as
        | { mastery_level?: number; review_count?: number; next_review_at?: string }
        | null;
      if (!existing) {
        res.status(404).json({ error: 'Vocabulary item not found.' });
        return;
      }
      const d = parsed.data;
      const currentMastery = Number(existing.mastery_level) || 0;
      const currentReviews = Number(existing.review_count) || 0;
      const nextMastery = d.mastery_level !== undefined ? d.mastery_level : currentMastery;
      const nextReviews = d.increment_review ? currentReviews + 1 : currentReviews;
      const intervalHours = [0, 6, 24, 72, 168, 336][nextMastery] || 24;
      const nextReviewAt = d.increment_review
        ? new Date(Date.now() + intervalHours * 3600000).toISOString()
        : String(existing.next_review_at || new Date().toISOString());

      const item = await store.updateVocabulary(req.auth!.userId, id, {
        word: d.word,
        translation: d.translation,
        mastery_level: nextMastery,
        review_count: nextReviews,
        next_review_at: nextReviewAt,
      });
      res.json({ item });
    }),
  );

  router.delete(
    '/intelligence/vocabulary/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteVocabulary(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/intelligence/snippets',
    requireAuth,
    ah(async (req, res) => {
      const snippets = await store.listSnippets(req.auth!.userId);
      res.json({ snippets });
    }),
  );

  router.post(
    '/intelligence/snippets',
    requireAuth,
    ah(async (req, res) => {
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
      const snippet = await store.createSnippet({
        userId: req.auth!.userId,
        ...parsed.data,
      });
      res.status(201).json({ snippet });
    }),
  );

  router.patch(
    '/intelligence/snippets/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const snippet = await store.updateSnippet(req.auth!.userId, String(req.params.id), parsed.data);
      res.json({ snippet });
    }),
  );

  router.delete(
    '/intelligence/snippets/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteSnippet(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/intelligence/notes',
    requireAuth,
    ah(async (req, res) => {
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);
      const noteType = typeof req.query.noteType === 'string' ? req.query.noteType.trim() : '';
      const notes = await store.listNotes(
        req.auth!.userId,
        ws.success ? ws.data : undefined,
        noteType || undefined,
      );
      res.json({ notes });
    }),
  );

  router.post(
    '/intelligence/notes',
    requireAuth,
    ah(async (req, res) => {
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
      const note = await store.createNote({
        userId: req.auth!.userId,
        workspaceId: d.workspaceId,
        noteType: d.note_type,
        title: d.title,
        content: d.content,
        metadataJson: d.metadata_json,
      });
      res.status(201).json({ note });
    }),
  );

  router.patch(
    '/intelligence/notes/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const note = await store.updateNote(req.auth!.userId, String(req.params.id), {
        title: parsed.data.title,
        content: parsed.data.content,
        metadata_json: parsed.data.metadata_json,
      });
      res.json({ note });
    }),
  );

  router.delete(
    '/intelligence/notes/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteNote(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/intelligence/collections',
    requireAuth,
    ah(async (req, res) => {
      const collections = await store.listResearchCollections(req.auth!.userId);
      res.json({ collections });
    }),
  );

  router.post(
    '/intelligence/collections',
    requireAuth,
    ah(async (req, res) => {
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
      const collection = await store.createResearchCollection({
        userId: req.auth!.userId,
        ...parsed.data,
      });
      res.status(201).json({ collection });
    }),
  );

  router.delete(
    '/intelligence/collections/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteResearchCollection(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get(
    '/intelligence/sources',
    requireAuth,
    ah(async (req, res) => {
      const collectionId = typeof req.query.collectionId === 'string' ? req.query.collectionId : '';
      const sources = await store.listResearchSources(req.auth!.userId, collectionId || undefined);
      res.json({ sources });
    }),
  );

  router.post(
    '/intelligence/sources',
    requireAuth,
    ah(async (req, res) => {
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
      const source = await store.createResearchSource({
        userId: req.auth!.userId,
        collectionId: d.collection_id ?? null,
        title: d.title,
        author: d.author,
        sourceUrl: d.source_url,
        credibilityNote: d.credibility_note,
        annotation: d.annotation,
        citationText: d.citation_text,
      });
      res.status(201).json({ source });
    }),
  );

  router.patch(
    '/intelligence/sources/:id',
    requireAuth,
    ah(async (req, res) => {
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
      const source = await store.updateResearchSource(req.auth!.userId, String(req.params.id), parsed.data);
      res.json({ source });
    }),
  );

  router.delete(
    '/intelligence/sources/:id',
    requireAuth,
    ah(async (req, res) => {
      await store.deleteResearchSource(req.auth!.userId, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  // --- ANALYTICS (REAL DATABASE BACKED) ---
  router.get(
    '/analytics',
    requireAuth,
    ah(async (req, res) => {
      const userId = req.auth!.userId;
      const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
      const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : null;
      const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : null;
      const ws = WorkspaceSchema.safeParse(req.query.workspaceId);

      const cutoffDate = from || new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
      const endDate = to || new Date().toISOString().slice(0, 10);

      const { daily, logs } = await store.getAnalyticsRange(
        userId,
        cutoffDate,
        endDate,
        ws.success ? ws.data : undefined,
      );

      res.json({
        range: { from: cutoffDate, to: endDate, days },
        isDemoData: false,
        daily,
        logs,
      });
    }),
  );

  router.get(
    '/analytics/export',
    requireAuth,
    ah(async (req, res) => {
      const rows = await store.exportUsageLogsCsvRows(req.auth!.userId);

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
    }),
  );

  // --- SETTINGS & SYSTEM ---
  router.get(
    '/settings',
    requireAuth,
    ah(async (req, res) => {
      const userId = req.auth!.userId;
      const [profile, settings] = await Promise.all([
        store.getProfile(userId),
        store.getUserSettings(userId),
      ]);
      res.json({ profile, settings });
    }),
  );

  router.patch(
    '/settings',
    requireAuth,
    ah(async (req, res) => {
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
        await store.updateProfile(userId, {
          display_name: d.display_name,
          default_workspace: d.default_workspace,
        });
      }

      const settings = await store.updateUserSettings(userId, {
        theme: d.theme,
        language: d.language,
        memory_enabled: d.memory_enabled,
        notifications_enabled: d.notifications_enabled,
        daily_request_limit: d.daily_request_limit,
        daily_token_limit: d.daily_token_limit,
        monthly_budget_usd: d.monthly_budget_usd,
        auto_fallback: d.auto_fallback,
      });

      const profile = await store.getProfile(userId);
      res.json({ profile, settings });
    }),
  );

  router.get(
    '/system/supabase',
    requireAuth,
    ah(async (_req, res) => {
      const status = await checkSupabaseConnection();
      res.json(status);
    }),
  );

  router.post(
    '/system/supabase/test',
    requireAuth,
    ah(async (_req, res) => {
      resetSupabaseClientCache();
      const status = await checkSupabaseConnection();
      res.json(status);
    }),
  );

  router.get(
    '/system/export',
    requireAuth,
    ah(async (req, res) => {
      const bundle = await store.exportUserBundle(req.auth!.userId);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="kyvra-backup.json"');
      res.send(JSON.stringify(bundle, null, 2));
    }),
  );

  // Express async error fallback for API routes
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return router;
}
