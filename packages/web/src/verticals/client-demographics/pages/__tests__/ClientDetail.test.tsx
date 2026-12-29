import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ClientDetail } from '../ClientDetail';
import type { Client } from '../../types';
import type { ClientVisitHistoryEntry } from '../../services/client-api';

let mockClient: Client;
let mockVisitHistoryItems: ClientVisitHistoryEntry[] = [];
const mockGetClientVisitHistory = vi.fn();

vi.mock('@/core/hooks', () => ({
  usePermissions: () => ({ canAny: () => true }),
  useSectionAccess: () => ({ canWrite: true, readOnly: false }),
}));

vi.mock('@/core/hooks/api', () => ({
  useApiClient: () => ({}),
}));

vi.mock('../../services/client-api', async () => {
  const actual = await vi.importActual<typeof import('../../services/client-api')>(
    '../../services/client-api'
  );
  return {
    ...actual,
    createClientApiService: () => ({
      ...actual.createClientApiService({} as never),
      getClientVisitHistory: mockGetClientVisitHistory,
    }),
  };
});

vi.mock('../../hooks', () => ({
  useClient: () => ({ data: mockClient, isLoading: false, error: null, refetch: vi.fn() }),
  useDeleteClient: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAddEmergencyContact: () => ({ mutateAsync: vi.fn() }),
  useUpdateEmergencyContact: () => ({ mutateAsync: vi.fn() }),
  useRemoveEmergencyContact: () => ({ mutateAsync: vi.fn() }),
  useUpdateClient: () => ({ mutateAsync: vi.fn() }),
  useClientImportantNotes: () => ({ data: [], isLoading: false, error: null, refetch: vi.fn() }),
  useAddClientImportantNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateClientImportantNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useClientPreferredSchedule: () => ({ data: { windows: [] }, isLoading: false, error: null, refetch: vi.fn() }),
  useUpdateClientPreferredSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('../../components', async () => {
  const actual = await vi.importActual<typeof import('../../components')>('../../components');
  return {
    ...actual,
    ClientStatusCard: () => <div data-testid="mock-status-card" />,
    ClientPreferredScheduleCard: () => <div data-testid="mock-preferred-schedule" />,
    ClientIntakeDetailsCards: () => <div data-testid="mock-intake-details" />,
    ClientPortalAccessCard: () => <div data-testid="mock-client-portal" />,
    FamilyPortalAccessCard: () => <div data-testid="mock-family-portal" />,
    VisitHistoryCard: () => <div data-testid="mock-visit-history" />,
    ClientTimelineCard: () => <div data-testid="mock-timeline" />,
  };
});

const baseClient: Client = {
  id: 'client-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientNumber: 'CL-001',
  firstName: 'John',
  lastName: 'Doe',
  dateOfBirth: '1950-01-01',
  primaryAddress: {
    type: 'HOME',
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  emergencyContacts: [
    {
      id: 'ec-1',
      name: 'Jane Smith',
      relationship: 'Daughter',
      phone: { number: '5125550101', type: 'MOBILE', canReceiveSMS: true },
      isPrimary: true,
      canMakeHealthcareDecisions: true,
    },
  ],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function makeVisit(overrides: Partial<ClientVisitHistoryEntry> = {}): ClientVisitHistoryEntry {
  return {
    id: 'visit-1',
    visitNumber: 'V-001',
    visitType: 'PERSONAL_CARE',
    serviceTypeName: 'Personal Care',
    scheduledDate: '2099-01-15',
    scheduledStartTime: '09:00',
    scheduledEndTime: '11:00',
    scheduledDuration: 120,
    status: 'ASSIGNED',
    statusHistory: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/clients/client-1']}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ClientDetail EmergencyContactsCard integration (wdvf3aenar)', () => {
  beforeEach(() => {
    mockClient = baseClient;
    mockVisitHistoryItems = [];
    mockGetClientVisitHistory.mockReset();
    mockGetClientVisitHistory.mockImplementation(async () => ({
      items: mockVisitHistoryItems,
      total: mockVisitHistoryItems.length,
      page: 1,
      limit: 50,
      totalPages: 1,
    }));
  });

  it('renders EmergencyContactsCard with contacts and keeps header Edit/Delete buttons unambiguous', () => {
    renderPage();
    expect(screen.getByTestId('client-emergency-contacts-card')).toBeInTheDocument();
    expect(screen.getByTestId('client-important-notes-card')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^edit$/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^delete$/i })).toHaveLength(1);
  });

  it('still renders EmergencyContactsCard with warning when emergencyContacts is empty', () => {
    mockClient = { ...baseClient, emergencyContacts: [] };
    renderPage();
    expect(screen.getByTestId('client-emergency-contacts-card')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/No emergency contact on file/i);
  });
});

describe('ClientDetail inactive client upcoming visits warning (wdvf3aewy2 / CLI-01)', () => {
  beforeEach(() => {
    mockClient = baseClient;
    mockVisitHistoryItems = [];
    mockGetClientVisitHistory.mockReset();
    mockGetClientVisitHistory.mockImplementation(async () => ({
      items: mockVisitHistoryItems,
      total: mockVisitHistoryItems.length,
      page: 1,
      limit: 50,
      totalPages: 1,
    }));
  });

  it('shows warning banner when client is INACTIVE and has upcoming visits', async () => {
    mockClient = { ...baseClient, status: 'INACTIVE' };
    mockVisitHistoryItems = [
      makeVisit({ id: 'v-1', scheduledDate: '2099-01-15', status: 'ASSIGNED' }),
      makeVisit({ id: 'v-2', scheduledDate: '2099-01-20', status: 'SCHEDULED' }),
    ];

    renderPage();

    const banner = await screen.findByTestId('inactive-upcoming-visits-warning');
    expect(banner).toHaveAttribute('role', 'alert');
    expect(banner).toHaveTextContent(/Inactive client has 2 upcoming visits/i);
    expect(banner).toHaveTextContent(/Scheduling/i);
  });

  it('does not show warning banner when client is ACTIVE even with upcoming visits', async () => {
    mockClient = { ...baseClient, status: 'ACTIVE' };
    mockVisitHistoryItems = [makeVisit({ id: 'v-1', scheduledDate: '2099-01-15', status: 'ASSIGNED' })];

    renderPage();

    expect(screen.queryByTestId('inactive-upcoming-visits-warning')).not.toBeInTheDocument();
  });

  it('does not show warning banner when client is INACTIVE and has zero upcoming visits', async () => {
    mockClient = { ...baseClient, status: 'INACTIVE' };
    mockVisitHistoryItems = [
      makeVisit({ id: 'v-past', scheduledDate: '2020-01-01', status: 'ASSIGNED' }),
      makeVisit({ id: 'v-cancelled', scheduledDate: '2099-01-15', status: 'CANCELLED' }),
      makeVisit({ id: 'v-completed', scheduledDate: '2099-01-16', status: 'COMPLETED' }),
    ];

    renderPage();

    await waitFor(() => {
      expect(mockGetClientVisitHistory).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('inactive-upcoming-visits-warning')).not.toBeInTheDocument();
  });
});

describe('ClientDetail full-width RN layout redesign (wdvf3af0bc)', () => {
  beforeEach(() => {
    mockClient = {
      ...baseClient,
      primaryPhone: { number: '5125550199', type: 'MOBILE', canReceiveSMS: true },
      assessmentData: {
        adls: { bathing: 'assistance', dressing: 'independent' },
        iadls: { mealPrep: 'dependent' },
        mobility: 'walker',
        codeStatus: 'dnr',
        conditions: ['Fall Risk'],
      },
      authorizationInfo: {
        number: 'AUTH-9988',
        approvedHours: 20,
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
      },
      consents: {
        careAgreement: true,
        hipaa: true,
        financialResponsibility: false,
        evv: false,
      },
    };
    mockVisitHistoryItems = [
      makeVisit({ id: 'v-u1', scheduledDate: '2099-01-15', status: 'UNASSIGNED', scheduledDuration: 120 }),
    ];
    mockGetClientVisitHistory.mockReset();
    mockGetClientVisitHistory.mockImplementation(async () => ({
      items: mockVisitHistoryItems,
      total: mockVisitHistoryItems.length,
      page: 1,
      limit: 50,
      totalPages: 1,
    }));
  });

  it('removes the Timeline card and dead View full visit history button', () => {
    renderPage();
    expect(screen.queryByTestId('mock-timeline')).not.toBeInTheDocument();
    expect(screen.queryByText(/View Full Visit History/i)).not.toBeInTheDocument();
  });

  it('renders sticky horizontal Quick Actions bar with all 6 RN actions', () => {
    renderPage();
    const bar = screen.getByTestId('sticky-quick-actions-bar');
    expect(bar).toBeInTheDocument();
    expect(bar).toHaveClass('sticky');
    expect(bar).toHaveTextContent(/Medications/i);
    expect(bar).toHaveTextContent(/Report Incident/i);
    expect(bar).toHaveTextContent(/Schedule Visit/i);
    expect(bar).toHaveTextContent(/Assign Caregiver/i);
    expect(bar).toHaveTextContent(/Call Client/i);
    expect(bar).toHaveTextContent(/Add Clinical Note/i);
  });

  it('renders clinical header alert badges, 3-column upper cards, assessment pills, and compliance strip', async () => {
    renderPage();
    const banner = screen.getByTestId('clinical-header-banner');
    expect(banner).toHaveTextContent(/CL-001/);
    expect(banner).toHaveTextContent(/EVV Consent Unsigned/i);
    expect(banner).toHaveTextContent(/Fall Risk/i);
    expect(banner).toHaveTextContent(/DNR/i);
    await waitFor(() => {
      expect(banner).toHaveTextContent(/1 Unassigned Visit/i);
    });
    expect(screen.getByTestId('demographics-care-team-card')).toBeInTheDocument();
    expect(screen.getByTestId('clinical-alerts-card')).toBeInTheDocument();
    expect(screen.getByTestId('authorization-utilization-card')).toBeInTheDocument();
    expect(screen.getByTestId('care-assessment-card')).toBeInTheDocument();
    expect(screen.getByTestId('compliance-access-strip')).toBeInTheDocument();
  });
});

