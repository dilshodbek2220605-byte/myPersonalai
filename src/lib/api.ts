import type { RoutingMode, WorkspaceId } from '../types/kyvra';

// Keep auth token strictly in JS memory (never localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // keep fallback status message
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export interface StreamMetaEvent {
  type: 'meta';
  group: 'POWER' | 'FAST';
  taskType: string;
  reason: string;
  modelId: string;
  modelIdentifier: string;
  providerId: string;
  providerName: string;
  fallbackFrom?: string;
}

export interface StreamDoneEvent {
  type: 'done';
  messageId: string;
  modelUsed: string;
  providerUsed: string;
  groupUsed: 'POWER' | 'FAST';
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
  fallbackFrom?: string;
}

export async function streamChatCompletion(params: {
  conversationId: string;
  workspaceId: WorkspaceId;
  moduleId?: string;
  prompt: string;
  routingMode?: RoutingMode;
  preferredModelId?: string;
  attachmentFileIds?: string[];
  skipUserInsert?: boolean;
  signal?: AbortSignal;
  onMeta?: (meta: StreamMetaEvent) => void;
  onChunk: (text: string) => void;
  onDone?: (done: StreamDoneEvent) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      conversationId: params.conversationId,
      workspaceId: params.workspaceId,
      moduleId: params.moduleId,
      prompt: params.prompt,
      routingMode: params.routingMode,
      preferredModelId: params.preferredModelId,
      attachmentFileIds: params.attachmentFileIds,
      skipUserInsert: params.skipUserInsert,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiError(err.error || 'Chat stream failed', res.status);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Missing stream reader.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';
    for (const evt of events) {
      const line = evt
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (!line) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      const payload = JSON.parse(jsonStr) as
        | StreamMetaEvent
        | { type: 'chunk'; text: string }
        | StreamDoneEvent
        | { type: 'error'; error: string };

      if (payload.type === 'meta') {
        params.onMeta?.(payload);
      } else if (payload.type === 'chunk') {
        params.onChunk(payload.text);
      } else if (payload.type === 'done') {
        params.onDone?.(payload);
      } else if (payload.type === 'error') {
        throw new Error(payload.error);
      }
    }
  }
}
