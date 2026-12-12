import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db, uid, type ModelGroupId, type WorkspaceId } from './db.js';
import { createNotification } from './notifications.js';

export interface ProviderRow {
  id: string;
  name: string;
  adapter_type: 'gemini' | 'openai_compatible' | 'cohere';
  endpoint_url: string;
  secret_env_var: string;
  priority: number;
  rpm_limit: number;
  rpd_limit: number;
  tpm_limit: number;
  is_enabled: number;
}

export interface ModelSlotRow {
  id: string;
  provider_id: string;
  group_id: ModelGroupId;
  slot_number: number;
  model_identifier: string;
  display_name: string;
  priority: number;
  rpm_limit: number;
  tpm_limit: number;
  input_cost_per_1m: number;
  output_cost_per_1m: number;
  is_enabled: number;
  supports_streaming: number;
  supports_vision: number;
}

export interface RoutingDecision {
  group: ModelGroupId;
  taskType: string;
  reason: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ImageAttachment {
  name: string;
  mimeType: string;
  data: string; // base64
}

export interface StreamGatewayParams {
  userId: string;
  workspaceId: WorkspaceId;
  prompt: string;
  history: ChatTurn[];
  systemPrompt: string;
  routingMode: 'auto' | 'fast' | 'power';
  preferredModelId?: string;
  hasAttachments?: boolean;
  imageAttachments?: ImageAttachment[];
  signal?: AbortSignal;
  onMeta?: (meta: {
    group: ModelGroupId;
    taskType: string;
    reason: string;
    modelId: string;
    modelIdentifier: string;
    providerId: string;
    providerName: string;
    fallbackFrom?: string;
  }) => void;
  onChunk: (text: string) => void;
}

export interface StreamGatewayResult {
  text: string;
  group: ModelGroupId;
  taskType: string;
  modelIdentifier: string;
  providerId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
  fallbackFrom?: string;
}

export function classifyTaskComplexity(
  prompt: string,
  workspaceId: WorkspaceId,
  routingMode: 'auto' | 'fast' | 'power',
  hasAttachments = false,
): RoutingDecision {
  if (routingMode === 'power') {
    return {
      group: 'POWER',
      taskType: `${workspaceId.toLowerCase()}_manual_power`,
      reason: 'Manual POWER AI mode selected by user.',
    };
  }
  if (routingMode === 'fast') {
    return {
      group: 'FAST',
      taskType: `${workspaceId.toLowerCase()}_manual_fast`,
      reason: 'Manual FAST AI mode selected by user.',
    };
  }

  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  const simpleGreetingRe = /^(hi|hello|hey|salom|assalomu|good morning|good evening|thanks|thank you|ok|how are you)[!.?\s]*$/i;
  if (simpleGreetingRe.test(trimmed)) {
    return {
      group: 'FAST',
      taskType: 'greeting_or_quick_reply',
      reason: 'Lightweight greeting routed to FAST AI for lowest latency.',
    };
  }

  const powerSignals =
    hasAttachments ||
    trimmed.length > 240 ||
    trimmed.split('\n').length >= 4 ||
    /```/.test(trimmed) ||
    /\b(architect|architecture|debug|stack trace|refactor|database|schema|sql|typescript|react|api|endpoint|business model|unit economics|cac|ltv|competitor|market research|financial|strategy|roadmap|analyze|compare|synthesize|citation|methodology|essay|review my|build a|implement|security|audit)\b/i.test(
      lower,
    );

  if (powerSignals) {
    const taskTypeMap: Record<WorkspaceId, string> = {
      ENG: 'deep_language_analysis',
      CODE: 'engineering_architecture',
      BIZ: 'venture_strategy_analysis',
      RESEARCH: 'document_synthesis',
    };
    return {
      group: 'POWER',
      taskType: taskTypeMap[workspaceId],
      reason: 'Complex reasoning, multi-step analysis, or technical synthesis detected; routed to POWER AI.',
    };
  }

  return {
    group: 'FAST',
    taskType: 'quick_assistance',
    reason: 'Short everyday question or quick lookup routed to FAST AI.',
  };
}

export function isProviderSecretConfigured(secretEnvVar: string): boolean {
  return Boolean(process.env[secretEnvVar]?.trim());
}

export function getCandidateModels(
  group: ModelGroupId,
  workspaceId: WorkspaceId,
  userId: string,
  preferredModelId?: string,
): Array<ModelSlotRow & { provider_name: string; adapter_type: ProviderRow['adapter_type']; endpoint_url: string; secret_env_var: string }> {
  const rows = db
    .prepare(
      `SELECT m.*, p.name as provider_name, p.adapter_type, p.endpoint_url, p.secret_env_var
       FROM models m
       JOIN providers p ON p.id = m.provider_id
       WHERE m.group_id = ? AND m.is_enabled = 1 AND p.is_enabled = 1
       ORDER BY m.priority ASC, m.slot_number ASC`,
    )
    .all(group) as Array<
    ModelSlotRow & {
      provider_name: string;
      adapter_type: ProviderRow['adapter_type'];
      endpoint_url: string;
      secret_env_var: string;
    }
  >;

  const wsPref = db
    .prepare(
      `SELECT preferred_power_model_id, preferred_fast_model_id FROM workspace_models WHERE user_id = ? AND workspace_id = ?`,
    )
    .get(userId, workspaceId) as
    | { preferred_power_model_id: string | null; preferred_fast_model_id: string | null }
    | undefined;

  const targetPreferredId =
    preferredModelId || (group === 'POWER' ? wsPref?.preferred_power_model_id : wsPref?.preferred_fast_model_id);

  // Filter to providers with configured server secrets
  const configured = rows.filter((r) => isProviderSecretConfigured(r.secret_env_var));

  if (targetPreferredId) {
    configured.sort((a, b) => {
      if (a.id === targetPreferredId) return -1;
      if (b.id === targetPreferredId) return 1;
      return a.priority - b.priority || a.slot_number - b.slot_number;
    });
  }

  return configured;
}

export class NonRetryableProviderError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function classifyProviderError(err: unknown): Error {
  if (err instanceof NonRetryableProviderError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404)\b/);
  if (statusMatch) {
    return new NonRetryableProviderError(msg, Number(statusMatch[1]));
  }
  return err instanceof Error ? err : new Error(msg);
}

function combineSignals(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!userSignal) return timeoutSignal;
  return AbortSignal.any([userSignal, timeoutSignal]);
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function recordUsageAndHealth(params: {
  userId: string;
  workspaceId: WorkspaceId;
  providerId: string;
  modelIdentifier: string;
  group: ModelGroupId;
  taskType: string;
  status: 'success' | 'error' | 'fallback';
  fallbackFrom?: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  inputCostPer1m: number;
  outputCostPer1m: number;
  errorMessage?: string;
}): number {
  const estimatedCost =
    (params.inputTokens / 1_000_000) * params.inputCostPer1m +
    (params.outputTokens / 1_000_000) * params.outputCostPer1m;

  db.prepare(
    `INSERT INTO usage_logs
     (id, user_id, workspace_id, provider_id, model_id, group_id, task_type, status, fallback_from_model, input_tokens, output_tokens, latency_ms, estimated_cost_usd, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    uid(),
    params.userId,
    params.workspaceId,
    params.providerId,
    params.modelIdentifier,
    params.group,
    params.taskType,
    params.status,
    params.fallbackFrom || null,
    params.inputTokens,
    params.outputTokens,
    params.latencyMs,
    estimatedCost,
    params.errorMessage || null,
  );

  const day = new Date().toISOString().slice(0, 10);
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
    params.userId,
    day,
    params.workspaceId,
    params.providerId,
    params.status === 'error' ? 1 : 0,
    params.status === 'fallback' ? 1 : 0,
    params.inputTokens,
    params.outputTokens,
    params.latencyMs,
    estimatedCost,
  );

  const prevHealth = db
    .prepare('SELECT status FROM provider_health WHERE provider_id = ?')
    .get(params.providerId) as { status: string } | undefined;

  const providerRow = db
    .prepare('SELECT name FROM providers WHERE id = ?')
    .get(params.providerId) as { name: string } | undefined;
  const providerName = providerRow?.name || params.providerId;

  const stats = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as errors,
              AVG(latency_ms) as avg_latency
       FROM usage_logs WHERE provider_id = ?`,
    )
    .get(params.providerId) as { total: number; errors: number; avg_latency: number | null };

  const errorRate = stats.total > 0 ? Number(((stats.errors / stats.total) * 100).toFixed(2)) : 0;
  const healthStatus =
    params.status === 'error'
      ? errorRate > 50
        ? 'down'
        : 'degraded'
      : 'healthy';

  if (params.status === 'error') {
    db.prepare(
      `UPDATE provider_health
       SET status = ?, last_health_check = datetime('now'), last_error = ?, avg_latency_ms = ?, error_rate = ?, updated_at = datetime('now')
       WHERE provider_id = ?`,
    ).run(
      healthStatus,
      params.errorMessage || 'Provider error',
      Math.round(stats.avg_latency || params.latencyMs),
      errorRate,
      params.providerId,
    );
    if (healthStatus === 'down' && prevHealth?.status !== 'down') {
      createNotification({
        userId: params.userId,
        workspaceId: params.workspaceId,
        type: 'provider_down',
        title: `${providerName} marked down`,
        message: params.errorMessage || 'Provider failed health threshold; fallback routing active.',
        linkPath: '/gateway',
      });
    }
  } else {
    db.prepare(
      `UPDATE provider_health
       SET status = ?, last_health_check = datetime('now'), last_successful_request = datetime('now'), last_error = NULL, avg_latency_ms = ?, error_rate = ?, updated_at = datetime('now')
       WHERE provider_id = ?`,
    ).run(
      healthStatus,
      Math.round(stats.avg_latency || params.latencyMs),
      errorRate,
      params.providerId,
    );
    if (prevHealth && (prevHealth.status === 'down' || prevHealth.status === 'degraded')) {
      createNotification({
        userId: params.userId,
        workspaceId: params.workspaceId,
        type: 'provider_reconnected',
        title: `${providerName} reconnected`,
        message: `Provider recovered (${Math.round(stats.avg_latency || params.latencyMs)}ms avg latency).`,
        linkPath: '/gateway',
      });
    }
  }

  return estimatedCost;
}

async function callGeminiStream(
  apiKey: string,
  modelIdentifier: string,
  group: ModelGroupId,
  systemPrompt: string,
  history: ChatTurn[],
  prompt: string,
  imageAttachments: ImageAttachment[] | undefined,
  signal: AbortSignal | undefined,
  onChunk: (text: string) => void,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: prompt },
    ...(imageAttachments || []).map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    })),
  ];

  const contents = [
    ...history.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    { role: 'user', parts: userParts },
  ];

  const config: Record<string, unknown> = {
    systemInstruction: systemPrompt,
  };

  // Apply thinkingLevel for Gemini 4 models (never thinkingBudget, never temperature/topP)
  if (modelIdentifier === 'gemini-4-neon' || modelIdentifier === 'gemini-4-carbon' || modelIdentifier === 'gemini-4-hydrogen') {
    config.thinkingConfig = {
      thinkingLevel: group === 'POWER' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    };
  }

  let fullText = '';
  let inputTokens = estimateTokens(systemPrompt + history.map((h) => h.content).join('') + prompt);
  let outputTokens = 0;

  try {
    const responseStream = (await ai.models.generateContentStream({
      model: modelIdentifier,
      contents,
      config,
    })) as unknown as AsyncIterable<{
      text?: string;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    }>;

    for await (const chunk of responseStream) {
      if (signal?.aborted) {
        throw new NonRetryableProviderError('Generation stopped by user.', 499);
      }
      const piece = chunk.text || '';
      if (piece) {
        fullText += piece;
        onChunk(piece);
      }
      if (chunk.usageMetadata?.promptTokenCount) {
        inputTokens = chunk.usageMetadata.promptTokenCount;
      }
      if (chunk.usageMetadata?.candidatesTokenCount) {
        outputTokens = chunk.usageMetadata.candidatesTokenCount;
      }
    }
  } catch (err: unknown) {
    throw classifyProviderError(err);
  }

  if (outputTokens === 0) {
    outputTokens = estimateTokens(fullText);
  }

  return { text: fullText, inputTokens, outputTokens };
}

async function callOpenAICompatibleStream(
  endpointUrl: string,
  apiKey: string,
  modelIdentifier: string,
  systemPrompt: string,
  history: ChatTurn[],
  prompt: string,
  signal: AbortSignal | undefined,
  onChunk: (text: string) => void,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const resolvedEndpoint = endpointUrl.includes('{account_id}')
    ? endpointUrl.replace('{account_id}', process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || '')
    : endpointUrl;

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: prompt },
  ];

  const response = await fetch(resolvedEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelIdentifier,
      messages,
      stream: true,
    }),
    signal: combineSignals(signal, 45000),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => response.statusText);
    if ([400, 401, 403, 404].includes(response.status)) {
      throw new NonRetryableProviderError(`HTTP ${response.status}: ${errBody}`, response.status);
    }
    throw new Error(`HTTP ${response.status}: ${errBody}`);
  }

  if (!response.body) {
    throw new Error('Empty response stream from upstream provider.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new NonRetryableProviderError('Generation stopped by user.', 499);
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onChunk(delta);
        }
      } catch {
        // Ignore partial JSON frames
      }
    }
  }

  return {
    text: fullText,
    inputTokens: estimateTokens(systemPrompt + history.map((h) => h.content).join('') + prompt),
    outputTokens: estimateTokens(fullText),
  };
}

async function callCohereStream(
  endpointUrl: string,
  apiKey: string,
  modelIdentifier: string,
  systemPrompt: string,
  history: ChatTurn[],
  prompt: string,
  signal: AbortSignal | undefined,
  onChunk: (text: string) => void,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: prompt },
  ];

  const response = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelIdentifier,
      messages,
      stream: true,
    }),
    signal: combineSignals(signal, 45000),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => response.statusText);
    if ([400, 401, 403, 404].includes(response.status)) {
      throw new NonRetryableProviderError(`HTTP ${response.status}: ${errBody}`, response.status);
    }
    throw new Error(`HTTP ${response.status}: ${errBody}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing Cohere stream.');
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new NonRetryableProviderError('Generation stopped by user.', 499);
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      try {
        const parsed = JSON.parse(trimmed.slice(5).trim()) as {
          type?: string;
          delta?: { message?: { content?: { text?: string } } };
        };
        const delta = parsed.delta?.message?.content?.text;
        if (delta) {
          fullText += delta;
          onChunk(delta);
        }
      } catch {
        // ignore partial frame
      }
    }
  }

  return {
    text: fullText,
    inputTokens: estimateTokens(systemPrompt + prompt),
    outputTokens: estimateTokens(fullText),
  };
}

export async function executeGatewayStream(params: StreamGatewayParams): Promise<StreamGatewayResult> {
  const decision = classifyTaskComplexity(
    params.prompt,
    params.workspaceId,
    params.routingMode,
    params.hasAttachments,
  );

  // Enforce budget & daily request limits
  const settings = db
    .prepare('SELECT daily_request_limit, daily_token_limit, monthly_budget_usd, auto_fallback FROM user_settings WHERE user_id = ?')
    .get(params.userId) as
    | { daily_request_limit: number; daily_token_limit: number; monthly_budget_usd: number; auto_fallback: number }
    | undefined;

  const today = new Date().toISOString().slice(0, 10);
  const todayStats = db
    .prepare(
      `SELECT COALESCE(SUM(requests_count), 0) as reqs, COALESCE(SUM(input_tokens + output_tokens), 0) as tokens
       FROM analytics_daily WHERE user_id = ? AND day = ?`,
    )
    .get(params.userId, today) as { reqs: number; tokens: number };

  if (settings && todayStats.reqs >= settings.daily_request_limit) {
    throw new Error(`Daily request limit (${settings.daily_request_limit}) reached. Adjust limits in Settings.`);
  }
  if (settings && todayStats.tokens >= settings.daily_token_limit) {
    throw new Error(`Daily token budget (${settings.daily_token_limit}) reached. Adjust limits in Settings.`);
  }
  if (settings && settings.daily_request_limit > 0 && todayStats.reqs >= Math.floor(settings.daily_request_limit * 0.85)) {
    const existingThreshold = db
      .prepare(
        `SELECT id FROM notifications WHERE user_id = ? AND type = 'usage_threshold' AND substr(created_at, 1, 10) = ? LIMIT 1`,
      )
      .get(params.userId, today);
    if (!existingThreshold) {
      createNotification({
        userId: params.userId,
        workspaceId: params.workspaceId,
        type: 'usage_threshold',
        title: 'Daily request threshold reached (85%)',
        message: `You have used ${todayStats.reqs} of ${settings.daily_request_limit} daily requests.`,
        linkPath: '/analytics',
      });
    }
  }

  const candidates = getCandidateModels(
    decision.group,
    params.workspaceId,
    params.userId,
    params.preferredModelId,
  );

  if (candidates.length === 0) {
    throw new Error(
      `No configured ${decision.group} AI models have active server credentials. Configure GEMINI_API_KEY or another ${decision.group} provider secret in Settings > Secrets.`,
    );
  }

  const autoFallbackEnabled = settings ? settings.auto_fallback === 1 : true;
  const maxAttempts = autoFallbackEnabled ? candidates.length : 1;
  const errors: string[] = [];
  let fallbackFrom: string | undefined;

  for (let i = 0; i < maxAttempts; i++) {
    const candidate = candidates[i];
    const apiKey = process.env[candidate.secret_env_var]?.trim() || '';
    const startMs = Date.now();

    params.onMeta?.({
      group: decision.group,
      taskType: decision.taskType,
      reason: decision.reason,
      modelId: candidate.id,
      modelIdentifier: candidate.model_identifier,
      providerId: candidate.provider_id,
      providerName: candidate.provider_name,
      fallbackFrom,
    });

    // Retry transient network/5xx up to 1 retry with exponential backoff; never retry 4xx auth/invalid errors
    let attemptError: unknown = null;
    for (let retry = 0; retry < 2; retry++) {
      try {
        let out: { text: string; inputTokens: number; outputTokens: number };
        if (candidate.adapter_type === 'gemini') {
          out = await callGeminiStream(
            apiKey,
            candidate.model_identifier,
            decision.group,
            params.systemPrompt,
            params.history,
            params.prompt,
            params.imageAttachments,
            params.signal,
            params.onChunk,
          );
        } else if (candidate.adapter_type === 'cohere') {
          out = await callCohereStream(
            candidate.endpoint_url,
            apiKey,
            candidate.model_identifier,
            params.systemPrompt,
            params.history,
            params.prompt,
            params.signal,
            params.onChunk,
          );
        } else {
          out = await callOpenAICompatibleStream(
            candidate.endpoint_url,
            apiKey,
            candidate.model_identifier,
            params.systemPrompt,
            params.history,
            params.prompt,
            params.signal,
            params.onChunk,
          );
        }

        const latencyMs = Date.now() - startMs;
        const estimatedCostUsd = recordUsageAndHealth({
          userId: params.userId,
          workspaceId: params.workspaceId,
          providerId: candidate.provider_id,
          modelIdentifier: candidate.model_identifier,
          group: decision.group,
          taskType: decision.taskType,
          status: fallbackFrom ? 'fallback' : 'success',
          fallbackFrom,
          inputTokens: out.inputTokens,
          outputTokens: out.outputTokens,
          latencyMs,
          inputCostPer1m: candidate.input_cost_per_1m,
          outputCostPer1m: candidate.output_cost_per_1m,
        });

        return {
          text: out.text,
          group: decision.group,
          taskType: decision.taskType,
          modelIdentifier: candidate.model_identifier,
          providerId: candidate.provider_id,
          inputTokens: out.inputTokens,
          outputTokens: out.outputTokens,
          latencyMs,
          estimatedCostUsd,
          fallbackFrom,
        };
      } catch (err) {
        attemptError = err;
        if (err instanceof NonRetryableProviderError) {
          if (err.statusCode === 499) {
            throw err;
          }
          break; // Do not retry auth or invalid request errors
        }
        if (retry === 0 && !params.signal?.aborted) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }

    const latencyMs = Date.now() - startMs;
    const errMsg = attemptError instanceof Error ? attemptError.message : String(attemptError);
    errors.push(`${candidate.provider_name} (${candidate.model_identifier}): ${errMsg}`);

    recordUsageAndHealth({
      userId: params.userId,
      workspaceId: params.workspaceId,
      providerId: candidate.provider_id,
      modelIdentifier: candidate.model_identifier,
      group: decision.group,
      taskType: decision.taskType,
      status: 'error',
      inputTokens: 0,
      outputTokens: 0,
      latencyMs,
      inputCostPer1m: 0,
      outputCostPer1m: 0,
      errorMessage: errMsg,
    });

    if (!fallbackFrom) {
      fallbackFrom = candidate.model_identifier;
    }
  }

  throw new Error(
    `All ${decision.group} AI providers failed without silently downgrading task complexity. Details: ${errors.join(' | ')}`,
  );
}

export async function runOneShotAI(params: {
  userId: string;
  workspaceId: WorkspaceId;
  prompt: string;
  systemPrompt: string;
  routingMode: 'auto' | 'fast' | 'power';
}): Promise<StreamGatewayResult> {
  let collected = '';
  return executeGatewayStream({
    userId: params.userId,
    workspaceId: params.workspaceId,
    prompt: params.prompt,
    history: [],
    systemPrompt: params.systemPrompt,
    routingMode: params.routingMode,
    onChunk: (c) => {
      collected += c;
    },
  }).then((res) => ({ ...res, text: collected || res.text }));
}

export async function testProviderConnection(providerId: string): Promise<{
  status: 'healthy' | 'degraded' | 'down' | 'awaiting_credentials';
  latencyMs: number;
  message: string;
  quotaStatus: string;
}> {
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(providerId) as ProviderRow | undefined;
  if (!provider) {
    throw new Error('Provider not found.');
  }

  const secret = process.env[provider.secret_env_var]?.trim();
  if (!secret) {
    db.prepare(
      `UPDATE provider_health
       SET status = 'awaiting_credentials', last_health_check = datetime('now'), last_error = ?, quota_status = 'Quota information unavailable.', updated_at = datetime('now')
       WHERE provider_id = ?`,
    ).run(`Secret ${provider.secret_env_var} is not configured in server environment.`, provider.id);

    return {
      status: 'awaiting_credentials',
      latencyMs: 0,
      message: `Awaiting server secret ${provider.secret_env_var}.`,
      quotaStatus: 'Quota information unavailable.',
    };
  }

  const start = Date.now();
  try {
    if (provider.adapter_type === 'gemini') {
      const ai = new GoogleGenAI({
        apiKey: secret,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: 'Reply with OK.',
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
    } else {
      const endpoint = provider.endpoint_url.includes('{account_id}')
        ? provider.endpoint_url.replace('{account_id}', process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || '')
        : provider.endpoint_url;
      const modelRow = db
        .prepare('SELECT model_identifier FROM models WHERE provider_id = ? AND is_enabled = 1 ORDER BY priority ASC LIMIT 1')
        .get(provider.id) as { model_identifier: string } | undefined;

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          model: modelRow?.model_identifier || 'gpt-4o-mini',
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 4,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => resp.statusText);
        throw new Error(`HTTP ${resp.status}: ${text.slice(0, 180)}`);
      }
    }

    const latencyMs = Date.now() - start;
    db.prepare(
      `UPDATE provider_health
       SET status = 'healthy', last_health_check = datetime('now'), last_successful_request = datetime('now'), last_error = NULL, avg_latency_ms = ?, quota_status = 'Quota information unavailable.', updated_at = datetime('now')
       WHERE provider_id = ?`,
    ).run(latencyMs, provider.id);

    return {
      status: 'healthy',
      latencyMs,
      message: `Connection verified in ${latencyMs}ms.`,
      quotaStatus: 'Quota information unavailable.',
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : 'Connection failed';
    db.prepare(
      `UPDATE provider_health
       SET status = 'down', last_health_check = datetime('now'), last_error = ?, avg_latency_ms = ?, updated_at = datetime('now')
       WHERE provider_id = ?`,
    ).run(msg, latencyMs, provider.id);

    return {
      status: 'down',
      latencyMs,
      message: msg,
      quotaStatus: 'Quota information unavailable.',
    };
  }
}
