import type { WorkspaceId } from '../types/kyvra';

export interface WorkspaceModuleDef {
  id: string;
  label: string;
  shortDesc: string;
  mode: 'overview' | 'chat' | 'tool' | 'projects' | 'tasks' | 'files' | 'analytics' | 'saved' | 'wordbook';
  defaultPrompt: string;
  inputPlaceholder: string;
  routingHint: 'auto' | 'fast' | 'power';
  fields?: Array<{ name: string; label: string; placeholder: string; type?: 'text' | 'select'; options?: string[] }>;
}

export interface WorkspaceConfig {
  id: WorkspaceId;
  code: WorkspaceId;
  name: string;
  tagline: string;
  ratioSummary: string;
  modules: WorkspaceModuleDef[];
}

export const WORKSPACE_CONFIGS: Record<WorkspaceId, WorkspaceConfig> = {
  ENG: {
    id: 'ENG',
    code: 'ENG',
    name: 'English Workspace',
    tagline: 'Structured fluency, grammar clarity, and English-Uzbek mastery.',
    ratioSummary: '70% Light Cyan & White · 20% Purple · 10% Vivid Pink',
    modules: [
      { id: 'overview', label: 'Overview Dashboard', shortDesc: 'Learning progress, active study tasks, and quick drills.', mode: 'overview', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'teacher', label: 'AI English Teacher', shortDesc: 'Interactive level-adapted tutoring and explanations.', mode: 'chat', defaultPrompt: 'Act as my English tutor. Assess my sentence and explain improvements clearly.', inputPlaceholder: 'Ask your AI English Teacher anything...', routingHint: 'auto' },
      { id: 'homework', label: 'Homework Assistant', shortDesc: 'Step-by-step guidance on English exercises.', mode: 'tool', defaultPrompt: 'Help me solve and understand this English homework exercise step by step without skipping the rules:', inputPlaceholder: 'Paste your English homework exercise or questions...', routingHint: 'power', fields: [{ name: 'level', label: 'Level', placeholder: 'B2', type: 'select', options: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] }] },
      { id: 'vocabulary', label: 'Vocabulary Trainer', shortDesc: 'Contextual examples, collocations, and active recall drills.', mode: 'tool', defaultPrompt: 'Teach me these words with IPA pronunciation, Uzbek equivalents, 2 natural sentences, and a quick quiz:', inputPlaceholder: 'Enter target words or topic (e.g., academic writing verbs)...', routingHint: 'fast' },
      { id: 'wordbook', label: 'Personal Wordbook', shortDesc: 'Saved vocabulary and personal EN-UZ word entries.', mode: 'wordbook', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'grammar', label: 'Grammar Assistant', shortDesc: 'Clear rule breakdowns and mistake correction.', mode: 'tool', defaultPrompt: 'Analyze the grammar in the text below, correct errors, and explain every rule clearly:', inputPlaceholder: 'Paste sentences or ask a grammar question...', routingHint: 'power' },
      { id: 'speaking', label: 'Speaking Practice', shortDesc: 'Roleplay prompts, IELTS cues, and natural phrasing.', mode: 'tool', defaultPrompt: 'Generate a realistic speaking practice dialogue with follow-up questions and Band 8 sample phrases on:', inputPlaceholder: 'Topic or scenario (e.g., job interview, IELTS Part 2)...', routingHint: 'auto' },
      { id: 'writing', label: 'Writing Assistant', shortDesc: 'Essay critique, tone refinement, and coherence polish.', mode: 'tool', defaultPrompt: 'Review my writing for clarity, grammar, lexical variety, and structure. Provide a revised version and bulleted feedback:', inputPlaceholder: 'Paste your paragraph or essay draft...', routingHint: 'power' },
      { id: 'listening', label: 'Listening Practice', shortDesc: 'Dictation scripts, comprehension questions, and idioms.', mode: 'tool', defaultPrompt: 'Create a natural listening passage script with 5 comprehension questions and key idiomatic expressions on:', inputPlaceholder: 'Enter theme or accent context...', routingHint: 'fast' },
      { id: 'reading', label: 'Reading Assistant', shortDesc: 'Passage breakdown, inference checks, and key terms.', mode: 'tool', defaultPrompt: 'Break down this English passage: summarize main arguments, define difficult vocabulary with Uzbek translations, and create 3 comprehension questions:', inputPlaceholder: 'Paste an article or reading passage...', routingHint: 'power' },
      { id: 'translation', label: 'Translation Assistant', shortDesc: 'Nuanced English ↔ Uzbek translation with register notes.', mode: 'tool', defaultPrompt: 'Translate accurately between English and Uzbek, preserving tone, idioms, and offering alternative phrasings:', inputPlaceholder: 'Enter English or Uzbek text to translate...', routingHint: 'fast', fields: [{ name: 'direction', label: 'Direction', placeholder: 'EN → UZ', type: 'select', options: ['Auto-Detect', 'English → Uzbek', 'Uzbek → English'] }] },
      { id: 'progress', label: 'My Progress', shortDesc: 'Real learning session telemetry and completed study goals.', mode: 'analytics', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'materials', label: 'Saved Materials', shortDesc: 'Favorite explanations and pinned study guides.', mode: 'saved', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'planner', label: 'Study Planner', shortDesc: 'Structured study milestones and daily practice tasks.', mode: 'tasks', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
    ],
  },
  CODE: {
    id: 'CODE',
    code: 'CODE',
    name: 'Development Workspace',
    tagline: 'Precision architecture, full-stack engineering, and debugging.',
    ratioSummary: '70% Deep Blue · 20% White & Light Blue · 10% Electric Cyan',
    modules: [
      { id: 'overview', label: 'Overview', shortDesc: 'Active repositories, open engineering tasks, and AI usage.', mode: 'overview', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'developer', label: 'AI Developer', shortDesc: 'Multi-turn engineering partner with code formatting.', mode: 'chat', defaultPrompt: '', inputPlaceholder: 'Describe a feature, bug, or architecture problem...', routingHint: 'power' },
      { id: 'generator', label: 'Code Generator', shortDesc: 'Production TypeScript, React, and backend modules.', mode: 'tool', defaultPrompt: 'Generate clean, strongly typed, production-ready code with error handling and brief usage notes for:', inputPlaceholder: 'Specify component, function, language, and requirements...', routingHint: 'power', fields: [{ name: 'stack', label: 'Stack', placeholder: 'TypeScript / React', type: 'select', options: ['TypeScript / React', 'Node.js / Express', 'PostgreSQL / SQL', 'Python / FastAPI'] }] },
      { id: 'debugger', label: 'Debugging Assistant', shortDesc: 'Root-cause trace analysis and targeted patches.', mode: 'tool', defaultPrompt: 'Identify the root cause of this error, explain why it happens, and provide the exact corrected code:', inputPlaceholder: 'Paste stack trace, error logs, and relevant code...', routingHint: 'power' },
      { id: 'explainer', label: 'Code Explainer', shortDesc: 'Line-by-line walkthroughs and complexity analysis.', mode: 'tool', defaultPrompt: 'Explain how this code executes, highlight side effects, time/space complexity, and potential edge cases:', inputPlaceholder: 'Paste code snippet to analyze...', routingHint: 'auto' },
      { id: 'builder', label: 'Project Builder', shortDesc: 'Scaffold full multi-file blueprints and roadmaps.', mode: 'projects', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'architecture', label: 'Architecture Designer', shortDesc: 'System boundaries, queues, scaling, and security patterns.', mode: 'tool', defaultPrompt: 'Design a resilient system architecture covering data flow, storage, auth boundaries, failure modes, and scaling trade-offs for:', inputPlaceholder: 'Describe system requirements and scale targets...', routingHint: 'power' },
      { id: 'database', label: 'Database Assistant', shortDesc: 'Normalized SQL schemas, indexes, and RLS policies.', mode: 'tool', defaultPrompt: 'Design normalized PostgreSQL DDL with UUID keys, indexes, constraints, and Row Level Security policies for:', inputPlaceholder: 'Describe entities and relationships...', routingHint: 'power' },
      { id: 'api', label: 'API Assistant', shortDesc: 'REST/SSE contracts, Zod schemas, and auth headers.', mode: 'tool', defaultPrompt: 'Design REST API endpoints with Zod request/response validation, status codes, and security checks for:', inputPlaceholder: 'Describe API resources and operations...', routingHint: 'power' },
      { id: 'github', label: 'GitHub Integration', shortDesc: 'PR review checklists, commit hygiene, and CI workflows.', mode: 'tool', defaultPrompt: 'Generate a thorough GitHub PR review checklist, diff analysis, or GitHub Actions CI workflow for:', inputPlaceholder: 'Paste diff, repo workflow goal, or PR description...', routingHint: 'power' },
      { id: 'docs', label: 'Documentation Generator', shortDesc: 'Clean READMEs, OpenAPI specs, and architecture docs.', mode: 'tool', defaultPrompt: 'Write clear, concise developer documentation (overview, setup, API reference, examples) for:', inputPlaceholder: 'Paste module code or feature spec...', routingHint: 'auto' },
      { id: 'history', label: 'Project History', shortDesc: 'Search past technical conversations and solutions.', mode: 'saved', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'knowledge', label: 'Technical Knowledge Base', shortDesc: 'Pinned engineering standards and workspace memories.', mode: 'wordbook', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'tasks', label: 'Development Tasks', shortDesc: 'Engineering sprints, subtasks, and priority tracking.', mode: 'tasks', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
    ],
  },
  BIZ: {
    id: 'BIZ',
    code: 'BIZ',
    name: 'Business Workspace',
    tagline: 'Venture strategy, unit economics, and market execution.',
    ratioSummary: '70% White & Lavender · 20% Royal Purple · 10% Turquoise',
    modules: [
      { id: 'overview', label: 'Overview', shortDesc: 'Venture pipeline, strategic tasks, and executive metrics.', mode: 'overview', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'ideas', label: 'Startup Idea Generator', shortDesc: 'Problem-first venture concepts and wedge validation.', mode: 'tool', defaultPrompt: 'Generate 3 high-conviction startup concepts in this domain with problem statement, target buyer, wedge, and monetization model:', inputPlaceholder: 'Industry, trend, or problem area...', routingHint: 'power' },
      { id: 'market', label: 'Market Research', shortDesc: 'TAM/SAM/SOM sizing assumptions and market dynamics.', mode: 'tool', defaultPrompt: 'Conduct a structured market analysis covering buyer segments, demand drivers, bottom-up sizing assumptions, and adoption barriers for:', inputPlaceholder: 'Describe target market and geography...', routingHint: 'power' },
      { id: 'competitors', label: 'Competitor Analysis', shortDesc: 'Positioning matrix, moats, and differentiation gaps.', mode: 'tool', defaultPrompt: 'Map the competitive landscape, pricing tiers, strengths, weaknesses, and defensible differentiation opportunities for:', inputPlaceholder: 'Product category and known competitors...', routingHint: 'power' },
      { id: 'plan', label: 'Business Plan Builder', shortDesc: 'Executive brief, operating model, and milestones.', mode: 'chat', defaultPrompt: '', inputPlaceholder: 'Collaborate on your business plan...', routingHint: 'power' },
      { id: 'finance', label: 'Financial Analysis', shortDesc: 'Unit economics, CAC/LTV, burn rate, and sensitivity.', mode: 'tool', defaultPrompt: 'Analyze unit economics (gross margin, CAC, LTV, payback period, break-even) and flag key financial risks for:', inputPlaceholder: 'Enter pricing, COGS, acquisition cost, and churn assumptions...', routingHint: 'power' },
      { id: 'marketing', label: 'Marketing Strategy', shortDesc: 'Acquisition channels, positioning, and launch funnels.', mode: 'tool', defaultPrompt: 'Build a pragmatic 90-day GTM and marketing strategy with channel experiments, messaging hooks, and KPIs for:', inputPlaceholder: 'Product, ICP, and launch stage...', routingHint: 'power' },
      { id: 'brand', label: 'Brand Builder', shortDesc: 'Value proposition, voice, and visual identity brief.', mode: 'tool', defaultPrompt: 'Define positioning statement, brand pillars, tone of voice, and messaging hierarchy for:', inputPlaceholder: 'Company name, audience, and core promise...', routingHint: 'auto' },
      { id: 'customers', label: 'Customer Research', shortDesc: 'Discovery interview scripts and JTBD segmentation.', mode: 'tool', defaultPrompt: 'Create Jobs-To-Be-Done profiles and unbiased customer discovery interview questions for:', inputPlaceholder: 'Describe your target customer persona...', routingHint: 'power' },
      { id: 'product', label: 'Product Strategy', shortDesc: 'MVP scope, prioritization frameworks, and pricing.', mode: 'tool', defaultPrompt: 'Define MVP scope, must-have vs defer matrix, and value-based pricing tiers for:', inputPlaceholder: 'Describe product vision and constraints...', routingHint: 'power' },
      { id: 'documents', label: 'Business Documents', shortDesc: 'Upload pitch decks, memos, and financial spreadsheets.', mode: 'files', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'projects', label: 'Startup Projects', shortDesc: 'Strategic initiatives with AI execution roadmaps.', mode: 'projects', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'tasks', label: 'Task Manager', shortDesc: 'Operational execution queue and due dates.', mode: 'tasks', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'analytics', label: 'Business Analytics', shortDesc: 'Real AI workspace productivity and cost tracking.', mode: 'analytics', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
    ],
  },
  RESEARCH: {
    id: 'RESEARCH',
    code: 'RESEARCH',
    name: 'Research Workspace',
    tagline: 'Evidence-first synthesis, source rigor, and document intelligence.',
    ratioSummary: '70% Pure White · 20% Indigo · 10% Rose Pink',
    modules: [
      { id: 'overview', label: 'Overview', shortDesc: 'Research corpus, active inquiries, and source library.', mode: 'overview', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'chat', label: 'Research Chat', shortDesc: 'Analytical dialogue grounded in verified sources.', mode: 'chat', defaultPrompt: '', inputPlaceholder: 'Ask an analytical or document question...', routingHint: 'power' },
      { id: 'web', label: 'Web Research', shortDesc: 'Structured research briefs & query formulation.', mode: 'tool', defaultPrompt: 'Design a rigorous research brief with primary research questions, search queries, and verification criteria (note: distinguish verified facts from hypotheses; do not claim live web browsing unless provided):', inputPlaceholder: 'Enter research topic or hypothesis...', routingHint: 'power' },
      { id: 'sources', label: 'Source Manager', shortDesc: 'Catalog and evaluate source credibility and claims.', mode: 'wordbook', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'pdf', label: 'PDF Analysis', shortDesc: 'Upload and analyze PDFs in private storage.', mode: 'files', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
      { id: 'documents', label: 'Document Analysis', shortDesc: 'Cross-examine claims, methods, and evidence.', mode: 'tool', defaultPrompt: 'Perform a critical analysis of this document: extract core thesis, supporting evidence, unverified assumptions, and methodological gaps:', inputPlaceholder: 'Paste document excerpt or upload in File Manager...', routingHint: 'power' },
      { id: 'summarizer', label: 'Text Summarizer', shortDesc: 'Concise executive abstracts and bullet takeaways.', mode: 'tool', defaultPrompt: 'Summarize the following text accurately into an executive abstract, 5 key findings, and open questions:', inputPlaceholder: 'Paste long article, paper, or transcript...', routingHint: 'auto' },
      { id: 'reports', label: 'Research Reports', shortDesc: 'Synthesize structured multi-section analytical reports.', mode: 'tool', defaultPrompt: 'Draft a structured research report with Abstract, Methodology/Scope, Verified Findings, Limitations, and Conclusions for:', inputPlaceholder: 'Provide notes, findings, or topic...', routingHint: 'power' },
      { id: 'library', label: 'Knowledge Library', shortDesc: 'Curated research insights and verified workspace facts.', mode: 'wordbook', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'citations', label: 'Citation Manager', shortDesc: 'Format APA, MLA, IEEE, and BibTeX references cleanly.', mode: 'tool', defaultPrompt: 'Format the provided source details into APA 7th, IEEE, and BibTeX without fabricating missing DOIs or dates (flag any missing metadata):', inputPlaceholder: 'Enter author, title, publication, year, URL/DOI...', routingHint: 'fast' },
      { id: 'history', label: 'Research History', shortDesc: 'Review past analytical threads and queries.', mode: 'saved', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'saved', label: 'Saved Research', shortDesc: 'Starred synthesis outputs and verified briefs.', mode: 'saved', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'files', label: 'File Manager', shortDesc: 'Private workspace storage for PDF, CSV, TXT, and DOCX.', mode: 'files', defaultPrompt: '', inputPlaceholder: '', routingHint: 'fast' },
      { id: 'projects', label: 'Research Projects', shortDesc: 'Longitudinal research tracks and deliverables.', mode: 'projects', defaultPrompt: '', inputPlaceholder: '', routingHint: 'power' },
    ],
  },
};
