/**
 * Factory Board Service
 *
 * Aggregates live ClickUp list status (List 1000400000012236), open GitHub PRs
 * for markjsjordan/mhc-portal, and Antigravity worker quota pool configuration
 * for the /admin/factory Kanban dashboard.
 *
 * Security & HIPAA notes:
 * - Never logs or returns API tokens, auth headers, or raw upstream error bodies.
 * - All outbound fetches enforce an explicit timeout to prevent serverless hangs.
 */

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

export interface FactoryHttpResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

export type FactoryFetchFn = (
  url: string,
  init?: {
    headers?: Record<string, string>;
    signal?: AbortSignal;
  }
) => Promise<FactoryHttpResponse>;

interface ClickUpRawTask {
  id?: string;
  custom_id?: string | null;
  name?: string;
  url?: string;
  status?: { status?: string } | null;
  priority?: { priority?: string } | null;
  tags?: Array<{ name?: string }>;
  date_updated?: string | null;
}

interface ClickUpListResponse {
  tasks?: ClickUpRawTask[];
  last_page?: boolean;
}

interface GitHubRawPr {
  number?: number;
  title?: string;
  html_url?: string;
  draft?: boolean;
  state?: string;
  updated_at?: string;
  head?: { ref?: string };
  base?: { ref?: string };
}

export interface FactoryBoardOptions {
  fetchFn?: FactoryFetchFn;
  now?: () => Date;
  env?: Record<string, string | undefined>;
}

const DEFAULT_CLICKUP_WORKSPACE_ID = '90144918710';
const DEFAULT_CLICKUP_LIST_ID = '1000400000012236';
const DEFAULT_GITHUB_REPO = 'markjsjordan/mhc-portal';
const MAX_CLICKUP_PAGES = 5;
const UPSTREAM_TIMEOUT_MS = 8000;
const TICKET_KEY_PATTERN = /\b(wdvf[\da-z]{4,12})\b/i;

const COLUMN_DEFINITIONS: ReadonlyArray<{
  key: FactoryColumnKey;
  label: string;
  stageTag: string;
  humanGate?: boolean;
}> = [
  { key: 'backlog', label: 'Backlog', stageTag: 'IDEA / TRIAGE' },
  { key: 'staged', label: 'Staged', stageTag: 'READY' },
  { key: 'in progress', label: 'In Progress', stageTag: 'ARCHITECT · IMPL' },
  { key: 'review', label: 'Review', stageTag: 'QA VERIFICATION' },
  { key: 'merged', label: 'Merged', stageTag: 'RC PREVIEW · HUMAN GATE', humanGate: true },
  { key: 'done', label: 'Done', stageTag: 'PRODUCTION' },
];

function nonEmptyOrDefault(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : fallback;
}

function defaultFetch(
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
): Promise<FactoryHttpResponse> {
  return globalThis.fetch(url, init);
}

export function extractTicketId(text: string): string | null {
  const match = TICKET_KEY_PATTERN.exec(text);
  const key = match?.[1];
  return key !== undefined && key.length > 0 ? key.toLowerCase() : null;
}

function normalizeStatus(rawStatus: string): FactoryColumnKey | null {
  const normalized = rawStatus.trim().toLowerCase();
  if (
    normalized === 'backlog' ||
    normalized === 'staged' ||
    normalized === 'in progress' ||
    normalized === 'review' ||
    normalized === 'merged' ||
    normalized === 'done'
  ) {
    return normalized;
  }
  return null;
}

function parseTimestampMs(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw.length === 0) {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return new Date(parsed).toISOString();
}

function buildDefaultQuotaPools(inFlightCount: number, qaCount: number): FactoryQuotaPool[] {
  return [
    {
      id: 'gemini-4-carbon-medium',
      label: 'Gemini 4 Carbon (Architect)',
      role: 'Architect / TA Spec',
      vendor: 'gemini',
      executor: 'agy',
      fallback: false,
      status: 'available',
      remainingPct: null,
      activeWorkers: Math.min(inFlightCount, 2),
      capacity: 3,
      resetsAt: null,
    },
    {
      id: 'gemini-4-neon-low',
      label: 'Gemini 4 Neon (Impl + QA)',
      role: 'Implementer + QA',
      vendor: 'gemini',
      executor: 'agy',
      fallback: false,
      status: 'available',
      remainingPct: null,
      activeWorkers: Math.min(inFlightCount + qaCount, 3),
      capacity: 3,
      resetsAt: null,
    },
    {
      id: 'claude-sonnet-5-5-low',
      label: 'Claude Sonnet 5.5 (AGY Pool)',
      role: 'Fallback 1 (AGY)',
      vendor: 'anthropic',
      executor: 'agy',
      fallback: true,
      status: 'available',
      remainingPct: null,
      activeWorkers: 0,
      capacity: 2,
      resetsAt: null,
    },
    {
      id: 'anthropic-delegate',
      label: 'Anthropic Direct Delegate',
      role: 'Final Fallback',
      vendor: 'anthropic',
      executor: 'delegate',
      fallback: true,
      status: 'available',
      remainingPct: null,
      activeWorkers: 0,
      capacity: 2,
      resetsAt: null,
    },
  ];
}

function parsePoolStatus(value: unknown): FactoryQuotaPool['status'] {
  if (value === 'available' || value === 'degraded' || value === 'exhausted' || value === 'unknown') {
    return value;
  }
  return 'unknown';
}

function parsePoolVendor(value: unknown): FactoryQuotaPool['vendor'] {
  if (value === 'gemini' || value === 'anthropic') {
    return value;
  }
  return 'other';
}

function parseFiniteBoundedInt(value: unknown, min: number, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(min, Math.floor(value));
  }
  return fallback;
}

function parseSingleQuotaPool(item: unknown): FactoryQuotaPool | null {
  if (typeof item !== 'object' || item === null) {
    return null;
  }
  const record = item as Record<string, unknown>;
  const id = typeof record['id'] === 'string' && record['id'].length > 0 ? record['id'] : null;
  if (id === null) {
    return null;
  }
  const rawPct = record['remainingPct'];
  const remainingPct =
    typeof rawPct === 'number' && Number.isFinite(rawPct)
      ? Math.max(0, Math.min(100, rawPct))
      : null;

  return {
    id,
    label: typeof record['label'] === 'string' ? record['label'] : id,
    role: typeof record['role'] === 'string' ? record['role'] : 'Worker',
    vendor: parsePoolVendor(record['vendor']),
    executor: record['executor'] === 'delegate' ? 'delegate' : 'agy',
    fallback: Boolean(record['fallback']),
    status: parsePoolStatus(record['status']),
    remainingPct,
    activeWorkers: parseFiniteBoundedInt(record['activeWorkers'], 0, 0),
    capacity: parseFiniteBoundedInt(record['capacity'], 1, 2),
    resetsAt: typeof record['resetsAt'] === 'string' ? record['resetsAt'] : null,
  };
}

function parseConfiguredQuotaPools(
  rawJson: string | undefined,
  inFlightCount: number,
  qaCount: number,
  warnings: string[]
): FactoryQuotaPool[] {
  if (rawJson === undefined || rawJson.trim().length === 0) {
    return buildDefaultQuotaPools(inFlightCount, qaCount);
  }
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) {
      warnings.push('FACTORY_QUOTA_POOLS_JSON must be a JSON array; using default pool definitions.');
      return buildDefaultQuotaPools(inFlightCount, qaCount);
    }
    const pools = parsed
      .map((item) => parseSingleQuotaPool(item))
      .filter((pool): pool is FactoryQuotaPool => pool !== null);
    return pools.length > 0 ? pools : buildDefaultQuotaPools(inFlightCount, qaCount);
  } catch {
    warnings.push('Failed to parse FACTORY_QUOTA_POOLS_JSON; using default pool definitions.');
    return buildDefaultQuotaPools(inFlightCount, qaCount);
  }
}

async function fetchClickUpTasks(
  listId: string,
  token: string,
  fetchFn: FactoryFetchFn,
  warnings: string[]
): Promise<ClickUpRawTask[]> {
  const allTasks: ClickUpRawTask[] = [];
  for (let page = 0; page < MAX_CLICKUP_PAGES; page += 1) {
    const url = `https://api.clickup.com/api/v2/list/${encodeURIComponent(listId)}/task?include_closed=false&page=${page}`;
    try {
      const response = await fetchFn(url, {
        headers: {
          Authorization: token,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (!response.ok) {
        warnings.push(`ClickUp API returned HTTP ${response.status} on page ${page}.`);
        break;
      }
      const payload = (await response.json()) as ClickUpListResponse;
      const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
      allTasks.push(...tasks);
      if (payload.last_page === true || tasks.length === 0) {
        break;
      }
    } catch {
      warnings.push(`ClickUp API request failed on page ${page}.`);
      break;
    }
  }
  return allTasks;
}

async function fetchGitHubOpenPrs(
  repository: string,
  token: string | undefined,
  fetchFn: FactoryFetchFn,
  warnings: string[]
): Promise<FactoryPullRequest[]> {
  const url = `https://api.github.com/repos/${repository}/pulls?state=open&per_page=50`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token !== undefined && token.length > 0) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetchFn(url, {
      headers,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) {
      warnings.push(`GitHub API returned HTTP ${response.status} while listing open PRs.`);
      return [];
    }
    const payload = (await response.json()) as unknown;
    if (!Array.isArray(payload)) {
      return [];
    }
    return payload
      .filter((item): item is GitHubRawPr => typeof item === 'object' && item !== null)
      .map((pr) => {
        const headBranch = pr.head?.ref ?? '';
        const title = pr.title ?? 'Untitled PR';
        const ticketId = extractTicketId(headBranch) ?? extractTicketId(title);
        return {
          number: pr.number ?? 0,
          title,
          url: pr.html_url ?? '',
          headBranch,
          baseBranch: pr.base?.ref ?? 'develop',
          draft: Boolean(pr.draft),
          state: pr.state ?? 'open',
          updatedAt: pr.updated_at ?? '',
          ticketId,
        };
      })
      .filter((pr) => pr.number > 0);
  } catch {
    warnings.push('GitHub API request failed while listing open PRs.');
    return [];
  }
}

function buildColumnsFromTasks(
  rawTasks: ClickUpRawTask[],
  prsByTicket: Map<string, FactoryPullRequest[]>,
  matchedPrNumbers: Set<number>
): { columnsByKey: Map<FactoryColumnKey, FactoryColumn>; totalTickets: number } {
  const columnsByKey = new Map<FactoryColumnKey, FactoryColumn>();
  for (const def of COLUMN_DEFINITIONS) {
    columnsByKey.set(def.key, {
      key: def.key,
      label: def.label,
      stageTag: def.stageTag,
      ...(def.humanGate === true ? { humanGate: true } : {}),
      tickets: [],
    });
  }

  let totalTickets = 0;
  for (const raw of rawTasks) {
    const rawStatus = raw.status?.status ?? '';
    const columnKey = normalizeStatus(rawStatus);
    if (columnKey === null) {
      continue;
    }
    const rawId = raw.custom_id ?? raw.id ?? '';
    const id = rawId.trim();
    if (id.length === 0) {
      continue;
    }
    const lookupKey = id.toLowerCase();
    const linkedPrs = prsByTicket.get(lookupKey) ?? [];
    for (const pr of linkedPrs) {
      matchedPrNumbers.add(pr.number);
    }

    const trimmedName = raw.name?.trim() ?? '';
    const ticket: FactoryTicket = {
      id,
      name: trimmedName.length > 0 ? trimmedName : id,
      status: columnKey,
      rawStatus,
      url: raw.url ?? `https://app.clickup.com/t/${id}`,
      priority: raw.priority?.priority ?? null,
      tags: (raw.tags ?? [])
        .map((tag) => tag.name?.trim() ?? '')
        .filter((name) => name.length > 0),
      updatedAt: parseTimestampMs(raw.date_updated),
      linkedPrs,
    };

    columnsByKey.get(columnKey)?.tickets.push(ticket);
    totalTickets += 1;
  }

  return { columnsByKey, totalTickets };
}

export async function getFactoryBoardSnapshot(
  options: FactoryBoardOptions = {}
): Promise<FactoryBoardSnapshot> {
  const fetchFn = options.fetchFn ?? defaultFetch;
  const now = options.now ?? (() => new Date());
  const env = options.env ?? process.env;

  const clickupToken = env['CLICKUP_API_TOKEN']?.trim() ?? '';
  const githubToken = env['GITHUB_TOKEN']?.trim() ?? '';
  const clickupWorkspaceId = nonEmptyOrDefault(
    env['CLICKUP_WORKSPACE_ID'],
    DEFAULT_CLICKUP_WORKSPACE_ID
  );
  const clickupListId = nonEmptyOrDefault(env['CLICKUP_LIST_ID'], DEFAULT_CLICKUP_LIST_ID);
  const repository = nonEmptyOrDefault(env['GITHUB_REPO'], DEFAULT_GITHUB_REPO);

  const warnings: string[] = [];
  const hasClickUpToken = clickupToken.length > 0;
  const hasGitHubToken = githubToken.length > 0;

  if (!hasClickUpToken) {
    warnings.push('CLICKUP_API_TOKEN is not configured; live ClickUp tickets unavailable.');
  }

  const [rawTasks, openPrs] = await Promise.all([
    hasClickUpToken
      ? fetchClickUpTasks(clickupListId, clickupToken, fetchFn, warnings)
      : Promise.resolve([] as ClickUpRawTask[]),
    fetchGitHubOpenPrs(repository, hasGitHubToken ? githubToken : undefined, fetchFn, warnings),
  ]);

  const prsByTicket = new Map<string, FactoryPullRequest[]>();
  const matchedPrNumbers = new Set<number>();

  for (const pr of openPrs) {
    if (pr.ticketId !== null) {
      const existing = prsByTicket.get(pr.ticketId) ?? [];
      existing.push(pr);
      prsByTicket.set(pr.ticketId, existing);
    }
  }

  const { columnsByKey, totalTickets } = buildColumnsFromTasks(
    rawTasks,
    prsByTicket,
    matchedPrNumbers
  );

  const columns = COLUMN_DEFINITIONS.map((def) => columnsByKey.get(def.key)!);
  const inFlightCount = columnsByKey.get('in progress')?.tickets.length ?? 0;
  const awaitingQa = columnsByKey.get('review')?.tickets.length ?? 0;
  const awaitingHumanGate = columnsByKey.get('merged')?.tickets.length ?? 0;

  const unmatchedPrs = openPrs.filter((pr) => !matchedPrNumbers.has(pr.number));
  const quotaPools = parseConfiguredQuotaPools(
    env['FACTORY_QUOTA_POOLS_JSON'],
    inFlightCount,
    awaitingQa,
    warnings
  );

  return {
    generatedAt: now().toISOString(),
    repository,
    clickupWorkspaceId,
    clickupListId,
    integrations: {
      clickupConfigured: hasClickUpToken,
      githubConfigured: hasGitHubToken,
    },
    summary: {
      totalTickets,
      activeInFlight: inFlightCount,
      awaitingQa,
      awaitingHumanGate,
      openPrCount: openPrs.length,
    },
    quotaPools,
    columns,
    unmatchedPrs,
    warnings,
  };
}
