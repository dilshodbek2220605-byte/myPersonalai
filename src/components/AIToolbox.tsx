import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookmarkPlus,
  Briefcase,
  Bug,
  Check,
  Code2,
  Copy,
  Database,
  FileSearch,
  FileText,
  GraduationCap,
  Languages,
  Mail,
  MessageSquare,
  PenTool,
  Play,
  Search,
  Sparkles,
  SpellCheck,
  Wand2,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { RoutingMode, WorkspaceId } from '../types/kyvra';
import { CodeHighlight } from './ui/CodeHighlight';
import { useToast } from './ui/Toast';

interface ToolboxTool {
  id: string;
  name: string;
  category: 'Writing & Language' | 'Engineering' | 'Business & Strategy' | 'Research & Study';
  workspaceId: WorkspaceId;
  description: string;
  defaultRouting: RoutingMode;
  placeholder: string;
  systemDirective: string;
  options?: { label: string; choices: string[] };
  icon: React.ComponentType<{ className?: string }>;
}

const TOOLBOX_TOOLS: ToolboxTool[] = [
  {
    id: 'text-improver',
    name: 'Text Improver',
    category: 'Writing & Language',
    workspaceId: 'ENG',
    description: 'Refine clarity, flow, conciseness, and vocabulary without losing your voice.',
    defaultRouting: 'fast',
    placeholder: 'Paste text to polish...',
    systemDirective: 'Improve the clarity, rhythm, and precision of the following text. Provide the polished version first, followed by 3 concise improvement notes.',
    options: { label: 'Tone', choices: ['Professional', 'Concise & Direct', 'Academic', 'Persuasive', 'Conversational'] },
    icon: Sparkles,
  },
  {
    id: 'text-summarizer',
    name: 'Text Summarizer',
    category: 'Research & Study',
    workspaceId: 'RESEARCH',
    description: 'Distill long passages into an executive brief and actionable takeaways.',
    defaultRouting: 'fast',
    placeholder: 'Paste article, transcript, or notes...',
    systemDirective: 'Summarize this text accurately without inventing facts. Deliver a 2-sentence abstract, 5 bullet takeaways, and key entities.',
    options: { label: 'Format', choices: ['Executive Brief', 'Bullet Takeaways', 'One-Paragraph TL;DR'] },
    icon: FileText,
  },
  {
    id: 'translator',
    name: 'Translator',
    category: 'Writing & Language',
    workspaceId: 'ENG',
    description: 'High-accuracy translation preserving idioms, technical terms, and register.',
    defaultRouting: 'fast',
    placeholder: 'Enter text to translate...',
    systemDirective: 'Translate accurately while preserving nuance, idioms, and formatting. Offer 1 natural alternative phrasing if applicable.',
    options: { label: 'Target Language', choices: ['English → Uzbek', 'Uzbek → English', 'English → Russian', 'English → Spanish', 'Auto-Detect → English'] },
    icon: Languages,
  },
  {
    id: 'grammar-checker',
    name: 'Grammar Checker',
    category: 'Writing & Language',
    workspaceId: 'ENG',
    description: 'Catch grammar, tense, punctuation, and preposition issues with clear rules.',
    defaultRouting: 'fast',
    placeholder: 'Paste sentences or paragraph to inspect...',
    systemDirective: 'Check grammar, syntax, and punctuation. Return the corrected version first, then explain each correction clearly.',
    options: { label: 'Strictness', choices: ['Standard', 'IELTS / Academic', 'Native Fluency'] },
    icon: SpellCheck,
  },
  {
    id: 'code-explainer',
    name: 'Code Explainer',
    category: 'Engineering',
    workspaceId: 'CODE',
    description: 'Line-by-line control flow breakdown, time/space complexity, and edge cases.',
    defaultRouting: 'auto',
    placeholder: 'Paste code snippet or function...',
    systemDirective: 'Explain how this code works step by step, analyze time/space complexity, and list hidden edge cases or side effects.',
    options: { label: 'Depth', choices: ['Concise Overview', 'Deep Architecture Walkthrough', 'Beginner-Friendly'] },
    icon: Code2,
  },
  {
    id: 'code-reviewer',
    name: 'Code Reviewer',
    category: 'Engineering',
    workspaceId: 'CODE',
    description: 'Audit security, types, performance, error handling, and maintainability.',
    defaultRouting: 'power',
    placeholder: 'Paste component, API handler, or diff...',
    systemDirective: 'Perform a senior-engineer code review covering correctness, security vulnerabilities, race conditions, and concrete refactoring suggestions.',
    options: { label: 'Focus', choices: ['All Checks', 'Security & Auth', 'Performance', 'Clean Architecture'] },
    icon: Wand2,
  },
  {
    id: 'bug-analyzer',
    name: 'Bug Analyzer',
    category: 'Engineering',
    workspaceId: 'CODE',
    description: 'Diagnose stack traces, runtime exceptions, and supply exact root-cause fixes.',
    defaultRouting: 'power',
    placeholder: 'Paste error message, stack trace, and code context...',
    systemDirective: 'Identify the root cause of this bug, explain why it occurs, and provide the exact minimal patch to resolve it.',
    options: { label: 'Environment', choices: ['TypeScript / React', 'Node.js / Express', 'SQL / Database', 'Browser / PWA'] },
    icon: Bug,
  },
  {
    id: 'sql-generator',
    name: 'SQL Generator',
    category: 'Engineering',
    workspaceId: 'CODE',
    description: 'Write safe, indexed SQL queries, migrations, and RLS policies from plain English.',
    defaultRouting: 'power',
    placeholder: 'Describe your tables and desired query or schema...',
    systemDirective: 'Generate clean, parameterized, production-safe SQL with helpful indexes and brief explanation of query behavior.',
    options: { label: 'Dialect', choices: ['PostgreSQL (Supabase)', 'SQLite', 'MySQL'] },
    icon: Database,
  },
  {
    id: 'business-idea-analyzer',
    name: 'Business Idea Analyzer',
    category: 'Business & Strategy',
    workspaceId: 'BIZ',
    description: 'Stress-test venture concepts across problem urgency, moat, GTM, and risks.',
    defaultRouting: 'power',
    placeholder: 'Describe your startup idea, target user, and pricing idea...',
    systemDirective: 'Evaluate this business idea objectively across problem severity, ICP clarity, competitive moat, monetization viability, and top 3 execution risks.',
    options: { label: 'Stage', choices: ['Pre-Seed Validation', 'MVP Launch', 'Growth / Scaling'] },
    icon: Briefcase,
  },
  {
    id: 'business-plan-generator',
    name: 'Business Plan Generator',
    category: 'Business & Strategy',
    workspaceId: 'BIZ',
    description: 'Draft structured lean business plans, revenue logic, and 90-day milestones.',
    defaultRouting: 'power',
    placeholder: 'Enter business concept, geography, and constraints...',
    systemDirective: 'Generate a concise, investor-ready lean business plan covering Value Proposition, Customer Segments, Revenue Model, Cost Structure, GTM Channels, and 90-Day Milestones.',
    options: { label: 'Horizon', choices: ['90-Day Launch Plan', '12-Month Operating Plan'] },
    icon: Briefcase,
  },
  {
    id: 'research-summarizer',
    name: 'Research Summarizer',
    category: 'Research & Study',
    workspaceId: 'RESEARCH',
    description: 'Extract hypothesis, methodology, empirical findings, and limitations.',
    defaultRouting: 'power',
    placeholder: 'Paste research paper excerpt, abstract, or findings...',
    systemDirective: 'Synthesize this research material into: Core Thesis, Methodology, Verified Findings, Limitations, and Open Questions. Never fabricate citations.',
    options: { label: 'Output Style', choices: ['Structured Evidence Brief', 'Literature Matrix Entry'] },
    icon: FileSearch,
  },
  {
    id: 'document-analyzer',
    name: 'Document Analyzer',
    category: 'Research & Study',
    workspaceId: 'RESEARCH',
    description: 'Surface obligations, risks, key figures, and contradictions in documents.',
    defaultRouting: 'power',
    placeholder: 'Paste contract, spec, report, or policy excerpt...',
    systemDirective: 'Analyze this document carefully. Extract key obligations, dates/metrics, potential ambiguities or risks, and recommended follow-up questions.',
    options: { label: 'Lens', choices: ['General Synthesis', 'Risk & Ambiguity Audit', 'Action Items Extraction'] },
    icon: FileText,
  },
  {
    id: 'email-draft-assistant',
    name: 'Email Draft Assistant',
    category: 'Writing & Language',
    workspaceId: 'BIZ',
    description: 'Compose crisp, persuasive outreach, follow-up, or stakeholder emails.',
    defaultRouting: 'fast',
    placeholder: 'Who is the recipient and what is the goal of the email?',
    systemDirective: 'Draft a clear, high-impact email with 2 subject line options, concise body, and a specific call to action.',
    options: { label: 'Tone', choices: ['Executive & Crisp', 'Warm Follow-up', 'Cold Outreach', 'Apology / Escalation'] },
    icon: Mail,
  },
  {
    id: 'study-plan-generator',
    name: 'Study Plan Generator',
    category: 'Research & Study',
    workspaceId: 'ENG',
    description: 'Turn learning goals into realistic weekly drills and spaced-practice blocks.',
    defaultRouting: 'auto',
    placeholder: 'What skill/exam are you preparing for and how many hours/week?',
    systemDirective: 'Build a realistic, milestone-based study plan broken down into daily/weekly practice sessions and measurable checkpoints.',
    options: { label: 'Duration', choices: ['7-Day Sprint', '30-Day Mastery Plan', '12-Week Curriculum'] },
    icon: GraduationCap,
  },
  {
    id: 'content-generator',
    name: 'Content Generator',
    category: 'Business & Strategy',
    workspaceId: 'BIZ',
    description: 'Create structured posts, launch announcements, and technical explainers.',
    defaultRouting: 'auto',
    placeholder: 'Topic, target audience, and key message...',
    systemDirective: 'Create engaging, high-signal content tailored to the requested format without fluff or generic clichés.',
    options: { label: 'Channel', choices: ['LinkedIn Post', 'Technical Blog Outline', 'Product Launch Note', 'X Thread'] },
    icon: PenTool,
  },
  {
    id: 'prompt-optimizer',
    name: 'Prompt Optimizer',
    category: 'Engineering',
    workspaceId: 'CODE',
    description: 'Transform rough ideas into structured, reusable prompts with {{variables}}.',
    defaultRouting: 'fast',
    placeholder: 'Paste a rough prompt or describe what you want an AI to do...',
    systemDirective: 'Rewrite and optimize this prompt into a structured template using Role, Context, Constraints, Output Format, and {{variable}} placeholders.',
    options: { label: 'Target', choices: ['General Reusable Template', 'Strict JSON / Code Output', 'Analytical Research'] },
    icon: Wand2,
  },
];

interface AIToolboxProps {
  activeWorkspace: WorkspaceId;
  onContinueInChat: (ws: WorkspaceId, seedText: string) => void;
}

export const AIToolbox: React.FC<AIToolboxProps> = ({ activeWorkspace, onContinueInChat }) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedToolId, setSelectedToolId] = useState<string>(TOOLBOX_TOOLS[0].id);
  const [input, setInput] = useState('');
  const [optionValue, setOptionValue] = useState(TOOLBOX_TOOLS[0].options?.choices[0] || '');
  const [routingMode, setRoutingMode] = useState<RoutingMode>(TOOLBOX_TOOLS[0].defaultRouting);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [output, setOutput] = useState<{
    text: string;
    modelIdentifier: string;
    group: string;
    latencyMs: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedTool = useMemo(
    () => TOOLBOX_TOOLS.find((t) => t.id === selectedToolId) || TOOLBOX_TOOLS[0],
    [selectedToolId],
  );

  const visibleTools = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return TOOLBOX_TOOLS.filter((tool) => {
      if (categoryFilter !== 'All' && tool.category !== categoryFilter) return false;
      if (q && !tool.name.toLowerCase().includes(q) && !tool.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [categoryFilter, searchTerm]);

  const handleSelectTool = (tool: ToolboxTool) => {
    setSelectedToolId(tool.id);
    setRoutingMode(tool.defaultRouting);
    setOptionValue(tool.options?.choices[0] || '');
    setError('');
    setOutput(null);
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    setLoading(true);
    setError('');
    try {
      const optionClause = selectedTool.options && optionValue ? `\n[${selectedTool.options.label}: ${optionValue}]` : '';
      const res = await apiFetch<{
        text: string;
        modelIdentifier: string;
        group: string;
        latencyMs: number;
      }>('/api/workspace/assist', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: selectedTool.workspaceId || activeWorkspace,
          moduleId: `toolbox:${selectedTool.id}`,
          prompt: `${selectedTool.systemDirective}${optionClause}\n\n${input.trim()}`,
          routingMode,
        }),
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Toolbox request failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToMemory = async () => {
    if (!output) return;
    try {
      await apiFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: selectedTool.workspaceId,
          category: selectedTool.workspaceId === 'ENG' ? 'vocabulary' : selectedTool.workspaceId === 'RESEARCH' ? 'research' : 'project',
          title: `${selectedTool.name}: ${input.trim().slice(0, 48)}`,
          content: output.text.slice(0, 2000),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['memories', selectedTool.workspaceId] });
      toast.success(`Saved to ${selectedTool.workspaceId} memory.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save to memory.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
              KYVRA 2.0 · 16 Real AI Utilities
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ws-text)]">
              Personal AI Toolbox
            </h1>
            <p className="mt-1 text-sm text-[var(--ws-text-muted)]">
              Purpose-built AI instruments connected directly to the KYVRA Gateway.
            </p>
          </div>
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-[var(--ws-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter 16 tools..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] pl-9 pr-3 py-2 text-sm text-[var(--ws-text)] min-h-[42px]"
            />
          </div>
        </div>

        {/* Category Filter */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {['All', 'Writing & Language', 'Engineering', 'Business & Strategy', 'Research & Study'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors min-h-[36px] ${
                categoryFilter === cat
                  ? 'bg-[var(--ws-secondary)] text-white'
                  : 'bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)] hover:text-[var(--ws-text)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Tool Grid + Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Tool Cards */}
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 max-h-[68vh] lg:overflow-y-auto pr-0.5">
          {visibleTools.map((tool) => {
            const Icon = tool.icon;
            const active = tool.id === selectedTool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleSelectTool(tool)}
                className={`w-full text-left rounded-xl border p-3.5 min-h-[64px] transition-all cursor-pointer flex items-start gap-3 ${
                  active
                    ? 'border-[var(--ws-secondary)] bg-[var(--ws-secondary-soft)] shadow-xs'
                    : 'border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-muted)]'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    active ? 'bg-[var(--ws-secondary)] text-white' : 'bg-[var(--ws-surface-muted)] text-[var(--ws-secondary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--ws-text)] truncate">{tool.name}</span>
                    <span className="text-[10px] font-mono text-[var(--ws-text-muted)] shrink-0">
                      {tool.workspaceId}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ws-text-muted)] line-clamp-2">{tool.description}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Tool Runner */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 shadow-[var(--ws-shadow-sm)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[var(--ws-text-muted)]">
                  {selectedTool.category} · {selectedTool.workspaceId}
                </div>
                <h2 className="mt-0.5 font-display text-lg font-bold text-[var(--ws-text)]">
                  {selectedTool.name}
                </h2>
                <p className="text-xs text-[var(--ws-text-muted)] mt-0.5">{selectedTool.description}</p>
              </div>
              <div className="flex items-center p-0.5 rounded-lg bg-[var(--ws-surface-muted)] border border-[var(--ws-border)]">
                {(['auto', 'fast', 'power'] as RoutingMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRoutingMode(m)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase cursor-pointer ${
                      routingMode === m ? 'bg-[var(--ws-secondary)] text-white' : 'text-[var(--ws-text-muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleRun} className="mt-4 space-y-3">
              {selectedTool.options && (
                <div>
                  <label className="block text-xs font-medium text-[var(--ws-text-muted)] mb-1">
                    {selectedTool.options.label}
                  </label>
                  <select
                    value={optionValue}
                    onChange={(e) => setOptionValue(e.target.value)}
                    className="w-full sm:w-auto min-w-[220px] rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
                  >
                    {selectedTool.options.choices.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={6}
                placeholder={selectedTool.placeholder}
                className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3.5 text-sm text-[var(--ws-text)] placeholder:text-[var(--ws-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-secondary)]"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!input.trim() || loading}
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                >
                  <Play className="w-4 h-4" />
                  {loading ? 'Running Tool...' : `Run ${selectedTool.name}`}
                </button>
              </div>
            </form>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {output && (
            <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4 shadow-[var(--ws-shadow-sm)]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ws-border)]">
                <div className="text-xs font-mono tabular-nums text-[var(--ws-text-muted)]">
                  {output.group} · {output.modelIdentifier} · {output.latencyMs}ms
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(output.text);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveToMemory}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save to Memory
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onContinueInChat(
                        selectedTool.workspaceId,
                        `Follow up on ${selectedTool.name}:\n\n${output.text.slice(0, 1400)}`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Continue in Chat
                  </button>
                </div>
              </div>

              <div className="prose prose-sm dark:prose-invert max-w-none break-words">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    code: ({ className, children }) => {
                      const match = /language-(\w+)/.exec(className || '');
                      const raw = String(children || '').replace(/\n$/, '');
                      if (!className && !raw.includes('\n')) {
                        return (
                          <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[13px]">
                            {children}
                          </code>
                        );
                      }
                      return <CodeHighlight code={raw} language={match?.[1] || 'text'} />;
                    },
                  }}
                >
                  {output.text}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
