import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CheckCheck,
  CheckCircle2,
  FileText,
  Gauge,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { NotificationItem, NotificationType } from '../types/kyvra';
import { useToast } from './ui/Toast';

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'provider_down':
      return AlertTriangle;
    case 'provider_reconnected':
      return Wifi;
    case 'pwa_update':
      return RefreshCw;
    case 'task_completed':
      return CheckCircle2;
    case 'file_processed':
      return FileText;
    case 'agent_completed':
      return Bot;
    case 'usage_threshold':
      return Gauge;
    default:
      return Bell;
  }
}

export const NotificationBell: React.FC<{
  onNavigate: (path: string) => void;
}> = ({ onNavigate }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
    refetchInterval: 20_000,
  });

  const notifications = data?.notifications || [];
  const unreadCount = data?.unreadCount || 0;

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_read: true }),
    }).catch(() => {});
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative p-2 min-w-[36px] min-h-[36px] rounded-lg border border-[var(--ws-border)] text-[var(--ws-text)] hover:bg-[var(--ws-secondary-soft)] transition-colors cursor-pointer flex items-center justify-center"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-14 sm:top-full sm:mt-2 sm:w-88 z-[65] rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] text-[var(--ws-text)] shadow-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--ws-border)] flex items-center justify-between">
            <span className="text-xs font-bold font-display">
              Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
            </span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] font-semibold text-[var(--ws-secondary)] hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate('/notifications');
                }}
                className="text-[11px] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] cursor-pointer"
              >
                View all
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[var(--ws-border)]">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[var(--ws-text-muted)]">
                No notifications yet. System events (provider status, file analysis, agent runs, thresholds) appear here.
              </div>
            ) : (
              notifications.slice(0, 8).map((n) => {
                const Icon = getNotificationIcon(n.type);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.is_read) void markRead(n.id);
                      setOpen(false);
                      if (n.link_path) onNavigate(n.link_path);
                    }}
                    className={`w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-[var(--ws-surface-muted)] transition-colors cursor-pointer ${
                      n.is_read ? 'opacity-75' : 'bg-[var(--ws-secondary-soft)]/50'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[var(--ws-secondary)] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--ws-text)] truncate">{n.title}</div>
                      <p className="text-[11px] text-[var(--ws-text-muted)] line-clamp-2 mt-0.5">{n.message}</p>
                      <div className="text-[10px] font-mono text-[var(--ws-text-muted)] mt-1">
                        {n.workspace_id ? `${n.workspace_id} · ` : ''}
                        {n.created_at.slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const NotificationCenter: React.FC<{
  onNavigate: (path: string) => void;
}> = ({ onNavigate }) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
  });

  const notifications = data?.notifications || [];
  const unreadCount = data?.unreadCount || 0;

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    toast.success('All notifications marked as read.');
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleClearAll = async () => {
    await apiFetch('/api/notifications', { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    toast.success('Notification feed cleared.');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
            Event-Driven System Alerts
          </div>
          <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
            Notification Center
          </h1>
          <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
            Real alerts from AI Gateway health, agent runs, file intelligence, task completions, and usage thresholds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-3.5 py-2 min-h-[40px] text-xs font-semibold hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read ({unreadCount})
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-3.5 py-2 min-h-[40px] text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear all
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-sm text-[var(--ws-text-muted)]">Loading notifications...</div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-surface)] p-10 text-center">
          <Bell className="w-7 h-7 mx-auto text-[var(--ws-secondary)] opacity-75" />
          <p className="mt-2 text-sm font-semibold text-[var(--ws-text)]">All caught up</p>
          <p className="mt-1 text-xs text-[var(--ws-text-muted)]">
            KYVRA only logs real events when providers change state, tasks/agents complete, files are analyzed, or usage crosses thresholds.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] divide-y divide-[var(--ws-border)] overflow-hidden shadow-[var(--ws-shadow-sm)]">
          {notifications.map((n) => {
            const Icon = getNotificationIcon(n.type);
            return (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-3 ${
                  n.is_read ? '' : 'bg-[var(--ws-secondary-soft)]/45'
                }`}
              >
                <button
                  type="button"
                  onClick={async () => {
                    if (!n.is_read) {
                      await apiFetch(`/api/notifications/${n.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ is_read: true }),
                      }).catch(() => {});
                      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
                    }
                    if (n.link_path) onNavigate(n.link_path);
                  }}
                  className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-[var(--ws-surface-muted)] text-[var(--ws-secondary)] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--ws-text)]">{n.title}</span>
                      {!n.is_read && (
                        <span className="text-[10px] font-mono uppercase text-[var(--ws-secondary)] font-bold">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">{n.message}</p>
                    <div className="text-[11px] font-mono text-[var(--ws-text-muted)] mt-1">
                      {n.workspace_id ? `${n.workspace_id} · ` : ''}
                      {n.type} · {n.created_at}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  className="p-2 rounded-lg text-[var(--ws-text-muted)] hover:text-rose-500 hover:bg-[var(--ws-surface-muted)] cursor-pointer shrink-0"
                  aria-label="Delete notification"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
