/**
 * Agent Factory Board (/admin/factory)
 *
 * Live operational Kanban view reading ClickUp List 1000400000012236,
 * GitHub open PRs for markjsjordan/mhc-portal, and Antigravity worker
 * quota pools via GET /api/admin/factory.
 */

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  ExternalLink,
  GitPullRequest,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card.js';
import { Button } from '@/components/ui/button.js';
import { Badge } from '@/components/ui/badge.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { useApiClient } from '@/core/hooks/api.js';

export type FactoryColumnKey =
  | 'backlog'
  | 'staged'
  | 'in progress'
  | 'review'
  | 'merged'
  | 'done';

export interface FactoryPullRequest {
  number: number;
  title: string;
  url: string;
  headBranch: string;
  baseBranch: string;
  draft: boolean;
  state: string;
  updatedAt: string;
  ticketId: string | null;
}

export interface FactoryTicket {
  id: string;
  name: string;
  status: FactoryColumnKey;
  rawStatus: string;
  url: string;
  priority: string | null;
  tags: string[];
  updatedAt: string | null;
  linkedPrs: FactoryPullRequest[];
}

export interface FactoryColumn {
  key: FactoryColumnKey;
  label: string;
  stageTag: string;
  humanGate?: boolean;
  tickets: FactoryTicket[];
}

export interface FactoryQuotaPool {
  id: string;
  label: string;
  role: string;
  vendor: 'gemini' | 'anthropic' | 'other';
  executor: 'agy' | 'delegate';
  fallback: boolean;
  status: 'available' | 'degraded' | 'exhausted' | 'unknown';
  remainingPct: number | null;
  activeWorkers: number;
  capacity: number;
  resetsAt: string | null;
}

export interface FactoryBoardSnapshot {
  generatedAt: string;
  repository: string;
  clickupWorkspaceId: string;
  clickupListId: string;
  integrations: {
    clickupConfigured: boolean;
    githubConfigured: boolean;
  };
  summary: {
    totalTickets: number;
    activeInFlight: number;
    awaitingQa: number;
    awaitingHumanGate: number;
    openPrCount: number;
  };
  quotaPools: FactoryQuotaPool[];
  columns: FactoryColumn[];
  unmatchedPrs: FactoryPullRequest[];
  warnings: string[];
}

interface FactoryApiResponse {
  success?: boolean;
  data?: FactoryBoardSnapshot;
}

const AUTO_REFRESH_INTERVAL_MS = 30_000;

function getPoolBadgeClass(status: FactoryQuotaPool['status']): string {
  switch (status) {
    case 'available':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'degraded':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'exhausted':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getPriorityBadgeClass(priority: string | null): string {
  const normalized = priority?.toLowerCase();
  if (normalized === 'urgent') {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (normalized === 'high') {
    return 'bg-amber-100 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function formatTimestamp(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveSnapshotPayload(
  payload: FactoryApiResponse | FactoryBoardSnapshot | undefined
): FactoryBoardSnapshot | null {
  if (!payload) {
    return null;
  }
  if ('columns' in payload) {
    return payload;
  }
  if ('data' in payload && payload.data) {
    return payload.data;
  }
  return null;
}

function ticketMatchesQuery(ticket: FactoryTicket, query: string): boolean {
  if (ticket.id.toLowerCase().includes(query) || ticket.name.toLowerCase().includes(query)) {
    return true;
  }
  if (ticket.tags.some((tag) => tag.toLowerCase().includes(query))) {
    return true;
  }
  return ticket.linkedPrs.some(
    (pr) =>
      pr.headBranch.toLowerCase().includes(query) ||
      pr.title.toLowerCase().includes(query) ||
      String(pr.number) === query
  );
}

function formatFactoryBoardError(err: unknown): string {
  const errObj = err as {
    status?: number;
    message?: string;
    name?: string;
    response?: {
      status?: number;
      data?: {
        message?: string;
        error?: string | { message?: string };
      };
    };
  } | null;

  const status = errObj?.status ?? errObj?.response?.status;
  const rawDataError = errObj?.response?.data?.error;
  const dataErrorMessage =
    typeof rawDataError === 'string'
      ? rawDataError
      : rawDataError?.message;
  const detail =
    errObj?.response?.data?.message ??
    dataErrorMessage ??
    (err instanceof Error ? err.message : undefined);

  if (err instanceof SyntaxError) {
    return `Failed to load Factory Board: received non-JSON response (${err.message}).`;
  }

  if (typeof status === 'number') {
    return detail
      ? `Failed to load Factory Board (HTTP ${status}): ${detail}`
      : `Failed to load Factory Board (HTTP ${status}).`;
  }

  return detail
    ? `Failed to load Factory Board: ${detail}`
    : 'Failed to load Factory Board: unexpected error.';
}

export const FactoryBoardPage: React.FC = () => {
  const apiClient = useApiClient();
  const searchInputId = useId();

  const [snapshot, setSnapshot] = useState<FactoryBoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const fetchBoard = useCallback(
    async (isManualRefresh = false) => {
      try {
        if (isManualRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        setError(null);
        const response = await apiClient.get<FactoryApiResponse | FactoryBoardSnapshot>(
          '/api/admin/factory'
        );
        const resolved = resolveSnapshotPayload(response);

        if (!resolved) {
          throw new Error('Unexpected factory board response');
        }
        setSnapshot(resolved);
        if (isManualRefresh) {
          setStatusMessage(
            `Factory board refreshed with ${resolved.summary.totalTickets} tickets and ${resolved.summary.openPrCount} open PRs.`
          );
        }
      } catch (err) {
        setError(formatFactoryBoardError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiClient]
  );

  useEffect(() => {
    void fetchBoard(false);
  }, [fetchBoard]);

  useEffect(() => {
    if (!autoRefresh) {
      return;
    }
    const timerId = window.setInterval(() => {
      void fetchBoard(true);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => {
      window.clearInterval(timerId);
    };
  }, [autoRefresh, fetchBoard]);

  const filteredColumns = useMemo<FactoryColumn[]>(() => {
    if (!snapshot) {
      return [];
    }
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return snapshot.columns;
    }
    return snapshot.columns.map((column) => ({
      ...column,
      tickets: column.tickets.filter((ticket) => ticketMatchesQuery(ticket, query)),
    }));
  }, [snapshot, searchQuery]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Agent Factory Board
          </h1>
          <p className="text-sm text-slate-600">
            Live ClickUp pipeline ({snapshot?.clickupListId ?? '1000400000012236'}) and GitHub PRs
            ({snapshot?.repository ?? 'markjsjordan/mhc-portal'}). Stops at{' '}
            <span className="font-semibold text-amber-800">Human Gate</span> before production.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={autoRefresh ? 'default' : 'outline'}
            size="sm"
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((prev) => !prev)}
          >
            Auto-refresh (30s): {autoRefresh ? 'On' : 'Off'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchBoard(true);
            }}
            disabled={loading || refreshing}
          >
            <RefreshCw
              aria-hidden="true"
              className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      <div aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1">{error}</div>
        </div>
      )}

      {snapshot && snapshot.warnings.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-700" />
            Integration notices
          </div>
          <ul role="list" className="list-disc pl-5 text-amber-900">
            {snapshot.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {snapshot && (
        <>
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Open Tickets</CardDescription>
                <CardTitle className="text-2xl">{snapshot.summary.totalTickets}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Active In Flight</CardDescription>
                <CardTitle className="text-2xl text-blue-700">
                  {snapshot.summary.activeInFlight}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Awaiting QA</CardDescription>
                <CardTitle className="text-2xl text-indigo-700">
                  {snapshot.summary.awaitingQa}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card className="border-amber-300 bg-amber-50/40">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1 font-medium text-amber-900">
                  <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                  Human Gate (Preview)
                </CardDescription>
                <CardTitle className="text-2xl text-amber-900">
                  {snapshot.summary.awaitingHumanGate}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Open GitHub PRs</CardDescription>
                <CardTitle className="text-2xl">{snapshot.summary.openPrCount}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          {/* Quota Pools */}
          <section aria-labelledby="quota-pools-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="quota-pools-heading"
                className="flex items-center gap-2 text-lg font-semibold text-slate-900"
              >
                <Cpu aria-hidden="true" className="h-5 w-5 text-slate-600" />
                Quota Pools & Worker Lanes
              </h2>
              <span className="text-xs text-slate-500">
                Snapshot: {formatTimestamp(snapshot.generatedAt)}
              </span>
            </div>

            <ul
              role="list"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
              {snapshot.quotaPools.map((pool) => {
                const utilizationPct = Math.min(
                  100,
                  Math.round((pool.activeWorkers / Math.max(1, pool.capacity)) * 100)
                );
                return (
                  <li key={pool.id}>
                    <Card className="h-full">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="truncate text-sm font-semibold">
                              {pool.label}
                            </CardTitle>
                            <CardDescription className="text-xs">{pool.role}</CardDescription>
                          </div>
                          <Badge
                            variant="outline"
                            className={`shrink-0 capitalize ${getPoolBadgeClass(pool.status)}`}
                          >
                            {pool.status}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs text-slate-600">
                        <div className="flex items-center justify-between">
                          <span>
                            Slots: {pool.activeWorkers}/{pool.capacity}
                          </span>
                          <span className="uppercase tracking-wide text-slate-500">
                            {pool.executor}
                            {pool.fallback ? ' · fallback' : ' · primary'}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`${pool.label} slot utilization`}
                          aria-valuenow={pool.activeWorkers}
                          aria-valuemin={0}
                          aria-valuemax={pool.capacity}
                          className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
                        >
                          <div
                            className="h-full rounded-full bg-slate-700 transition-all"
                            style={{ width: `${utilizationPct}%` }}
                          />
                        </div>
                        {pool.remainingPct !== null && (
                          <div className="flex items-center justify-between text-slate-700">
                            <span>Quota remaining: {pool.remainingPct}%</span>
                            {pool.resetsAt && (
                              <span>Resets {formatTimestamp(pool.resetsAt)}</span>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-sm space-y-1">
              <Label htmlFor={searchInputId} className="text-xs font-medium text-slate-700">
                Filter tickets, tags, or PR branches
              </Label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <Input
                  id={searchInputId}
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search wdvf..., tag, or branch..."
                  className="pl-9"
                />
              </div>
            </div>
          </div>

          {/* Kanban Board */}
          <section aria-labelledby="kanban-board-heading" className="space-y-3">
            <h2 id="kanban-board-heading" className="text-lg font-semibold text-slate-900">
              Pipeline Kanban
            </h2>
            <div className="overflow-x-auto pb-2 [overscroll-behavior-x:contain]">
              <div className="grid min-w-[1140px] grid-cols-6 gap-3">
                {filteredColumns.map((column) => (
                  <div
                    key={column.key}
                    className={`flex min-h-[260px] flex-col rounded-lg border p-3 ${
                      column.humanGate
                        ? 'border-amber-300 bg-amber-50/50'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="mb-3 flex items-start justify-between gap-2 border-b border-slate-200 pb-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">{column.label}</h3>
                        <p className="text-[11px] font-medium tracking-wide text-slate-500">
                          {column.stageTag}
                        </p>
                      </div>
                      <Badge variant="secondary" className="shrink-0">
                        {column.tickets.length}
                      </Badge>
                    </div>

                    {column.tickets.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No tickets in {column.label.toLowerCase()}
                      </p>
                    ) : (
                      <ul role="list" className="flex flex-1 flex-col gap-2.5">
                        {column.tickets.map((ticket) => (
                          <li key={ticket.id}>
                            <Card className="shadow-xs">
                              <CardContent className="space-y-2 p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <a
                                    href={ticket.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-blue-700 hover:underline"
                                  >
                                    {ticket.id}
                                    <ExternalLink
                                      aria-hidden="true"
                                      className="h-3 w-3 shrink-0"
                                    />
                                    <span className="sr-only"> (opens ClickUp in new tab)</span>
                                  </a>
                                  {ticket.priority && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] uppercase ${getPriorityBadgeClass(
                                        ticket.priority
                                      )}`}
                                    >
                                      {ticket.priority}
                                    </Badge>
                                  )}
                                </div>

                                <p className="text-xs font-medium leading-snug text-slate-900">
                                  {ticket.name}
                                </p>

                                {ticket.tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {ticket.tags.map((tag) => (
                                      <Badge
                                        key={tag}
                                        variant="secondary"
                                        className="px-1.5 py-0 text-[10px]"
                                      >
                                        {tag}
                                      </Badge>
                                    ))}
                                  </div>
                                )}

                                {ticket.linkedPrs.length > 0 && (
                                  <div className="space-y-1 border-t border-slate-100 pt-2">
                                    {ticket.linkedPrs.map((pr) => (
                                      <a
                                        key={pr.number}
                                        href={pr.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-1.5 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-200"
                                      >
                                        <GitPullRequest
                                          aria-hidden="true"
                                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                                        />
                                        <span className="truncate">
                                          #{pr.number} {pr.headBranch}
                                        </span>
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </CardContent>
                            </Card>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Unmatched Open PRs */}
          {snapshot.unmatchedPrs.length > 0 && (
            <section aria-labelledby="unmatched-prs-heading" className="space-y-2">
              <h2 id="unmatched-prs-heading" className="text-base font-semibold text-slate-900">
                Open PRs Without Linked ClickUp Ticket ({snapshot.unmatchedPrs.length})
              </h2>
              <ul role="list" className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {snapshot.unmatchedPrs.map((pr) => (
                  <li key={pr.number}>
                    <a
                      href={pr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm hover:border-slate-300"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium text-slate-900">
                          <GitPullRequest
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-emerald-700"
                          />
                          <span className="truncate">
                            #{pr.number} {pr.title}
                          </span>
                        </div>
                        <p className="truncate font-mono text-xs text-slate-500">
                          {pr.headBranch} → {pr.baseBranch}
                        </p>
                      </div>
                      {pr.draft && (
                        <Badge variant="outline" className="shrink-0 text-xs">
                          Draft
                        </Badge>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {loading && !snapshot && (
        <div
          role="progressbar"
          aria-label="Loading Factory Board"
          className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600"
        >
          Loading ClickUp pipeline and GitHub pull requests…
        </div>
      )}
    </div>
  );
};
