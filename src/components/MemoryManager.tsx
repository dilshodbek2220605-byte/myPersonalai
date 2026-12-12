import React, { useMemo, useState } from 'react';
import { Brain, Plus, Search, Trash2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { MemoryItem, WorkspaceId } from '../types/kyvra';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

interface MemoryManagerProps {
  workspaceId: WorkspaceId;
  customTitle?: string;
}

export const MemoryManager: React.FC<MemoryManagerProps> = ({ workspaceId, customTitle }) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('preference');
  const [filterCategory, setFilterCategory] = useState<'all' | MemoryItem['category']>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['memories', workspaceId],
    queryFn: () => apiFetch<{ memories: MemoryItem[] }>(`/api/memories?workspaceId=${workspaceId}`),
  });

  const memories = data?.memories || [];

  const filteredMemories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return memories.filter((m) => {
      if (filterCategory !== 'all' && m.category !== filterCategory) return false;
      if (q && !m.title.toLowerCase().includes(q) && !m.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [memories, filterCategory, searchTerm]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    try {
      await apiFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({ workspaceId, category, title: title.trim(), content: content.trim() }),
      });
      setTitle('');
      setContent('');
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('Memory saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save memory.');
    }
  };

  const handleToggle = async (m: MemoryItem) => {
    try {
      await apiFetch(`/api/memories/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_enabled: m.is_enabled === 0 }),
      });
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update memory.');
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editContent.trim()) return;
    try {
      await apiFetch(`/api/memories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editContent.trim() }),
      });
      setEditingId(null);
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      toast.success('Memory updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update memory.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/memories/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('Memory deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete memory.');
    }
  };

  const handleClearWorkspace = async () => {
    try {
      await apiFetch(`/api/memories?workspaceId=${workspaceId}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['memories', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success(`Cleared all ${workspaceId} memories.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to clear memories.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 flex flex-wrap items-center justify-between gap-4 shadow-[var(--ws-shadow-sm)]">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--ws-text)]">
            {customTitle || `${workspaceId} Memory & Approved Context`}
          </h1>
          <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
            Only memories you explicitly approve and enable here are injected into {workspaceId} AI conversations. Zero cross-workspace leakage.
          </p>
        </div>
        {memories.length > 0 && (
          <button
            type="button"
            onClick={handleClearWorkspace}
            className="rounded-xl border border-rose-300 dark:border-rose-800 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            Clear {workspaceId} Memories
          </button>
        )}
      </div>

      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-4 shadow-[var(--ws-shadow-sm)]"
      >
        <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ws-text)]">
          <Brain className="w-4 h-4 text-[var(--ws-secondary)]" />
          <span>Add Explicit Memory</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Target English Level, Preferred Stack)"
            className="md:col-span-2 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--ws-text)]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--ws-text)]"
          >
            <option value="preference">Preference</option>
            <option value="instruction">Instruction</option>
            <option value="project">Project Fact</option>
            <option value="vocabulary">Vocabulary / Knowledge</option>
            <option value="research">Research Note</option>
          </select>
        </div>
        <textarea
          required
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write the exact preference, rule, or fact for the AI to remember in this workspace..."
          className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3.5 text-sm text-[var(--ws-text)]"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            <Plus className="w-4 h-4" />
            Save Memory
          </button>
        </div>
      </form>

      {/* Filter & Search Bar */}
      {memories.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'preference', 'instruction', 'project', 'vocabulary', 'research'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 rounded-lg border font-medium capitalize cursor-pointer ${
                  filterCategory === cat
                    ? 'bg-[var(--ws-secondary)] text-white border-transparent'
                    : 'border-[var(--ws-border)] bg-[var(--ws-surface)] text-[var(--ws-text-muted)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--ws-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter memories..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] pl-8 pr-3 py-1.5 text-xs text-[var(--ws-text)]"
            />
          </div>
        </div>
      )}

      <div className="space-y-3">
        {isLoading ? (
          <div className="space-y-2">
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
        ) : filteredMemories.length === 0 ? (
          <EmptyState
            icon={Brain}
            title={memories.length === 0 ? `No saved memories in ${workspaceId}` : 'No matching memories'}
            description={
              memories.length === 0
                ? 'Add preferences, study notes, or project facts above to guide your assistant.'
                : 'Adjust your category filter or search term.'
            }
          />
        ) : (
          filteredMemories.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-2.5 shadow-[var(--ws-shadow-sm)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs text-[var(--ws-secondary)] font-medium capitalize">{m.category}</span>
                  <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{m.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggle(m)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      m.is_enabled
                        ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                        : 'border-[var(--ws-border)] text-[var(--ws-text-muted)]'
                    }`}
                  >
                    {m.is_enabled ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setEditContent(m.content);
                    }}
                    className="rounded-lg border border-[var(--ws-border)] px-2.5 py-1 text-xs font-medium text-[var(--ws-text)] cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="p-1.5 text-rose-500 cursor-pointer"
                    aria-label="Delete memory"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {editingId === m.id ? (
                <div className="space-y-2">
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={3}
                    className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-sm text-[var(--ws-text)]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg border border-[var(--ws-border)] px-3 py-1 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(m.id)}
                      className="rounded-lg bg-[var(--ws-secondary)] text-white px-3 py-1 text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[var(--ws-text-muted)] whitespace-pre-wrap leading-relaxed">{m.content}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
