import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WORKSPACE_CONFIGS } from './config/workspaces';
import type { SearchResultItem, WorkspaceId } from './types/kyvra';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator, PWAUpdateBanner } from './components/PWAInstallButton';
import { WorkspaceShell, type GlobalSection } from './components/WorkspaceShell';
import { WorkspaceOverview } from './components/WorkspaceOverview';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ModuleToolView } from './components/ModuleToolView';
import { SavedMaterialsView } from './components/SavedMaterialsView';
import { AgentsCenter } from './components/AgentsCenter';
import { FileIntelligence } from './components/FileIntelligence';
import { ProjectManager } from './components/ProjectManager';
import { MemoryManager } from './components/MemoryManager';
import { SettingsView } from './components/SettingsView';
import { NotificationCenter } from './components/NotificationCenter';
import { CommandCenter } from './components/CommandCenter';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { ToastProvider, useToast } from './components/ui/Toast';
import { PageSkeleton } from './components/ui/Skeleton';
import { KyvraLogo } from './components/ui/KyvraLogo';
import { apiFetch } from './lib/api';

const GatewayDashboard = lazy(() =>
  import('./components/GatewayDashboard').then((m) => ({ default: m.GatewayDashboard })),
);
const AnalyticsDashboard = lazy(() =>
  import('./components/AnalyticsDashboard').then((m) => ({ default: m.AnalyticsDashboard })),
);
const AIToolbox = lazy(() =>
  import('./components/AIToolbox').then((m) => ({ default: m.AIToolbox })),
);
const PromptLibrary = lazy(() =>
  import('./components/PromptLibrary').then((m) => ({ default: m.PromptLibrary })),
);
const WorkspaceIntelligence = lazy(() =>
  import('./components/WorkspaceIntelligence').then((m) => ({ default: m.WorkspaceIntelligence })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

const VALID_WORKSPACES: WorkspaceId[] = ['ENG', 'CODE', 'BIZ', 'RESEARCH'];
const GLOBAL_SECTIONS: GlobalSection[] = [
  'toolbox',
  'prompts',
  'intelligence',
  'notifications',
  'gateway',
  'analytics',
  'agents',
  'files',
  'projects',
  'memory',
  'settings',
];

const KyvraAppShell: React.FC = () => {
  const { isAuthenticated, isLoading, activeWorkspace, setActiveWorkspace, theme, toggleTheme } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [commandOpen, setCommandOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [activeModuleByWorkspace, setActiveModuleByWorkspace] = useState<Record<WorkspaceId, string>>({
    ENG: 'overview',
    CODE: 'overview',
    BIZ: 'overview',
    RESEARCH: 'overview',
  });
  // Preserves unsaved chat input per workspace when switching workspaces
  const [draftByWorkspace, setDraftByWorkspace] = useState<Record<WorkspaceId, string>>({
    ENG: '',
    CODE: '',
    BIZ: '',
    RESEARCH: '',
  });
  const [openConversationId, setOpenConversationId] = useState<string | null>(null);

  // Global Ctrl+K / Cmd+K shortcut for KYVRA Command Center
  useEffect(() => {
    if (!isAuthenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(false);
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated]);

  // Sync URL -> workspace/section state (and handle /chat?conv=...)
  const pathSegments = location.pathname.split('/').filter(Boolean);
  const urlGlobalSection = GLOBAL_SECTIONS.find((s) => s === pathSegments[0]);
  const activeSection: GlobalSection = urlGlobalSection || 'workspace';

  useEffect(() => {
    if (!isAuthenticated) return;
    if (pathSegments[0] === 'chat') {
      const sp = new URLSearchParams(location.search);
      const convParam = sp.get('conv');
      if (convParam) {
        setOpenConversationId(convParam);
      }
      const chatMod = WORKSPACE_CONFIGS[activeWorkspace].modules.find((m) => m.mode === 'chat')?.id || 'overview';
      setActiveModuleByWorkspace((prev) => ({ ...prev, [activeWorkspace]: chatMod }));
      navigate(`/w/${activeWorkspace}/${chatMod}`, { replace: true });
      return;
    }

    if (pathSegments[0] === 'w' && pathSegments[1]) {
      const candidateWs = pathSegments[1].toUpperCase() as WorkspaceId;
      if (VALID_WORKSPACES.includes(candidateWs)) {
        if (candidateWs !== activeWorkspace) {
          setActiveWorkspace(candidateWs);
        }
        const modId = pathSegments[2] || 'overview';
        const validMod = WORKSPACE_CONFIGS[candidateWs].modules.some((m) => m.id === modId)
          ? modId
          : 'overview';
        setActiveModuleByWorkspace((prev) =>
          prev[candidateWs] === validMod ? prev : { ...prev, [candidateWs]: validMod },
        );
      }
    }
  }, [isAuthenticated, location.pathname, location.search]);

  const handleSelectModule = useCallback(
    (ws: WorkspaceId, moduleId: string) => {
      setActiveModuleByWorkspace((prev) => ({ ...prev, [ws]: moduleId }));
      navigate(`/w/${ws}/${moduleId}`);
    },
    [navigate],
  );

  const handleSelectSection = useCallback(
    (section: GlobalSection) => {
      if (section === 'workspace') {
        const mod = activeModuleByWorkspace[activeWorkspace] || 'overview';
        navigate(`/w/${activeWorkspace}/${mod}`);
      } else {
        navigate(`/${section}`);
      }
    },
    [activeModuleByWorkspace, activeWorkspace, navigate],
  );

  const handleNavigatePath = useCallback(
    (path: string) => {
      if (path === '/overview') {
        handleSelectModule(activeWorkspace, 'overview');
        return;
      }
      if (path.startsWith('/chat')) {
        const qIndex = path.indexOf('?');
        const convId = qIndex >= 0 ? new URLSearchParams(path.slice(qIndex)).get('conv') : null;
        if (convId) setOpenConversationId(convId);
        const chatMod = WORKSPACE_CONFIGS[activeWorkspace].modules.find((m) => m.mode === 'chat')?.id || 'overview';
        handleSelectModule(activeWorkspace, chatMod);
        return;
      }
      navigate(path);
    },
    [activeWorkspace, handleSelectModule, navigate],
  );

  const handleNewChat = useCallback(() => {
    setOpenConversationId(null);
    const chatMod = WORKSPACE_CONFIGS[activeWorkspace].modules.find((m) => m.mode === 'chat')?.id || 'overview';
    handleSelectModule(activeWorkspace, chatMod);
  }, [activeWorkspace, handleSelectModule]);

  const handleContinueInChat = useCallback(
    (ws: WorkspaceId, seedText: string) => {
      const chatMod = WORKSPACE_CONFIGS[ws].modules.find((m) => m.mode === 'chat')?.id || 'overview';
      setActiveWorkspace(ws);
      setDraftByWorkspace((prev) => ({ ...prev, [ws]: seedText }));
      setOpenConversationId(null);
      handleSelectModule(ws, chatMod);
    },
    [handleSelectModule, setActiveWorkspace],
  );

  const handleSearchResultNavigate = useCallback(
    (item: SearchResultItem) => {
      if (item.workspace_id && item.workspace_id !== activeWorkspace) {
        setActiveWorkspace(item.workspace_id);
      }
      if (item.link_path.startsWith('/chat')) {
        const qIndex = item.link_path.indexOf('?');
        const convId = qIndex >= 0 ? new URLSearchParams(item.link_path.slice(qIndex)).get('conv') : null;
        if (convId) setOpenConversationId(convId);
        const chatMod = WORKSPACE_CONFIGS[item.workspace_id].modules.find((m) => m.mode === 'chat')?.id || 'overview';
        handleSelectModule(item.workspace_id, chatMod);
        return;
      }
      if (item.category === 'memories') {
        navigate('/memory');
        return;
      }
      navigate(item.link_path);
    },
    [activeWorkspace, handleSelectModule, navigate, setActiveWorkspace],
  );

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#070B14] text-sm text-slate-500">
        <KyvraLogo size={36} accentColor="#20E4C4" secondaryColor="#7138E8" />
        <span>Initializing KYVRA...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const wsConfig = WORKSPACE_CONFIGS[activeWorkspace];
  const currentModuleId = activeModuleByWorkspace[activeWorkspace] || 'overview';
  const currentModule = wsConfig.modules.find((m) => m.id === currentModuleId) || wsConfig.modules[0];

  const handleDraftChange = (ws: WorkspaceId, text: string) => {
    setDraftByWorkspace((prev) => ({ ...prev, [ws]: text }));
  };

  const renderWorkspaceContent = () => {
    switch (currentModule.mode) {
      case 'overview':
        return (
          <WorkspaceOverview
            workspaceId={activeWorkspace}
            onOpenModule={(modId) => handleSelectModule(activeWorkspace, modId)}
            onOpenConversation={(convId) => {
              setOpenConversationId(convId);
              const chatMod = wsConfig.modules.find((m) => m.mode === 'chat')?.id || 'overview';
              handleSelectModule(activeWorkspace, chatMod);
            }}
          />
        );
      case 'chat':
        return (
          <ChatWorkspace
            workspaceId={activeWorkspace}
            moduleId={currentModule.id}
            moduleTitle={currentModule.label}
            draftByWorkspace={draftByWorkspace}
            onDraftChange={handleDraftChange}
            initialConversationId={openConversationId}
          />
        );
      case 'tool':
        return (
          <ModuleToolView
            key={`${activeWorkspace}-${currentModule.id}`}
            workspaceId={activeWorkspace}
            module={currentModule}
            onContinueInChat={(text) => handleContinueInChat(activeWorkspace, text)}
          />
        );
      case 'projects':
        return <ProjectManager workspaceId={activeWorkspace} initialFocus="projects" />;
      case 'tasks':
        return <ProjectManager workspaceId={activeWorkspace} initialFocus="tasks" />;
      case 'files':
        return <FileIntelligence workspaceId={activeWorkspace} />;
      case 'analytics':
        return (
          <Suspense fallback={<PageSkeleton />}>
            <AnalyticsDashboard scopeWorkspace={activeWorkspace} />
          </Suspense>
        );
      case 'wordbook':
        return (
          <Suspense fallback={<PageSkeleton />}>
            <WorkspaceIntelligence
              workspaceId={activeWorkspace}
              onContinueInChat={handleContinueInChat}
            />
          </Suspense>
        );
      case 'saved':
        return (
          <SavedMaterialsView
            workspaceId={activeWorkspace}
            title={currentModule.label}
            onOpenConversation={(convId) => {
              setOpenConversationId(convId);
              const chatMod = wsConfig.modules.find((m) => m.mode === 'chat')?.id || 'overview';
              handleSelectModule(activeWorkspace, chatMod);
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <WorkspaceShell
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        activeModuleByWorkspace={activeModuleByWorkspace}
        onSelectModule={handleSelectModule}
        onOpenCommandCenter={() => setCommandOpen(true)}
        onOpenGlobalSearch={() => setSearchOpen(true)}
        onNewChat={handleNewChat}
        onNavigatePath={handleNavigatePath}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/w/:workspaceId/:moduleId" element={renderWorkspaceContent()} />
            <Route path="/w/:workspaceId" element={renderWorkspaceContent()} />
            <Route
              path="/toolbox"
              element={<AIToolbox activeWorkspace={activeWorkspace} onContinueInChat={handleContinueInChat} />}
            />
            <Route
              path="/prompts"
              element={<PromptLibrary activeWorkspace={activeWorkspace} onRunInChat={handleContinueInChat} />}
            />
            <Route
              path="/intelligence"
              element={
                <WorkspaceIntelligence workspaceId={activeWorkspace} onContinueInChat={handleContinueInChat} />
              }
            />
            <Route
              path="/notifications"
              element={<NotificationCenter onNavigate={handleNavigatePath} />}
            />
            <Route path="/gateway" element={<GatewayDashboard />} />
            <Route path="/analytics" element={<AnalyticsDashboard />} />
            <Route path="/agents" element={<AgentsCenter workspaceId={activeWorkspace} />} />
            <Route path="/files" element={<FileIntelligence workspaceId={activeWorkspace} />} />
            <Route path="/projects" element={<ProjectManager workspaceId={activeWorkspace} />} />
            <Route path="/memory" element={<MemoryManager workspaceId={activeWorkspace} />} />
            <Route
              path="/settings"
              element={<SettingsView onOpenGateway={() => handleSelectSection('gateway')} />}
            />
            <Route
              path="*"
              element={<Navigate to={`/w/${activeWorkspace}/${currentModuleId}`} replace />}
            />
          </Routes>
        </Suspense>
      </WorkspaceShell>

      <CommandCenter
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        activeWorkspace={activeWorkspace}
        theme={theme}
        onSwitchWorkspace={(ws) => {
          setActiveWorkspace(ws);
          handleSelectModule(ws, activeModuleByWorkspace[ws] || 'overview');
        }}
        onNavigate={handleNavigatePath}
        onNewChat={handleNewChat}
        onToggleTheme={() => toggleTheme()}
        onOpenSearch={() => setSearchOpen(true)}
        onChangeDefaultRouting={async (mode) => {
          try {
            await apiFetch(`/api/workspaces/${activeWorkspace}`, {
              method: 'PATCH',
              body: JSON.stringify({ default_routing_mode: mode }),
            });
            toast.success(`${activeWorkspace} default AI mode set to ${mode.toUpperCase()}.`);
          } catch {
            toast.error('Failed to switch AI mode.');
          }
        }}
      />

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        activeWorkspace={activeWorkspace}
        onNavigateResult={handleSearchResultNavigate}
      />

      <PWAUpdateBanner />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <KyvraAppShell />
              <OfflineIndicator />
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
