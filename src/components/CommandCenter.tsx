import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Code2,
  Cpu,
  FolderKanban,
  FolderOpen,
  Globe,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Wrench,
  X,
  Zap,
  BarChart3,
  Brain,
} from 'lucide-react';
import { WORKSPACE_CONFIGS } from '../config/workspaces';
import { apiFetch } from '../lib/api';
import type { Conversation, RoutingMode, SavedPrompt, WorkspaceId } from '../types/kyvra';

export interface CommandItem {
  id: string;
  group: 'Actions' | 'Workspaces' | 'Navigation' | 'Conversations' | 'Prompts';
  title: string;
  subtitle: string;
  keywords: string;
  icon: React.ReactNode;
  shortcut?: string;
  onRun: () => void;
}

interface CommandCenterProps {
  open: boolean;
  onClose: () => void;
  activeWorkspace: WorkspaceId;
  theme: 'light' | 'dark';
  onSwitchWorkspace: (ws: WorkspaceId) => void;
  onNavigate: (path: string) => void;
  onNewChat: () => void;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onChangeDefaultRouting?: (mode: RoutingMode) => void;
}

export const CommandCenter: React.FC<CommandCenterProps> = ({
  open,
  onClose,
  activeWorkspace,
  theme,
  onSwitchWorkspace,
  onNavigate,
  onNewChat,
  onToggleTheme,
  onOpenSearch,
  onChangeDefaultRouting,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [prompts, setPrompts] = useState<SavedPrompt[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);

    let active = true;
    Promise.all([
      apiFetch<{ conversations: Conversation[] }>('/api/conversations').catch(() => ({ conversations: [] })),
      apiFetch<{ prompts: SavedPrompt[] }>('/api/prompts').catch(() => ({ prompts: [] })),
    ]).then(([cData, pData]) => {
      if (!active) return;
      setConversations(cData.conversations || []);
      setPrompts(pData.prompts || []);
    });

    return () => {
      active = false;
    };
  }, [open]);

  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: 'act-new-chat',
        group: 'Actions',
        title: `New AI Chat in ${activeWorkspace}`,
        subtitle: 'Start a fresh conversation with smart routing',
        keywords: 'new chat conversation start message',
        icon: <Plus className="w-4 h-4" />,
        shortcut: 'N',
        onRun: () => {
          onNewChat();
          onClose();
        },
      },
      {
        id: 'act-search',
        group: 'Actions',
        title: 'Global Smart Search',
        subtitle: 'Search across chats, projects, tasks, prompts, files, and notes',
        keywords: 'search find everything filter history',
        icon: <Search className="w-4 h-4" />,
        shortcut: '/',
        onRun: () => {
          onClose();
          onOpenSearch();
        },
      },
      {
        id: 'act-theme',
        group: 'Actions',
        title: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Update workspace theme preference',
        keywords: 'theme dark light appearance',
        icon: theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onRun: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    if (onChangeDefaultRouting) {
      items.push(
        {
          id: 'mode-auto',
          group: 'Actions',
          title: 'Set Workspace AI Mode: Smart Auto',
          subtitle: `Route ${activeWorkspace} automatically between FAST & POWER`,
          keywords: 'routing auto smart ai mode',
          icon: <Sparkles className="w-4 h-4" />,
          onRun: () => {
            onChangeDefaultRouting('auto');
            onClose();
          },
        },
        {
          id: 'mode-fast',
          group: 'Actions',
          title: 'Set Workspace AI Mode: FAST AI',
          subtitle: `Prioritize low-latency speed in ${activeWorkspace}`,
          keywords: 'routing fast quick ai mode',
          icon: <Zap className="w-4 h-4" />,
          onRun: () => {
            onChangeDefaultRouting('fast');
            onClose();
          },
        },
        {
          id: 'mode-power',
          group: 'Actions',
          title: 'Set Workspace AI Mode: POWER AI',
          subtitle: `Prioritize deep reasoning models in ${activeWorkspace}`,
          keywords: 'routing power deep reasoning ai mode',
          icon: <Cpu className="w-4 h-4" />,
          onRun: () => {
            onChangeDefaultRouting('power');
            onClose();
          },
        },
      );
    }

    const wsIcons: Record<WorkspaceId, React.ReactNode> = {
      ENG: <Globe className="w-4 h-4" />,
      CODE: <Code2 className="w-4 h-4" />,
      BIZ: <Briefcase className="w-4 h-4" />,
      RESEARCH: <BookOpen className="w-4 h-4" />,
    };

    for (const wsId of ['ENG', 'CODE', 'BIZ', 'RESEARCH'] as WorkspaceId[]) {
      const cfg = WORKSPACE_CONFIGS[wsId];
      items.push({
        id: `ws-${wsId}`,
        group: 'Workspaces',
        title: `Switch to ${cfg.name}`,
        subtitle: cfg.tagline,
        keywords: `workspace ${wsId} ${cfg.name}`,
        icon: wsIcons[wsId],
        onRun: () => {
          onSwitchWorkspace(wsId);
          onClose();
        },
      });
    }

    const navTargets: Array<{ path: string; title: string; subtitle: string; icon: React.ReactNode; keywords: string }> = [
      { path: '/overview', title: 'Workspace Overview', subtitle: 'Dashboard and recent activity', icon: <LayoutDashboard className="w-4 h-4" />, keywords: 'overview home dashboard' },
      { path: '/chat', title: 'AI Chat Workspace', subtitle: 'Streaming conversation with file drag & drop', icon: <MessageSquare className="w-4 h-4" />, keywords: 'chat conversation ai' },
      { path: '/toolbox', title: 'Personal AI Toolbox', subtitle: '16 specialized productivity, coding, English & business AI tools', icon: <Wrench className="w-4 h-4" />, keywords: 'toolbox tools sql grammar review summarizer translator' },
      { path: '/prompts', title: 'Saved Prompt Library', subtitle: 'Reusable prompt templates with variables', icon: <Sparkles className="w-4 h-4" />, keywords: 'prompts templates library variables' },
      { path: '/intelligence', title: 'Workspace Intelligence', subtitle: 'Vocabulary, snippets, business canvas, research sources', icon: <Layers className="w-4 h-4" />, keywords: 'intelligence vocabulary snippets canvas research sources' },
      { path: '/projects', title: 'Productivity Center (Projects & Tasks)', subtitle: 'Projects, tasks, Daily Focus, calendar & AI planner', icon: <FolderKanban className="w-4 h-4" />, keywords: 'projects tasks calendar daily focus planner' },
      { path: '/agents', title: 'AI Agents & Workflows', subtitle: 'Goal decomposition and workflow runs', icon: <Bot className="w-4 h-4" />, keywords: 'agents workflows automation' },
      { path: '/files', title: 'File Intelligence', subtitle: 'Private workspace storage and document analysis', icon: <FolderOpen className="w-4 h-4" />, keywords: 'files uploads documents pdf' },
      { path: '/memories', title: 'Memory Manager', subtitle: 'User-approved workspace memories', icon: <Brain className="w-4 h-4" />, keywords: 'memories memory context' },
      { path: '/analytics', title: 'Analytics & Telemetry', subtitle: 'Real token, cost, latency, and model charts', icon: <BarChart3 className="w-4 h-4" />, keywords: 'analytics usage metrics charts cost' },
      { path: '/gateway', title: 'AI Gateway & 20 Model Slots', subtitle: 'Provider health and POWER/FAST model slots', icon: <Cpu className="w-4 h-4" />, keywords: 'gateway providers models slots' },
      { path: '/notifications', title: 'Notification Center', subtitle: 'Real system alerts and event feed', icon: <Bell className="w-4 h-4" />, keywords: 'notifications alerts' },
      { path: '/settings', title: 'Settings 2.0', subtitle: 'Account, appearance, routing, privacy, backup, PWA', icon: <Settings className="w-4 h-4" />, keywords: 'settings preferences theme pwa backup security' },
    ];

    for (const nav of navTargets) {
      items.push({
        id: `nav-${nav.path}`,
        group: 'Navigation',
        title: nav.title,
        subtitle: nav.subtitle,
        keywords: nav.keywords,
        icon: nav.icon,
        onRun: () => {
          onNavigate(nav.path);
          onClose();
        },
      });
    }

    for (const conv of conversations.slice(0, 18)) {
      items.push({
        id: `conv-${conv.id}`,
        group: 'Conversations',
        title: conv.title,
        subtitle: `${conv.workspace_id}${conv.folder_name ? ` · ${conv.folder_name}` : ''} · ${conv.routing_mode.toUpperCase()}`,
        keywords: `conversation chat ${conv.title} ${conv.workspace_id} ${conv.folder_name || ''}`,
        icon: <MessageSquare className="w-4 h-4" />,
        onRun: () => {
          onSwitchWorkspace(conv.workspace_id);
          onNavigate(`/chat?conv=${conv.id}`);
          onClose();
        },
      });
    }

    for (const p of prompts.slice(0, 15)) {
      items.push({
        id: `prompt-${p.id}`,
        group: 'Prompts',
        title: p.title,
        subtitle: `${p.category} · ${p.workspace_id}`,
        keywords: `prompt ${p.title} ${p.category} ${p.prompt_text}`,
        icon: <Sparkles className="w-4 h-4" />,
        onRun: () => {
          onNavigate('/prompts');
          onClose();
        },
      });
    }

    return items;
  }, [activeWorkspace, conversations, onChangeDefaultRouting, onClose, onNavigate, onNewChat, onOpenSearch, onSwitchWorkspace, onToggleTheme, prompts, theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.filter((i) => i.group !== 'Conversations' && i.group !== 'Prompts').slice(0, 14);
    }
    return allItems
      .filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.subtitle.toLowerCase().includes(q) ||
          i.keywords.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onRun();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, filtered, onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 backdrop-blur-[2px] sm:pt-[10vh] sm:px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="KYVRA Command Center"
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[76vh] sm:max-w-xl bg-[var(--ws-surface)] text-[var(--ws-text)] sm:rounded-2xl border-0 sm:border border-[var(--ws-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--ws-border)] pt-safe">
          <Search className="w-4 h-4 text-[var(--ws-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, workspace, tool, chat, or prompt..."
            className="flex-1 bg-transparent text-sm text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none min-h-[36px]"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-2 min-w-[40px] min-h-[40px] rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] flex items-center justify-center cursor-pointer"
            aria-label="Close command center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[var(--ws-text)]">No matching commands</p>
              <p className="mt-1 text-xs text-[var(--ws-text-muted)]">
                Try searching across all content in Global Smart Search.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSearch();
                }}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                Open Smart Search
              </button>
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onRun}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[46px] rounded-xl text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--ws-secondary-soft)] text-[var(--ws-text)]'
                      : 'text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-[var(--ws-secondary)] text-white'
                        : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)]'
                    }`}
                  >
                    {item.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium truncate">{item.title}</span>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--ws-text-muted)] shrink-0">
                        {item.group}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ws-text-muted)] truncate">{item.subtitle}</p>
                  </div>
                  {item.shortcut && (
                    <kbd className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--ws-border)] text-[var(--ws-text-muted)]">
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer hints */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-[var(--ws-border)] bg-[var(--ws-surface-muted)] text-[11px] text-[var(--ws-text-muted)]">
          <span>↑↓ navigate · Enter execute · Esc close</span>
          <span className="font-mono">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
};
