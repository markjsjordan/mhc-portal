import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ClientDetail } from '../ClientDetail';
import type { Client } from '../../types';

let mockClient: Client;

vi.mock('@/core/hooks', () => ({
  usePermissions: () => ({ canAny: () => true }),
  useSectionAccess: () => ({ canWrite: true, readOnly: false }),
}));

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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/clients/client-1']}>
      <Routes>
        <Route path="/clients/:id" element={<ClientDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ClientDetail EmergencyContactsCard integration (wdvf3aenar)', () => {
  beforeEach(() => {
    mockClient = baseClient;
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
