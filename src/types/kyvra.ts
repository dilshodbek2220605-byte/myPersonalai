export type WorkspaceId = 'ENG' | 'CODE' | 'BIZ' | 'RESEARCH';
export type ModelGroupId = 'POWER' | 'FAST';
export type RoutingMode = 'auto' | 'fast' | 'power';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  default_workspace: WorkspaceId;
}

export interface UserSettings {
  user_id: string;
  theme: 'light' | 'dark';
  language: string;
  memory_enabled: number;
  notifications_enabled: number;
  daily_request_limit: number;
  daily_token_limit: number;
  monthly_budget_usd: number;
  auto_fallback: number;
}

export interface WorkspaceInfo {
  id: WorkspaceId;
  name: string;
  description: string;
  system_prompt: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
}

export interface WorkspacePreference {
  workspace_id: WorkspaceId;
  preferred_power_model_id: string | null;
  preferred_fast_model_id: string | null;
  default_routing_mode: RoutingMode;
  system_prompt_override: string | null;
  context_window: number;
}

export interface WorkspaceCounts {
  workspace_id: WorkspaceId;
  conversations: number;
  open_tasks: number;
  projects: number;
  memories: number;
  files: number;
}

export interface Conversation {
  id: string;
  workspace_id: WorkspaceId;
  module_id: string;
  title: string;
  folder_name?: string | null;
  is_pinned: number;
  routing_mode: RoutingMode;
  context_window: number;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  workspace_id: WorkspaceId;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model_used: string | null;
  provider_used: string | null;
  group_used: ModelGroupId | null;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  is_favorite: number;
  feedback?: 'up' | 'down' | null;
  attachments: string;
  created_at: string;
}

export interface ProviderInfo {
  id: string;
  name: string;
  adapter_type: 'gemini' | 'openai_compatible' | 'cohere';
  endpoint_url: string;
  secret_env_var: string;
  priority: number;
  rpm_limit: number;
  rpd_limit: number;
  tpm_limit: number;
  is_enabled: number;
  secret_configured: boolean;
  health_status: 'healthy' | 'degraded' | 'down' | 'awaiting_credentials';
  last_health_check: string | null;
  last_successful_request: string | null;
  last_error: string | null;
  avg_latency_ms: number;
  error_rate: number;
  quota_status: string;
  usage: {
    total_requests: number;
    fallback_count: number;
    total_input_tokens: number;
    total_output_tokens: number;
    total_cost_usd: number;
  };
}

export interface ModelSlot {
  id: string;
  provider_id: string;
  provider_name: string;
  secret_env_var: string;
  secret_configured: boolean;
  group_id: ModelGroupId;
  slot_number: number;
  model_identifier: string;
  display_name: string;
  priority: number;
  rpm_limit: number;
  tpm_limit: number;
  input_cost_per_1m: number;
  output_cost_per_1m: number;
  is_enabled: number;
  supports_streaming: number;
  supports_vision: number;
}

export interface MemoryItem {
  id: string;
  workspace_id: WorkspaceId;
  category: 'preference' | 'project' | 'instruction' | 'vocabulary' | 'research';
  title: string;
  content: string;
  is_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectItem {
  id: string;
  workspace_id: WorkspaceId;
  title: string;
  description: string;
  status: 'planning' | 'active' | 'paused' | 'completed';
  due_date: string | null;
  ai_plan: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  workspace_id: WorkspaceId;
  project_id: string | null;
  parent_task_id: string | null;
  title: string;
  notes: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'review' | 'done';
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredFile {
  id: string;
  workspace_id: WorkspaceId;
  name: string;
  mime_type: string;
  size_bytes: number;
  summary: string | null;
  created_at: string;
}

export interface AgentWorkflow {
  id: string;
  workspace_id: WorkspaceId;
  title: string;
  description: string;
  prompt_template: string;
  requires_confirmation: number;
  is_enabled: number;
  last_run_at: string | null;
}

export interface AgentRun {
  id: string;
  workspace_id: WorkspaceId;
  agent_name: string;
  goal: string;
  steps: string;
  status: 'pending' | 'awaiting_confirmation' | 'running' | 'completed' | 'failed';
  result_summary: string | null;
  created_at: string;
}

export interface FavoriteMessageItem extends ChatMessage {
  conversation_title: string | null;
}

export interface SupabaseStatus {
  configured: boolean;
  status: 'connected' | 'awaiting_credentials' | 'error';
  urlConfigured: boolean;
  serviceKeyConfigured: boolean;
  anonKeyConfigured?: boolean;
  realtimeReady?: boolean;
  lastCheckedAt: string;
  message: string;
}

export type PromptCategory = 'Coding' | 'English' | 'Business' | 'Research' | 'Writing' | 'Productivity';

export interface SavedPrompt {
  id: string;
  workspace_id: WorkspaceId;
  module_id: string;
  title: string;
  prompt_text: string;
  category: PromptCategory;
  is_favorite: number;
  created_at: string;
  updated_at: string;
}

export type NotificationType =
  | 'provider_down'
  | 'provider_reconnected'
  | 'pwa_update'
  | 'task_completed'
  | 'file_processed'
  | 'agent_completed'
  | 'usage_threshold';

export interface NotificationItem {
  id: string;
  workspace_id: WorkspaceId | null;
  type: NotificationType;
  title: string;
  message: string;
  link_path: string | null;
  is_read: number;
  created_at: string;
}

export interface SearchResultItem {
  id: string;
  category: string;
  workspace_id: WorkspaceId;
  title: string;
  snippet: string;
  link_path: string;
  created_at: string;
  meta?: Record<string, unknown>;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  workspace_id: WorkspaceId | null;
  created_at: string;
}

export interface VocabularyItem {
  id: string;
  word: string;
  translation: string;
  part_of_speech: string;
  ipa: string;
  example_sentence: string;
  mastery_level: number;
  review_count: number;
  next_review_at: string;
  created_at: string;
  updated_at: string;
}

export interface CodeSnippet {
  id: string;
  title: string;
  language: string;
  code: string;
  notes: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceNote {
  id: string;
  workspace_id: WorkspaceId;
  note_type: string;
  title: string;
  content: string;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchCollection {
  id: string;
  title: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchSource {
  id: string;
  collection_id: string | null;
  title: string;
  author: string;
  source_url: string;
  credibility_note: string;
  annotation: string;
  citation_text: string;
  created_at: string;
  updated_at: string;
}
