import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, CheckCircle2, Clock, Play, Plus, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { AgentRun, AgentWorkflow, WorkspaceId } from '../types/kyvra';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

export const AgentsCenter: React.FC<{ workspaceId: WorkspaceId }> = ({ workspaceId }) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [agentName, setAgentName] = useState(`${workspaceId} Strategist Agent`);
  const [goal, setGoal] = useState('');
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showNewWorkflow, setShowNewWorkflow] = useState(false);
  const [wfTitle, setWfTitle] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfTemplate, setWfTemplate] = useState('');

  const { data: wfData, isLoading: loadingWf } = useQuery({
    queryKey: ['workflows', workspaceId],
    queryFn: () => apiFetch<{ workflows: AgentWorkflow[] }>(`/api/agents/workflows?workspaceId=${workspaceId}`),
  });

  const { data: runsData, isLoading: loadingRuns } = useQuery({
    queryKey: ['agent-runs', workspaceId],
    queryFn: () => apiFetch<{ runs: AgentRun[] }>(`/api/agents/runs?workspaceId=${workspaceId}`),
  });

  const workflows = wfData?.workflows || [];
  const runs = runsData?.runs || [];

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfTitle.trim() || !wfTemplate.trim()) return;
    try {
      await apiFetch('/api/agents/workflows', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          title: wfTitle.trim(),
          description: wfDesc.trim() || `${workspaceId} automated workflow`,
          prompt_template: wfTemplate.trim(),
          requires_confirmation: true,
        }),
      });
      setWfTitle('');
      setWfDesc('');
      setWfTemplate('');
      setShowNewWorkflow(false);
      await queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
      toast.success('Workflow saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save workflow.');
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    try {
      await apiFetch(`/api/agents/workflows/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
      toast.success('Workflow removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete workflow.');
    }
  };

  const handleCreateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;
    setError(null);
    try {
      await apiFetch('/api/agents/runs', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          agentName: agentName.trim(),
          goal: goal.trim(),
          requiresConfirmation: true,
        }),
      });
      setGoal('');
      await queryClient.invalidateQueries({ queryKey: ['agent-runs', workspaceId] });
      toast.success('Agent run staged for confirmation.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create agent plan.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleLaunchWorkflow = async (wf: AgentWorkflow) => {
    setError(null);
    try {
      await apiFetch('/api/agents/runs', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          agentName: wf.title,
          goal: wf.prompt_template,
          requiresConfirmation: wf.requires_confirmation === 1,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs', workspaceId] });
      toast.success(`Staged run for "${wf.title}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to stage workflow run.');
    }
  };

  const handleConfirmExecute = async (runId: string) => {
    setExecutingId(runId);
    setError(null);
    try {
      await apiFetch(`/api/agents/runs/${runId}/execute`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs', workspaceId] });
      toast.success('Agent execution completed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent execution failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setExecutingId(null);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    try {
      await apiFetch(`/api/agents/runs/${runId}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs', workspaceId] });
      toast.success('Run removed from history.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete run.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-[var(--ws-shadow-sm)]">
        <h1 className="font-display text-xl font-bold text-[var(--ws-text)]">AI Agents & Automation Center</h1>
        <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
          Plan multi-step workflows in {workspaceId}. Every agent run requires explicit confirmation before execution and reports verified results.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Automation Workflows */}
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ws-text)]">
              <Bot className="w-4 h-4 text-[var(--ws-secondary)]" />
              <span>{workspaceId} Repeatable Workflows</span>
            </div>
            <button
              type="button"
              onClick={() => setShowNewWorkflow((s) => !s)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] px-2.5 py-1 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Workflow
            </button>
          </div>

          {showNewWorkflow && (
            <form onSubmit={handleCreateWorkflow} className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 space-y-2.5 text-xs">
              <input
                required
                value={wfTitle}
                onChange={(e) => setWfTitle(e.target.value)}
                placeholder="Workflow title (e.g. Weekly Sprint Review)"
                className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3 py-2 text-[var(--ws-text)]"
              />
              <input
                value={wfDesc}
                onChange={(e) => setWfDesc(e.target.value)}
                placeholder="Short description"
                className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3 py-2 text-[var(--ws-text)]"
              />
              <textarea
                required
                rows={2}
                value={wfTemplate}
                onChange={(e) => setWfTemplate(e.target.value)}
                placeholder="Prompt template / goal instructions..."
                className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] p-2.5 text-[var(--ws-text)]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewWorkflow(false)} className="px-2.5 py-1 rounded border border-[var(--ws-border)] cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-3 py-1 rounded bg-[var(--ws-secondary)] text-white font-semibold cursor-pointer">
                  Save Workflow
                </button>
              </div>
            </form>
          )}

          {loadingWf ? (
            <SkeletonBlock className="h-24 w-full" />
          ) : workflows.length === 0 ? (
            <EmptyState
              compact
              icon={Bot}
              title={`No workflows in ${workspaceId}`}
              description="Create a repeatable workflow template above or plan a custom agent run."
            />
          ) : (
            <div className="space-y-3">
              {workflows.map((wf) => (
                <div
                  key={wf.id}
                  className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[var(--ws-text)]">{wf.title}</h3>
                      <p className="mt-1 text-xs text-[var(--ws-text-muted)]">{wf.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLaunchWorkflow(wf)}
                        className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                      >
                        <Play className="w-3 h-3" /> Stage Run
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWorkflow(wf.id)}
                        className="p-1.5 text-rose-500 cursor-pointer"
                        aria-label={`Delete ${wf.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Custom Agent Planner */}
        <form
          onSubmit={handleCreateRun}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]"
        >
          <div className="font-display text-sm font-bold text-[var(--ws-text)]">Plan Custom Agent Execution</div>
          <input
            required
            value={agentName}
            onChange={(e) => setAgentName(e.target.value)}
            placeholder="Agent Name"
            className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--ws-text)]"
          />
          <textarea
            required
            rows={4}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder={`Describe the multi-step goal for ${workspaceId}...`}
            className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3.5 text-sm text-[var(--ws-text)]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ws-secondary)] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Staged Plan
            </button>
          </div>
        </form>
      </div>

      {/* Agent Runs Feed */}
      <div className="space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--ws-canvas-text)]">Agent Run History ({runs.length})</h2>
        {loadingRuns ? (
          <SkeletonBlock className="h-32 w-full" />
        ) : runs.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="No agent runs staged yet"
            description="Stage a repeatable workflow or create a custom plan above."
          />
        ) : (
          runs.map((run) => {
            let steps: Array<{ step: number; title: string; status: string }> = [];
            try {
              steps = JSON.parse(run.steps || '[]');
            } catch {
              steps = [];
            }

            return (
              <div
                key={run.id}
                className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[var(--ws-secondary)] uppercase">
                      {run.status.replace('_', ' ')}
                    </div>
                    <h3 className="font-display text-base font-bold text-[var(--ws-text)]">{run.agent_name}</h3>
                    <p className="mt-1 text-xs text-[var(--ws-text-muted)]">{run.goal}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {run.status === 'awaiting_confirmation' || run.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => handleConfirmExecute(run.id)}
                        disabled={executingId === run.id}
                        className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {executingId === run.id ? 'Executing...' : 'Confirm & Execute'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleDeleteRun(run.id)}
                      className="p-1.5 text-rose-500 cursor-pointer"
                      aria-label="Delete agent run"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {steps.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                    {steps.map((s) => (
                      <div
                        key={s.step}
                        className="rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-2.5 flex items-center gap-2"
                      >
                        {s.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        ) : s.status === 'failed' ? (
                          <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-[var(--ws-text-muted)] shrink-0" />
                        )}
                        <span className="truncate text-[var(--ws-text)]">{s.title}</span>
                      </div>
                    ))}
                  </div>
                )}

                {run.result_summary && (
                  <div className="pt-3 border-t border-[var(--ws-border)] prose prose-sm dark:prose-invert max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{run.result_summary}</ReactMarkdown>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
