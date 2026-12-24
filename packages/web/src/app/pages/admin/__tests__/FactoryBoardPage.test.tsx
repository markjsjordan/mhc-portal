import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const getMock = vi.fn();
const stableClient = { get: getMock };

vi.mock('@/core/hooks/api.js', () => ({
  useApiClient: () => stableClient,
}));

import { FactoryBoardPage, type FactoryBoardSnapshot } from '../FactoryBoardPage.js';

const MOCK_SNAPSHOT: FactoryBoardSnapshot = {
  generatedAt: '2026-12-14T02:00:00.000Z',
  repository: 'markjsjordan/mhc-portal',
  clickupWorkspaceId: '90144918710',
  clickupListId: '1000400000012236',
  integrations: {
    clickupConfigured: true,
    githubConfigured: true,
  },
  summary: {
    totalTickets: 2,
    activeInFlight: 0,
    awaitingQa: 1,
    awaitingHumanGate: 1,
    openPrCount: 2,
  },
  quotaPools: [
    {
      id: 'gemini-4-carbon-medium',
      label: 'Gemini 4 Carbon (Architect)',
      role: 'Architect / TA Spec',
      vendor: 'gemini',
      executor: 'agy',
      fallback: false,
      status: 'available',
      remainingPct: 80,
      activeWorkers: 1,
      capacity: 3,
      resetsAt: null,
    },
  ],
  columns: [
    { key: 'backlog', label: 'Backlog', stageTag: 'IDEA / TRIAGE', tickets: [] },
    { key: 'staged', label: 'Staged', stageTag: 'READY', tickets: [] },
    { key: 'in progress', label: 'In Progress', stageTag: 'ARCHITECT · IMPL', tickets: [] },
    {
      key: 'review',
      label: 'Review',
      stageTag: 'QA VERIFICATION',
      tickets: [
        {
          id: 'wdvf3a0001',
          name: 'Refactor EVV geofence check',
          status: 'review',
          rawStatus: 'review',
          url: 'https://app.clickup.com/t/wdvf3a0001',
          priority: 'high',
          tags: ['evv'],
          updatedAt: '2026-12-14T01:30:00.000Z',
          linkedPrs: [
            {
              number: 315,
              title: 'fix(evv): geofence check',
              url: 'https://github.com/markjsjordan/mhc-portal/pull/315',
              headBranch: 'fix/wdvf3a0001-geofence',
              baseBranch: 'develop',
              draft: false,
              state: 'open',
              updatedAt: '2026-12-14T01:40:00.000Z',
              ticketId: 'wdvf3a0001',
            },
          ],
        },
      ],
    },
    {
      key: 'merged',
      label: 'Merged',
      stageTag: 'RC PREVIEW · HUMAN GATE',
      humanGate: true,
      tickets: [
        {
          id: 'wdvf3a0002',
          name: 'Hide caregiver compliance beta',
          status: 'merged',
          rawStatus: 'merged',
          url: 'https://app.clickup.com/t/wdvf3a0002',
          priority: 'normal',
          tags: ['rc'],
          updatedAt: '2026-12-14T01:45:00.000Z',
          linkedPrs: [],
        },
      ],
    },
    { key: 'done', label: 'Done', stageTag: 'PRODUCTION', tickets: [] },
  ],
  unmatchedPrs: [
    {
      number: 316,
      title: 'chore: antigravity factory setup',
      url: 'https://github.com/markjsjordan/mhc-portal/pull/316',
      headBranch: 'chore/antigravity-factory-setup',
      baseBranch: 'develop',
      draft: true,
      state: 'open',
      updatedAt: '2026-12-14T01:55:00.000Z',
      ticketId: null,
    },
  ],
  warnings: [],
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/admin/factory']}>
      <Routes>
        <Route path="/admin/factory" element={<FactoryBoardPage />} />
      </Routes>
    </MemoryRouter>
  );

describe('FactoryBoardPage (/admin/factory)', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it('calls /api/admin/factory and renders quota pools, kanban columns, linked PRs, and unmatched PRs', async () => {
    getMock.mockResolvedValue({ success: true, data: MOCK_SNAPSHOT });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Agent Factory Board' })).toBeInTheDocument();
    expect(await screen.findByText('Gemini 4 Carbon (Architect)')).toBeInTheDocument();
    expect(getMock).toHaveBeenCalledWith('/api/admin/factory');
    expect(screen.getByText('Refactor EVV geofence check')).toBeInTheDocument();
    expect(screen.getByText('#315 fix/wdvf3a0001-geofence')).toBeInTheDocument();
    expect(screen.getByText('Hide caregiver compliance beta')).toBeInTheDocument();
    expect(screen.getByText('#316 chore: antigravity factory setup')).toBeInTheDocument();
  });

  it('filters tickets by search query', async () => {
    getMock.mockResolvedValue({ success: true, data: MOCK_SNAPSHOT });
    renderPage();

    await screen.findByText('Refactor EVV geofence check');
    const searchInput = screen.getByLabelText('Filter tickets, tags, or PR branches');
    fireEvent.change(searchInput, { target: { value: 'geofence' } });

    expect(screen.getByText('Refactor EVV geofence check')).toBeInTheDocument();
    expect(screen.queryByText('Hide caregiver compliance beta')).not.toBeInTheDocument();
  });

  it('displays the actual error message when loading fails with a network error', async () => {
    getMock.mockRejectedValue(new Error('network down'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load Factory Board: network down');
    expect(alert).not.toHaveTextContent(/verify admin access/i);
  });

  it('displays HTTP status code and server error message on API errors', async () => {
    const httpError = Object.assign(new Error('Forbidden'), {
      status: 403,
      response: { data: { message: 'Admin role required' } },
    });
    getMock.mockRejectedValue(httpError);
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load Factory Board (HTTP 403): Admin role required');
  });

  it('surfaces non-JSON response errors clearly', async () => {
    getMock.mockRejectedValue(new SyntaxError("Unexpected token '<', \"<!doctype\" is not valid JSON"));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/received non-JSON response/i);
  });
});
