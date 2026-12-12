import React, { useState } from 'react';
import { Activity, CheckCircle2, Cpu, Plus, RefreshCw, ShieldAlert, Trash2, Zap } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { ModelGroupId, ModelSlot, ProviderInfo } from '../types/kyvra';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

export const GatewayDashboard: React.FC = () => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeGroup, setActiveGroup] = useState<ModelGroupId>('POWER');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testMessages, setTestMessages] = useState<Record<string, string>>({});
  const [editingSlot, setEditingSlot] = useState<ModelSlot | null>(null);
  const [showAddProvider, setShowAddProvider] = useState(false);

  const [newProvider, setNewProvider] = useState({
    id: '',
    name: '',
    adapter_type: 'openai_compatible' as 'openai_compatible' | 'cohere',
    endpoint_url: 'https://api.openai.com/v1/chat/completions',
    secret_env_var: '',
    priority: 11,
    rpm_limit: 60,
  });

  const { data: providersData, isLoading: loadingProviders } = useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<{ providers: ProviderInfo[] }>('/api/providers'),
  });

  const { data: modelsData, isLoading: loadingModels } = useQuery({
    queryKey: ['models'],
    queryFn: () => apiFetch<{ models: ModelSlot[] }>('/api/models'),
  });

  const providers = providersData?.providers || [];
  const models = (modelsData?.models || []).filter((m) => m.group_id === activeGroup);

  const handleTestProvider = async (id: string) => {
    setTestingId(id);
    try {
      const res = await apiFetch<{ status: string; message: string }>(`/api/providers/${id}/test`, {
        method: 'POST',
      });
      setTestMessages((prev) => ({ ...prev, [id]: res.message }));
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      if (res.status === 'healthy') toast.success(res.message);
      else toast.info(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test failed';
      setTestMessages((prev) => ({ ...prev, [id]: msg }));
      toast.error(msg);
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleProvider = async (p: ProviderInfo) => {
    try {
      await apiFetch(`/api/providers/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_enabled: p.is_enabled === 0 }),
      });
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      await queryClient.invalidateQueries({ queryKey: ['models'] });
      toast.success(`${p.name} ${p.is_enabled === 0 ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update provider state.');
    }
  };

  const handleDeleteProvider = async (id: string) => {
    try {
      await apiFetch(`/api/providers/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      await queryClient.invalidateQueries({ queryKey: ['models'] });
      toast.success('Provider removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove provider.');
    }
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/providers', {
        method: 'POST',
        body: JSON.stringify(newProvider),
      });
      setShowAddProvider(false);
      setNewProvider({
        id: '',
        name: '',
        adapter_type: 'openai_compatible',
        endpoint_url: 'https://api.openai.com/v1/chat/completions',
        secret_env_var: '',
        priority: 11,
        rpm_limit: 60,
      });
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      toast.success('Provider added to AI Gateway.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add provider.');
    }
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    try {
      await apiFetch('/api/models/slot', {
        method: 'PUT',
        body: JSON.stringify({
          group_id: editingSlot.group_id,
          slot_number: editingSlot.slot_number,
          provider_id: editingSlot.provider_id,
          model_identifier: editingSlot.model_identifier,
          display_name: editingSlot.display_name,
          priority: Number(editingSlot.priority),
          rpm_limit: Number(editingSlot.rpm_limit),
          tpm_limit: Number(editingSlot.tpm_limit),
          input_cost_per_1m: Number(editingSlot.input_cost_per_1m),
          output_cost_per_1m: Number(editingSlot.output_cost_per_1m),
          is_enabled: editingSlot.is_enabled === 1,
          supports_vision: editingSlot.supports_vision === 1,
        }),
      });
      setEditingSlot(null);
      await queryClient.invalidateQueries({ queryKey: ['models'] });
      toast.success('Model slot configuration saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update model slot.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 flex flex-wrap items-center justify-between gap-4 shadow-[var(--ws-shadow-sm)]">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--ws-text)]">Centralized AI Gateway & 20 Model Slots</h1>
          <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
            Configure 10 POWER AI slots and 10 FAST AI slots across multiple providers. API secrets are resolved exclusively on the server via environment variables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddProvider((s) => !s)}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
        >
          <Plus className="w-4 h-4" />
          Add Provider
        </button>
      </div>

      {showAddProvider && (
        <form
          onSubmit={handleAddProvider}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 grid grid-cols-1 md:grid-cols-3 gap-4 shadow-[var(--ws-shadow-sm)]"
        >
          <input
            required
            placeholder="Provider ID (e.g. together_ai)"
            value={newProvider.id}
            onChange={(e) => setNewProvider((p) => ({ ...p, id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
          />
          <input
            required
            placeholder="Display Name (e.g. Together AI)"
            value={newProvider.name}
            onChange={(e) => setNewProvider((p) => ({ ...p, name: e.target.value }))}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
          />
          <input
            required
            placeholder="Secret Env Var (e.g. TOGETHER_API_KEY)"
            value={newProvider.secret_env_var}
            onChange={(e) => setNewProvider((p) => ({ ...p, secret_env_var: e.target.value.toUpperCase() }))}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm font-mono text-[var(--ws-text)]"
          />
          <select
            value={newProvider.adapter_type}
            onChange={(e) =>
              setNewProvider((p) => ({ ...p, adapter_type: e.target.value as 'openai_compatible' | 'cohere' }))
            }
            aria-label="Provider adapter type"
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
          >
            <option value="openai_compatible">OpenAI-Compatible REST</option>
            <option value="cohere">Cohere Chat API</option>
          </select>
          <input
            required
            placeholder="Endpoint URL"
            value={newProvider.endpoint_url}
            onChange={(e) => setNewProvider((p) => ({ ...p, endpoint_url: e.target.value }))}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)]"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowAddProvider(false)}
              className="rounded-xl border border-[var(--ws-border)] px-3 py-2 text-xs font-medium text-[var(--ws-text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--ws-secondary)] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Save Provider
            </button>
          </div>
        </form>
      )}

      {/* 20 Model Slots Section */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {activeGroup === 'POWER' ? <Cpu className="w-5 h-5 text-[var(--ws-secondary)]" /> : <Zap className="w-5 h-5 text-[var(--ws-secondary)]" />}
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">
              Group {activeGroup === 'POWER' ? 'A: POWER AI' : 'B: FAST AI'} (10 Configurable Slots)
            </h2>
          </div>
          <div className="flex items-center p-1 rounded-xl bg-[var(--ws-surface-muted)] border border-[var(--ws-border)]">
            {(['POWER', 'FAST'] as ModelGroupId[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setActiveGroup(g)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  activeGroup === g ? 'bg-[var(--ws-secondary)] text-white' : 'text-[var(--ws-text-muted)]'
                }`}
              >
                {g} AI (10)
              </button>
            ))}
          </div>
        </div>

        {loadingModels ? (
          <div className="space-y-2 py-2">
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--ws-border)] text-[var(--ws-text-muted)]">
                  <th className="py-2.5 px-3 font-medium">Slot</th>
                  <th className="py-2.5 px-3 font-medium">Display Name</th>
                  <th className="py-2.5 px-3 font-medium">Model Identifier</th>
                  <th className="py-2.5 px-3 font-medium">Provider</th>
                  <th className="py-2.5 px-3 font-medium text-right">Priority</th>
                  <th className="py-2.5 px-3 font-medium text-right">RPM / TPM</th>
                  <th className="py-2.5 px-3 font-medium">Credentials</th>
                  <th className="py-2.5 px-3 font-medium">State</th>
                  <th className="py-2.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ws-border)]">
                {models.map((slot) => (
                  <tr key={slot.id} className="hover:bg-[var(--ws-surface-muted)]/60">
                    <td className="py-2.5 px-3 font-mono font-semibold tabular-nums">#{slot.slot_number}</td>
                    <td className="py-2.5 px-3 font-medium text-[var(--ws-text)]">{slot.display_name}</td>
                    <td className="py-2.5 px-3 font-mono text-[var(--ws-text-muted)]">{slot.model_identifier}</td>
                    <td className="py-2.5 px-3 text-[var(--ws-text)]">{slot.provider_name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{slot.priority}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {slot.rpm_limit} / {(slot.tpm_limit / 1000).toFixed(0)}k
                    </td>
                    <td className="py-2.5 px-3">
                      {slot.secret_configured ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Configured</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">Awaiting {slot.secret_env_var}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {slot.is_enabled ? 'Enabled' : 'Disabled'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setEditingSlot(slot)}
                        className="text-[var(--ws-secondary)] font-semibold hover:underline cursor-pointer"
                      >
                        Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slot Editor Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveSlot}
            className="w-full max-w-lg rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-bold text-[var(--ws-text)]">
              Configure {editingSlot.group_id} Slot #{editingSlot.slot_number}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[var(--ws-text-muted)] mb-1">Provider</label>
                <select
                  value={editingSlot.provider_id}
                  onChange={(e) => setEditingSlot({ ...editingSlot, provider_id: e.target.value })}
                  className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-[var(--ws-text)]"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--ws-text-muted)] mb-1">Display Name</label>
                <input
                  value={editingSlot.display_name}
                  onChange={(e) => setEditingSlot({ ...editingSlot, display_name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-[var(--ws-text)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[var(--ws-text-muted)] mb-1">Model Identifier</label>
                <input
                  value={editingSlot.model_identifier}
                  onChange={(e) => setEditingSlot({ ...editingSlot, model_identifier: e.target.value })}
                  className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 font-mono text-[var(--ws-text)]"
                />
              </div>
              <div>
                <label className="block text-[var(--ws-text-muted)] mb-1">Priority (1 = Highest)</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editingSlot.priority}
                  onChange={(e) => setEditingSlot({ ...editingSlot, priority: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-[var(--ws-text)]"
                />
              </div>
              <div>
                <label className="block text-[var(--ws-text-muted)] mb-1">RPM Limit</label>
                <input
                  type="number"
                  min={1}
                  value={editingSlot.rpm_limit}
                  onChange={(e) => setEditingSlot({ ...editingSlot, rpm_limit: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-[var(--ws-text)]"
                />
              </div>
              <label className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  checked={editingSlot.is_enabled === 1}
                  onChange={(e) => setEditingSlot({ ...editingSlot, is_enabled: e.target.checked ? 1 : 0 })}
                />
                <span>Slot Enabled</span>
              </label>
              <label className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  checked={editingSlot.supports_vision === 1}
                  onChange={(e) => setEditingSlot({ ...editingSlot, supports_vision: e.target.checked ? 1 : 0 })}
                />
                <span>Supports Vision</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="rounded-lg border border-[var(--ws-border)] px-4 py-2 text-xs font-medium text-[var(--ws-text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--ws-secondary)] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Save Slot
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Provider Health & Quota Monitoring */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-[var(--ws-secondary)]" />
          <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Provider Health & Usage Monitoring</h2>
        </div>

        {loadingProviders ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <SkeletonBlock className="h-40 w-full" />
            <SkeletonBlock className="h-40 w-full" />
            <SkeletonBlock className="h-40 w-full" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {providers.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-bold text-[var(--ws-text)]">{p.name}</div>
                    <div className="text-[11px] font-mono text-[var(--ws-text-muted)]">{p.secret_env_var}</div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-medium">
                    {p.health_status === 'healthy' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Healthy
                      </span>
                    ) : p.health_status === 'awaiting_credentials' ? (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <ShieldAlert className="w-3.5 h-3.5" /> Awaiting Secret
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                        <ShieldAlert className="w-3.5 h-3.5" /> {p.health_status}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div>
                    <div className="text-[var(--ws-text-muted)]">Requests / Fallbacks</div>
                    <div className="font-mono font-semibold text-[var(--ws-text)]">
                      {p.usage.total_requests} / {p.usage.fallback_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ws-text-muted)]">Avg Latency / Error</div>
                    <div className="font-mono font-semibold text-[var(--ws-text)]">
                      {p.avg_latency_ms}ms / {p.error_rate}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ws-text-muted)]">Input / Output Tokens</div>
                    <div className="font-mono font-semibold text-[var(--ws-text)]">
                      {p.usage.total_input_tokens} / {p.usage.total_output_tokens}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ws-text-muted)]">Est. Cost (KYVRA)</div>
                    <div className="font-mono font-semibold text-[var(--ws-text)]">
                      ${Number(p.usage.total_cost_usd || 0).toFixed(4)}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-[var(--ws-text-muted)]">
                  Provider Quota: {p.quota_status}
                </div>

                {(testMessages[p.id] || p.last_error) && (
                  <div className="text-[11px] text-[var(--ws-text-muted)] bg-[var(--ws-surface)] rounded-lg p-2 border border-[var(--ws-border)] break-words">
                    {testMessages[p.id] || p.last_error}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTestProvider(p.id)}
                      disabled={testingId === p.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ws-text)] cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${testingId === p.id ? 'animate-spin' : ''}`} />
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleProvider(p)}
                      className="rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ws-text)] cursor-pointer"
                    >
                      {p.is_enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                  {p.id !== 'google_gemini' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProvider(p.id)}
                      className="p-1 text-rose-500 hover:opacity-80 cursor-pointer"
                      aria-label={`Remove ${p.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
