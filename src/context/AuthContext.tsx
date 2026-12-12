import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { UserProfile, UserSettings, WorkspaceId } from '../types/kyvra';

interface AuthContextValue {
  isAuthenticated: boolean;
  isLoading: boolean;
  requiresSetup: boolean;
  envKeyConfigured: boolean;
  user: UserProfile | null;
  settings: UserSettings | null;
  activeWorkspace: WorkspaceId;
  theme: 'light' | 'dark';
  setActiveWorkspace: (ws: WorkspaceId) => void;
  toggleTheme: () => Promise<void>;
  setTheme: (next: 'light' | 'dark') => Promise<void>;
  setupMasterKey: (accessKey: string, defaultWorkspace: WorkspaceId) => Promise<void>;
  login: (accessKey: string) => Promise<WorkspaceId>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [envKeyConfigured, setEnvKeyConfigured] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>('ENG');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');

  const applyThemeClass = useCallback((mode: 'light' | 'dark') => {
    setThemeState(mode);
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await apiFetch<{ requiresSetup: boolean; envKeyConfigured: boolean }>('/api/auth/status');
        if (!active) return;
        setRequiresSetup(status.requiresSetup);
        setEnvKeyConfigured(status.envKeyConfigured);
      } catch {
        // ignore network hiccup on initial check
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const me = await apiFetch<{
      user: UserProfile;
      settings: UserSettings;
      targetWorkspace: WorkspaceId | null;
    }>('/api/auth/me');
    setUser(me.user);
    setSettings(me.settings);
    if (me.settings?.theme) {
      applyThemeClass(me.settings.theme);
    }
  }, [applyThemeClass]);

  const setupMasterKey = useCallback(
    async (accessKey: string, defaultWorkspace: WorkspaceId) => {
      const res = await apiFetch<{
        token: string;
        targetWorkspace: WorkspaceId;
        user: UserProfile;
      }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ accessKey, defaultWorkspace }),
      });
      setAuthToken(res.token);
      setRequiresSetup(false);
      setIsAuthenticated(true);
      setUser(res.user);
      setActiveWorkspace(res.targetWorkspace || defaultWorkspace);
      await refreshSession();
    },
    [refreshSession],
  );

  const login = useCallback(
    async (accessKey: string) => {
      const res = await apiFetch<{
        token: string;
        targetWorkspace: WorkspaceId;
        user: UserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ accessKey }),
      });
      setAuthToken(res.token);
      setIsAuthenticated(true);
      setUser(res.user);
      const target = res.targetWorkspace || res.user?.default_workspace || 'ENG';
      setActiveWorkspace(target);
      await refreshSession();
      return target;
    },
    [refreshSession],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already expired
    }
    setAuthToken(null);
    setIsAuthenticated(false);
    setUser(null);
    setSettings(null);
  }, []);

  const setTheme = useCallback(
    async (next: 'light' | 'dark') => {
      applyThemeClass(next);
      if (isAuthenticated) {
        try {
          const updated = await apiFetch<{ settings: UserSettings }>('/api/settings', {
            method: 'PATCH',
            body: JSON.stringify({ theme: next }),
          });
          setSettings(updated.settings);
        } catch {
          // keep local visual switch responsive
        }
      }
    },
    [applyThemeClass, isAuthenticated],
  );

  const toggleTheme = useCallback(async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    await setTheme(next);
  }, [theme, setTheme]);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        requiresSetup,
        envKeyConfigured,
        user,
        settings,
        activeWorkspace,
        theme,
        setActiveWorkspace,
        toggleTheme,
        setTheme,
        setupMasterKey,
        login,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
