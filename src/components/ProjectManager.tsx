import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Flame,
  KanbanSquare,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { ProjectItem, TaskItem, WorkspaceId } from '../types/kyvra';
import { EmptyState } from './ui/EmptyState';
import { SkeletonBlock } from './ui/Skeleton';
import { useToast } from './ui/Toast';

interface ProjectManagerProps {
  workspaceId: WorkspaceId;
  initialFocus?: 'projects' | 'tasks' | 'focus' | 'calendar';
}

export const ProjectManager: React.FC<ProjectManagerProps> = ({
  workspaceId,
  initialFocus = 'tasks',
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<'focus' | 'tasks' | 'projects' | 'calendar'>(initialFocus);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskItem['status']>('all');
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskItem['priority']>('medium');
  const [taskDue, setTaskDue] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [planningId, setPlanningId] = useState<string | null>(null);
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [openSubtaskFor, setOpenSubtaskFor] = useState<string | null>(null);

  // AI Task Planner
  const [aiGoal, setAiGoal] = useState('');
  const [aiPlanning, setAiPlanning] = useState(false);

  // Calendar Month State
  const [calDate, setCalDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const { data: projectsData, isLoading: loadingProjects } = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => apiFetch<{ projects: ProjectItem[] }>(`/api/projects?workspaceId=${workspaceId}`),
  });

  const { data: tasksData, isLoading: loadingTasks } = useQuery({
    queryKey: ['tasks', workspaceId],
    queryFn: () => apiFetch<{ tasks: TaskItem[] }>(`/api/tasks?workspaceId=${workspaceId}`),
  });

  const projects = projectsData?.projects || [];
  const tasks = tasksData?.tasks || [];
  const rootTasks = tasks.filter((t) => !t.parent_task_id);
  const filteredTasks = rootTasks.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  const subtasksByParent = tasks.reduce<Record<string, TaskItem[]>>((acc, t) => {
    if (t.parent_task_id) {
      if (!acc[t.parent_task_id]) acc[t.parent_task_id] = [];
      acc[t.parent_task_id].push(t);
    }
    return acc;
  }, {});

  const todayStr = new Date().toISOString().slice(0, 10);
  const dailyFocusTasks = useMemo(() => {
    return rootTasks
      .filter((t) => {
        if (t.status === 'done') return false;
        if (t.priority === 'urgent' || t.priority === 'high') return true;
        if (t.due_date && t.due_date <= todayStr) return true;
        return t.status === 'in_progress';
      })
      .sort((a, b) => {
        const pOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
        return pOrder[a.priority] - pOrder[b.priority];
      });
  }, [rootTasks, todayStr]);

  const calendarDays = useMemo(() => {
    const year = calDate.getFullYear();
    const month = calDate.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [calDate]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;
    try {
      await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ workspaceId, title: projTitle.trim(), description: projDesc.trim() }),
      });
      setProjTitle('');
      setProjDesc('');
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('Project created.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create project.');
    }
  };

  const handleUpdateProjectStatus = async (id: string, status: ProjectItem['status']) => {
    try {
      await apiFetch(`/api/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      toast.success('Project status updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update project status.');
    }
  };

  const handleGeneratePlan = async (id: string) => {
    setPlanningId(id);
    try {
      await apiFetch(`/api/projects/${id}/ai-plan`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      toast.success('AI execution plan generated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to generate AI plan.');
    } finally {
      setPlanningId(null);
    }
  };

  const handleAITaskPlanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiGoal.trim() || aiPlanning) return;
    setAiPlanning(true);
    try {
      const res = await apiFetch<{ tasks: TaskItem[]; modelUsed: string }>('/api/tasks/ai-plan', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          goal: aiGoal.trim(),
          projectId: selectedProjectId || null,
          autoCreate: true,
        }),
      });
      setAiGoal('');
      await queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success(`Generated ${res.tasks.length} tasks via ${res.modelUsed}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI task planner failed.');
    } finally {
      setAiPlanning(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          project_id: selectedProjectId || null,
          title: taskTitle.trim(),
          priority: taskPriority,
          due_date: taskDue || null,
        }),
      });
      setTaskTitle('');
      setTaskDue('');
      await queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('Task added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create task.');
    }
  };

  const handleCreateSubtask = async (parentTask: TaskItem) => {
    const title = (subtaskDrafts[parentTask.id] || '').trim();
    if (!title) return;
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId,
          project_id: parentTask.project_id,
          parent_task_id: parentTask.id,
          title,
          priority: parentTask.priority,
        }),
      });
      setSubtaskDrafts((prev) => ({ ...prev, [parentTask.id]: '' }));
      await queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
      toast.success('Subtask added.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create subtask.');
    }
  };

  const handleCycleTaskStatus = async (task: TaskItem) => {
    const order: TaskItem['status'][] = ['todo', 'in_progress', 'review', 'done'];
    const next = order[(order.indexOf(task.status) + 1) % order.length];
    try {
      await apiFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update task status.');
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      toast.success('Project deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete project.');
    }
  };

  const completedTasks = tasks.filter((t) => t.status === 'done').length;

  return (
    <div className="space-y-5">
      {/* Header + Tabs */}
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[var(--ws-shadow-sm)]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ws-secondary)]">
            {workspaceId} · Productivity Center
          </div>
          <h1 className="mt-1 font-display text-xl font-bold text-[var(--ws-text)]">
            Tasks, Projects & Daily Focus
          </h1>
          <p className="mt-1 text-sm text-[var(--ws-text-muted)] tabular-nums">
            {projects.length} projects · {completedTasks}/{tasks.length} tasks completed · {dailyFocusTasks.length} focus items
          </p>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[var(--ws-surface-muted)] border border-[var(--ws-border)] overflow-x-auto no-scrollbar">
          {[
            { id: 'focus', label: `Daily Focus (${dailyFocusTasks.length})` },
            { id: 'tasks', label: `My Tasks (${tasks.length})` },
            { id: 'projects', label: `My Projects (${projects.length})` },
            { id: 'calendar', label: 'Calendar' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap min-h-[36px] cursor-pointer ${
                tab === item.id ? 'bg-[var(--ws-secondary)] text-white' : 'text-[var(--ws-text-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* AI Task Planner Bar (available across Focus & Tasks) */}
      {(tab === 'focus' || tab === 'tasks') && (
        <form
          onSubmit={handleAITaskPlanner}
          className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center shadow-[var(--ws-shadow-sm)]"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ws-secondary)] shrink-0">
            <Wand2 className="w-4 h-4" />
            <span>AI Task Planner</span>
          </div>
          <input
            type="text"
            value={aiGoal}
            onChange={(e) => setAiGoal(e.target.value)}
            placeholder={`Describe a goal in ${workspaceId} and KYVRA will generate prioritized tasks with due dates...`}
            className="flex-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
          />
          <button
            type="submit"
            disabled={!aiGoal.trim() || aiPlanning}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiPlanning ? 'Planning...' : 'Generate Tasks'}
          </button>
        </form>
      )}

      {tab === 'focus' ? (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] divide-y divide-[var(--ws-border)] shadow-[var(--ws-shadow-sm)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[var(--ws-surface-muted)] flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--ws-text)]">
              <Flame className="w-4 h-4 text-[var(--ws-secondary)]" />
              Today's Priority & Due Queue ({todayStr})
            </div>
            <button
              type="button"
              onClick={() => setTab('tasks')}
              className="text-xs font-semibold text-[var(--ws-secondary)] hover:underline cursor-pointer"
            >
              View all tasks
            </button>
          </div>
          {dailyFocusTasks.length === 0 ? (
            <EmptyState
              compact
              icon={CheckCircle2}
              title="Clear focus queue"
              description="No urgent, high-priority, or due-today tasks pending in this workspace."
            />
          ) : (
            dailyFocusTasks.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleCycleTaskStatus(t)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0 min-h-[36px] cursor-pointer"
                >
                  {t.status === 'in_progress' ? (
                    <Clock className="w-4 h-4 text-[var(--ws-secondary)] shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[var(--ws-text-muted)] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--ws-text)] truncate">{t.title}</div>
                    {t.notes && <div className="text-xs text-[var(--ws-text-muted)] truncate">{t.notes}</div>}
                  </div>
                </button>
                <div className="text-xs text-[var(--ws-text-muted)] tabular-nums shrink-0 capitalize">
                  {t.priority}
                  {t.due_date ? ` · ${t.due_date}` : ''}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'calendar' ? (
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-5 space-y-4 shadow-[var(--ws-shadow-sm)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-[var(--ws-text)]">
              <CalendarDays className="w-4 h-4 text-[var(--ws-secondary)]" />
              <span>
                {calDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCalDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                className="p-2 rounded-lg border border-[var(--ws-border)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  setCalDate(new Date(d.getFullYear(), d.getMonth(), 1));
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--ws-border)] text-xs font-semibold hover:bg-[var(--ws-surface-muted)] cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCalDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                className="p-2 rounded-lg border border-[var(--ws-border)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--ws-text-muted)]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {calendarDays.map((cell, idx) => {
              if (!cell.dateStr) {
                return <div key={`empty-${idx}`} className="min-h-[68px] sm:min-h-[86px]" />;
              }
              const dayTasks = tasks.filter((t) => t.due_date === cell.dateStr);
              const isToday = cell.dateStr === todayStr;
              return (
                <div
                  key={cell.dateStr}
                  className={`min-h-[68px] sm:min-h-[86px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                    isToday
                      ? 'border-[var(--ws-secondary)] bg-[var(--ws-secondary-soft)]/50'
                      : 'border-[var(--ws-border)] bg-[var(--ws-surface-muted)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isToday ? 'font-bold text-[var(--ws-secondary)]' : 'text-[var(--ws-text-muted)]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskDue(cell.dateStr || '');
                        setTab('tasks');
                      }}
                      title={`Add task due ${cell.dateStr}`}
                      className="text-[11px] text-[var(--ws-text-muted)] hover:text-[var(--ws-secondary)] cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <div className="space-y-0.5 overflow-hidden">
                    {dayTasks.slice(0, 3).map((dt) => (
                      <button
                        key={dt.id}
                        type="button"
                        onClick={() => handleCycleTaskStatus(dt)}
                        title={`${dt.title} (${dt.status})`}
                        className={`w-full text-left truncate rounded px-1 py-0.5 text-[10px] cursor-pointer ${
                          dt.status === 'done'
                            ? 'line-through opacity-60 bg-[var(--ws-surface)]'
                            : 'bg-[var(--ws-surface)] text-[var(--ws-text)] font-medium'
                        }`}
                      >
                        {dt.title}
                      </button>
                    ))}
                    {dayTasks.length > 3 && (
                      <div className="text-[10px] font-mono text-[var(--ws-text-muted)] px-1">
                        +{dayTasks.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : tab === 'projects' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateProject}
            className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-6 space-y-3 shadow-[var(--ws-shadow-sm)]"
          >
            <div className="font-display text-sm font-bold text-[var(--ws-text)]">New {workspaceId} Project</div>
            <input
              required
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Project title"
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--ws-text)]"
            />
            <textarea
              rows={2}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Goal, scope, and deliverables..."
              className="w-full rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] p-3.5 text-sm text-[var(--ws-text)]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
              >
                <Plus className="w-4 h-4" /> Create Project
              </button>
            </div>
          </form>

          <div className="space-y-4">
            {loadingProjects ? (
              <SkeletonBlock className="h-32 w-full" />
            ) : projects.length === 0 ? (
              <EmptyState
                icon={KanbanSquare}
                title={`No projects in ${workspaceId} yet`}
                description="Create a project above to organize milestones, tasks, and AI execution plans."
              />
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 sm:p-6 space-y-3 shadow-[var(--ws-shadow-sm)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <select
                          value={p.status}
                          onChange={(e) => handleUpdateProjectStatus(p.id, e.target.value as ProjectItem['status'])}
                          aria-label={`Status for ${p.title}`}
                          className="rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--ws-secondary)]"
                        >
                          <option value="planning">Planning</option>
                          <option value="active">Active</option>
                          <option value="paused">Paused</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                      <h3 className="mt-1.5 font-display text-base font-bold text-[var(--ws-text)]">{p.title}</h3>
                      {p.description && <p className="mt-1 text-sm text-[var(--ws-text-muted)]">{p.description}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGeneratePlan(p.id)}
                        disabled={planningId === p.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ws-border)] px-3 py-1.5 text-xs font-semibold text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {planningId === p.id ? 'Generating Plan...' : 'AI Execution Plan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(p.id)}
                        className="p-1.5 text-rose-500 cursor-pointer"
                        aria-label="Delete project"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {p.ai_plan && (
                    <div className="mt-3 pt-3 border-t border-[var(--ws-border)] prose prose-sm dark:prose-invert max-w-none">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{p.ai_plan}</ReactMarkdown>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateTask}
            className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 grid grid-cols-1 md:grid-cols-[1.5fr_1fr_auto_auto_auto] gap-3 items-center shadow-[var(--ws-shadow-sm)]"
          >
            <input
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder={`Add task in ${workspaceId}...`}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3.5 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
            />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
            >
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as TaskItem['priority'])}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 text-sm text-[var(--ws-text)] min-h-[40px]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Plus className="w-4 h-4" /> Add Task
            </button>
          </form>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'todo', 'in_progress', 'review', 'done'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg border font-medium capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[var(--ws-secondary)] text-white border-transparent'
                    : 'border-[var(--ws-border)] bg-[var(--ws-surface)] text-[var(--ws-text-muted)]'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] divide-y divide-[var(--ws-border)] shadow-[var(--ws-shadow-sm)]">
            {loadingTasks ? (
              <div className="p-4 space-y-2">
                <SkeletonBlock className="h-10 w-full" />
                <SkeletonBlock className="h-10 w-full" />
              </div>
            ) : filteredTasks.length === 0 ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title={`No ${statusFilter === 'all' ? '' : statusFilter.replace('_', ' ')} tasks in ${workspaceId}`}
                description="Create your first action item above, generate tasks with AI, or adjust the status filter."
              />
            ) : (
              filteredTasks.map((t) => {
                const subs = subtasksByParent[t.id] || [];
                return (
                  <div key={t.id} className="px-4 sm:px-5 py-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleCycleTaskStatus(t)}
                        className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        {t.status === 'done' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : t.status === 'in_progress' ? (
                          <Clock className="w-4 h-4 text-[var(--ws-secondary)] shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-[var(--ws-text-muted)] shrink-0" />
                        )}
                        <span
                          className={`text-sm truncate ${
                            t.status === 'done' ? 'line-through text-[var(--ws-text-muted)]' : 'text-[var(--ws-text)] font-medium'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-[var(--ws-text-muted)] shrink-0 tabular-nums">
                        <span className="capitalize">{t.priority}</span>
                        <span>·</span>
                        <span className="capitalize">{t.status.replace('_', ' ')}</span>
                        {t.due_date && (
                          <>
                            <span>·</span>
                            <span>{t.due_date}</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setOpenSubtaskFor((cur) => (cur === t.id ? null : t.id))}
                          className="text-[var(--ws-secondary)] hover:underline cursor-pointer"
                        >
                          + Subtask
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(t.id)}
                          className="p-1 text-rose-500 cursor-pointer"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {subs.length > 0 && (
                      <div className="pl-7 space-y-1.5 pt-1">
                        {subs.map((st) => (
                          <div key={st.id} className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => handleCycleTaskStatus(st)}
                              className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                            >
                              {st.status === 'done' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-[var(--ws-text-muted)] shrink-0" />
                              )}
                              <span className={st.status === 'done' ? 'line-through text-[var(--ws-text-muted)]' : 'text-[var(--ws-text)]'}>
                                {st.title}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(st.id)}
                              className="text-rose-500 p-0.5 cursor-pointer"
                              aria-label="Delete subtask"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {openSubtaskFor === t.id && (
                      <div className="pl-7 pt-1 flex items-center gap-2">
                        <input
                          value={subtaskDrafts[t.id] || ''}
                          onChange={(e) => setSubtaskDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCreateSubtask(t);
                            }
                          }}
                          placeholder="Add subtask title..."
                          className="flex-1 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-1 text-xs text-[var(--ws-text)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleCreateSubtask(t)}
                          className="rounded-lg bg-[var(--ws-secondary)] text-white px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
