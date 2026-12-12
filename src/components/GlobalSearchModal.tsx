import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderKanban,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { SearchHistoryItem, SearchResultItem, WorkspaceId } from '../types/kyvra';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  activeWorkspace: WorkspaceId;
  onNavigateResult: (item: SearchResultItem) => void;
}

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'conversations', label: 'Chats' },
  { id: 'messages', label: 'Messages' },
  { id: 'projects', label: 'Projects' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'prompts', label: 'Prompts' },
  { id: 'memories', label: 'Memories' },
  { id: 'files', label: 'Files' },
  { id: 'notes', label: 'Notes' },
];

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={idx}
            className="rounded px-0.5 bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)] font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  activeWorkspace,
  onNavigateResult,
}) => {
  const [query, setQuery] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('ALL');
  const [category, setCategory] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const limit = 16;

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);
    apiFetch<{ history: SearchHistoryItem[] }>('/api/search/history')
      .then((d) => setHistory(d.history || []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  useEffect(() => {
    setPage(1);
  }, [query, workspaceFilter, category]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setTotal(0);
      setError('');
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          q: trimmed,
          category,
          page: String(page),
          limit: String(limit),
        });
        if (workspaceFilter !== 'ALL') {
          params.set('workspaceId', workspaceFilter);
        }
        const data = await apiFetch<{ results: SearchResultItem[]; total: number }>(
          `/api/search?${params.toString()}`,
        );
        setResults(data.results || []);
        setTotal(data.total || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search failed.');
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [open, query, workspaceFilter, category, page]);

  const recordHistory = async (q: string) => {
    if (!q.trim()) return;
    try {
      const res = await apiFetch<{ item: SearchHistoryItem }>('/api/search/history', {
        method: 'POST',
        body: JSON.stringify({
          query: q.trim(),
          workspaceId: workspaceFilter !== 'ALL' ? workspaceFilter : null,
        }),
      });
      setHistory((prev) => [res.item, ...prev.filter((h) => h.query !== res.item.query)].slice(0, 12));
    } catch {
      // non-blocking
    }
  };

  const clearHistory = async () => {
    await apiFetch('/api/search/history', { method: 'DELETE' }).catch(() => {});
    setHistory([]);
  };

  if (!open) return null;

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 backdrop-blur-[2px] sm:pt-[6vh] sm:px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="KYVRA Global Smart Search"
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[84vh] sm:max-w-3xl bg-[var(--ws-surface)] text-[var(--ws-text)] sm:rounded-2xl border-0 sm:border border-[var(--ws-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--ws-border)] pt-safe">
          <Search className="w-4 h-4 text-[var(--ws-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim()) {
                void recordHistory(query);
              }
            }}
            placeholder="Search conversations, messages, projects, tasks, prompts, files, notes..."
            className="flex-1 bg-transparent text-sm text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none min-h-[36px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="px-2 py-1 text-xs text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 min-w-[40px] min-h-[40px] rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] flex items-center justify-center cursor-pointer"
            aria-label="Close smart search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="px-4 py-2.5 border-b border-[var(--ws-border)] bg-[var(--ws-surface-muted)] flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  category === c.id
                    ? 'bg-[var(--ws-secondary)] text-white'
                    : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] hover:bg-[var(--ws-surface)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={workspaceFilter}
              onChange={(e) => setWorkspaceFilter(e.target.value)}
              aria-label="Filter by workspace"
              className="rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ws-text)] min-h-[34px]"
            >
              <option value="ALL">All Workspaces</option>
              <option value={activeWorkspace}>Current ({activeWorkspace})</option>
              <option value="ENG">ENG</option>
              <option value="CODE">CODE</option>
              <option value="BIZ">BIZ</option>
              <option value="RESEARCH">RESEARCH</option>
            </select>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {!query.trim() ? (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
                  Recent Searches
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="inline-flex items-center gap-1 text-xs text-[var(--ws-text-muted)] hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear history
                  </button>
                )}
              </div>
              {history.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--ws-text-muted)]">
                  Start typing to search your entire personal AI ecosystem.
                </div>
              ) : (
                <div className="space-y-1">
                  {history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setQuery(h.query)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[44px] rounded-xl hover:bg-[var(--ws-surface-muted)] text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 text-sm text-[var(--ws-text)] truncate">
                        <Clock className="w-3.5 h-3.5 text-[var(--ws-text-muted)] shrink-0" />
                        {h.query}
                      </span>
                      {h.workspace_id && (
                        <span className="text-[10px] font-mono text-[var(--ws-text-muted)]">
                          {h.workspace_id}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[var(--ws-text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--ws-secondary)]" />
              Searching KYVRA...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          ) : results.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[var(--ws-text)]">No results for "{query}"</p>
              <p className="mt-1 text-xs text-[var(--ws-text-muted)]">
                Try another keyword or clear the workspace/category filter.
              </p>
            </div>
          ) : (
            results.map((item) => {
              const IconComp =
                item.category === 'conversations' || item.category === 'messages'
                  ? MessageSquare
                  : item.category === 'projects' || item.category === 'tasks'
                  ? FolderKanban
                  : item.category === 'prompts' || item.category === 'memories'
                  ? Sparkles
                  : FileText;

              return (
                <button
                  key={`${item.category}-${item.id}`}
                  type="button"
                  onClick={() => {
                    void recordHistory(query);
                    onNavigateResult(item);
                    onClose();
                  }}
                  className="w-full flex items-start gap-3 p-3 min-h-[52px] rounded-xl border border-transparent hover:border-[var(--ws-border)] hover:bg-[var(--ws-surface-muted)] text-left transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)] flex items-center justify-center shrink-0 mt-0.5">
                    <IconComp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-[var(--ws-text)] truncate">
                        <HighlightedText text={item.title} query={query} />
                      </span>
                      <span className="text-[10px] font-mono text-[var(--ws-text-muted)]">
                        {item.workspace_id} · {item.category}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ws-text-muted)] line-clamp-2">
                      <HighlightedText text={item.snippet} query={query} />
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Pagination Footer */}
        {total > 0 && (
          <div className="px-4 py-2.5 border-t border-[var(--ws-border)] bg-[var(--ws-surface-muted)] flex items-center justify-between text-xs text-[var(--ws-text-muted)]">
            <span className="tabular-nums">
              Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total} results
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[var(--ws-border)] disabled:opacity-40 cursor-pointer"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-[var(--ws-border)] disabled:opacity-40 cursor-pointer"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
