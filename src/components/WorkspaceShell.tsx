import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  Brain,
  Bookmark,
  Briefcase,
  Bug,
  Code2,
  Command,
  Cpu,
  Database,
  FileSearch,
  FileText,
  FolderOpen,
  GitPullRequest,
  Globe,
  Headphones,
  KanbanSquare,
  Languages,
  Layers,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  ListTodo,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Quote,
  Search,
  Settings,
  Sparkles,
  Sun,
  Terminal,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { WORKSPACE_CONFIGS, type WorkspaceModuleDef } from '../config/workspaces';
import type { WorkspaceId } from '../types/kyvra';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickActionsMenu } from './QuickActionsMenu';
import { NotificationBell } from './NotificationCenter';
import { KyvraLogo } from './ui/KyvraLogo';
import { SafeImage } from './ui/SafeImage';

export type GlobalSection =
  | 'workspace'
  | 'toolbox'
  | 'prompts'
  | 'intelligence'
  | 'notifications'
  | 'gateway'
  | 'analytics'
  | 'agents'
  | 'files'
  | 'projects'
  | 'memory'
  | 'settings';

interface WorkspaceShellProps {
  activeSection: GlobalSection;
  onSelectSection: (section: GlobalSection) => void;
  activeModuleByWorkspace: Record<WorkspaceId, string>;
  onSelectModule: (ws: WorkspaceId, moduleId: string) => void;
  onOpenCommandCenter: () => void;
  onOpenGlobalSearch: () => void;
  onNewChat: () => void;
  onNavigatePath: (path: string) => void;
  children: React.ReactNode;
}

const WORKSPACE_LIST: WorkspaceId[] = ['ENG', 'CODE', 'BIZ', 'RESEARCH'];

function getModuleIcon(mod: WorkspaceModuleDef): React.ReactNode {
  const cls = 'w-4 h-4 shrink-0';
  switch (mod.id) {
    case 'overview':
      return <LayoutDashboard className={cls} />;
    case 'teacher':
    case 'developer':
    case 'chat':
      return <MessageSquare className={cls} />;
    case 'homework':
    case 'grammar':
    case 'reading':
      return <BookOpen className={cls} />;
    case 'vocabulary':
    case 'wordbook':
    case 'knowledge':
    case 'library':
      return <BookMarked className={cls} />;
    case 'speaking':
      return <Mic className={cls} />;
    case 'writing':
    case 'docs':
    case 'reports':
      return <PenTool className={cls} />;
    case 'listening':
      return <Headphones className={cls} />;
    case 'translation':
      return <Languages className={cls} />;
    case 'progress':
    case 'analytics':
      return <BarChart3 className={cls} />;
    case 'materials':
    case 'history':
    case 'saved':
      return <Bookmark className={cls} />;
    case 'planner':
    case 'tasks':
      return <ListTodo className={cls} />;
    case 'generator':
      return <Code2 className={cls} />;
    case 'debugger':
      return <Bug className={cls} />;
    case 'explainer':
      return <Terminal className={cls} />;
    case 'builder':
    case 'projects':
      return <Layers className={cls} />;
    case 'architecture':
      return <Network className={cls} />;
    case 'database':
      return <Database className={cls} />;
    case 'api':
      return <Cpu className={cls} />;
    case 'github':
      return <GitPullRequest className={cls} />;
    case 'ideas':
      return <Lightbulb className={cls} />;
    case 'market':
    case 'finance':
      return <TrendingUp className={cls} />;
    case 'competitors':
      return <LineChart className={cls} />;
    case 'plan':
    case 'product':
      return <Briefcase className={cls} />;
    case 'marketing':
    case 'brand':
      return <Sparkles className={cls} />;
    case 'customers':
      return <Users className={cls} />;
    case 'documents':
    case 'pdf':
    case 'files':
      return <FolderOpen className={cls} />;
    case 'web':
      return <Globe className={cls} />;
    case 'sources':
    case 'summarizer':
      return <FileSearch className={cls} />;
    case 'citations':
      return <Quote className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  activeSection,
  onSelectSection,
  activeModuleByWorkspace,
  onSelectModule,
  onOpenCommandCenter,
  onOpenGlobalSearch,
  onNewChat,
  onNavigatePath,
  children,
}) => {
  const { activeWorkspace, setActiveWorkspace, theme, toggleTheme, user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('kyvra-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('kyvra-sidebar-collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  const wsConfig = WORKSPACE_CONFIGS[activeWorkspace];
  const activeModuleId = activeModuleByWorkspace[activeWorkspace] || 'overview';
  const activeModule = wsConfig.modules.find((m) => m.id === activeModuleId) || wsConfig.modules[0];
  const isCodeCanvas = activeWorkspace === 'CODE';

  const productivityNav: Array<{ id: GlobalSection; label: string; icon: React.ReactNode }> = [
    { id: 'toolbox', label: 'AI Toolbox', icon: <Wrench className="w-4 h-4 shrink-0" /> },
    { id: 'prompts', label: 'Prompt Library', icon: <Sparkles className="w-4 h-4 shrink-0" /> },
    { id: 'intelligence', label: 'Intelligence', icon: <Layers className="w-4 h-4 shrink-0" /> },
    { id: 'projects', label: 'Productivity', icon: <KanbanSquare className="w-4 h-4 shrink-0" /> },
    { id: 'agents', label: 'AI Agents', icon: <Bot className="w-4 h-4 shrink-0" /> },
    { id: 'files', label: 'Files', icon: <FolderOpen className="w-4 h-4 shrink-0" /> },
    { id: 'memory', label: 'Memories', icon: <Brain className="w-4 h-4 shrink-0" /> },
  ];

  const systemNav: Array<{ id: GlobalSection; label: string; icon: React.ReactNode }> = [
    { id: 'gateway', label: 'AI Gateway', icon: <Cpu className="w-4 h-4 shrink-0" /> },
    { id: 'analytics', label: 'Analytics', icon: <Activity className="w-4 h-4 shrink-0" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4 shrink-0" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" /> },
  ];

  const allPlatformItems = [...productivityNav, ...systemNav];
  const activePlatformItem = allPlatformItems.find((p) => p.id === activeSection);
  const initials = (user?.display_name || 'KY')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const chatModuleId = wsConfig.modules.find((m) => m.mode === 'chat')?.id || 'overview';
  const isChatActive = activeSection === 'workspace' && activeModuleId === chatModuleId;
  const isOverviewActive = activeSection === 'workspace' && activeModuleId === 'overview';

  const renderNavItem = (item: { id: GlobalSection; label: string; icon: React.ReactNode }, isCollapsed: boolean) => {
    const isSelected = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={isCollapsed ? item.label : undefined}
        onClick={() => {
          onSelectSection(item.id);
          setMobileMenuOpen(false);
        }}
        className={`w-full rounded-lg text-[13px] font-medium transition-colors flex items-center min-h-[38px] cursor-pointer ${
          isCollapsed ? 'justify-center p-2.5' : 'text-left px-3 py-2 gap-2.5'
        } ${
          isSelected
            ? 'shadow-xs'
            : isCodeCanvas
              ? 'text-blue-100/90 hover:bg-white/10'
              : 'text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)]'
        }`}
        style={
          isSelected
            ? {
                backgroundColor: isCodeCanvas ? '#20E4C4' : 'var(--ws-secondary)',
                color: isCodeCanvas ? '#072430' : '#FFFFFF',
              }
            : undefined
        }
      >
        {item.icon}
        {!isCollapsed && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  const renderSidebar = (isCollapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Workspace Brand & Identity Header */}
      <div className={`py-3.5 border-b border-[var(--ws-border)] ${isCollapsed ? 'px-2' : 'px-4'}`}>
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center font-display text-xs font-bold shrink-0 shadow-xs"
              style={{
                backgroundColor: 'var(--ws-accent)',
                color: 'var(--ws-accent-fg)',
              }}
              title={wsConfig.name}
            >
              {activeWorkspace.slice(0, 1)}
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div
                  className={`font-display text-sm font-bold truncate ${
                    isCodeCanvas ? 'text-white' : 'text-[var(--ws-text)]'
                  }`}
                >
                  {wsConfig.name}
                </div>
                <div
                  className={`text-[11px] truncate ${
                    isCodeCanvas ? 'text-blue-200' : 'text-[var(--ws-text-muted)]'
                  }`}
                >
                  {activeWorkspace} Environment
                </div>
              </div>
            )}
          </div>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className={`p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg cursor-pointer ${
                isCodeCanvas ? 'text-blue-200 hover:bg-white/10' : 'text-[var(--ws-text-muted)] hover:bg-[var(--ws-secondary-soft)]'
              }`}
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isCodeCanvas ? 'text-blue-200 hover:bg-white/10' : 'text-[var(--ws-text-muted)] hover:bg-[var(--ws-secondary-soft)]'
                }`}
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>
        {isCollapsed && !isMobile && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className={`mt-2 w-full flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
              isCodeCanvas ? 'text-blue-200 hover:bg-white/10' : 'text-[var(--ws-text-muted)] hover:bg-[var(--ws-secondary-soft)]'
            }`}
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <div className={`flex-1 overflow-y-auto py-3 space-y-5 ${isCollapsed ? 'px-2' : 'px-3'}`}>
        <div>
          {!isCollapsed && (
            <div
              className={`px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide uppercase ${
                isCodeCanvas ? 'text-blue-200/80' : 'text-[var(--ws-text-muted)]'
              }`}
            >
              {activeWorkspace} Modules
            </div>
          )}
          <nav className="space-y-0.5" aria-label={`${activeWorkspace} workspace modules`}>
            {wsConfig.modules.map((mod) => {
              const isSelected = activeSection === 'workspace' && activeModuleId === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  title={isCollapsed ? `${mod.label} — ${mod.shortDesc}` : mod.shortDesc}
                  onClick={() => {
                    onSelectSection('workspace');
                    onSelectModule(activeWorkspace, mod.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full rounded-lg text-[13px] font-medium transition-colors flex items-center min-h-[38px] cursor-pointer ${
                    isCollapsed ? 'justify-center p-2.5' : 'text-left px-3 py-1.5 gap-2.5'
                  } ${
                    isSelected
                      ? 'shadow-xs'
                      : isCodeCanvas
                        ? 'text-blue-100/90 hover:bg-white/10'
                        : 'text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)]'
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--ws-accent)',
                          color: 'var(--ws-accent-fg)',
                        }
                      : undefined
                  }
                >
                  {getModuleIcon(mod)}
                  {!isCollapsed && <span className="truncate">{mod.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-3 border-t border-[var(--ws-border)]">
          {!isCollapsed && (
            <div
              className={`px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide uppercase ${
                isCodeCanvas ? 'text-blue-200/80' : 'text-[var(--ws-text-muted)]'
              }`}
            >
              Productivity & AI
            </div>
          )}
          <nav className="space-y-0.5" aria-label="Productivity and AI tools">
            {productivityNav.map((item) => renderNavItem(item, isCollapsed))}
          </nav>
        </div>

        <div className="pt-3 border-t border-[var(--ws-border)]">
          {!isCollapsed && (
            <div
              className={`px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide uppercase ${
                isCodeCanvas ? 'text-blue-200/80' : 'text-[var(--ws-text-muted)]'
              }`}
            >
              Platform Core
            </div>
          )}
          <nav className="space-y-0.5" aria-label="Platform core">
            {systemNav.map((item) => renderNavItem(item, isCollapsed))}
          </nav>
        </div>
      </div>

      {/* Owner Footer */}
      <div
        className={`p-3 border-t border-[var(--ws-border)] flex items-center ${
          isCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <SafeImage
            src={user?.avatar_url || '/src/assets/images/avatar_kyvra_user_1797075969490.jpg'}
            alt={user?.display_name || 'Owner'}
            width={32}
            height={32}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full object-cover border border-[var(--ws-border)] shrink-0"
            fallback={
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold border border-[var(--ws-border)] bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)] shrink-0">
                {initials}
              </div>
            }
          />
          {!isCollapsed && (
            <div className="min-w-0">
              <div
                className={`text-xs font-semibold truncate ${
                  isCodeCanvas ? 'text-white' : 'text-[var(--ws-text)]'
                }`}
              >
                {user?.display_name || 'KYVRA Owner'}
              </div>
              <div
                className={`text-[11px] truncate ${
                  isCodeCanvas ? 'text-blue-200' : 'text-[var(--ws-text-muted)]'
                }`}
              >
                Private Session
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => logout()}
          title="Sign out"
          aria-label="Sign out"
          className={`p-2 min-w-[36px] min-h-[36px] rounded-lg transition-colors cursor-pointer ${
            isCodeCanvas
              ? 'text-blue-100 hover:bg-white/10'
              : 'text-[var(--ws-text-muted)] hover:bg-[var(--ws-secondary-soft)]'
          }`}
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-workspace={activeWorkspace}
      className="min-h-screen flex bg-[var(--ws-canvas)] text-[var(--ws-text)] transition-colors duration-200 overflow-x-hidden"
    >
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col border-r border-[var(--ws-border)] bg-[var(--ws-sidebar)] sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[68px]' : 'lg:w-[260px]'
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Workspace navigation">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[290px] max-w-[86vw] h-full bg-[var(--ws-sidebar)] border-r border-[var(--ws-border)] shadow-2xl pb-safe">
            {renderSidebar(false, true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Sticky Top Bar (48px mobile, 56px desktop) */}
        <header className="sticky top-0 z-30 h-12 lg:h-14 px-2.5 sm:px-4 lg:px-6 border-b border-[var(--ws-border)] bg-[var(--ws-surface)]/95 backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-3 pt-safe">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 min-w-[40px] min-h-[40px] -ml-1 rounded-lg text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)] flex items-center justify-center cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectSection('workspace');
                onSelectModule(activeWorkspace, 'overview');
              }}
              className="flex items-center gap-2 text-[var(--ws-text)] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-85 transition-opacity"
              aria-label="KYVRA Home"
            >
              <KyvraLogo size={24} showWordmark={false} className="sm:hidden" />
              <KyvraLogo size={26} showWordmark className="hidden sm:inline-flex" />
            </button>
            <span className="hidden xl:inline-flex items-center text-xs text-[var(--ws-text-muted)] pl-2 border-l border-[var(--ws-border)] truncate max-w-[200px]">
              {activeSection === 'workspace'
                ? `${activeWorkspace} · ${activeModule.label}`
                : activePlatformItem?.label || 'KYVRA'}
            </span>
          </div>

          {/* Global Workspace Switcher */}
          <div
            role="tablist"
            aria-label="Workspace switcher"
            className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-xl bg-[var(--ws-surface-muted)] border border-[var(--ws-border)] overflow-x-auto no-scrollbar max-w-full min-w-0"
          >
            {WORKSPACE_LIST.map((ws) => {
              const active = activeWorkspace === ws;
              return (
                <button
                  key={ws}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveWorkspace(ws);
                    onSelectModule(ws, activeModuleByWorkspace[ws] || 'overview');
                  }}
                  className={`px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[28px] sm:min-h-[30px] ${
                    active ? 'shadow-xs' : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--ws-accent)',
                          color: 'var(--ws-accent-fg)',
                        }
                      : undefined
                  }
                >
                  {ws}
                </button>
              );
            })}
          </div>

          {/* Right Controls: Command Center, Search, Quick Actions, Notifications, Install, Theme */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenCommandCenter}
              title="Command Center (Ctrl+K)"
              aria-label="Open Command Center"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] text-xs text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] cursor-pointer"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Command</span>
              <kbd className="text-[10px] font-mono opacity-80">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={onOpenGlobalSearch}
              title="Global Smart Search"
              aria-label="Open Global Smart Search"
              className="hidden sm:flex p-2 min-w-[36px] min-h-[36px] rounded-lg border border-[var(--ws-border)] text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)] items-center justify-center cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <QuickActionsMenu
              activeWorkspace={activeWorkspace}
              onNewChat={onNewChat}
              onNavigate={onNavigatePath}
            />

            <NotificationBell onNavigate={onNavigatePath} />

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => toggleTheme()}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 min-w-[36px] min-h-[36px] rounded-lg border border-[var(--ws-border)] text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)] transition-colors flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active Viewport — pb-20 reserves room for mobile bottom navigation */}
        <main className="flex-1 p-3 sm:p-4 lg:p-6 pb-20 lg:pb-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Dedicated Mobile Bottom Tab Bar (56px, >=44px touch targets) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe border-t border-[var(--ws-border)] bg-[var(--ws-surface)]/95 backdrop-blur-md grid grid-cols-5 items-center px-1"
      >
        <button
          type="button"
          onClick={() => {
            onSelectSection('workspace');
            onSelectModule(activeWorkspace, 'overview');
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-lg text-[10px] font-semibold cursor-pointer ${
            isOverviewActive ? 'text-[var(--ws-secondary)]' : 'text-[var(--ws-text-muted)]'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectSection('workspace');
            onSelectModule(activeWorkspace, chatModuleId);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-lg text-[10px] font-semibold cursor-pointer ${
            isChatActive ? 'text-[var(--ws-secondary)]' : 'text-[var(--ws-text-muted)]'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>AI Chat</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('toolbox')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-lg text-[10px] font-semibold cursor-pointer ${
            activeSection === 'toolbox' ? 'text-[var(--ws-secondary)]' : 'text-[var(--ws-text-muted)]'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Toolbox</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('projects')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-lg text-[10px] font-semibold cursor-pointer ${
            activeSection === 'projects' ? 'text-[var(--ws-secondary)]' : 'text-[var(--ws-text-muted)]'
          }`}
        >
          <KanbanSquare className="w-4 h-4" />
          <span>Tasks</span>
        </button>

        <button
          type="button"
          onClick={onOpenGlobalSearch}
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-lg text-[10px] font-semibold text-[var(--ws-text-muted)] cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>Search</span>
        </button>
      </nav>
    </div>
  );
};
