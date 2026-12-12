import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Download, FileText, FolderOpen, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, getAuthToken } from '../lib/api';
import type { StoredFile, WorkspaceId } from '../types/kyvra';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { SafeImage } from './ui/SafeImage';
import { useToast } from './ui/Toast';

interface FileIntelligenceProps {
  workspaceId: WorkspaceId;
}

export const FileIntelligence: React.FC<FileIntelligenceProps> = ({ workspaceId }) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<StoredFile | null>(null);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['files', workspaceId, search],
    queryFn: () =>
      apiFetch<{ files: StoredFile[] }>(
        `/api/files?workspaceId=${workspaceId}&q=${encodeURIComponent(search)}`,
      ),
  });

  const files = data?.files || [];

  // Load authenticated image blob preview when an image file is selected
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!selectedFile || !selectedFile.mime_type.startsWith('image/')) {
      setPreviewImgUrl(null);
      return;
    }

    const token = getAuthToken();
    fetch(`/api/files/${selectedFile.id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewImgUrl(objectUrl);
      })
      .catch(() => {
        if (active) setPreviewImgUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile?.id]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('workspaceId', workspaceId);
      form.append('file', file);
      const res = await apiFetch<{ file: StoredFile }>('/api/files/upload', {
        method: 'POST',
        body: form,
      });
      setSelectedFile(res.file);
      await queryClient.invalidateQueries({ queryKey: ['files', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success(`Uploaded "${file.name}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAnalyze = async (fileId: string) => {
    setAnalyzingId(fileId);
    setError(null);
    try {
      const res = await apiFetch<{ file: StoredFile }>(`/api/files/${fileId}/analyze`, {
        method: 'POST',
      });
      setSelectedFile(res.file);
      await queryClient.invalidateQueries({ queryKey: ['files', workspaceId] });
      toast.success('Document analysis complete.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleDownload = async (file: StoredFile) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/files/${file.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        toast.error('Unable to download stored file.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/files/${id}`, { method: 'DELETE' });
      if (selectedFile?.id === id) setSelectedFile(null);
      await queryClient.invalidateQueries({ queryKey: ['files', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('File deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 flex flex-wrap items-center justify-between gap-4 shadow-[var(--ws-shadow-sm)]">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--ws-text)]">{workspaceId} File Intelligence</h1>
          <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
            Private workspace file vault (TXT, MD, CSV, JSON, PDF, DOCX, Images up to 10MB). Files are strictly access-controlled and never exposed via public URLs.
          </p>
        </div>

        <label
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
        >
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
          <input
            type="file"
            accept=".txt,.md,.csv,.json,.pdf,.docx,.png,.jpg,.jpeg,.webp"
            onChange={handleUpload}
            className="sr-only"
            disabled={uploading}
          />
        </label>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ws-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search file names or extracted text..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] pl-10 pr-4 py-2 text-sm text-[var(--ws-text)]"
            />
          </div>

          {isLoading ? (
            <div className="space-y-2 py-2">
              <SkeletonBlock className="h-12 w-full" />
              <SkeletonBlock className="h-12 w-full" />
            </div>
          ) : files.length === 0 ? (
            <EmptyState
              compact
              icon={FolderOpen}
              title={`No files stored in ${workspaceId}`}
              description="Upload a document or image above to analyze it or attach it directly inside AI Chat."
            />
          ) : (
            <div className="divide-y divide-[var(--ws-border)]">
              {files.map((f) => (
                <div key={f.id} className="py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedFile(f)}
                    className="min-w-0 flex-1 text-left flex items-center gap-3 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[var(--ws-secondary)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--ws-text)] truncate">{f.name}</div>
                      <div className="text-[11px] text-[var(--ws-text-muted)] tabular-nums">
                        {(f.size_bytes / 1024).toFixed(1)} KB · {f.summary ? 'Analyzed' : 'Ready for analysis'}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAnalyze(f.id)}
                      disabled={analyzingId === f.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-border)] px-2.5 py-1 text-xs font-medium text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      {analyzingId === f.id ? 'Analyzing...' : 'Analyze'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(f)}
                      className="p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:text-[var(--ws-text)] cursor-pointer"
                      aria-label={`Download ${f.name}`}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(f.id)}
                      className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
                      aria-label={`Delete ${f.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3 shadow-[var(--ws-shadow-sm)]">
          <h2 className="font-display text-sm font-bold text-[var(--ws-text)]">Document Intelligence Preview</h2>
          {!selectedFile ? (
            <EmptyState
              compact
              icon={FileText}
              title="No file selected"
              description="Select a file from your vault and click Analyze to generate an AI summary."
            />
          ) : (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-[var(--ws-text)] break-all">{selectedFile.name}</div>
              {previewImgUrl && (
                <div className="rounded-xl overflow-hidden border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] max-h-60">
                  <SafeImage
                    src={previewImgUrl}
                    alt={selectedFile.name}
                    className="w-full max-h-60 object-contain"
                  />
                </div>
              )}
              {selectedFile.summary ? (
                <div className="prose prose-sm dark:prose-invert max-w-none break-words">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedFile.summary}</ReactMarkdown>
                </div>
              ) : (
                <div className="text-xs text-[var(--ws-text-muted)]">
                  Click Analyze to process this file with POWER AI, or attach it inside {workspaceId} Chat.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
