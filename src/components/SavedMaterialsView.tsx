import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MessageSquare, Star, Trash2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Conversation, FavoriteMessageItem, WorkspaceId } from '../types/kyvra';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

interface SavedMaterialsViewProps {
  workspaceId: WorkspaceId;
  title: string;
  onOpenConversation: (convId: string) => void;
}

export const SavedMaterialsView: React.FC<SavedMaterialsViewProps> = ({
  workspaceId,
  title,
  onOpenConversation,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: convData, isLoading: loadingConvs } = useQuery({
    queryKey: ['conversations', workspaceId],
    queryFn: () => apiFetch<{ conversations: Conversation[] }>(`/api/conversations?workspaceId=${workspaceId}`),
  });

  const { data: favData, isLoading: loadingFavs } = useQuery({
    queryKey: ['favorites', workspaceId],
    queryFn: () =>
      apiFetch<{ messages: FavoriteMessageItem[] }>(`/api/messages/favorites?workspaceId=${workspaceId}`),
  });

  const favorites = favData?.messages || [];
  const conversations = convData?.conversations || [];

  const handleRemoveFavorite = async (msgId: string) => {
    try {
      await apiFetch(`/api/messages/${msgId}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_favorite: false }),
      });
      await queryClient.invalidateQueries({ queryKey: ['favorites', workspaceId] });
      toast.success('Removed from starred materials.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update favorite.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 shadow-[var(--ws-shadow-sm)]">
        <h1 className="font-display text-xl font-bold text-[var(--ws-text)]">{title}</h1>
        <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
          Starred AI responses and conversation archive isolated to {workspaceId}.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ws-text)]">
            <Star className="w-4 h-4 text-amber-500" />
            <span>Starred Responses ({favorites.length})</span>
          </div>
          {loadingFavs ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-20 w-full" />
              <SkeletonBlock className="h-20 w-full" />
            </div>
          ) : favorites.length === 0 ? (
            <EmptyState
              compact
              icon={Star}
              title="No starred responses yet"
              description="Click Favorite on any AI response inside chat to pin it here for quick reference."
            />
          ) : (
            <div className="space-y-3">
              {favorites.map((fav) => (
                <div
                  key={fav.id}
                  className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-4 text-xs text-[var(--ws-text)] space-y-2"
                >
                  {fav.conversation_title && (
                    <div className="text-[11px] font-semibold text-[var(--ws-secondary)] truncate">
                      {fav.conversation_title}
                    </div>
                  )}
                  <div className="prose prose-xs dark:prose-invert max-w-none line-clamp-6">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{fav.content}</ReactMarkdown>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenConversation(fav.conversation_id)}
                      className="text-[var(--ws-secondary)] font-medium hover:underline cursor-pointer"
                    >
                      Open source thread
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveFavorite(fav.id)}
                      title="Unstar"
                      aria-label="Remove from favorites"
                      className="text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ws-text)]">
            <MessageSquare className="w-4 h-4 text-[var(--ws-secondary)]" />
            <span>Workspace Threads ({conversations.length})</span>
          </div>
          {loadingConvs ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
            </div>
          ) : conversations.length === 0 ? (
            <EmptyState
              compact
              icon={MessageSquare}
              title="No workspace threads"
              description="Conversations created in this workspace appear here."
            />
          ) : (
            <div className="divide-y divide-[var(--ws-border)]">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onOpenConversation(conv.id)}
                  className="w-full py-3 text-left flex items-center justify-between gap-3 hover:opacity-80 cursor-pointer"
                >
                  <span className="text-sm font-medium text-[var(--ws-text)] truncate">{conv.title}</span>
                  <span className="text-xs text-[var(--ws-text-muted)] shrink-0 tabular-nums">
                    {new Date(conv.updated_at + (conv.updated_at.endsWith('Z') ? '' : 'Z')).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
