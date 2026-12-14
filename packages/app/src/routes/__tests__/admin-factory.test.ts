import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

let currentRoles: string[] = ['ADMIN'];

vi.mock('@folkcare/core', () => ({
  getDatabase: vi.fn(() => ({})),
  AuthMiddleware: vi.fn().mockImplementation(function () {
    return {
      requireAuth: vi.fn(async (req: Record<string, unknown>, _res: unknown, next: () => void) => {
        req['user'] = {
          userId: 'user-admin-1',
          organizationId: 'org-1',
          roles: currentRoles,
        };
        next();
      }),
    };
  }),
}));

vi.mock('@folkcare/core/service/cache.service', () => ({
  getCacheService: vi.fn(() => ({
    getStats: vi.fn().mockResolvedValue({}),
    delPattern: vi.fn().mockResolvedValue(true),
    clearAll: vi.fn().mockResolvedValue(true),
  })),
}));

import adminRouter from '../admin.js';
import {
  getFactoryBoardSnapshot,
  extractTicketId,
  type FactoryFetchFn,
} from '../../services/factory-board.service.js';

const FIXED_NOW = new Date('2026-12-14T02:00:00.000Z');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GET /api/admin/factory', () => {
  const originalClickupToken = process.env['CLICKUP_API_TOKEN'];
  const originalGithubToken = process.env['GITHUB_TOKEN'];

  function buildApp(): express.Express {
    const app = express();
    app.use('/api/admin', adminRouter);
    return app;
  }

  beforeEach(() => {
    currentRoles = ['ADMIN'];
    delete process.env['CLICKUP_API_TOKEN'];
    delete process.env['GITHUB_TOKEN'];
  });

  afterEach(() => {
    if (originalClickupToken !== undefined) {
      process.env['CLICKUP_API_TOKEN'] = originalClickupToken;
    } else {
      delete process.env['CLICKUP_API_TOKEN'];
    }
    if (originalGithubToken !== undefined) {
      process.env['GITHUB_TOKEN'] = originalGithubToken;
    } else {
      delete process.env['GITHUB_TOKEN'];
    }
    vi.restoreAllMocks();
  });

  it('rejects non-admin users with 403', async () => {
    currentRoles = ['CAREGIVER'];
    const app = buildApp();
    const res = await request(app).get('/api/admin/factory');

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('INSUFFICIENT_PERMISSIONS');
  });

  it('returns graceful degraded snapshot when tokens are not configured', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse([]));

    const app = buildApp();
    const res = await request(app).get('/api/admin/factory');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.integrations.clickupConfigured).toBe(false);
    expect(res.body.data.columns).toHaveLength(6);
    expect(res.body.data.warnings).toContain(
      'CLICKUP_API_TOKEN is not configured; live ClickUp tickets unavailable.'
    );
  });
});

describe('factory-board.service', () => {
  it('extracts wdvf ticket IDs from branch names and PR titles', () => {
    expect(extractTicketId('fix/wdvf3aeeyv-hide-credentials')).toBe('wdvf3aeeyv');
    expect(extractTicketId('feat(web): add board (WDVF3A1234)')).toBe('wdvf3a1234');
    expect(extractTicketId('chore/antigravity-factory-setup')).toBeNull();
  });

  it('aggregates paginated ClickUp tasks, links matching GitHub PRs, and computes summary counts', async () => {
    const fetchMock: FactoryFetchFn = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      if (parsed.hostname === 'api.clickup.com' && parsed.searchParams.get('page') === '0') {
        return jsonResponse({
          last_page: false,
          tasks: [
            {
              id: 'wdvf3a0001',
              name: 'Refactor EVV geofence validation',
              url: 'https://app.clickup.com/t/wdvf3a0001',
              status: { status: 'review' },
              priority: { priority: 'high' },
              tags: [{ name: 'evv' }],
              date_updated: '1797213600000',
            },
            {
              id: 'wdvf3a0002',
              name: 'Stage caregiver compliance toggle',
              url: 'https://app.clickup.com/t/wdvf3a0002',
              status: { status: 'merged' },
              priority: { priority: 'normal' },
              tags: [{ name: 'rc' }],
              date_updated: '1797213600000',
            },
          ],
        });
      }
      if (parsed.hostname === 'api.clickup.com' && parsed.searchParams.get('page') === '1') {
        return jsonResponse({
          last_page: true,
          tasks: [
            {
              id: 'wdvf3a0003',
              name: 'Fix shift clock-in toast',
              url: 'https://app.clickup.com/t/wdvf3a0003',
              status: { status: 'in progress' },
              priority: { priority: 'urgent' },
              tags: [{ name: 'bug' }],
              date_updated: '1797213600000',
            },
          ],
        });
      }
      if (parsed.hostname === 'api.github.com') {
        return jsonResponse([
          {
            number: 315,
            title: 'fix(evv): geofence validation (wdvf3a0001)',
            html_url: 'https://github.com/markjsjordan/mhc-portal/pull/315',
            draft: false,
            state: 'open',
            updated_at: '2026-12-14T01:45:00Z',
            head: { ref: 'fix/wdvf3a0001-geofence' },
            base: { ref: 'develop' },
          },
          {
            number: 316,
            title: 'chore: antigravity setup',
            html_url: 'https://github.com/markjsjordan/mhc-portal/pull/316',
            draft: true,
            state: 'open',
            updated_at: '2026-12-14T01:55:00Z',
            head: { ref: 'chore/antigravity-factory-setup' },
            base: { ref: 'develop' },
          },
        ]);
      }
      return jsonResponse({ error: 'Not Found' }, 404);
    });

    const snapshot = await getFactoryBoardSnapshot({
      fetchFn: fetchMock,
      now: () => FIXED_NOW,
      env: {
        CLICKUP_API_TOKEN: 'pk_test_secret_token',
        GITHUB_TOKEN: 'ghp_test_secret_token',
      },
    });

    expect(snapshot.generatedAt).toBe('2026-12-14T02:00:00.000Z');
    expect(snapshot.integrations).toEqual({
      clickupConfigured: true,
      githubConfigured: true,
    });
    expect(snapshot.summary).toEqual({
      totalTickets: 3,
      activeInFlight: 1,
      awaitingQa: 1,
      awaitingHumanGate: 1,
      openPrCount: 2,
    });

    const reviewCol = snapshot.columns.find((c) => c.key === 'review');
    expect(reviewCol?.tickets).toHaveLength(1);
    expect(reviewCol?.tickets[0]?.linkedPrs).toHaveLength(1);
    expect(reviewCol?.tickets[0]?.linkedPrs[0]?.number).toBe(315);

    const mergedCol = snapshot.columns.find((c) => c.key === 'merged');
    expect(mergedCol?.humanGate).toBe(true);
    expect(mergedCol?.tickets).toHaveLength(1);

    expect(snapshot.unmatchedPrs).toHaveLength(1);
    expect(snapshot.unmatchedPrs[0]?.number).toBe(316);
    expect(snapshot.warnings).toEqual([]);

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('pk_test_secret_token');
    expect(serialized).not.toContain('ghp_test_secret_token');
  });

  it('parses custom FACTORY_QUOTA_POOLS_JSON and falls back safely on invalid JSON', async () => {
    const emptyFetch: FactoryFetchFn = vi.fn(async () => jsonResponse([]));

    const validSnap = await getFactoryBoardSnapshot({
      fetchFn: emptyFetch,
      now: () => FIXED_NOW,
      env: {
        FACTORY_QUOTA_POOLS_JSON: JSON.stringify([
          {
            id: 'gemini-4-neon-low',
            label: 'Neon Worker Pool',
            role: 'Impl + QA',
            vendor: 'gemini',
            executor: 'agy',
            fallback: false,
            status: 'degraded',
            remainingPct: 35,
            activeWorkers: 2,
            capacity: 3,
            resetsAt: '2026-12-14T06:00:00Z',
          },
        ]),
      },
    });
    expect(validSnap.quotaPools).toHaveLength(1);
    expect(validSnap.quotaPools[0]?.remainingPct).toBe(35);
    expect(validSnap.quotaPools[0]?.status).toBe('degraded');

    const invalidSnap = await getFactoryBoardSnapshot({
      fetchFn: emptyFetch,
      now: () => FIXED_NOW,
      env: {
        FACTORY_QUOTA_POOLS_JSON: '{not-valid-json',
      },
    });
    expect(invalidSnap.quotaPools).toHaveLength(4);
    expect(invalidSnap.warnings).toContain(
      'Failed to parse FACTORY_QUOTA_POOLS_JSON; using default pool definitions.'
    );
  });
});
