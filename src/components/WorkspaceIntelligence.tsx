import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Check,
  Code2,
  Copy,
  FileText,
  FolderPlus,
  Globe,
  Layers,
  Plus,
  Quote,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type {
  CodeSnippet,
  ResearchCollection,
  ResearchSource,
  VocabularyItem,
  WorkspaceId,
  WorkspaceNote,
} from '../types/kyvra';
import { CodeHighlight } from './ui/CodeHighlight';
import { useToast } from './ui/Toast';

interface WorkspaceIntelligenceProps {
  workspaceId: WorkspaceId;
  onContinueInChat?: (ws: WorkspaceId, text: string) => void;
}

const BMC_BLOCKS = [
  'Value Propositions',
  'Customer Segments',
  'Channels',
  'Customer Relationships',
  'Revenue Streams',
  'Key Activities',
  'Key Resources',
  'Key Partners',
  'Cost Structure',
];

export const WorkspaceIntelligence: React.FC<WorkspaceIntelligenceProps> = ({
  workspaceId,
  onContinueInChat,
}) => {
  if (workspaceId === 'ENG') {
    return <EngIntelligence onContinueInChat={onContinueInChat} />;
  }
  if (workspaceId === 'CODE') {
    return <CodeIntelligence onContinueInChat={onContinueInChat} />;
  }
  if (workspaceId === 'BIZ') {
    return <BizIntelligence onContinueInChat={onContinueInChat} />;
  }
  return <ResearchIntelligence onContinueInChat={onContinueInChat} />;
};

/* ---------------- ENG INTELLIGENCE ---------------- */
const EngIntelligence: React.FC<{ onContinueInChat?: (ws: WorkspaceId, text: string) => void }> = ({
  onContinueInChat,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [word, setWord] = useState('');
  const [translation, setTranslation] = useState('');
  const [partOfSpeech, setPartOfSpeech] = useState('noun');
  const [ipa, setIpa] = useState('');
  const [example, setExample] = useState('');
  const [reviewMode, setReviewMode] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['intel-vocab'],
    queryFn: () => apiFetch<{ items: VocabularyItem[] }>('/api/intelligence/vocabulary'),
  });
  const items = data?.items || [];

  const stats = useMemo(() => {
    const mastered = items.filter((i) => i.mastery_level >= 4).length;
    const totalReviews = items.reduce((acc, i) => acc + (i.review_count || 0), 0);
    const dueNow = items.filter((i) => new Date(i.next_review_at).getTime() <= Date.now()).length;
    return { total: items.length, mastered, totalReviews, dueNow };
  }, [items]);

  const dueQueue = useMemo(
    () => items.filter((i) => new Date(i.next_review_at).getTime() <= Date.now()),
    [items],
  );
  const currentCard = dueQueue[0] || items[0] || null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !translation.trim() || saving) return;
    setSaving(true);
    try {
      await apiFetch('/api/intelligence/vocabulary', {
        method: 'POST',
        body: JSON.stringify({
          word: word.trim(),
          translation: translation.trim(),
          part_of_speech: partOfSpeech,
          ipa: ipa.trim(),
          example_sentence: example.trim(),
        }),
      });
      setWord('');
      setTranslation('');
      setIpa('');
      setExample('');
      await queryClient.invalidateQueries({ queryKey: ['intel-vocab'] });
      toast.success('Vocabulary item added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save vocabulary.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewGrade = async (item: VocabularyItem, delta: number) => {
    const nextLevel = Math.max(0, Math.min(5, item.mastery_level + delta));
    try {
      await apiFetch(`/api/intelligence/vocabulary/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ mastery_level: nextLevel, increment_review: true }),
      });
      setShowTranslation(false);
      await queryClient.invalidateQueries({ queryKey: ['intel-vocab'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not record review.');
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/intelligence/vocabulary/${id}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey: ['intel-vocab'] });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
              ENG Workspace Intelligence
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
              Vocabulary & Mastery Engine
            </h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
              Personal spaced-repetition wordbook, review queue, and fluency telemetry.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setReviewMode((r) => !r);
                setShowTranslation(false);
              }}
              disabled={items.length === 0}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-semibold disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {reviewMode ? 'Exit Review' : `Review Due (${stats.dueNow})`}
            </button>
            {onContinueInChat && items.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onContinueInChat(
                    'ENG',
                    `Quiz me on these vocabulary words in context: ${items
                      .slice(0, 8)
                      .map((i) => i.word)
                      .join(', ')}`,
                  )
                }
                className="rounded-xl border border-[var(--ws-border)] px-3.5 py-2.5 min-h-[42px] text-xs font-semibold hover:bg-[var(--ws-surface-muted)] cursor-pointer"
              >
                Practice with AI Teacher
              </button>
            )}
          </div>
        </div>

        {/* Stats row */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Words', value: stats.total },
            { label: 'Mastered (L4+)', value: stats.mastered },
            { label: 'Due for Review', value: stats.dueNow },
            { label: 'Total Reviews', value: stats.totalReviews },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3"
            >
              <div className="text-[11px] text-[var(--ws-text-muted)]">{s.label}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold text-[var(--ws-text)]">
                {s.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Flashcard Review Panel */}
      {reviewMode && currentCard && (
        <div className="rounded-2xl border border-[var(--ws-secondary)] bg-[var(--ws-surface)] p-6 text-center space-y-4 shadow-[var(--ws-shadow-md)]">
          <div className="text-xs font-mono text-[var(--ws-text-muted)]">
            {currentCard.part_of_speech} · Mastery {currentCard.mastery_level}/5
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ws-text)]">
            {currentCard.word}
          </h2>
          {currentCard.ipa && <div className="font-mono text-xs text-[var(--ws-secondary)]">{currentCard.ipa}</div>}

          {showTranslation ? (
            <div className="space-y-3 pt-2">
              <div className="text-lg font-semibold text-[var(--ws-secondary)]">{currentCard.translation}</div>
              {currentCard.example_sentence && (
                <p className="text-sm text-[var(--ws-text-muted)] italic">"{currentCard.example_sentence}"</p>
              )}
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleReviewGrade(currentCard, -1)}
                  className="px-4 py-2 rounded-xl border border-rose-500/40 text-xs font-semibold text-rose-600 dark:text-rose-300 cursor-pointer"
                >
                  Needs Practice
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewGrade(currentCard, 1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                >
                  Got It (+1 Mastery)
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowTranslation(true)}
              className="px-5 py-2.5 rounded-xl border border-[var(--ws-border)] text-xs font-semibold hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              Reveal Meaning & Example
            </button>
          )}
        </div>
      )}

      {/* Add Word Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3 shadow-[var(--ws-shadow-sm)]"
      >
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
          Add Vocabulary Word
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="English word or phrase"
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
          />
          <input
            type="text"
            required
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            placeholder="Uzbek / meaning"
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
          />
          <select
            value={partOfSpeech}
            onChange={(e) => setPartOfSpeech(e.target.value)}
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
          >
            <option value="noun">Noun</option>
            <option value="verb">Verb</option>
            <option value="adjective">Adjective</option>
            <option value="adverb">Adverb</option>
            <option value="idiom">Idiom / Collocation</option>
          </select>
          <input
            type="text"
            value={ipa}
            onChange={(e) => setIpa(e.target.value)}
            placeholder="IPA (optional)"
            className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Example sentence..."
            className="flex-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2 min-h-[40px] text-xs font-semibold cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            <Plus className="w-4 h-4" />
            Save Word
          </button>
        </div>
      </form>

      {/* Wordbook List */}
      {isLoading ? (
        <div className="py-8 text-center text-sm text-[var(--ws-text-muted)]">Loading wordbook...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--ws-border)] bg-[var(--ws-surface)] p-8 text-center text-xs text-[var(--ws-text-muted)]">
          No vocabulary words yet. Add your first word above to start spaced-repetition reviews.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-[var(--ws-text)]">{item.word}</span>
                  <span className="text-[11px] font-mono text-[var(--ws-text-muted)]">
                    {item.part_of_speech}
                    {item.ipa ? ` · ${item.ipa}` : ''}
                  </span>
                </div>
                <div className="text-xs font-medium text-[var(--ws-secondary)] mt-0.5">{item.translation}</div>
                {item.example_sentence && (
                  <p className="text-xs text-[var(--ws-text-muted)] mt-1 italic">"{item.example_sentence}"</p>
                )}
                <div className="mt-2 text-[11px] font-mono tabular-nums text-[var(--ws-text-muted)]">
                  Mastery {item.mastery_level}/5 · Reviewed {item.review_count}x
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(item.id)}
                className="p-2 rounded-lg text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                aria-label="Delete vocabulary item"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ---------------- CODE INTELLIGENCE ---------------- */
const CodeIntelligence: React.FC<{ onContinueInChat?: (ws: WorkspaceId, text: string) => void }> = ({
  onContinueInChat,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'snippets' | 'architecture' | 'checklist'>('snippets');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('typescript');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const { data: snippetsData } = useQuery({
    queryKey: ['intel-snippets'],
    queryFn: () => apiFetch<{ snippets: CodeSnippet[] }>('/api/intelligence/snippets'),
  });
  const { data: notesData } = useQuery({
    queryKey: ['intel-notes', 'CODE'],
    queryFn: () => apiFetch<{ notes: WorkspaceNote[] }>('/api/intelligence/notes?workspaceId=CODE'),
  });

  const snippets = snippetsData?.snippets || [];
  const wsNotes = (notesData?.notes || []).filter((n) => n.note_type === tab);

  const addSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !code.trim()) return;
    try {
      await apiFetch('/api/intelligence/snippets', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), language, code, notes }),
      });
      setTitle('');
      setCode('');
      setNotes('');
      await queryClient.invalidateQueries({ queryKey: ['intel-snippets'] });
      toast.success('Snippet saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save snippet.');
    }
  };

  const addCodeNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    try {
      await apiFetch('/api/intelligence/notes', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: 'CODE',
          note_type: tab,
          title: noteTitle.trim(),
          content: noteContent.trim(),
        }),
      });
      setNoteTitle('');
      setNoteContent('');
      await queryClient.invalidateQueries({ queryKey: ['intel-notes', 'CODE'] });
      toast.success('Engineering note saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save note.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
          CODE Workspace Intelligence
        </div>
        <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
          Engineering Knowledge Vault
        </h1>
        <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
          Reusable code snippets, architecture decision records, and release checklists.
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {[
            { id: 'snippets', label: `Snippets Library (${snippets.length})` },
            { id: 'architecture', label: 'Architecture Notes' },
            { id: 'checklist', label: 'Dev Checklists' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'snippets' | 'architecture' | 'checklist')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold min-h-[38px] cursor-pointer ${
                tab === t.id
                  ? 'bg-[var(--ws-secondary)] text-white'
                  : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'snippets' ? (
        <>
          <form
            onSubmit={addSnippet}
            className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Snippet title (e.g. Zod Safe Parser)"
                className="sm:col-span-2 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              >
                <option value="typescript">TypeScript</option>
                <option value="tsx">TSX / React</option>
                <option value="sql">SQL</option>
                <option value="bash">Bash</option>
                <option value="python">Python</option>
              </select>
            </div>
            <textarea
              required
              rows={5}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste reusable code snippet..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 font-mono text-xs"
            />
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes or usage tips..."
                className="flex-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Plus className="w-4 h-4" />
                Save Snippet
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {snippets.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{s.title}</h3>
                    {s.notes && <p className="text-xs text-[var(--ws-text-muted)]">{s.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(s.code);
                        setCopiedId(s.id);
                        setTimeout(() => setCopiedId(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--ws-border)] text-xs cursor-pointer"
                    >
                      {copiedId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === s.id ? 'Copied' : 'Copy'}
                    </button>
                    {onContinueInChat && (
                      <button
                        type="button"
                        onClick={() =>
                          onContinueInChat('CODE', `Review and optimize this ${s.language} snippet (${s.title}):\n\`\`\`${s.language}\n${s.code}\n\`\`\``)
                        }
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                      >
                        Analyze
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/intelligence/snippets/${s.id}`, { method: 'DELETE' });
                        await queryClient.invalidateQueries({ queryKey: ['intel-snippets'] });
                      }}
                      className="p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer"
                      aria-label="Delete snippet"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <CodeHighlight code={s.code} language={s.language} />
              </div>
            ))}
          </div>
        </>
      ) : (
        <WorkspaceNoteSection
          workspaceId="CODE"
          noteType={tab}
          titlePlaceholder={tab === 'architecture' ? 'ADR / Architecture topic...' : 'Checklist title...'}
          contentPlaceholder={tab === 'architecture' ? 'Decision context, trade-offs, and invariants...' : '- [ ] Check schema\n- [ ] Run tests...'}
          noteTitle={noteTitle}
          setNoteTitle={setNoteTitle}
          noteContent={noteContent}
          setNoteContent={setNoteContent}
          onSubmit={addCodeNote}
          notes={wsNotes}
          onDelete={async (id) => {
            await apiFetch(`/api/intelligence/notes/${id}`, { method: 'DELETE' });
            await queryClient.invalidateQueries({ queryKey: ['intel-notes', 'CODE'] });
          }}
        />
      )}
    </div>
  );
};

/* ---------------- BIZ INTELLIGENCE ---------------- */
const BizIntelligence: React.FC<{ onContinueInChat?: (ws: WorkspaceId, text: string) => void }> = ({
  onContinueInChat,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'canvas' | 'idea' | 'market' | 'competitor' | 'financial'>('canvas');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const { data: notesData } = useQuery({
    queryKey: ['intel-notes', 'BIZ'],
    queryFn: () => apiFetch<{ notes: WorkspaceNote[] }>('/api/intelligence/notes?workspaceId=BIZ'),
  });
  const allNotes = notesData?.notes || [];
  const canvasNotes = allNotes.filter((n) => n.note_type === 'canvas');
  const tabNotes = allNotes.filter((n) => n.note_type === tab);

  const upsertCanvasBlock = async (block: string, content: string) => {
    const existing = canvasNotes.find((n) => n.title === block);
    if (existing) {
      await apiFetch(`/api/intelligence/notes/${existing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      });
    } else {
      await apiFetch('/api/intelligence/notes', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: 'BIZ', note_type: 'canvas', title: block, content }),
      });
    }
    await queryClient.invalidateQueries({ queryKey: ['intel-notes', 'BIZ'] });
    toast.success(`${block} saved.`);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    await apiFetch('/api/intelligence/notes', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: 'BIZ',
        note_type: tab,
        title: noteTitle.trim(),
        content: noteContent.trim(),
      }),
    });
    setNoteTitle('');
    setNoteContent('');
    await queryClient.invalidateQueries({ queryKey: ['intel-notes', 'BIZ'] });
    toast.success('Business note saved.');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
              BIZ Workspace Intelligence
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
              Venture Strategy & Canvas
            </h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
              Business Model Canvas, startup ideas, market sizing, competitor tracking, and unit economics.
            </p>
          </div>
          {onContinueInChat && (
            <button
              type="button"
              onClick={() =>
                onContinueInChat(
                  'BIZ',
                  `Critique my current Business Model Canvas:\n${canvasNotes.map((c) => `- ${c.title}: ${c.content}`).join('\n')}`,
                )
              }
              className="rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              Stress-Test Canvas in Chat
            </button>
          )}
        </div>

        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'canvas', label: 'Business Model Canvas' },
            { id: 'idea', label: 'Startup Ideas' },
            { id: 'market', label: 'Market Notes' },
            { id: 'competitor', label: 'Competitor Notes' },
            { id: 'financial', label: 'Financial & Unit Econ' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap min-h-[38px] cursor-pointer ${
                tab === t.id
                  ? 'bg-[var(--ws-secondary)] text-white'
                  : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'canvas' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {BMC_BLOCKS.map((block) => {
            const existing = canvasNotes.find((n) => n.title === block);
            return (
              <CanvasBlockCard
                key={block}
                title={block}
                initialContent={existing?.content || ''}
                onSave={(val) => upsertCanvasBlock(block, val)}
              />
            );
          })}
        </div>
      ) : (
        <WorkspaceNoteSection
          workspaceId="BIZ"
          noteType={tab}
          titlePlaceholder={`New ${tab} entry title...`}
          contentPlaceholder="Key assumptions, numbers, risks, or positioning details..."
          noteTitle={noteTitle}
          setNoteTitle={setNoteTitle}
          noteContent={noteContent}
          setNoteContent={setNoteContent}
          onSubmit={handleAddNote}
          notes={tabNotes}
          onDelete={async (id) => {
            await apiFetch(`/api/intelligence/notes/${id}`, { method: 'DELETE' });
            await queryClient.invalidateQueries({ queryKey: ['intel-notes', 'BIZ'] });
          }}
        />
      )}
    </div>
  );
};

const CanvasBlockCard: React.FC<{
  title: string;
  initialContent: string;
  onSave: (val: string) => Promise<void>;
}> = ({ title, initialContent, onSave }) => {
  const [value, setValue] = useState(initialContent);
  const [saving, setSaving] = useState(false);

  return (
    <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex flex-col gap-2.5 shadow-[var(--ws-shadow-sm)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{title}</h3>
        <button
          type="button"
          disabled={saving || value === initialContent}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave(value);
            } finally {
              setSaving(false);
            }
          }}
          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)] disabled:opacity-40 cursor-pointer"
        >
          {saving ? 'Saving' : 'Save'}
        </button>
      </div>
      <textarea
        rows={4}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={`Define ${title.toLowerCase()}...`}
        className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-2.5 text-xs text-[var(--ws-text)]"
      />
    </div>
  );
};

/* ---------------- RESEARCH INTELLIGENCE ---------------- */
const ResearchIntelligence: React.FC<{ onContinueInChat?: (ws: WorkspaceId, text: string) => void }> = ({
  onContinueInChat,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('');
  const [colTitle, setColTitle] = useState('');
  const [colDesc, setColDesc] = useState('');

  const [srcTitle, setSrcTitle] = useState('');
  const [srcAuthor, setSrcAuthor] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcCred, setSrcCred] = useState('');
  const [srcAnnotation, setSrcAnnotation] = useState('');
  const [srcCitation, setSrcCitation] = useState('');

  const { data: colData } = useQuery({
    queryKey: ['intel-collections'],
    queryFn: () => apiFetch<{ collections: ResearchCollection[] }>('/api/intelligence/collections'),
  });
  const { data: srcData } = useQuery({
    queryKey: ['intel-sources', selectedCollectionId],
    queryFn: () =>
      apiFetch<{ sources: ResearchSource[] }>(
        selectedCollectionId
          ? `/api/intelligence/sources?collectionId=${selectedCollectionId}`
          : '/api/intelligence/sources',
      ),
  });

  const collections = colData?.collections || [];
  const sources = srcData?.sources || [];

  const createCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;
    await apiFetch('/api/intelligence/collections', {
      method: 'POST',
      body: JSON.stringify({ title: colTitle.trim(), description: colDesc.trim() }),
    });
    setColTitle('');
    setColDesc('');
    await queryClient.invalidateQueries({ queryKey: ['intel-collections'] });
    toast.success('Research collection created.');
  };

  const createSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcTitle.trim()) return;
    await apiFetch('/api/intelligence/sources', {
      method: 'POST',
      body: JSON.stringify({
        collection_id: selectedCollectionId || null,
        title: srcTitle.trim(),
        author: srcAuthor.trim(),
        source_url: srcUrl.trim(),
        credibility_note: srcCred.trim(),
        annotation: srcAnnotation.trim(),
        citation_text: srcCitation.trim(),
      }),
    });
    setSrcTitle('');
    setSrcAuthor('');
    setSrcUrl('');
    setSrcCred('');
    setSrcAnnotation('');
    setSrcCitation('');
    await queryClient.invalidateQueries({ queryKey: ['intel-sources', selectedCollectionId] });
    toast.success('Source saved with citation & credibility note.');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
              RESEARCH Workspace Intelligence
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
              Collections, Sources & Citations
            </h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
              Organize research topics, evaluate source credibility, annotate evidence, and store formatted citations.
            </p>
          </div>
          {onContinueInChat && sources.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onContinueInChat(
                  'RESEARCH',
                  `Synthesize these verified research sources:\n${sources
                    .slice(0, 6)
                    .map((s) => `- ${s.title} (${s.author || 'Unknown'}): ${s.annotation || s.credibility_note}`)
                    .join('\n')}`,
                )
              }
              className="rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              Synthesize in Research Chat
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Collections sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={createCollection} className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ws-text-muted)] flex items-center gap-1.5">
              <FolderPlus className="w-3.5 h-3.5" /> New Research Collection
            </div>
            <input
              type="text"
              required
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              placeholder="Collection title"
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[38px]"
            />
            <input
              type="text"
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Scope or hypothesis..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-xs min-h-[36px]"
            />
            <button
              type="submit"
              className="w-full rounded-xl py-2 min-h-[38px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              Create Collection
            </button>
          </form>

          <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-2 space-y-1">
            <button
              type="button"
              onClick={() => setSelectedCollectionId('')}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedCollectionId === ''
                  ? 'bg-[var(--ws-secondary)] text-white'
                  : 'hover:bg-[var(--ws-surface-muted)]'
              }`}
            >
              All Sources
            </button>
            {collections.map((c) => (
              <div key={c.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedCollectionId(c.id)}
                  className={`flex-1 text-left px-3 py-2 rounded-xl text-xs cursor-pointer ${
                    selectedCollectionId === c.id
                      ? 'bg-[var(--ws-secondary)] text-white font-semibold'
                      : 'hover:bg-[var(--ws-surface-muted)]'
                  }`}
                >
                  <div className="truncate">{c.title}</div>
                  {c.description && <div className="text-[10px] opacity-75 truncate">{c.description}</div>}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/intelligence/collections/${c.id}`, { method: 'DELETE' });
                    if (selectedCollectionId === c.id) setSelectedCollectionId('');
                    await queryClient.invalidateQueries({ queryKey: ['intel-collections'] });
                  }}
                  className="p-2 text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer"
                  aria-label="Delete collection"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Sources & Annotations */}
        <div className="lg:col-span-8 space-y-4">
          <form onSubmit={createSource} className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
              Add Source, Credibility & Citation
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={srcTitle}
                onChange={(e) => setSrcTitle(e.target.value)}
                placeholder="Paper / Article / Report title"
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
              <input
                type="text"
                value={srcAuthor}
                onChange={(e) => setSrcAuthor(e.target.value)}
                placeholder="Author / Institution & Year"
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
              <input
                type="text"
                value={srcUrl}
                onChange={(e) => setSrcUrl(e.target.value)}
                placeholder="URL or DOI"
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
              <input
                type="text"
                value={srcCred}
                onChange={(e) => setSrcCred(e.target.value)}
                placeholder="Credibility note (peer-reviewed, primary data, bias...)"
                className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
              />
            </div>
            <textarea
              rows={2}
              value={srcAnnotation}
              onChange={(e) => setSrcAnnotation(e.target.value)}
              placeholder="Document annotation, verified findings, and evidence notes..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-xs"
            />
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={srcCitation}
                onChange={(e) => setSrcCitation(e.target.value)}
                placeholder="Formatted citation (APA / IEEE / BibTeX)"
                className="flex-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-xs min-h-[40px]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Plus className="w-4 h-4" />
                Save Source
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {sources.map((src) => (
              <div
                key={src.id}
                className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{src.title}</h3>
                    <div className="text-xs text-[var(--ws-text-muted)]">
                      {src.author || 'Author unspecified'}
                      {src.credibility_note ? ` · Credibility: ${src.credibility_note}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/intelligence/sources/${src.id}`, { method: 'DELETE' });
                      await queryClient.invalidateQueries({ queryKey: ['intel-sources', selectedCollectionId] });
                    }}
                    className="p-1.5 text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                    aria-label="Delete source"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {src.annotation && <p className="text-xs text-[var(--ws-text)] leading-relaxed">{src.annotation}</p>}
                {src.citation_text && (
                  <div className="rounded-lg bg-[var(--ws-surface-muted)] p-2.5 text-[11px] font-mono text-[var(--ws-text-muted)] flex items-start gap-2">
                    <Quote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--ws-secondary)]" />
                    <span className="break-all">{src.citation_text}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- SHARED WORKSPACE NOTE LIST ---------------- */
const WorkspaceNoteSection: React.FC<{
  workspaceId: WorkspaceId;
  noteType: string;
  titlePlaceholder: string;
  contentPlaceholder: string;
  noteTitle: string;
  setNoteTitle: (v: string) => void;
  noteContent: string;
  setNoteContent: (v: string) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  notes: WorkspaceNote[];
  onDelete: (id: string) => Promise<void>;
}> = ({
  titlePlaceholder,
  contentPlaceholder,
  noteTitle,
  setNoteTitle,
  noteContent,
  setNoteContent,
  onSubmit,
  notes,
  onDelete,
}) => (
  <div className="space-y-4">
    <form onSubmit={onSubmit} className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-3">
      <input
        type="text"
        required
        value={noteTitle}
        onChange={(e) => setNoteTitle(e.target.value)}
        placeholder={titlePlaceholder}
        className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm min-h-[40px]"
      />
      <textarea
        rows={4}
        value={noteContent}
        onChange={(e) => setNoteContent(e.target.value)}
        placeholder={contentPlaceholder}
        className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3 text-sm"
      />
      <div className="flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
        >
          <Plus className="w-4 h-4" />
          Save Note
        </button>
      </div>
    </form>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {notes.map((n) => (
        <div
          key={n.id}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-[var(--ws-text)]">{n.title}</h3>
            <p className="mt-1 text-xs text-[var(--ws-text-muted)] whitespace-pre-wrap">{n.content}</p>
          </div>
          <button
            type="button"
            onClick={() => onDelete(n.id)}
            className="p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
            aria-label="Delete note"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  </div>
);
