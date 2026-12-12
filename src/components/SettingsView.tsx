import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  KeyRound,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus, usePWAInstall, usePWAUpdate } from '../hooks/usePWAInstall';
import { apiFetch, getAuthToken } from '../lib/api';
import type { ModelSlot, SupabaseStatus, WorkspaceId, WorkspacePreference } from '../types/kyvra';
import { useToast } from './ui/Toast';

type SettingsSection =
  | 'account'
  | 'appearance'
  | 'workspaces'
  | 'providers'
  | 'notifications'
  | 'privacy'
  | 'data'
  | 'pwa'
  | 'security';

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'workspaces', label: 'Workspaces', icon: Sliders },
  { id: 'providers', label: 'AI & Limits', icon: Cpu },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'privacy', label: 'Privacy & Memory', icon: Shield },
  { id: 'data', label: 'Data & Backup', icon: Database },
  { id: 'pwa', label: 'PWA & Updates', icon: Smartphone },
  { id: 'security', label: 'Access Keys', icon: KeyRound },
];

export const SettingsView: React.FC<{ onOpenGateway: () => void }> = ({ onOpenGateway }) => {
  const { user, settings, activeWorkspace, refreshSession, setTheme } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const { needRefresh, offlineReady, checking, applyUpdate, checkForUpdates } = usePWAUpdate();

  const [section, setSection] = useState<SettingsSection>('account');

  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [defaultWs, setDefaultWs] = useState<WorkspaceId>(user?.default_workspace || 'ENG');
  const [language, setLanguage] = useState(settings?.language || 'en');
  const [memoryEnabled, setMemoryEnabled] = useState(settings?.memory_enabled === 1);
  const [notificationsEnabled, setNotificationsEnabled] = useState(settings?.notifications_enabled === 1);
  const [autoFallback, setAutoFallback] = useState(settings?.auto_fallback === 1);
  const [dailyReqLimit, setDailyReqLimit] = useState(settings?.daily_request_limit || 500);
  const [dailyTokLimit, setDailyTokLimit] = useState(settings?.daily_token_limit || 1000000);
  const [monthlyBudget, setMonthlyBudget] = useState(settings?.monthly_budget_usd || 25);
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [savingGlobal, setSavingGlobal] = useState(false);

  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeySecret, setNewKeySecret] = useState('');
  const [newKeyWs, setNewKeyWs] = useState<string>('');

  const [wsPromptOverride, setWsPromptOverride] = useState('');
  const [wsContextWindow, setWsContextWindow] = useState(16);
  const [wsPowerModel, setWsPowerModel] = useState('');
  const [wsFastModel, setWsFastModel] = useState('');
  const [wsDefaultRouting, setWsDefaultRouting] = useState<'auto' | 'fast' | 'power'>('auto');

  const [browserNotifPermission, setBrowserNotifPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name);
      setDefaultWs(user.default_workspace);
    }
    if (settings) {
      setLanguage(settings.language);
      setMemoryEnabled(settings.memory_enabled === 1);
      setNotificationsEnabled(settings.notifications_enabled === 1);
      setAutoFallback(settings.auto_fallback === 1);
      setDailyReqLimit(settings.daily_request_limit);
      setDailyTokLimit(settings.daily_token_limit);
      setMonthlyBudget(settings.monthly_budget_usd);
    }
  }, [user, settings]);

  const { data: supabaseStatus } = useQuery({
    queryKey: ['supabase-status'],
    queryFn: () => apiFetch<SupabaseStatus>('/api/system/supabase'),
  });

  const { data: credsData } = useQuery({
    queryKey: ['access-credentials'],
    queryFn: () =>
      apiFetch<{
        credentials: Array<{
          id: string;
          label: string;
          target_workspace: WorkspaceId | null;
          last_used_at: string | null;
        }>;
      }>('/api/auth/credentials'),
  });

  const { data: wsData } = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => apiFetch<{ preferences: WorkspacePreference[] }>('/api/workspaces'),
  });

  const { data: modelsData } = useQuery({
    queryKey: ['models'],
    queryFn: () => apiFetch<{ models: ModelSlot[] }>('/api/models'),
  });

  useEffect(() => {
    const pref = wsData?.preferences?.find((p) => p.workspace_id === activeWorkspace);
    if (pref) {
      setWsPromptOverride(pref.system_prompt_override || '');
      setWsContextWindow(pref.context_window || 16);
      setWsPowerModel(pref.preferred_power_model_id || '');
      setWsFastModel(pref.preferred_fast_model_id || '');
      setWsDefaultRouting(pref.default_routing_mode || 'auto');
    }
  }, [wsData, activeWorkspace]);

  const saveGlobalSettings = async () => {
    setSavingGlobal(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: displayName,
          default_workspace: defaultWs,
          language,
          memory_enabled: memoryEnabled,
          notifications_enabled: notificationsEnabled,
          auto_fallback: autoFallback,
          daily_request_limit: Number(dailyReqLimit),
          daily_token_limit: Number(dailyTokLimit),
          monthly_budget_usd: Number(monthlyBudget),
        }),
      });
      await refreshSession();
      toast.success('Settings saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleSaveGlobalForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveGlobalSettings();
  };

  const handleSaveWorkspaceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/workspaces/${activeWorkspace}`, {
        method: 'PATCH',
        body: JSON.stringify({
          system_prompt_override: wsPromptOverride.trim() || null,
          context_window: Number(wsContextWindow),
          preferred_power_model_id: wsPowerModel || null,
          preferred_fast_model_id: wsFastModel || null,
          default_routing_mode: wsDefaultRouting,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success(`${activeWorkspace} workspace settings saved.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save workspace settings.');
    }
  };

  const handleCreateCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyLabel.trim() || newKeySecret.trim().length < 6) {
      toast.error('Provide a label and a key with at least 6 characters.');
      return;
    }
    try {
      await apiFetch('/api/auth/credentials', {
        method: 'POST',
        body: JSON.stringify({
          label: newKeyLabel.trim(),
          accessKey: newKeySecret.trim(),
          targetWorkspace: newKeyWs ? (newKeyWs as WorkspaceId) : null,
        }),
      });
      setNewKeyLabel('');
      setNewKeySecret('');
      setNewKeyWs('');
      await queryClient.invalidateQueries({ queryKey: ['access-credentials'] });
      toast.success('Access credential created.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create credential.');
    }
  };

  const handleDeleteCredential = async (id: string) => {
    try {
      await apiFetch(`/api/auth/credentials/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['access-credentials'] });
      toast.success('Access credential revoked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to revoke credential.');
    }
  };

  const handleTestSupabase = async () => {
    setTestingSupabase(true);
    try {
      const res = await apiFetch<SupabaseStatus>('/api/system/supabase/test', { method: 'POST' });
      queryClient.setQueryData(['supabase-status'], res);
      if (res.status === 'connected') toast.success(res.message);
      else toast.info(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Supabase test failed.');
    } finally {
      setTestingSupabase(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/system/export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        toast.error('Unable to export backup.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kyvra-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Backup JSON exported.');
    } catch {
      toast.error('Backup export failed.');
    }
  };

  const handleClearSearchHistory = async () => {
    try {
      await apiFetch('/api/search/history', { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['search-history'] });
      toast.success('Search history cleared.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to clear search history.');
    }
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifPermission('unsupported');
      toast.info('Browser notifications are not supported on this device.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
      if (perm === 'granted') {
        toast.success('Browser alerts enabled.');
      } else if (perm === 'denied') {
        toast.info('Permission blocked in browser settings.');
      }
    } catch {
      toast.error('Unable to request notification permission.');
    }
  };

  const handleTestBrowserNotification = () => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      toast.info('Enable browser notification permission first.');
      return;
    }
    try {
      new Notification('KYVRA Notification Check', {
        body: 'Browser push alerts are active for your workspace session.',
      });
    } catch {
      toast.info('Notification preview unavailable in this embedded view.');
    }
  };

  const handleCheckPwaUpdates = async () => {
    await checkForUpdates();
    toast.info('Checked for service worker updates.');
  };

  const powerModels = (modelsData?.models || []).filter((m) => m.group_id === 'POWER');
  const fastModels = (modelsData?.models || []).filter((m) => m.group_id === 'FAST');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--ws-text)]">
              Settings & Administration
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[var(--ws-text-muted)]">
              Account profile, workspace routing, usage limits, notifications, privacy, backups, and PWA lifecycle.
            </p>
          </div>
          <button
            type="button"
            onClick={saveGlobalSettings}
            disabled={savingGlobal}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            <Save className="w-4 h-4" />
            {savingGlobal ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>

        {/* Section Tabs */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 border-t border-[var(--ws-border)] pt-3">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[38px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--ws-secondary)] text-white'
                    : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 1: Account */}
      {section === 'account' && (
        <form
          onSubmit={handleSaveGlobalForm}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Account & Profile</h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Personal display identity and default workspace launched upon sign-in.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Display Name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Default Workspace</label>
              <select
                value={defaultWs}
                onChange={(e) => setDefaultWs(e.target.value as WorkspaceId)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              >
                <option value="ENG">ENG — English & Learning</option>
                <option value="CODE">CODE — Software Engineering</option>
                <option value="BIZ">BIZ — Business & Strategy</option>
                <option value="RESEARCH">RESEARCH — Knowledge & Sources</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingGlobal}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Save className="w-4 h-4" /> Save Account Profile
            </button>
          </div>
        </form>
      )}

      {/* Section 2: Appearance & Language */}
      {section === 'appearance' && (
        <form
          onSubmit={handleSaveGlobalForm}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Appearance & Language</h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Color mode and interface localization across all workspaces.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Theme Mode</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`flex-1 rounded-xl border py-2.5 min-h-[42px] text-xs font-semibold cursor-pointer ${
                    settings?.theme === 'light'
                      ? 'bg-[var(--ws-secondary)] text-white border-transparent'
                      : 'border-[var(--ws-border)] text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)]'
                  }`}
                >
                  Light Mode
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`flex-1 rounded-xl border py-2.5 min-h-[42px] text-xs font-semibold cursor-pointer ${
                    settings?.theme === 'dark'
                      ? 'bg-[var(--ws-secondary)] text-white border-transparent'
                      : 'border-[var(--ws-border)] text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)]'
                  }`}
                >
                  Dark Mode
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Interface Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              >
                <option value="en">English</option>
                <option value="uz">O‘zbekcha</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingGlobal}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Save className="w-4 h-4" /> Save Language & Appearance
            </button>
          </div>
        </form>
      )}

      {/* Section 3: Workspaces & Routing */}
      {section === 'workspaces' && (
        <form
          onSubmit={handleSaveWorkspaceSettings}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-4 shadow-[var(--ws-shadow-sm)]"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">
              {activeWorkspace} Workspace Routing & Instructions
            </h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Per-workspace model slot priorities, routing preset, message context window, and system instructions.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Preferred POWER Slot</label>
              <select
                value={wsPowerModel}
                onChange={(e) => setWsPowerModel(e.target.value)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              >
                {powerModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.slot_number} {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Preferred FAST Slot</label>
              <select
                value={wsFastModel}
                onChange={(e) => setWsFastModel(e.target.value)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              >
                {fastModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.slot_number} {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Default Routing Mode</label>
              <select
                value={wsDefaultRouting}
                onChange={(e) => setWsDefaultRouting(e.target.value as 'auto' | 'fast' | 'power')}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
              >
                <option value="auto">Smart Auto</option>
                <option value="fast">Fast AI</option>
                <option value="power">Power AI</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">
                Context Window (Messages)
              </label>
              <input
                type="number"
                min={2}
                max={50}
                value={wsContextWindow}
                onChange={(e) => setWsContextWindow(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 font-mono text-[var(--ws-text)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">
              {activeWorkspace} System Prompt Override (Optional)
            </label>
            <textarea
              rows={4}
              value={wsPromptOverride}
              onChange={(e) => setWsPromptOverride(e.target.value)}
              placeholder="Leave empty to use default KYVRA workspace instructions..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-sm text-[var(--ws-text)]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ws-secondary)] text-white px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" /> Save {activeWorkspace} Settings
            </button>
          </div>
        </form>
      )}

      {/* Section 4: AI Providers & Usage Limits */}
      {section === 'providers' && (
        <form
          onSubmit={handleSaveGlobalForm}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--ws-text)]">AI Providers, Fallback & Limits</h2>
              <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
                Configure daily request/token guardrails, budget thresholds, and fallback behavior.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenGateway}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--ws-secondary)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5" /> Manage 20 Model Slots & Providers
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Daily Request Limit</label>
              <input
                type="number"
                value={dailyReqLimit}
                onChange={(e) => setDailyReqLimit(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 font-mono text-[var(--ws-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Daily Token Limit</label>
              <input
                type="number"
                value={dailyTokLimit}
                onChange={(e) => setDailyTokLimit(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 font-mono text-[var(--ws-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Monthly Budget (USD)</label>
              <input
                type="number"
                step="0.5"
                value={monthlyBudget}
                onChange={(e) => setMonthlyBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 font-mono text-[var(--ws-text)]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs cursor-pointer">
            <input type="checkbox" checked={autoFallback} onChange={(e) => setAutoFallback(e.target.checked)} />
            <span className="text-[var(--ws-text)] font-medium">
              Automatic Same-Group Fallback (fail over across slots #1–#10 when a provider fails)
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingGlobal}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Save className="w-4 h-4" /> Save Provider Limits
            </button>
          </div>
        </form>
      )}

      {/* Section 5: Notifications */}
      {section === 'notifications' && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Notification Center & Alerts</h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Real-event alerts for provider status transitions, agent completions, file analysis, task completions, and usage thresholds.
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[var(--ws-text)]">In-App Event Notifications</div>
              <div className="text-xs text-[var(--ws-text-muted)] mt-0.5">
                Persist real operational notifications into the Notification Center feed.
              </div>
            </div>
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="w-4 h-4"
            />
          </label>

          <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[var(--ws-text)]">
                  Browser Push Alerts (Optional)
                </div>
                <div className="text-xs text-[var(--ws-text-muted)] mt-0.5">
                  Current permission:{' '}
                  <span className="font-mono font-semibold text-[var(--ws-text)]">{browserNotifPermission}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {browserNotifPermission !== 'granted' && browserNotifPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleRequestBrowserNotifications}
                    className="rounded-xl bg-[var(--ws-secondary)] text-white px-3 py-2 min-h-[38px] text-xs font-semibold cursor-pointer"
                  >
                    Enable Browser Alerts
                  </button>
                )}
                {browserNotifPermission === 'granted' && (
                  <button
                    type="button"
                    onClick={handleTestBrowserNotification}
                    className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--ws-text)] cursor-pointer"
                  >
                    Test Browser Alert
                  </button>
                )}
              </div>
            </div>
            {browserNotifPermission === 'denied' && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Browser notification permission is currently blocked. Allow notifications in site settings to enable desktop/mobile alerts.
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={saveGlobalSettings}
              disabled={savingGlobal}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Save className="w-4 h-4" /> Save Notification Preferences
            </button>
          </div>
        </div>
      )}

      {/* Section 6: Privacy & Memory */}
      {section === 'privacy' && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Privacy & Workspace Memory</h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Each workspace isolates its own memories, conversations, files, and intelligence records.
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[var(--ws-text)]">Inject Workspace Memory into AI Context</div>
              <div className="text-xs text-[var(--ws-text-muted)] mt-0.5">
                Automatically supply saved memories for the active workspace only (never cross-contaminating workspaces).
              </div>
            </div>
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => setMemoryEnabled(e.target.checked)}
              className="w-4 h-4"
            />
          </label>

          <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--ws-text)]">Smart Search History</div>
              <div className="text-xs text-[var(--ws-text-muted)] mt-0.5">
                Clear recent search queries stored for quick recall in Smart Search.
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearSearchHistory}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              Clear Search History
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={saveGlobalSettings}
              disabled={savingGlobal}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Save className="w-4 h-4" /> Save Privacy Settings
            </button>
          </div>
        </div>
      )}

      {/* Section 7: Data & Backup */}
      {section === 'data' && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center gap-2 font-display text-base font-bold text-[var(--ws-text)]">
            <Database className="w-4 h-4 text-[var(--ws-secondary)]" />
            <span>Supabase Infrastructure & Data Backup</span>
          </div>

          <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--ws-text)]">Supabase PostgreSQL Status</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  supabaseStatus?.status === 'connected'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {supabaseStatus?.status === 'connected'
                  ? 'Connected'
                  : supabaseStatus?.status === 'error'
                    ? 'Schema Needed'
                    : 'Awaiting Credentials'}
              </span>
            </div>
            <p className="text-[var(--ws-text-muted)] leading-relaxed">
              {supabaseStatus?.message || 'Checking server Supabase configuration...'}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] font-mono text-[var(--ws-text-muted)]">
                Migrations: 001_kyvra_schema.sql, 002_kyvra_realtime_and_indexes.sql, 003_kyvra_2_features.sql, 004_kyvra_primary_postgres.sql
              </div>
              <button
                type="button"
                onClick={handleTestSupabase}
                disabled={testingSupabase}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-3 py-1.5 min-h-[36px] text-xs font-medium text-[var(--ws-text)] cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${testingSupabase ? 'animate-spin' : ''}`} />
                Test Connection
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--ws-text-muted)]">
              Export all workspaces, chats, tasks, projects, prompts, vocabulary, snippets, notes, research collections, and memories as JSON.
            </div>
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Complete JSON Backup
            </button>
          </div>
        </div>
      )}

      {/* Section 8: PWA & Updates */}
      {section === 'pwa' && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-5 shadow-[var(--ws-shadow-sm)]">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">Progressive Web App & Offline Shell</h2>
            <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">
              Install KYVRA on desktop or mobile for standalone launch, offline shell caching, and home-screen shortcuts.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4">
              <div className="text-[var(--ws-text-muted)]">Install Mode</div>
              <div className="mt-1 font-display text-sm font-bold text-[var(--ws-text)]">
                {isInstalled ? 'Installed (Standalone)' : 'Browser Session'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4">
              <div className="text-[var(--ws-text-muted)]">Network Status</div>
              <div className="mt-1 font-display text-sm font-bold text-[var(--ws-text)]">
                {isOnline ? 'Online' : 'Offline Mode'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4">
              <div className="text-[var(--ws-text-muted)]">Offline App Cache</div>
              <div className="mt-1 font-display text-sm font-bold text-[var(--ws-text)] flex items-center gap-1.5">
                {offlineReady && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                {needRefresh ? 'Update Available' : offlineReady ? 'Cached & Ready' : 'Managed by SW'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Download className="w-4 h-4" /> Install KYVRA App
              </button>
            )}
            <button
              type="button"
              onClick={handleCheckPwaUpdates}
              disabled={checking}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking...' : 'Check for Updates'}
            </button>
            {needRefresh && (
              <button
                type="button"
                onClick={applyUpdate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ws-secondary)] text-white px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              >
                Apply Update & Reload
              </button>
            )}
          </div>

          {!isInstalled && !isInstallable && (
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 text-xs text-[var(--ws-text-muted)] leading-relaxed">
              {isIOS
                ? 'On iPhone / iPad Safari: tap Share → Add to Home Screen to install KYVRA.'
                : isAndroid
                  ? 'On Android Chrome: open browser menu (⋮) → Install app or Add to Home screen.'
                  : 'Use your browser address bar install icon or menu (Install KYVRA) when supported by your browser.'}
            </div>
          )}
        </div>
      )}

      {/* Section 9: Security & Access Keys */}
      {section === 'security' && (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center gap-2 font-display text-base font-bold text-[var(--ws-text)]">
            <KeyRound className="w-4 h-4 text-[var(--ws-secondary)]" />
            <span>Access Credentials & Security</span>
          </div>
          <p className="text-xs text-[var(--ws-text-muted)]">
            Manage personal access keys. Every key is hashed with scrypt and can optionally target a specific workspace on unlock.
          </p>

          <form onSubmit={handleCreateCredential} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <input
              required
              placeholder="Key Label"
              value={newKeyLabel}
              onChange={(e) => setNewKeyLabel(e.target.value)}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
            />
            <input
              required
              type="password"
              placeholder="Secret (min 6 chars)"
              value={newKeySecret}
              onChange={(e) => setNewKeySecret(e.target.value)}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2.5 text-[var(--ws-text)]"
            />
            <div className="flex gap-2">
              <select
                value={newKeyWs}
                onChange={(e) => setNewKeyWs(e.target.value)}
                className="flex-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-2.5 text-[var(--ws-text)]"
              >
                <option value="">All Workspaces</option>
                <option value="ENG">ENG</option>
                <option value="CODE">CODE</option>
                <option value="BIZ">BIZ</option>
                <option value="RESEARCH">RESEARCH</option>
              </select>
              <button
                type="submit"
                aria-label="Add credential"
                className="rounded-xl bg-[var(--ws-secondary)] text-white px-3.5 py-2.5 min-h-[40px] font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="divide-y divide-[var(--ws-border)] text-xs">
            {(credsData?.credentials || []).map((c) => (
              <div key={c.id} className="py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[var(--ws-text)]">{c.label}</div>
                  <div className="text-[var(--ws-text-muted)]">
                    Target: {c.target_workspace || 'Default'} · Hashed via scrypt
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCredential(c.id)}
                  className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  aria-label="Revoke key"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
