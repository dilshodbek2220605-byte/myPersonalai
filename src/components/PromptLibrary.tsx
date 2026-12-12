import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { PromptCategory, SavedPrompt, WorkspaceId } from '../types/kyvra';
import { useToast } from './ui/Toast';

const CATEGORIES: PromptCategory[] = [
  'Coding',
  'English',
  'Business',
  'Research',
  'Writing',
  'Productivity',
];

function extractVariables(text: string): string[] {
  const matches = new Set<string>();
  const re = /\{\{([a-zA-Z0-9_ -]+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    matches.add(m[1].trim());
  }
  return Array.from(matches);
}

function interpolateVariables(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{([a-zA-Z0-9_ -]+)\}\}/g, (_, key: string) => {
    const val = values[key.trim()];
    return val ? val : `{{${key.trim()}}}`;
  });
}

interface PromptLibraryProps {
  activeWorkspace: WorkspaceId;
  onRunInChat: (ws: WorkspaceId, promptText: string) => void;
}

export const PromptLibrary: React.FC<PromptLibraryProps> = ({
  activeWorkspace,
  onRunInChat,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [search, setSearch] = useState('');

  // Create / Edit form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [promptText, setPromptText] = useState('');
  const [category, setCategory] = useState<PromptCategory>('Productivity');
  const [workspaceId, setWorkspaceId] = useState<WorkspaceId>(activeWorkspace);
  const [saving, setSaving] = useState(false);

  // Variable runner modal
  const [runnerPrompt, setRunnerPrompt] = useState<SavedPrompt | null>(null);
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['prompts-library'],
    queryFn: () => apiFetch<{ prompts: SavedPrompt[] }>('/api/prompts'),
  });

  const prompts = data?.prompts || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prompts.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (workspaceFilter !== 'ALL' && p.workspace_id !== workspaceFilter) return false;
      if (favoritesOnly && !p.is_favorite) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.prompt_text.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [categoryFilter, favoritesOnly, prompts, search, workspaceFilter]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setPromptText('');
    setCategory('Productivity');
    setWorkspaceId(activeWorkspace);
    setShowForm(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !promptText.trim() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/api/prompts/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: title.trim(),
            promptText: promptText.trim(),
            category,
            workspaceId,
          }),
        });
        toast.success('Prompt template updated.');
      } else {
        await apiFetch('/api/prompts', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId,
            moduleId: 'library',
            title: title.trim(),
            promptText: promptText.trim(),
            category,
          }),
        });
        toast.success('Prompt added to library.');
      }
      await queryClient.invalidateQueries({ queryKey: ['prompts-library'] });
      resetForm();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save prompt.');
    } finally {
      setSaving(false);
    }
  };

  const toggleFavorite = async (p: SavedPrompt) => {
    try {
      await apiFetch(`/api/prompts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !p.is_favorite }),
      });
      await queryClient.invalidateQueries({ queryKey: ['prompts-library'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update favorite.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/prompts/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['prompts-library'] });
      toast.success('Prompt removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete prompt.');
    }
  };

  const handleExecutePrompt = (p: SavedPrompt) => {
    const vars = extractVariables(p.prompt_text);
    if (vars.length > 0) {
      const initial: Record<string, string> = {};
      vars.forEach((v) => {
        initial[v] = '';
      });
      setVarValues(initial);
      setRunnerPrompt(p);
    } else {
      onRunInChat(p.workspace_id, p.prompt_text);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
              Reusable Intelligence
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
              Saved Prompt Library
            </h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
              Store templates with <code className="font-mono text-xs">{'{{variable}}'}</code> placeholders, filter by category, and launch directly in chat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-sm font-semibold shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            <Plus className="w-4 h-4" />
            New Prompt
          </button>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {['All', ...CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer min-h-[36px] ${
                  categoryFilter === cat
                    ? 'bg-[var(--ws-secondary)] text-white'
                    : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-[var(--ws-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search prompts..."
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] pl-8 pr-3 py-1.5 text-xs text-[var(--ws-text)] min-h-[38px]"
              />
            </div>

            <select
              value={workspaceFilter}
              onChange={(e) => setWorkspaceFilter(e.target.value)}
              aria-label="Filter prompts by workspace"
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--ws-text)] min-h-[38px]"
            >
              <option value="ALL">All Workspaces</option>
              <option value="ENG">ENG</option>
              <option value="CODE">CODE</option>
              <option value="BIZ">BIZ</option>
              <option value="RESEARCH">RESEARCH</option>
            </select>

            <button
              type="button"
              onClick={() => setFavoritesOnly((f) => !f)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold min-h-[38px] cursor-pointer ${
                favoritesOnly
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-[var(--ws-border)] bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
              Favorites
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Drawer */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[var(--ws-secondary)] bg-[var(--ws-surface)] p-5 space-y-4 shadow-[var(--ws-shadow-md)]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--ws-text)]">
              {editingId ? 'Edit Prompt Template' : 'Create Prompt Template'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. PR Security Audit"
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PromptCategory)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">Workspace</label>
              <select
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value as WorkspaceId)}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
              >
                <option value="ENG">ENG</option>
                <option value="CODE">CODE</option>
                <option value="BIZ">BIZ</option>
                <option value="RESEARCH">RESEARCH</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">
              Prompt Template (use {'{{variable}}'} for fill-in fields)
            </label>
            <textarea
              required
              rows={5}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder="Review the following {{language}} module for {{focus_area}}..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-sm text-[var(--ws-text)]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-xl border border-[var(--ws-border)] text-xs font-semibold text-[var(--ws-text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Template'}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {isLoading ? (
        <div className="py-12 text-center text-sm text-[var(--ws-text-muted)]">Loading prompt library...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-surface)] p-10 text-center">
          <Sparkles className="w-7 h-7 mx-auto text-[var(--ws-secondary)] opacity-80" />
          <p className="mt-2 text-sm font-semibold text-[var(--ws-text)]">No matching prompt templates</p>
          <p className="mt-1 text-xs text-[var(--ws-text-muted)]">
            Create your first reusable prompt with optional {'{{variable}}'} placeholders.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => {
            const vars = extractVariables(p.prompt_text);
            return (
              <div
                key={p.id}
                className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex flex-col justify-between gap-3 shadow-[var(--ws-shadow-sm)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-[var(--ws-text-muted)]">
                        {p.category || 'Productivity'} · {p.workspace_id}
                      </div>
                      <h3 className="mt-0.5 font-display text-sm font-bold text-[var(--ws-text)] truncate">
                        {p.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(p)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        p.is_favorite ? 'text-amber-500' : 'text-[var(--ws-text-muted)] hover:text-amber-500'
                      }`}
                      aria-label="Toggle favorite prompt"
                    >
                      <Star className={`w-4 h-4 ${p.is_favorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <p className="mt-2 text-xs text-[var(--ws-text-muted)] line-clamp-3 whitespace-pre-wrap">
                    {p.prompt_text}
                  </p>

                  {vars.length > 0 && (
                    <div className="mt-2 text-[11px] font-mono text-[var(--ws-secondary)]">
                      Variables: {vars.join(', ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ws-border)]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(p.prompt_text);
                        setCopiedId(p.id);
                        setTimeout(() => setCopiedId(null), 1400);
                      }}
                      className="p-2 rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                      aria-label="Copy prompt"
                      title="Copy"
                    >
                      {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(p.id);
                        setTitle(p.title);
                        setPromptText(p.prompt_text);
                        setCategory((p.category || 'Productivity') as PromptCategory);
                        setWorkspaceId(p.workspace_id);
                        setShowForm(true);
                      }}
                      className="p-2 rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                      aria-label="Edit prompt"
                      title="Edit"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="p-2 rounded-lg text-[var(--ws-text-muted)] hover:text-rose-500 hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                      aria-label="Delete prompt"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExecutePrompt(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run in Chat
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Variable Fill-In Modal */}
      {runnerPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          onClick={() => setRunnerPrompt(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--ws-text)]">
                Fill Variables · {runnerPrompt.title}
              </h3>
              <button
                type="button"
                onClick={() => setRunnerPrompt(null)}
                className="p-1.5 rounded-lg text-[var(--ws-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              {Object.keys(varValues).map((key) => (
                <div key={key}>
                  <label className="block text-xs font-mono font-semibold text-[var(--ws-secondary)] mb-1">
                    {`{{${key}}}`}
                  </label>
                  <input
                    type="text"
                    value={varValues[key]}
                    onChange={(e) => setVarValues((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={`Enter value for ${key}...`}
                    className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
                  />
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-xs text-[var(--ws-text-muted)] whitespace-pre-wrap max-h-36 overflow-y-auto">
              {interpolateVariables(runnerPrompt.prompt_text, varValues)}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRunnerPrompt(null)}
                className="px-4 py-2 rounded-xl border border-[var(--ws-border)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalPrompt = interpolateVariables(runnerPrompt.prompt_text, varValues);
                  const ws = runnerPrompt.workspace_id;
                  setRunnerPrompt(null);
                  onRunInChat(ws, finalPrompt);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Play className="w-3.5 h-3.5" />
                Launch in {runnerPrompt.workspace_id} Chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
