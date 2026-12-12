import React from 'react';
import { ArrowRight, BookOpen, Code2, FileText, FolderKanban, MessageSquare, TrendingUp } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { WORKSPACE_CONFIGS } from '../config/workspaces';
import type { Conversation, TaskItem, WorkspaceCounts, WorkspaceId } from '../types/kyvra';
import { SafeImage } from './ui/SafeImage';
import { SkeletonBlock } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';

interface WorkspaceOverviewProps {
  workspaceId: WorkspaceId;
  onOpenModule: (moduleId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}

export const WorkspaceOverview: React.FC<WorkspaceOverviewProps> = ({
  workspaceId,
  onOpenModule,
  onOpenConversation,
}) => {
  const config = WORKSPACE_CONFIGS[workspaceId];
  const isCodeCanvas = workspaceId === 'CODE';

  const { data: wsData, isLoading: loadingCounts } = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => apiFetch<{ counts: WorkspaceCounts[] }>('/api/workspaces'),
  });

  const { data: convData, isLoading: loadingConvs } = useQuery({
    queryKey: ['conversations', workspaceId],
    queryFn: () => apiFetch<{ conversations: Conversation[] }>(`/api/conversations?workspaceId=${workspaceId}`),
  });

  const { data: tasksData, isLoading: loadingTasks } = useQuery({
    queryKey: ['tasks', workspaceId],
    queryFn: () => apiFetch<{ tasks: TaskItem[] }>(`/api/tasks?workspaceId=${workspaceId}`),
  });

  const counts = wsData?.counts.find((c) => c.workspace_id === workspaceId) || {
    conversations: 0,
    open_tasks: 0,
    projects: 0,
    memories: 0,
    files: 0,
  };

  const recentConvs = (convData?.conversations || []).slice(0, 4);
  const openTasks = (tasksData?.tasks || []).filter((t) => t.status !== 'done').slice(0, 5);
  const primaryChatModule = config.modules.find((m) => m.mode === 'chat')?.id || 'overview';
  const featuredModules = config.modules.filter((m) => m.id !== 'overview').slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Workspace Hero Banner */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 items-center shadow-[var(--ws-shadow-sm)]">
        <div className="space-y-3">
          <div className="text-xs font-medium text-[var(--ws-secondary)]">
            {config.code} Workspace · {config.ratioSummary}
          </div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[var(--ws-text)] tracking-tight">
            {config.name}
          </h1>
          <p className="text-sm text-[var(--ws-text-muted)] max-w-xl leading-relaxed">
            {config.tagline}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenModule(primaryChatModule)}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[42px] text-sm font-semibold cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <MessageSquare className="w-4 h-4" />
              Open AI Assistant
            </button>
            <button
              type="button"
              onClick={() => onOpenModule(config.modules[2]?.id || primaryChatModule)}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ws-border)] px-4 py-2.5 min-h-[42px] text-sm font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer transition-colors"
            >
              Specialized Tools
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenModule(
                  config.modules.find((m) => m.mode === 'wordbook')?.id || primaryChatModule,
                )
              }
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ws-border)] px-4 py-2.5 min-h-[42px] text-sm font-medium text-[var(--ws-secondary)] hover:bg-[var(--ws-secondary-soft)] cursor-pointer transition-colors"
            >
              {workspaceId} Intelligence
            </button>
          </div>
        </div>

        {/* Distinct Visual Per Workspace */}
        {workspaceId === 'ENG' ? (
          <div className="rounded-xl overflow-hidden border border-[var(--ws-border)] bg-[#EAFBFF] aspect-[4/3] max-h-56 w-full">
            <SafeImage
              src="/src/assets/images/eng_study_illustration_1797075967592.jpg"
              alt="English learning studio illustration"
              width={480}
              height={360}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              fallback={
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[var(--ws-surface-muted)]">
                  <BookOpen className="w-8 h-8 text-[var(--ws-secondary)]" />
                  <span className="text-xs font-medium text-[var(--ws-text-muted)]">
                    ENG Study Studio
                  </span>
                </div>
              }
            />
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--ws-text)]">
              {workspaceId === 'CODE' && <Code2 className="w-4 h-4 text-[var(--ws-secondary)]" />}
              {workspaceId === 'BIZ' && <TrendingUp className="w-4 h-4 text-[var(--ws-secondary)]" />}
              {workspaceId === 'RESEARCH' && <FileText className="w-4 h-4 text-[var(--ws-secondary)]" />}
              <span>Workspace Isolation & Context</span>
            </div>
            <p className="text-xs text-[var(--ws-text-muted)] leading-relaxed">
              Conversations, memories, files, projects, and tasks in {workspaceId} remain strictly separated from your other workspaces while sharing the 20-slot AI Gateway.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div className="rounded-lg bg-[var(--ws-surface)] border border-[var(--ws-border)] p-2.5">
                <div className="text-[var(--ws-text-muted)]">System Mode</div>
                <div className="font-semibold text-[var(--ws-text)] mt-0.5">
                  {workspaceId === 'CODE' ? 'Architect & Debug' : workspaceId === 'BIZ' ? 'Venture Strategy' : 'Evidence Synthesis'}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--ws-surface)] border border-[var(--ws-border)] p-2.5">
                <div className="text-[var(--ws-text-muted)]">Active Memories</div>
                <div className="font-semibold font-mono tabular-nums text-[var(--ws-text)] mt-0.5">{counts.memories}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Real KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Conversations', value: counts.conversations, icon: <MessageSquare className="w-4 h-4" /> },
          { label: 'Open Tasks', value: counts.open_tasks, icon: <FolderKanban className="w-4 h-4" /> },
          { label: 'Projects', value: counts.projects, icon: <BookOpen className="w-4 h-4" /> },
          { label: 'Stored Files', value: counts.files, icon: <FileText className="w-4 h-4" /> },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex items-center justify-between shadow-[var(--ws-shadow-sm)]"
          >
            <div>
              <div className="text-xs text-[var(--ws-text-muted)]">{kpi.label}</div>
              {loadingCounts ? (
                <SkeletonBlock className="h-7 w-12 mt-1.5" />
              ) : (
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--ws-text)]">
                  {kpi.value}
                </div>
              )}
            </div>
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--ws-secondary-soft)',
                color: isCodeCanvas ? 'var(--ws-accent)' : 'var(--ws-secondary)',
              }}
            >
              {kpi.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Launch Modules Grid */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--ws-canvas-text)]">
          {workspaceId} Core Modules
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {featuredModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onOpenModule(mod.id)}
              className="text-left rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 hover:border-[var(--ws-secondary)] hover:shadow-[var(--ws-shadow-md)] transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{mod.label}</h3>
                <ArrowRight className="w-4 h-4 text-[var(--ws-text-muted)] group-hover:translate-x-0.5 transition-transform" />
              </div>
              <p className="mt-1.5 text-xs text-[var(--ws-text-muted)] leading-relaxed">{mod.shortDesc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Recent Conversations & Open Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">Recent Conversations</h3>
            <button
              type="button"
              onClick={() => onOpenModule(primaryChatModule)}
              className="text-xs font-medium text-[var(--ws-secondary)] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {loadingConvs ? (
            <div className="space-y-2 py-2">
              <SkeletonBlock className="h-8 w-full" />
              <SkeletonBlock className="h-8 w-full" />
            </div>
          ) : recentConvs.length === 0 ? (
            <EmptyState
              compact
              icon={MessageSquare}
              title={`No ${workspaceId} conversations yet`}
              description="Start a dedicated session with your workspace AI assistant."
              action={
                <button
                  type="button"
                  onClick={() => onOpenModule(primaryChatModule)}
                  className="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                >
                  Start Conversation
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[var(--ws-border)]">
              {recentConvs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onOpenConversation(c.id);
                    onOpenModule(primaryChatModule);
                  }}
                  className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:opacity-80 cursor-pointer"
                >
                  <span className="text-sm text-[var(--ws-text)] truncate">{c.title}</span>
                  <span className="text-[11px] text-[var(--ws-text-muted)] shrink-0 tabular-nums">
                    {new Date(c.updated_at + (c.updated_at.endsWith('Z') ? '' : 'Z')).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">Open Tasks</h3>
            <button
              type="button"
              onClick={() => onOpenModule(config.modules.find((m) => m.mode === 'tasks')?.id || 'overview')}
              className="text-xs font-medium text-[var(--ws-secondary)] hover:underline cursor-pointer"
            >
              Manage tasks
            </button>
          </div>
          {loadingTasks ? (
            <div className="space-y-2 py-2">
              <SkeletonBlock className="h-8 w-full" />
              <SkeletonBlock className="h-8 w-full" />
            </div>
          ) : openTasks.length === 0 ? (
            <EmptyState
              compact
              icon={FolderKanban}
              title={`No open tasks in ${workspaceId}`}
              description="Organize your workspace milestones and daily actions."
              action={
                <button
                  type="button"
                  onClick={() => onOpenModule(config.modules.find((m) => m.mode === 'tasks')?.id || 'overview')}
                  className="rounded-xl border border-[var(--ws-border)] px-3.5 py-1.5 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                >
                  Open Task Planner
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[var(--ws-border)]">
              {openTasks.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm text-[var(--ws-text)] truncate">{t.title}</span>
                  <span className="text-[11px] text-[var(--ws-text-muted)] shrink-0 capitalize">
                    {t.priority} · {t.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
