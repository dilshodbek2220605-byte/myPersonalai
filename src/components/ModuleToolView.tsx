import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookmarkPlus, Check, Copy, MessageSquare, Play, Sparkles, Trash2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { WorkspaceModuleDef } from '../config/workspaces';
import type { RoutingMode, WorkspaceId } from '../types/kyvra';
import { CodeHighlight } from './ui/CodeHighlight';
import { useToast } from './ui/Toast';

interface ModuleToolViewProps {
  workspaceId: WorkspaceId;
  module: WorkspaceModuleDef;
  onContinueInChat?: (seedText: string) => void;
}

interface AssistResult {
  text: string;
  group: 'POWER' | 'FAST';
  modelIdentifier: string;
  providerId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export const ModuleToolView: React.FC<ModuleToolViewProps> = ({
  workspaceId,
  module,
  onContinueInChat,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [input, setInput] = useState('');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [routingMode, setRoutingMode] = useState<RoutingMode>(module.routingHint);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssistResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedToMemory, setSavedToMemory] = useState(false);

  const { data: promptsData } = useQuery({
    queryKey: ['prompts', workspaceId],
    queryFn: () =>
      apiFetch<{ prompts: Array<{ id: string; module_id: string; title: string; prompt_text: string }> }>(
        `/api/prompts?workspaceId=${workspaceId}`,
      ),
  });

  const savedPrompts = (promptsData?.prompts || []).filter((p) => p.module_id === module.id);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    setLoading(true);
    setError(null);
    setSavedToMemory(false);

    const extraContext = Object.entries(fieldValues)
      .filter(([, val]) => val)
      .map(([k, val]) => `${k}: ${val}`)
      .join(' | ');

    const composedPrompt = `${module.defaultPrompt}\n${extraContext ? `[Parameters: ${extraContext}]\n` : ''}\n${input.trim()}`;

    try {
      const res = await apiFetch<AssistResult>('/api/workspace/assist', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          moduleId: module.id,
          prompt: composedPrompt,
          routingMode,
        }),
      });
      setResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete request.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSavePrompt = async () => {
    if (!input.trim()) return;
    try {
      await apiFetch('/api/prompts', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          moduleId: module.id,
          title: input.trim().slice(0, 60),
          promptText: input.trim(),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['prompts', workspaceId] });
      toast.success('Prompt template saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save template.');
    }
  };

  const handleDeletePrompt = async (promptId: string) => {
    try {
      await apiFetch(`/api/prompts/${promptId}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['prompts', workspaceId] });
      toast.success('Template deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete template.');
    }
  };

  const handleSaveResultToMemory = async () => {
    if (!result) return;
    try {
      await apiFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          category: workspaceId === 'ENG' ? 'vocabulary' : workspaceId === 'RESEARCH' ? 'research' : 'project',
          title: `${module.label}: ${input.trim().slice(0, 50)}`,
          content: result.text.slice(0, 2000),
        }),
      });
      setSavedToMemory(true);
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      toast.success(`Saved to ${workspaceId} workspace memory.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save to memory.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[var(--ws-secondary)]">
              {workspaceId} · Specialized Workbench
            </div>
            <h1 className="mt-1 font-display text-xl font-bold text-[var(--ws-text)]">{module.label}</h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">{module.shortDesc}</p>
          </div>
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--ws-surface-muted)] border border-[var(--ws-border)]">
            {(['auto', 'fast', 'power'] as RoutingMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRoutingMode(m)}
                className={`px-3 py-1 rounded-md text-xs font-semibold uppercase cursor-pointer transition-colors ${
                  routingMode === m
                    ? 'bg-[var(--ws-secondary)] text-white'
                    : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleRun} className="mt-5 space-y-4">
          {module.fields && module.fields.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {module.fields.map((field) => (
                <div key={field.name}>
                  <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">
                    {field.label}
                  </label>
                  {field.type === 'select' && field.options ? (
                    <select
                      value={fieldValues[field.name] || field.options[0]}
                      onChange={(e) => setFieldValues((p) => ({ ...p, [field.name]: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
                    >
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={fieldValues[field.name] || ''}
                      onChange={(e) => setFieldValues((p) => ({ ...p, [field.name]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={5}
            placeholder={module.inputPlaceholder}
            className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 text-sm text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-secondary)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleSavePrompt}
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-3.5 py-2 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] disabled:opacity-40 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save Prompt Template
            </button>

            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Play className="w-4 h-4" />
              {loading ? 'Processing...' : `Run ${module.label}`}
            </button>
          </div>
        </form>
      </div>

      {savedPrompts.length > 0 && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 space-y-2 shadow-[var(--ws-shadow-sm)]">
          <div className="text-xs font-semibold text-[var(--ws-text-muted)]">Saved Templates</div>
          <div className="flex flex-wrap gap-2">
            {savedPrompts.map((p) => (
              <div
                key={p.id}
                className="inline-flex items-center rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] text-xs text-[var(--ws-text)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setInput(p.prompt_text)}
                  className="px-3 py-1.5 hover:bg-[var(--ws-secondary-soft)] cursor-pointer text-left"
                >
                  {p.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePrompt(p.id)}
                  aria-label="Delete saved template"
                  className="px-2 py-1.5 text-[var(--ws-text-muted)] hover:text-rose-500 border-l border-[var(--ws-border)] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--ws-border)]">
            <div className="text-xs text-[var(--ws-text-muted)] font-mono tabular-nums flex flex-wrap items-center gap-2">
              <span>{result.group} AI</span>
              <span aria-hidden="true">·</span>
              <span>{result.modelIdentifier}</span>
              <span aria-hidden="true">·</span>
              <span>{result.inputTokens + result.outputTokens} tokens</span>
              <span aria-hidden="true">·</span>
              <span>{result.latencyMs}ms</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(result.text);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-3 py-1.5 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleSaveResultToMemory}
                disabled={savedToMemory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-3 py-1.5 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {savedToMemory ? 'Saved to Memory' : 'Save to Memory'}
              </button>
              {onContinueInChat && (
                <button
                  type="button"
                  onClick={() =>
                    onContinueInChat(
                      `Follow up on ${module.label}:\n\nPrompt: ${input.trim()}\n\nOutput summary:\n${result.text.slice(0, 1200)}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Continue in Chat
                </button>
              )}
            </div>
          </div>

          <div className="prose prose-sm dark:prose-invert max-w-none break-words">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code: ({ className, children }) => {
                  const match = /language-(\w+)/.exec(className || '');
                  const raw = String(children || '').replace(/\n$/, '');
                  if (!className && !raw.includes('\n')) {
                    return (
                      <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[13px]">
                        {children}
                      </code>
                    );
                  }
                  return <CodeHighlight code={raw} language={match?.[1] || 'text'} />;
                },
              }}
            >
              {result.text}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
};
