import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  FolderOpen,
  Layers,
  MessageSquare,
  Plus,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { WorkspaceId } from '../types/kyvra';

interface QuickActionsMenuProps {
  activeWorkspace: WorkspaceId;
  onNewChat: () => void;
  onNavigate: (path: string) => void;
}

export const QuickActionsMenu: React.FC<QuickActionsMenuProps> = ({
  activeWorkspace,
  onNewChat,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const actions = [
    {
      label: `New AI Chat (${activeWorkspace})`,
      desc: 'Start fresh conversation',
      icon: MessageSquare,
      onClick: () => {
        onNewChat();
        setOpen(false);
      },
    },
    {
      label: 'AI Toolbox (16 Tools)',
      desc: 'Run specialized AI assistants',
      icon: Wrench,
      onClick: () => {
        onNavigate('/toolbox');
        setOpen(false);
      },
    },
    {
      label: 'Saved Prompt Library',
      desc: 'Templates with variables',
      icon: Sparkles,
      onClick: () => {
        onNavigate('/prompts');
        setOpen(false);
      },
    },
    {
      label: 'Tasks & AI Planner',
      desc: 'Projects, Focus & Calendar',
      icon: CheckSquare,
      onClick: () => {
        onNavigate('/projects');
        setOpen(false);
      },
    },
    {
      label: 'Analyze File / Document',
      desc: 'Upload PDF, DOCX, TXT, Image',
      icon: FolderOpen,
      onClick: () => {
        onNavigate('/files');
        setOpen(false);
      },
    },
    {
      label: `${activeWorkspace} Intelligence`,
      desc: 'Vocab, snippets, canvas, sources',
      icon: Layers,
      onClick: () => {
        onNavigate('/intelligence');
        setOpen(false);
      },
    },
    {
      label: 'Analytics & Telemetry',
      desc: 'Usage, latency & costs',
      icon: BarChart3,
      onClick: () => {
        onNavigate('/analytics');
        setOpen(false);
      },
    },
  ];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Quick Actions"
        className="inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 min-h-[36px] min-w-[36px] text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer shrink-0"
        style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
      >
        {open ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
        <span className="hidden sm:inline">Quick</span>
      </button>

      {open && (
        <div
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-14 sm:top-full sm:mt-2 sm:w-72 z-[65] rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] text-[var(--ws-text)] shadow-2xl p-2"
          role="menu"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
            Quick Actions · {activeWorkspace}
          </div>
          <div className="space-y-0.5">
            {actions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  role="menuitem"
                  onClick={act.onClick}
                  className="w-full flex items-center gap-3 px-2.5 py-2 min-h-[44px] rounded-xl text-left hover:bg-[var(--ws-surface-muted)] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--ws-text)] truncate">{act.label}</div>
                    <div className="text-[11px] text-[var(--ws-text-muted)] truncate">{act.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
