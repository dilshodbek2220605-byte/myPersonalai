import React, { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { BarChart3, Download, Eye, EyeOff } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getAuthToken } from '../lib/api';
import type { WorkspaceId } from '../types/kyvra';
import { SkeletonCard } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';
import { useToast } from './ui/Toast';

interface DailyRow {
  day: string;
  workspace_id: WorkspaceId;
  provider_id: string;
  requests: number;
  errors: number;
  fallbacks: number;
  input_tokens: number;
  output_tokens: number;
  total_latency_ms: number;
  cost_usd: number;
}

interface LogRow {
  provider_id: string;
  model_id: string;
  group_id: 'POWER' | 'FAST';
  workspace_id: WorkspaceId;
  status: string;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  estimated_cost_usd: number;
  created_at: string;
}

interface AnalyticsResponse {
  range: { from: string; to: string; days: number };
  isDemoData: boolean;
  daily: DailyRow[];
  logs: LogRow[];
}

function buildDemoDataset(days: number): { daily: DailyRow[]; logs: LogRow[] } {
  const daily: DailyRow[] = [];
  const logs: LogRow[] = [];
  const workspaces: WorkspaceId[] = ['ENG', 'CODE', 'BIZ', 'RESEARCH'];
  const providers = ['google_gemini', 'groq', 'openrouter'];
  const models = [
    { id: 'gemini-4-hydrogen', provider: 'google_gemini', group: 'FAST' as const },
    { id: 'gemini-4-neon', provider: 'google_gemini', group: 'POWER' as const },
    { id: 'llama-3.3-70b-versatile', provider: 'groq', group: 'POWER' as const },
    { id: 'anthropic/claude-sonnet-4', provider: 'openrouter', group: 'POWER' as const },
  ];

  const count = Math.min(days, 30);
  for (let i = count - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    for (const ws of workspaces) {
      const prov = providers[(i + ws.length) % providers.length];
      const reqs = 3 + ((i * 3 + ws.charCodeAt(0)) % 12);
      const errs = i % 7 === 0 && ws === 'BIZ' ? 1 : 0;
      const fbs = i % 5 === 0 && ws === 'CODE' ? 1 : 0;
      const inTok = reqs * 420;
      const outTok = reqs * 680;
      daily.push({
        day,
        workspace_id: ws,
        provider_id: prov,
        requests: reqs,
        errors: errs,
        fallbacks: fbs,
        input_tokens: inTok,
        output_tokens: outTok,
        total_latency_ms: reqs * (prov === 'groq' ? 320 : 880),
        cost_usd: Number(((inTok * 0.2 + outTok * 0.8) / 1_000_000).toFixed(5)),
      });
    }
    const m = models[i % models.length];
    logs.push({
      provider_id: m.provider,
      model_id: m.id,
      group_id: m.group,
      workspace_id: workspaces[i % 4],
      status: i % 8 === 0 ? 'fallback' : i % 13 === 0 ? 'error' : 'success',
      input_tokens: 450 + i * 25,
      output_tokens: 720 + i * 40,
      latency_ms: m.group === 'FAST' ? 410 : 1240,
      estimated_cost_usd: 0.0012,
      created_at: `${day}T12:00:00Z`,
    });
  }
  return { daily, logs };
}

export const AnalyticsDashboard: React.FC<{ scopeWorkspace?: WorkspaceId }> = ({ scopeWorkspace }) => {
  const { theme } = useAuth();
  const toast = useToast();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [wsFilter, setWsFilter] = useState<string>(scopeWorkspace || 'ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [demoMode, setDemoMode] = useState(false);

  const queryParams = new URLSearchParams({ days: String(days) });
  if (wsFilter !== 'ALL') queryParams.set('workspaceId', wsFilter);
  if (fromDate) queryParams.set('from', fromDate);
  if (toDate) queryParams.set('to', toDate);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['analytics', days, wsFilter, fromDate, toDate],
    queryFn: () => apiFetch<AnalyticsResponse>(`/api/analytics?${queryParams.toString()}`),
  });

  const activeData = useMemo(() => {
    if (demoMode) {
      return buildDemoDataset(days);
    }
    return {
      daily: data?.daily || [],
      logs: data?.logs || [],
    };
  }, [demoMode, data, days]);

  const textColor = theme === 'dark' ? '#CBD5E1' : '#334155';
  const splitLineColor = theme === 'dark' ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
  const tooltipStyle = useMemo(
    () => ({
      backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
      borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
      textStyle: { color: theme === 'dark' ? '#F8FAFC' : '#0F172A', fontSize: 12 },
    }),
    [theme],
  );
  const palette = ['#7138E8', '#20E4C4', '#F000A8', '#5549D9', '#16DDA5', '#F47AB9'];

  const handleExportCsv = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/analytics/export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        toast.error('Failed to export analytics CSV.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kyvra-analytics.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Analytics CSV downloaded.');
    } catch {
      toast.error('Failed to export analytics CSV.');
    }
  };

  // Derived aggregations for all 12 charts
  const charts = useMemo(() => {
    const daysSet = Array.from(new Set(activeData.daily.map((d) => d.day))).sort();
    const byDay = new Map<string, { reqs: number; errs: number; fbs: number; inTok: number; outTok: number; cost: number; lat: number }>();
    for (const d of activeData.daily) {
      const cur = byDay.get(d.day) || { reqs: 0, errs: 0, fbs: 0, inTok: 0, outTok: 0, cost: 0, lat: 0 };
      cur.reqs += d.requests;
      cur.errs += d.errors;
      cur.fbs += d.fallbacks;
      cur.inTok += d.input_tokens;
      cur.outTok += d.output_tokens;
      cur.cost += d.cost_usd;
      cur.lat += d.total_latency_ms;
      byDay.set(d.day, cur);
    }

    const byProvider = new Map<string, { reqs: number; lat: number; errs: number }>();
    const byWorkspace = new Map<string, number>();
    for (const d of activeData.daily) {
      const p = byProvider.get(d.provider_id) || { reqs: 0, lat: 0, errs: 0 };
      p.reqs += d.requests;
      p.lat += d.total_latency_ms;
      p.errs += d.errors;
      byProvider.set(d.provider_id, p);

      byWorkspace.set(d.workspace_id, (byWorkspace.get(d.workspace_id) || 0) + d.requests);
    }

    const byModel = new Map<string, { reqs: number; lat: number; tokens: number }>();
    for (const l of activeData.logs) {
      const m = byModel.get(l.model_id) || { reqs: 0, lat: 0, tokens: 0 };
      m.reqs += 1;
      m.lat += l.latency_ms;
      m.tokens += l.input_tokens + l.output_tokens;
      byModel.set(l.model_id, m);
    }

    const byMonth = new Map<string, number>();
    for (const d of activeData.daily) {
      const m = d.day.slice(0, 7);
      byMonth.set(m, (byMonth.get(m) || 0) + d.requests);
    }

    const baseGrid = { left: 44, right: 18, top: 36, bottom: 28, containLabel: true };
    const commonAxis = {
      axisLabel: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitLineColor } },
    };

    const providerNames = Array.from(byProvider.keys());
    const modelNames = Array.from(byModel.keys());
    const months = Array.from(byMonth.keys()).sort();

    const usageOverview = {
      color: palette,
      tooltip: { trigger: 'axis', ...tooltipStyle },
      grid: baseGrid,
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'value', ...commonAxis },
      series: [
        {
          name: 'Requests',
          type: 'line',
          smooth: true,
          areaStyle: { opacity: 0.16 },
          data: daysSet.map((day) => byDay.get(day)?.reqs || 0),
        },
      ],
    };

    const providerPerf = {
      color: palette,
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { textStyle: { color: textColor, fontSize: 11 } },
      grid: baseGrid,
      xAxis: { type: 'category', data: providerNames, ...commonAxis },
      yAxis: [
        { type: 'value', name: 'Reqs', ...commonAxis },
        { type: 'value', name: 'Avg ms', ...commonAxis },
      ],
      series: [
        {
          name: 'Requests',
          type: 'bar',
          data: providerNames.map((p) => byProvider.get(p)?.reqs || 0),
        },
        {
          name: 'Avg Latency (ms)',
          type: 'line',
          yAxisIndex: 1,
          data: providerNames.map((p) => {
            const item = byProvider.get(p);
            return item && item.reqs > 0 ? Math.round(item.lat / item.reqs) : 0;
          }),
        },
      ],
    };

    const workspaceDist = {
      color: palette,
      tooltip: { trigger: 'item', ...tooltipStyle },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['44%', '70%'],
          data: ['ENG', 'CODE', 'BIZ', 'RESEARCH'].map((ws) => ({
            name: ws,
            value: byWorkspace.get(ws) || 0,
          })),
          label: { color: textColor, fontSize: 11 },
        },
      ],
    };

    const modelResponseTime = {
      color: [palette[1]],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      grid: baseGrid,
      xAxis: { type: 'category', data: modelNames, ...commonAxis },
      yAxis: { type: 'value', name: 'ms', ...commonAxis },
      series: [
        {
          name: 'Avg Response (ms)',
          type: 'bar',
          data: modelNames.map((m) => {
            const v = byModel.get(m);
            return v && v.reqs > 0 ? Math.round(v.lat / v.reqs) : 0;
          }),
        },
      ],
    };

    const errorRate = {
      color: ['#DC2626'],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      grid: baseGrid,
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'value', name: '%', ...commonAxis },
      series: [
        {
          name: 'Error Rate (%)',
          type: 'line',
          smooth: true,
          data: daysSet.map((day) => {
            const d = byDay.get(day);
            return d && d.reqs > 0 ? Number(((d.errs / d.reqs) * 100).toFixed(2)) : 0;
          }),
        },
      ],
    };

    const tokenConsumption = {
      color: [palette[0], palette[2]],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { textStyle: { color: textColor, fontSize: 11 } },
      grid: baseGrid,
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'value', ...commonAxis },
      series: [
        {
          name: 'Input Tokens',
          type: 'bar',
          stack: 'tokens',
          data: daysSet.map((day) => byDay.get(day)?.inTok || 0),
        },
        {
          name: 'Output Tokens',
          type: 'bar',
          stack: 'tokens',
          data: daysSet.map((day) => byDay.get(day)?.outTok || 0),
        },
      ],
    };

    const costAnalysis = {
      color: [palette[4]],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      grid: baseGrid,
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'value', name: 'USD', ...commonAxis },
      series: [
        {
          name: 'Est. Cost (USD)',
          type: 'bar',
          data: daysSet.map((day) => Number((byDay.get(day)?.cost || 0).toFixed(5))),
        },
      ],
    };

    const wsOrder = ['ENG', 'CODE', 'BIZ', 'RESEARCH'];
    const heatPoints: Array<[number, number, number]> = [];
    daysSet.forEach((day, xIdx) => {
      wsOrder.forEach((ws, yIdx) => {
        const sum = activeData.daily
          .filter((r) => r.day === day && r.workspace_id === ws)
          .reduce((acc, r) => acc + r.requests, 0);
        heatPoints.push([xIdx, yIdx, sum]);
      });
    });
    const maxHeat = Math.max(1, ...heatPoints.map((p) => p[2]));
    const activityHeatmap = {
      tooltip: { position: 'top', ...tooltipStyle },
      grid: { left: 72, right: 16, top: 20, bottom: 32 },
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'category', data: wsOrder, ...commonAxis },
      visualMap: {
        min: 0,
        max: maxHeat,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        show: false,
        inRange: { color: [theme === 'dark' ? '#1E293B' : '#F1F5F9', '#7138E8', '#F000A8'] },
      },
      series: [
        {
          name: 'Requests',
          type: 'heatmap',
          data: heatPoints,
        },
      ],
    };

    const modelComparison = {
      color: [palette[0], palette[1]],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { textStyle: { color: textColor, fontSize: 11 } },
      grid: baseGrid,
      xAxis: { type: 'category', data: modelNames, ...commonAxis },
      yAxis: { type: 'value', ...commonAxis },
      series: [
        {
          name: 'Calls',
          type: 'bar',
          data: modelNames.map((m) => byModel.get(m)?.reqs || 0),
        },
        {
          name: 'Tokens (k)',
          type: 'bar',
          data: modelNames.map((m) => Number(((byModel.get(m)?.tokens || 0) / 1000).toFixed(2))),
        },
      ],
    };

    const monthlyTrends = {
      color: [palette[3]],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      grid: baseGrid,
      xAxis: { type: 'category', data: months, ...commonAxis },
      yAxis: { type: 'value', ...commonAxis },
      series: [
        {
          name: 'Monthly Requests',
          type: 'bar',
          data: months.map((m) => byMonth.get(m) || 0),
        },
      ],
    };

    const workspaceActivity = {
      color: ['#7138E8', '#20E4C4', '#853DEB', '#F47AB9'],
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { textStyle: { color: textColor, fontSize: 11 } },
      grid: baseGrid,
      xAxis: { type: 'category', data: daysSet, ...commonAxis },
      yAxis: { type: 'value', ...commonAxis },
      series: wsOrder.map((ws) => ({
        name: ws,
        type: 'line',
        smooth: true,
        data: daysSet.map((day) =>
          activeData.daily.filter((r) => r.day === day && r.workspace_id === ws).reduce((s, r) => s + r.requests, 0),
        ),
      })),
    };

    const totalSuccess = activeData.logs.filter((l) => l.status === 'success').length;
    const totalFallback = activeData.logs.filter((l) => l.status === 'fallback').length;
    const totalError = activeData.logs.filter((l) => l.status === 'error').length;
    const fallbackAnalytics = {
      color: ['#16A34A', '#D97706', '#DC2626'],
      tooltip: { trigger: 'item', ...tooltipStyle },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['42%', '68%'],
          data: [
            { name: 'Direct Success', value: totalSuccess },
            { name: 'Fallback Triggered', value: totalFallback },
            { name: 'Failed', value: totalError },
          ],
          label: { color: textColor, fontSize: 11 },
        },
      ],
    };

    return [
      { id: 'overview', title: '01. API Usage Overview', option: usageOverview },
      { id: 'provider-perf', title: '02. Provider Performance', option: providerPerf },
      { id: 'ws-dist', title: '03. Workspace Distribution', option: workspaceDist },
      { id: 'model-rt', title: '04. Model Response Time', option: modelResponseTime },
      { id: 'error-rate', title: '05. Error Rate', option: errorRate },
      { id: 'tokens', title: '06. Input vs Output Token Consumption', option: tokenConsumption },
      { id: 'cost', title: '07. API Cost Analysis', option: costAnalysis },
      { id: 'heatmap', title: '08. Daily Activity Heatmap', option: activityHeatmap },
      { id: 'model-cmp', title: '09. Model Comparison', option: modelComparison },
      { id: 'monthly', title: '10. Monthly Usage Trends', option: monthlyTrends },
      { id: 'ws-activity', title: '11. Workspace Activity', option: workspaceActivity },
      { id: 'fallback', title: '12. Fallback Analytics', option: fallbackAnalytics },
    ];
  }, [activeData, textColor, splitLineColor, tooltipStyle, theme]);

  const totalRequests = activeData.daily.reduce((s, d) => s + d.requests, 0);
  const totalTokens = activeData.daily.reduce((s, d) => s + d.input_tokens + d.output_tokens, 0);
  const totalCost = activeData.daily.reduce((s, d) => s + d.cost_usd, 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-6 space-y-4 shadow-[var(--ws-shadow-sm)]">
        <div className="flex flex-wrap items-start sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--ws-text)]">
              KYVRA Telemetry & Usage Analytics
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[var(--ws-text-muted)]">
              Database-backed AI Gateway metrics across all workspaces, model slots, and providers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setDemoMode((d) => !d)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-border)] px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--ws-text)] cursor-pointer hover:bg-[var(--ws-surface-muted)] flex-1 sm:flex-none"
            >
              {demoMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {demoMode ? 'Exit Demo Preview' : 'Preview Demo Dataset'}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold cursor-pointer flex-1 sm:flex-none"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-3 border-t border-[var(--ws-border)] text-xs">
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--ws-surface-muted)] border border-[var(--ws-border)]">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDays(d);
                  setFromDate('');
                  setToDate('');
                }}
                className={`px-3 py-1.5 min-h-[34px] rounded-md font-semibold cursor-pointer ${
                  days === d && !fromDate ? 'bg-[var(--ws-secondary)] text-white' : 'text-[var(--ws-text-muted)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <select
            value={wsFilter}
            onChange={(e) => setWsFilter(e.target.value)}
            aria-label="Filter analytics by workspace"
            className="rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-3 py-2 min-h-[38px] text-[var(--ws-text)]"
          >
            <option value="ALL">All Workspaces</option>
            <option value="ENG">ENG</option>
            <option value="CODE">CODE</option>
            <option value="BIZ">BIZ</option>
            <option value="RESEARCH">RESEARCH</option>
          </select>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="flex-1 sm:flex-none min-w-0 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-2 min-h-[38px] text-[var(--ws-text)]"
            />
            <span className="text-[var(--ws-text-muted)]">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="flex-1 sm:flex-none min-w-0 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface-muted)] px-2.5 py-2 min-h-[38px] text-[var(--ws-text)]"
            />
          </div>
        </div>

        {demoMode && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
            DEMO DATA ACTIVE — Showing synthetic preview records for visual inspection. Toggle off to view your real database records.
          </div>
        )}
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 shadow-[var(--ws-shadow-sm)]">
          <div className="text-xs text-[var(--ws-text-muted)]">Total Requests ({demoMode ? 'Demo' : 'Live DB'})</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--ws-text)]">{totalRequests}</div>
        </div>
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 shadow-[var(--ws-shadow-sm)]">
          <div className="text-xs text-[var(--ws-text-muted)]">Total Token Consumption</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--ws-text)]">
            {totalTokens.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 shadow-[var(--ws-shadow-sm)]">
          <div className="text-xs text-[var(--ws-text-muted)]">Estimated Spend (USD)</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--ws-text)]">
            ${totalCost.toFixed(4)}
          </div>
        </div>
      </div>

      {isLoading && !demoMode ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : isError && !demoMode ? (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-6 text-sm text-rose-700 dark:text-rose-300">
          Unable to load analytics from database.
        </div>
      ) : activeData.daily.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No Real AI Usage Logged Yet"
          description="KYVRA never fabricates production metrics. Send a message in any workspace or run an AI tool to populate real usage, latency, token, and fallback telemetry—or preview the 12 charts using Demo Dataset."
          action={
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              className="rounded-xl border border-[var(--ws-border)] px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--ws-text)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
            >
              Preview Demo Dataset
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {charts.map((chart) => (
            <div
              key={chart.id}
              className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-4 sm:p-5 space-y-2 shadow-[var(--ws-shadow-sm)] overflow-hidden min-w-0"
            >
              <h3 className="font-display text-sm font-bold text-[var(--ws-text)] truncate">{chart.title}</h3>
              <ReactECharts option={chart.option} style={{ height: '250px', width: '100%' }} notMerge />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
