import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Download,
  Edit2,
  Folder,
  History,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, getAuthToken, streamChatCompletion, type StreamMetaEvent } from '../lib/api';
import type { ChatMessage, Conversation, ModelSlot, RoutingMode, StoredFile, WorkspaceId } from '../types/kyvra';
import { CodeHighlight } from './ui/CodeHighlight';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

interface ChatWorkspaceProps {
  workspaceId: WorkspaceId;
  moduleId: string;
  moduleTitle: string;
  draftByWorkspace: Record<WorkspaceId, string>;
  onDraftChange: (ws: WorkspaceId, text: string) => void;
  initialConversationId?: string | null;
}

const STARTER_PROMPTS: Record<WorkspaceId, string[]> = {
  ENG: [
    'Explain the difference between "despite" and "in spite of" with Uzbek translations and 3 examples.',
    'Review this IELTS Task 2 introduction for Band 8 lexical resource and coherence.',
    'Quiz me on 5 C1 phrasal verbs used in professional meetings.',
  ],
  CODE: [
    'Review my TypeScript API error handling pattern and suggest cleaner Zod validation.',
    'Design a normalized PostgreSQL schema with indexes and RLS policies for multi-tenant tasks.',
    'Explain how to debug a React useEffect race condition cleanly.',
  ],
  BIZ: [
    'Evaluate unit economics for a $29/mo B2B SaaS with $140 CAC and 4% monthly churn.',
    'Outline a 90-day go-to-market experiment plan for an early-stage developer tool.',
    'Compare positioning wedges against incumbent workflow platforms.',
  ],
  RESEARCH: [
    'Synthesize a structured literature review framework for evaluating AI benchmark claims.',
    'Identify potential confounding variables and methodological gaps in an A/B study.',
    'Format a set of academic references into APA 7th and IEEE styles.',
  ],
};

const MarkdownCode: React.FC<{ className?: string; children?: React.ReactNode }> = ({ className, children }) => {
  const match = /language-(\w+)/.exec(className || '');
  const lang = match?.[1] || 'text';
  const raw = String(children || '').replace(/\n$/, '');

  if (!className && !raw.includes('\n')) {
    return (
      <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[13px]">
        {children}
      </code>
    );
  }

  return <CodeHighlight code={raw} language={lang} />;
};

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  workspaceId,
  moduleId,
  moduleTitle,
  draftByWorkspace,
  onDraftChange,
  initialConversationId,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [selectedConvId, setSelectedConvId] = useState<string | null>(initialConversationId || null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [routingMode, setRoutingMode] = useState<RoutingMode>('auto');
  const [preferredModelId, setPreferredModelId] = useState<string>('');
  const [attachedFileIds, setAttachedFileIds] = useState<string[]>([]);
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamMeta, setStreamMeta] = useState<StreamMetaEvent | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState('');
  const [folderEditConvId, setFolderEditConvId] = useState<string | null>(null);
  const [folderDraft, setFolderDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draft = draftByWorkspace[workspaceId] || '';

  const { data: convData, isLoading: loadingConvs } = useQuery({
    queryKey: ['conversations', workspaceId, searchTerm],
    queryFn: () =>
      apiFetch<{ conversations: Conversation[] }>(
        `/api/conversations?workspaceId=${workspaceId}&q=${encodeURIComponent(searchTerm)}`,
      ),
  });

  const allConversations = useMemo(() => convData?.conversations || [], [convData]);
  const folderNames = useMemo(() => {
    const set = new Set<string>();
    for (const c of allConversations) {
      if (c.folder_name) set.add(c.folder_name);
    }
    return Array.from(set).sort();
  }, [allConversations]);

  const conversations = useMemo(() => {
    if (folderFilter === 'ALL') return allConversations;
    if (folderFilter === 'UNFILED') return allConversations.filter((c) => !c.folder_name);
    return allConversations.filter((c) => c.folder_name === folderFilter);
  }, [allConversations, folderFilter]);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedConvId(initialConversationId);
      return;
    }
    if (conversations.length > 0 && (!selectedConvId || !conversations.some((c) => c.id === selectedConvId))) {
      setSelectedConvId(conversations[0].id);
    } else if (conversations.length === 0) {
      setSelectedConvId(null);
    }
  }, [conversations, selectedConvId, workspaceId, initialConversationId]);

  const { data: msgData, isLoading: loadingMsgs } = useQuery({
    queryKey: ['messages', selectedConvId],
    queryFn: () => apiFetch<{ messages: ChatMessage[] }>(`/api/conversations/${selectedConvId}/messages`),
    enabled: Boolean(selectedConvId),
  });

  const { data: modelsData } = useQuery({
    queryKey: ['models'],
    queryFn: () => apiFetch<{ models: ModelSlot[] }>('/api/models'),
  });

  const { data: filesData } = useQuery({
    queryKey: ['files', workspaceId],
    queryFn: () => apiFetch<{ files: StoredFile[] }>(`/api/files?workspaceId=${workspaceId}`),
  });

  const messages = msgData?.messages || [];
  const availableModels = (modelsData?.models || []).filter((m) => m.is_enabled === 1 && m.secret_configured);
  const workspaceFiles = filesData?.files || [];
  const activeConversation = allConversations.find((c) => c.id === selectedConvId);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const uploadAndAttachFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList).slice(0, 5);
    if (arr.length === 0) return;
    setUploadingFile(true);
    try {
      const token = getAuthToken();
      const uploadedIds: string[] = [];
      for (const file of arr) {
        const fd = new FormData();
        fd.append('workspaceId', workspaceId);
        fd.append('file', file);
        const res = await fetch('/api/files/upload', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        const data = (await res.json()) as { file?: StoredFile; error?: string };
        if (!res.ok || !data.file) {
          throw new Error(data.error || `Failed to upload ${file.name}`);
        }
        uploadedIds.push(data.file.id);
      }
      setAttachedFileIds((prev) => Array.from(new Set([...prev, ...uploadedIds])).slice(0, 5));
      await queryClient.invalidateQueries({ queryKey: ['files', workspaceId] });
      toast.success(`Attached ${uploadedIds.length} file${uploadedIds.length > 1 ? 's' : ''} to prompt.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadingFile(false);
    }
  };

  const createConversation = async (): Promise<string> => {
    const res = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId,
        moduleId,
        title: 'New Conversation',
        routingMode,
        folderName: folderFilter !== 'ALL' && folderFilter !== 'UNFILED' ? folderFilter : null,
      }),
    });
    await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
    setSelectedConvId(res.conversation.id);
    setMobileHistoryOpen(false);
    return res.conversation.id;
  };

  const runStream = async (convId: string, promptText: string, skipUserInsert = false) => {
    setStreamError(null);
    setStreamingText('');
    setStreamMeta(null);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChatCompletion({
        conversationId: convId,
        workspaceId,
        moduleId,
        prompt: promptText,
        routingMode,
        preferredModelId: preferredModelId || undefined,
        attachmentFileIds: attachedFileIds.length > 0 ? attachedFileIds : undefined,
        skipUserInsert,
        signal: controller.signal,
        onMeta: (meta) => setStreamMeta(meta),
        onChunk: (chunk) => setStreamingText((prev) => prev + chunk),
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        const message = err instanceof Error ? err.message : 'Streaming error';
        setStreamError(message);
        toast.error(message);
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      abortRef.current = null;
      setAttachedFileIds([]);
      await queryClient.invalidateQueries({ queryKey: ['messages', convId] });
      await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const promptText = draft.trim();
    if (!promptText || isStreaming) return;

    onDraftChange(workspaceId, '');
    try {
      let convId = selectedConvId;
      if (!convId) {
        convId = await createConversation();
      }
      await runStream(convId, promptText, false);
    } catch (err) {
      onDraftChange(workspaceId, promptText);
      toast.error(err instanceof Error ? err.message : 'Unable to start conversation.');
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleRegenerate = async () => {
    if (!selectedConvId || isStreaming) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg) return;
    try {
      await apiFetch(`/api/conversations/${selectedConvId}/messages/after/${lastUserMsg.id}`, {
        method: 'DELETE',
      });
      await queryClient.invalidateQueries({ queryKey: ['messages', selectedConvId] });
      await runStream(selectedConvId, lastUserMsg.content, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to regenerate response.');
    }
  };

  const handleSaveEditAndResend = async (msg: ChatMessage) => {
    if (!selectedConvId || !editingContent.trim() || isStreaming) return;
    const nextText = editingContent.trim();
    try {
      await apiFetch(`/api/messages/${msg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: nextText }),
      });
      await apiFetch(`/api/conversations/${selectedConvId}/messages/after/${msg.id}`, {
        method: 'DELETE',
      });
      setEditingMsgId(null);
      await queryClient.invalidateQueries({ queryKey: ['messages', selectedConvId] });
      await runStream(selectedConvId, nextText, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to edit and resend message.');
    }
  };

  const handleTogglePin = async (conv: Conversation) => {
    try {
      await apiFetch(`/api/conversations/${conv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_pinned: conv.is_pinned === 0 }),
      });
      await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update pin state.');
    }
  };

  const handleRenameSubmit = async (convId: string) => {
    if (!renamingTitle.trim()) {
      setRenamingConvId(null);
      return;
    }
    try {
      await apiFetch(`/api/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: renamingTitle.trim() }),
      });
      setRenamingConvId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to rename conversation.');
    }
  };

  const handleFolderSubmit = async (convId: string) => {
    try {
      await apiFetch(`/api/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ folder_name: folderDraft.trim() || null }),
      });
      setFolderEditConvId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
      toast.success(folderDraft.trim() ? `Moved to "${folderDraft.trim()}"` : 'Removed from folder');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update folder.');
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiFetch(`/api/conversations/${convId}`, { method: 'DELETE' });
      if (selectedConvId === convId) setSelectedConvId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations', workspaceId] });
      toast.success('Conversation deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete conversation.');
    }
  };

  const handleToggleFavorite = async (msg: ChatMessage) => {
    try {
      const nextFav = msg.is_favorite === 0;
      await apiFetch(`/api/messages/${msg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_favorite: nextFav }),
      });
      await queryClient.invalidateQueries({ queryKey: ['messages', selectedConvId] });
      await queryClient.invalidateQueries({ queryKey: ['favorites', workspaceId] });
      toast.success(nextFav ? 'Saved to favorites.' : 'Removed from favorites.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update favorite status.');
    }
  };

  const handleFeedback = async (msg: ChatMessage, value: 'up' | 'down') => {
    const next = msg.feedback === value ? null : value;
    try {
      await apiFetch(`/api/messages/${msg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback: next }),
      });
      await queryClient.invalidateQueries({ queryKey: ['messages', selectedConvId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save feedback.');
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await apiFetch(`/api/messages/${msgId}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['messages', selectedConvId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  const handleExport = (format: 'md' | 'json') => {
    const activeConv = allConversations.find((c) => c.id === selectedConvId);
    const content =
      format === 'json'
        ? JSON.stringify({ workspaceId, title: activeConv?.title || 'KYVRA Conversation', messages }, null, 2)
        : [
            `# ${activeConv?.title || 'KYVRA Conversation'} (${workspaceId})`,
            '',
            ...messages.map((m) => `### ${m.role.toUpperCase()} (${m.created_at})\n\n${m.content}\n`),
          ].join('\n');
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspaceId.toLowerCase()}-chat.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const historySidebarContent = (
    <>
      <div className="p-3 border-b border-[var(--ws-border)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[var(--ws-text)] truncate">
            {workspaceId} History
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => createConversation()}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)]"
              aria-label="Close conversation history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--ws-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search conversations..."
            className="w-full rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] pl-8 pr-3 py-1.5 text-xs text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none"
          />
        </div>
        {folderNames.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {['ALL', ...folderNames, 'UNFILED'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolderFilter(f)}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                  folderFilter === f
                    ? 'bg-[var(--ws-secondary)] text-white'
                    : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)]'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'UNFILED' ? 'Unfiled' : f}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingConvs ? (
          <div className="space-y-2 p-2">
            <SkeletonBlock className="h-8 w-full" />
            <SkeletonBlock className="h-8 w-full" />
            <SkeletonBlock className="h-8 w-3/4" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-4 text-center text-xs text-[var(--ws-text-muted)]">
            No conversations match this view. Start typing below to create one.
          </div>
        ) : (
          conversations.map((conv) => {
            const active = conv.id === selectedConvId;
            return (
              <div key={conv.id} className="space-y-1">
                <div
                  className={`group rounded-lg px-2.5 py-2 text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-[var(--ws-secondary-soft)] text-[var(--ws-text)] font-semibold'
                      : 'text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] hover:text-[var(--ws-text)]'
                  }`}
                  onClick={() => {
                    setSelectedConvId(conv.id);
                    setMobileHistoryOpen(false);
                  }}
                >
                  {renamingConvId === conv.id ? (
                    <input
                      type="text"
                      value={renamingTitle}
                      onChange={(e) => setRenamingTitle(e.target.value)}
                      onBlur={() => handleRenameSubmit(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit(conv.id);
                        if (e.key === 'Escape') setRenamingConvId(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      autoFocus
                      className="w-full rounded border border-[var(--ws-border)] bg-[var(--ws-surface)] px-1.5 py-0.5 text-xs text-[var(--ws-text)]"
                    />
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="truncate flex items-center gap-1.5">
                          {conv.is_pinned === 1 && <Pin className="w-3 h-3 shrink-0 text-[var(--ws-secondary)]" />}
                          <span className="truncate">{conv.title}</span>
                        </div>
                        {conv.folder_name && (
                          <div className="text-[10px] font-mono text-[var(--ws-text-muted)] truncate mt-0.5">
                            {conv.folder_name}
                          </div>
                        )}
                      </div>
                      <div className="flex lg:hidden lg:group-hover:flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setFolderEditConvId((cur) => (cur === conv.id ? null : conv.id));
                            setFolderDraft(conv.folder_name || '');
                          }}
                          title="Assign folder"
                          aria-label="Assign folder"
                          className="p-1 rounded hover:bg-[var(--ws-surface)]"
                        >
                          <Folder className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePin(conv)}
                          title={conv.is_pinned ? 'Unpin' : 'Pin'}
                          aria-label={conv.is_pinned ? 'Unpin conversation' : 'Pin conversation'}
                          className="p-1 rounded hover:bg-[var(--ws-surface)]"
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingConvId(conv.id);
                            setRenamingTitle(conv.title);
                          }}
                          title="Rename"
                          aria-label="Rename conversation"
                          className="p-1 rounded hover:bg-[var(--ws-surface)]"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(conv.id)}
                          title="Delete"
                          aria-label="Delete conversation"
                          className="p-1 rounded hover:bg-[var(--ws-surface)] text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {folderEditConvId === conv.id && (
                  <div className="px-2 pb-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      value={folderDraft}
                      onChange={(e) => setFolderDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleFolderSubmit(conv.id);
                        if (e.key === 'Escape') setFolderEditConvId(null);
                      }}
                      placeholder="Folder name (empty = clear)"
                      className="flex-1 rounded border border-[var(--ws-border)] bg-[var(--ws-surface)] px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleFolderSubmit(conv.id)}
                      className="px-2 py-1 rounded bg-[var(--ws-secondary)] text-white text-[10px] font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 h-[calc(100dvh-124px)] lg:h-[calc(100dvh-104px)] min-h-[480px] relative">
      {/* Desktop Conversation History Panel */}
      <section className="hidden lg:flex rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] flex-col overflow-hidden shadow-[var(--ws-shadow-sm)]">
        {historySidebarContent}
      </section>

      {/* Mobile Conversation History Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Conversation history">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setMobileHistoryOpen(false)} />
          <section className="relative z-10 w-[290px] max-w-[85vw] h-full bg-[var(--ws-surface)] border-r border-[var(--ws-border)] flex flex-col shadow-2xl pb-safe">
            {historySidebarContent}
          </section>
        </div>
      )}

      {/* Main Chat Stream with Desktop Drag-and-Drop File Upload */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDraggingFile) setIsDraggingFile(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setIsDraggingFile(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          if (e.dataTransfer.files?.length) {
            void uploadAndAttachFiles(e.dataTransfer.files);
          }
        }}
        className="relative rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] flex flex-col overflow-hidden shadow-[var(--ws-shadow-sm)]"
      >
        {isDraggingFile && (
          <div className="absolute inset-0 z-30 bg-[var(--ws-surface)]/92 backdrop-blur-xs border-2 border-dashed border-[var(--ws-secondary)] rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none">
            <Upload className="w-8 h-8 text-[var(--ws-secondary)]" />
            <p className="font-display text-sm font-bold text-[var(--ws-text)]">
              Drop files to upload & attach in {workspaceId}
            </p>
            <p className="text-xs text-[var(--ws-text-muted)]">
              PDF, DOCX, TXT, MD, CSV, JSON, PNG, JPG, WEBP
            </p>
          </div>
        )}

        {/* Chat Header */}
        <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-[var(--ws-border)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>History</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm font-bold text-[var(--ws-text)] truncate">{moduleTitle}</h1>
              <div className="text-[11px] text-[var(--ws-text-muted)] flex items-center gap-1.5 font-mono tabular-nums">
                <span>{workspaceId} Isolated</span>
                <span aria-hidden="true">·</span>
                <span>Context: {activeConversation?.context_window || 16} msgs</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* FAST / AUTO / POWER Switcher */}
            <div className="flex items-center p-0.5 rounded-lg bg-[var(--ws-surface-muted)] border border-[var(--ws-border)]">
              {(['auto', 'fast', 'power'] as RoutingMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRoutingMode(mode)}
                  className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                    routingMode === mode
                      ? 'bg-[var(--ws-secondary)] text-white'
                      : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <select
              value={preferredModelId}
              onChange={(e) => setPreferredModelId(e.target.value)}
              aria-label="Preferred AI model slot"
              className="hidden sm:block rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--ws-text)] max-w-[160px]"
            >
              <option value="">Auto Slot Priority</option>
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.group_id} #{m.slot_number}] {m.display_name}
                </option>
              ))}
            </select>

            {messages.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  title="Export Markdown"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] px-2 py-1.5 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">MD</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  title="Export JSON"
                  className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] px-2 py-1.5 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                >
                  JSON
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 space-y-5">
          {loadingMsgs && selectedConvId ? (
            <div className="space-y-4 max-w-2xl mx-auto pt-4">
              <SkeletonBlock className="h-14 w-2/3 ml-auto" />
              <SkeletonBlock className="h-28 w-4/5" />
              <SkeletonBlock className="h-12 w-1/2 ml-auto" />
            </div>
          ) : messages.length === 0 && !isStreaming ? (
            <div className="h-full flex flex-col items-center justify-center max-w-lg mx-auto space-y-4">
              <EmptyState
                compact
                icon={MessageSquare}
                title={`Ready in ${workspaceId} — ${moduleTitle}`}
                description="Simple prompts automatically route to FAST AI for speed. Complex reasoning, code, or analysis routes to POWER AI. Drag & drop or upload files directly below."
              />
              <div className="w-full grid grid-cols-1 gap-2">
                {STARTER_PROMPTS[workspaceId].map((promptSample) => (
                  <button
                    key={promptSample}
                    type="button"
                    onClick={() => onDraftChange(workspaceId, promptSample)}
                    className="text-left rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] hover:border-[var(--ws-secondary)] px-3.5 py-2.5 text-xs text-[var(--ws-text)] transition-colors cursor-pointer"
                  >
                    {promptSample}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            let attachmentsList: string[] = [];
            try {
              attachmentsList = JSON.parse(msg.attachments || '[]');
            } catch {
              attachmentsList = [];
            }

            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[94%] lg:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-[var(--ws-secondary)] text-white'
                      : 'bg-[var(--ws-surface-muted)] border border-[var(--ws-border)] text-[var(--ws-text)]'
                  }`}
                >
                  {editingMsgId === msg.id ? (
                    <div className="space-y-2 min-w-[220px] sm:min-w-[320px]">
                      <textarea
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        rows={3}
                        className="w-full rounded-lg bg-white/10 border border-white/25 p-2 text-sm text-white focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="px-2.5 py-1 text-xs rounded bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditAndResend(msg)}
                          className="px-2.5 py-1 text-xs rounded bg-white text-slate-900 font-semibold cursor-pointer"
                        >
                          Save & Resend
                        </button>
                      </div>
                    </div>
                  ) : isUser ? (
                    <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                  ) : (
                    <div className="prose prose-sm dark:prose-invert max-w-none break-words">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code: ({ className, children }) => (
                            <MarkdownCode className={className}>{children}</MarkdownCode>
                          ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}

                  {attachmentsList.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/15 text-[11px] opacity-85">
                      Attached: {attachmentsList.join(', ')}
                    </div>
                  )}
                </div>

                {/* Message Metadata, Feedback & Actions */}
                <div className="mt-1.5 px-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ws-text-muted)] tabular-nums">
                  <span>
                    {new Date(msg.created_at + (msg.created_at.endsWith('Z') ? '' : 'Z')).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {!isUser && msg.model_used && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {msg.group_used} · {msg.model_used}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.input_tokens + msg.output_tokens} tok</span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.latency_ms}ms</span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(msg.content);
                      setCopiedMsgId(msg.id);
                      setTimeout(() => setCopiedMsgId(null), 1500);
                    }}
                    className="hover:text-[var(--ws-text)] cursor-pointer"
                    title="Copy message"
                  >
                    {copiedMsgId === msg.id ? 'Copied' : 'Copy'}
                  </button>
                  {isUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditingContent(msg.content);
                      }}
                      className="hover:text-[var(--ws-text)] cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                  {!isUser && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleFeedback(msg, 'up')}
                        aria-label="Helpful response"
                        className={`p-1 rounded cursor-pointer ${
                          msg.feedback === 'up' ? 'text-emerald-500' : 'hover:text-[var(--ws-text)]'
                        }`}
                      >
                        <ThumbsUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFeedback(msg, 'down')}
                        aria-label="Unhelpful response"
                        className={`p-1 rounded cursor-pointer ${
                          msg.feedback === 'down' ? 'text-rose-500' : 'hover:text-[var(--ws-text)]'
                        }`}
                      >
                        <ThumbsDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(msg)}
                        className={`inline-flex items-center gap-0.5 cursor-pointer ${
                          msg.is_favorite ? 'text-amber-500 font-semibold' : 'hover:text-[var(--ws-text)]'
                        }`}
                      >
                        <Star className="w-3 h-3" />
                        {msg.is_favorite ? 'Saved' : 'Favorite'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteMessage(msg.id)}
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}

          {/* Streaming Draft Bubble */}
          {isStreaming && (
            <div className="flex flex-col items-start">
              <div className="max-w-[94%] lg:max-w-[78%] rounded-2xl px-4 py-3 bg-[var(--ws-surface-muted)] border border-[var(--ws-border)] text-sm text-[var(--ws-text)]">
                {streamMeta && (
                  <div className="mb-2 text-[11px] font-mono text-[var(--ws-secondary)] flex flex-wrap items-center gap-2">
                    <span>{streamMeta.group} AI</span>
                    <span aria-hidden="true">·</span>
                    <span>{streamMeta.providerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{streamMeta.modelIdentifier}</span>
                    {streamMeta.fallbackFrom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600">Fallback from {streamMeta.fallbackFrom}</span>
                      </>
                    )}
                  </div>
                )}
                {streamingText ? (
                  <div className="prose prose-sm dark:prose-invert max-w-none break-words">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code: ({ className, children }) => (
                          <MarkdownCode className={className}>{children}</MarkdownCode>
                        ),
                      }}
                    >
                      {streamingText}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="text-xs text-[var(--ws-text-muted)]">Routing and streaming response...</div>
                )}
              </div>
            </div>
          )}

          {streamError && (
            <div role="alert" className="rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
              {streamError}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="p-2.5 sm:p-3 lg:p-4 border-t border-[var(--ws-border)] space-y-2 bg-[var(--ws-surface)]">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.pdf,.docx,.png,.jpg,.jpeg,.webp"
            onChange={(e) => {
              if (e.target.files?.length) {
                void uploadAndAttachFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />

          {attachedFileIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ws-text-muted)]">
              <span>Attached:</span>
              {attachedFileIds.map((fid) => {
                const file = workspaceFiles.find((f) => f.id === fid);
                return (
                  <span key={fid} className="inline-flex items-center gap-1 font-medium text-[var(--ws-text)]">
                    {file?.name || fid}
                    <button
                      type="button"
                      onClick={() => setAttachedFileIds((prev) => prev.filter((id) => id !== fid))}
                      className="text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {showAttachPicker && (
            <div className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-2.5 text-xs space-y-1.5 max-h-36 overflow-y-auto">
              <div className="flex items-center justify-between font-semibold text-[var(--ws-text)]">
                <span>Attach Existing File ({workspaceId})</span>
                <button type="button" onClick={() => setShowAttachPicker(false)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {workspaceFiles.length === 0 ? (
                <p className="text-[var(--ws-text-muted)]">No files stored yet. Use the upload button to attach directly.</p>
              ) : (
                workspaceFiles.map((f) => (
                  <label key={f.id} className="flex items-center gap-2 py-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attachedFileIds.includes(f.id)}
                      onChange={(e) => {
                        if (e.target.checked) setAttachedFileIds((p) => [...p, f.id]);
                        else setAttachedFileIds((p) => p.filter((x) => x !== f.id));
                      }}
                    />
                    <span className="truncate text-[var(--ws-text)]">{f.name}</span>
                  </label>
                ))
              )}
            </div>
          )}

          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFile}
              className="p-2.5 min-w-[40px] min-h-[40px] rounded-xl border border-[var(--ws-border)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer shrink-0 flex items-center justify-center"
              title="Upload & attach file"
              aria-label="Upload and attach file"
            >
              <Upload className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowAttachPicker((s) => !s)}
              className="p-2.5 min-w-[40px] min-h-[40px] rounded-xl border border-[var(--ws-border)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer shrink-0 flex items-center justify-center"
              title="Attach from workspace storage"
              aria-label="Attach from workspace storage"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              value={draft}
              onChange={(e) => onDraftChange(workspaceId, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              placeholder={`Message ${workspaceId} AI (${routingMode.toUpperCase()})...`}
              className="flex-1 resize-none rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-secondary)] min-w-0"
            />

            {messages.length > 0 && !isStreaming && (
              <button
                type="button"
                onClick={handleRegenerate}
                title="Regenerate last response"
                aria-label="Regenerate last response"
                className="hidden sm:flex p-2.5 min-w-[40px] min-h-[40px] rounded-xl border border-[var(--ws-border)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer shrink-0 items-center justify-center"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-3 sm:px-4 py-2.5 min-h-[40px] text-sm font-semibold cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || uploadingFile}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2.5 min-h-[40px] text-sm font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
};
