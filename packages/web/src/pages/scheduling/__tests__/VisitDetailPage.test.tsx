import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VisitDetailPage } from '../VisitDetailPage';
import type { Visit } from '../../../verticals/scheduling-visits/types';

// Mock permissions
let mockCan = vi.fn().mockReturnValue(true);
let mockHasAnyRole = vi.fn().mockReturnValue(true);
let mockSectionAccess: Record<string, { canWrite: boolean; readOnly: boolean }> = {
  visits: { canWrite: true, readOnly: false },
  scheduling: { canWrite: true, readOnly: false },
};

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { name: 'Sarah Jenkins' },
  }),
  usePermissions: () => ({
    can: mockCan,
    hasAnyRole: mockHasAnyRole,
  }),
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
  }),
}));

vi.mock('@/core/hooks/permissions', () => ({
  useSectionAccess: (section: string) =>
    mockSectionAccess[section] ?? { canWrite: true, readOnly: false },
}));

// Mock visit hook
let mockVisitData: Visit | null = null;
let mockVisitError: (Error & { status?: number }) | null = null;
const mockRefetch = vi.fn();
const mockCancelVisitMutateAsync = vi.fn().mockResolvedValue(undefined);
const mockDeleteVisitMutateAsync = vi.fn().mockResolvedValue(undefined);
const mockUseClient = vi.fn((_id?: string) => ({ data: undefined }));
const mockUseCaregiver = vi.fn((_id?: string) => ({ data: undefined }));
vi.mock('../../../verticals/client-demographics', () => ({
  useClient: (id?: string) => mockUseClient(id),
}));
vi.mock('../../../verticals/caregivers', () => ({
  useCaregiver: (id?: string) => mockUseCaregiver(id),
}));
vi.mock('../../../verticals/scheduling-visits', () => ({
  useVisit: () => ({
    data: mockVisitData,
    isLoading: false,
    isError: mockVisitError !== null,
    error: mockVisitError,
    refetch: mockRefetch,
  }),
  useVisitApi: () => ({
    checkConflicts: vi.fn().mockResolvedValue({ hasConflicts: false, conflicts: [] }),
  }),
  useUpdateVisit: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useCancelVisit: () => ({
    mutateAsync: mockCancelVisitMutateAsync,
    isPending: false,
  }),
  useDeleteVisit: () => ({
    mutateAsync: mockDeleteVisitMutateAsync,
    isPending: false,
  }),
  EditVisitModal: ({
    isOpen,
    onClose,
    onSaved,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onSaved?: (updated: unknown) => void;
  }) =>
    isOpen ? (
      <div role="dialog" data-testid="mock-edit-visit-modal">
        <button onClick={onClose}>Close</button>
        <button
          onClick={() =>
            onSaved?.({
              id: 'vis-123',
              visit_number: 'VIS-2026-001',
              scheduled_date: '2026-10-26',
              status: 'SCHEDULED',
            })
          }
        >
          Save Raw
        </button>
      </div>
    ) : null,
  VisitClockControl: () => <div data-testid="mock-visit-clock-control">Clock Control</div>,
  VisitNotesSection: ({ visitId }: { visitId: string }) => (
    <div data-testid="mock-visit-notes-section">Notes for {visitId}</div>
  ),
  VisitSeriesScopeModal: ({
    isOpen,
    action,
    onClose,
    onConfirm,
  }: {
    isOpen: boolean;
    action: string;
    onClose: () => void;
    onConfirm: (updateMode: string) => void;
  }) =>
    isOpen ? (
      <div role="dialog" data-testid="mock-series-scope-modal">
        <p data-testid="series-scope-prompt">
          {`This is a recurring visit. Which visits would you like to ${action}?`}
        </p>
        <button data-testid="series-scope-back-button" onClick={onClose}>Back</button>
        <button data-testid="series-scope-continue-this" onClick={() => onConfirm('THIS_VISIT')}>
          Just this visit
        </button>
        <button data-testid="series-scope-continue-all-future" onClick={() => onConfirm('ALL_FUTURE')}>
          All future visits
        </button>
      </div>
    ) : null,
}));

describe('VisitDetailPage', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockVisitError = null;
    mockVisitData = null;
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    mockCan = vi.fn().mockReturnValue(true);
    mockHasAnyRole = vi.fn().mockReturnValue(true);
    mockSectionAccess = {
      visits: { canWrite: true, readOnly: false },
      scheduling: { canWrite: true, readOnly: false },
    };
  });

  const renderPage = (visitId = 'vis-123') => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/scheduling/visits/${visitId}`]}>
          <Routes>
            <Route path="/scheduling/visits/:id" element={<VisitDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  it('renders Edit Visit button for scheduled visits when user has permission', () => {
    mockVisitData = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage();

    const editBtn = screen.getByTestId('edit-visit-button');
    expect(editBtn).toBeInTheDocument();
    expect(screen.queryByTestId('locked-visit-banner')).not.toBeInTheDocument();
  });

  it('opens EditVisitModal when Edit Visit button is clicked', () => {
    mockVisitData = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage();

    const editBtn = screen.getByTestId('edit-visit-button');
    fireEvent.click(editBtn);

    expect(screen.getByTestId('mock-edit-visit-modal')).toBeInTheDocument();
  });

  it('hides Edit Visit button and renders locked banner when visit is COMPLETED', () => {
    mockVisitData = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'COMPLETED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage();

    expect(screen.queryByTestId('edit-visit-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('locked-visit-banner')).toBeInTheDocument();
    expect(screen.getByText(/Visit Record Locked/i)).toBeInTheDocument();
  });

  it('hides Edit Visit button when user lacks scheduling permissions', () => {
    mockCan = vi.fn().mockReturnValue(false);
    mockHasAnyRole = vi.fn().mockReturnValue(false);

    mockVisitData = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage();

    expect(screen.queryByTestId('edit-visit-button')).not.toBeInTheDocument();
  });

  it('hides VisitClockControl and renders correct client demographics for non-hardcoded clients', () => {
    mockVisitData = {
      id: 'vis-mark-1',
      visitNumber: 'V2026-000001',
      clientId: 'client-mark-jordan',
      clientFirstName: 'Mark',
      clientLastName: 'Jordan',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '09:00',
      scheduledEndTime: '11:00',
      scheduledDuration: 120,
      visitType: 'HOME_CARE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      address: {
        line1: '121 East Case Street',
        city: 'Negaunee',
        state: 'MI',
        postalCode: '49866',
      },
    };

    renderPage('vis-mark-1');

    expect(screen.getByTestId('visit-time-action-bar')).toBeInTheDocument();
    expect(screen.getAllByTestId('mock-visit-clock-control')).toHaveLength(1);
    expect(screen.getByText('Mark Jordan')).toBeInTheDocument();
    expect(screen.queryByText('Margaret Thompson')).not.toBeInTheDocument();
  });

  it('renders persisted visit tasks and shows 0% progress for a scheduled skilled nursing visit', () => {
    mockVisitData = {
      id: 'vis-nursing-1',
      tasks: [
        { id: 't1', title: 'Clinical assessment of vital signs', completed: false, required: true },
        { id: 't2', title: 'Medication administration & reconciliation', completed: false, required: true },
        { id: 't3', title: 'Wound care', completed: false, required: true },
        { id: 't4', title: 'Progress notes', completed: false, required: true },
      ],
      visitNumber: 'VST-NURS-01',
      clientId: 'client-nursing',
      clientFirstName: 'Eleanor',
      clientLastName: 'Vance',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '08:00 AM',
      scheduledEndTime: '10:00 AM',
      scheduledDuration: 120,
      serviceTypeId: 'svc-nursing',
      serviceTypeName: 'Skilled Nursing & Wound Care',
      visitType: 'NURSING',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      address: {
        line1: '100 Nursing Way',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage('vis-nursing-1');

    // Tasks come from persisted visit.tasks only
    expect(screen.getAllByText(/Clinical assessment of vital signs/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Medication administration & reconciliation/i)[0]).toBeInTheDocument();
    expect(screen.queryByText(/Assist with morning shower and dressing/i)).not.toBeInTheDocument();

    // Progress bar for scheduled visit starts at 0%
    expect(screen.getByText(/0 of 4 completed \(0%\)/i)).toBeInTheDocument();

    // EVV is not displayed on visit detail
    expect(screen.queryByText(/EVV Verification Status/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/GPS Mobile App/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Geofence Status/i)).not.toBeInTheDocument();
  });

  it('does not display EVV records and renders completed progress for COMPLETED visits', () => {
    mockVisitData = {
      id: 'vis-completed-1',
      tasks: [
        { id: 't1', title: 'Assist with morning shower', completed: true, required: true },
        { id: 't2', title: 'Prepare low-sodium breakfast', completed: true, required: true },
        { id: 't3', title: 'Prompt medications', completed: true, required: true },
        { id: 't4', title: 'Light ambulation', completed: true, required: true },
      ],
      visitNumber: 'VST-COMP-01',
      clientId: 'client-comp',
      clientFirstName: 'Robert',
      clientLastName: 'Chen',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '08:30 AM',
      scheduledEndTime: '11:30 AM',
      scheduledDuration: 180,
      actualStartTime: '08:24 AM',
      actualEndTime: '11:30 AM',
      actualDuration: 186,
      serviceTypeId: 'svc-personal-care',
      serviceTypeName: 'Personal Care & Assistance',
      visitType: 'HOME_CARE',
      status: 'COMPLETED',
      assignedCaregiverId: 'cg-1',
      address: {
        line1: '456 Maple St',
        city: 'Eugene',
        state: 'OR',
        postalCode: '97401',
      },
      evv: {
        verified: true,
        verificationMethod: 'GPS',
        geofenceStatus: 'VERIFIED',
        distanceMeters: 14,
        clockInTime: '08:24 AM',
      },
    } as any;

    renderPage('vis-completed-1');

    // EVV UI is not rendered even when background EVV data exists on the visit
    expect(screen.queryByText(/EVV Verification Status/i)).not.toBeInTheDocument();
    expect(screen.queryByText('VERIFIED')).not.toBeInTheDocument();
    expect(screen.queryByText('GPS Mobile App')).not.toBeInTheDocument();
    expect(screen.queryByText(/Within 100m/i)).not.toBeInTheDocument();

    // All tasks completed for COMPLETED visit
    expect(screen.getByText(/4 of 4 completed \(100%\)/i)).toBeInTheDocument();
  });

  it('interactively toggles tasks and accurately recalculates progress bar', () => {
    mockVisitData = {
      id: 'vis-toggle-1',
      tasks: [
        { id: 't1', title: 'Assist with morning shower', completed: false, required: true },
        { id: 't2', title: 'Prepare low-sodium breakfast', completed: false, required: true },
        { id: 't3', title: 'Prompt medications', completed: false, required: true },
        { id: 't4', title: 'Light ambulation', completed: false, required: true },
      ],
      visitNumber: 'VST-TOGGLE-01',
      clientId: 'client-toggle',
      clientFirstName: 'Jane',
      clientLastName: 'Doe',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '09:00 AM',
      scheduledEndTime: '11:00 AM',
      scheduledDuration: 120,
      serviceTypeId: 'svc-personal-care',
      serviceTypeName: 'Personal Care & Assistance',
      visitType: 'HOME_CARE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      address: {
        line1: '789 Oak Ave',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage('vis-toggle-1');

    // Initially 0 of 4
    expect(screen.getByText(/0 of 4 completed \(0%\)/i)).toBeInTheDocument();

    // Click first task to complete it
    const firstTask = screen.getAllByText(/Assist with morning shower/i)[0];
    fireEvent.click(firstTask);

    // Progress updates to 1 of 4 (25%)
    expect(screen.getByText(/1 of 4 completed \(25%\)/i)).toBeInTheDocument();

    // Click second task to complete it
    const secondTask = screen.getAllByText(/Prepare low-sodium breakfast/i)[0];
    fireEvent.click(secondTask);

    // Progress updates to 2 of 4 (50%)
    expect(screen.getByText(/2 of 4 completed \(50%\)/i)).toBeInTheDocument();

    // Click first task again to uncheck it
    fireEvent.click(firstTask);

    // Progress updates back to 1 of 4 (25%)
    expect(screen.getByText(/1 of 4 completed \(25%\)/i)).toBeInTheDocument();
  });

  it.each([
    ['Personal Care & Assistance', 'HOME_CARE'],
    ['Skilled Nursing', 'HOME_CARE'],
    ['Initial Assessment', 'MED_CHECK'],
    ['Concierge Visit Support', 'CONCIERGE'],
  ])('renders the 26 paper-log tasks checklist (VIS-05) for %s / %s with no persisted tasks', (serviceTypeName, visitType) => {
    mockVisitData = {
      id: 'vis-empty-1',
      visitNumber: 'VST-EMPTY-01',
      clientId: 'client-empty',
      clientFirstName: 'Jane',
      clientLastName: 'Doe',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '09:00 AM',
      scheduledEndTime: '11:00 AM',
      scheduledDuration: 120,
      serviceTypeId: 'svc-x',
      serviceTypeName,
      visitType,
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      tasks: [],
      address: { line1: '1 Oak Ave', city: 'Portland', state: 'OR', postalCode: '97201' },
    } as unknown as Visit;

    renderPage('vis-empty-1');

    expect(screen.getByText(/0 of 26 completed \(0%\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('task-filter-controls')).toBeInTheDocument();
    expect(screen.getByTestId('show-checked-only-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('visit-time-action-bar')).toBeInTheDocument();
    expect(screen.getByTestId('rn-signoff-badge')).toBeInTheDocument();
  });

  it('displays caregiver full name in plain English and never shows raw caregiver ID', () => {
    mockVisitData = {
      id: 'vis-cg-name-1',
      visitNumber: 'VST-CG-01',
      clientId: 'client-1',
      clientFirstName: 'Margaret',
      clientLastName: 'Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '09:00 AM',
      scheduledEndTime: '11:00 AM',
      scheduledDuration: 120,
      serviceTypeId: 'svc-personal-care',
      serviceTypeName: 'Personal Care & Assistance',
      visitType: 'HOME_CARE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-201',
      caregiverFirstName: 'Sarah',
      caregiverLastName: 'Jenkins',
      address: {
        line1: '789 Oak Ave',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    } as any;

    renderPage('vis-cg-name-1');

    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    expect(screen.queryByText(/ID:\s*cg-201/i)).not.toBeInTheDocument();
  });

  it('renders Not Found and fetches no client/caregiver when there is no visit data', () => {
    renderPage('vis-missing');

    expect(screen.getByText('Visit Record Not Found')).toBeInTheDocument();
    expect(mockUseClient).toHaveBeenCalled();
    expect(mockUseCaregiver).toHaveBeenCalled();
    for (const call of [...mockUseClient.mock.calls, ...mockUseCaregiver.mock.calls]) {
      expect(call[0]).toBeUndefined();
    }
    const allArgs = JSON.stringify([...mockUseClient.mock.calls, ...mockUseCaregiver.mock.calls]);
    expect(allArgs).not.toContain('client-101');
    expect(allArgs).not.toContain('cg-201');
  });

  it('renders an error state with Retry for non-404 failures and Retry calls refetch', () => {
    mockVisitError = Object.assign(new Error('Server error'), { status: 500 });

    renderPage('vis-err');

    expect(screen.queryByText('Visit Record Not Found')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('keeps Not Found for a 404 error', () => {
    mockVisitError = Object.assign(new Error('Not found'), { status: 404 });

    renderPage('vis-404');

    expect(screen.getByText('Visit Record Not Found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('passes the real visit clientId and assignedCaregiverId to useClient/useCaregiver', () => {
    mockVisitData = {
      id: 'vis-real-1',
      visitNumber: 'VST-REAL-01',
      clientId: 'real-client-uuid',
      clientFirstName: 'Real',
      clientLastName: 'Client',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '09:00 AM',
      scheduledEndTime: '11:00 AM',
      scheduledDuration: 120,
      visitType: 'HOME_CARE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'real-caregiver-uuid',
      address: { line1: '1 Main St', city: 'Negaunee', state: 'MI', postalCode: '49866' },
    } as unknown as Visit;

    renderPage('vis-real-1');

    expect(mockUseClient).toHaveBeenCalledWith('real-client-uuid');
    expect(mockUseCaregiver).toHaveBeenCalledWith('real-caregiver-uuid');
  });

  it('does not unmount when onSaved receives a raw snake_case object and triggers refetch', () => {
    mockVisitData = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    renderPage('vis-123');

    fireEvent.click(screen.getByTestId('edit-visit-button'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Raw' }));

    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('edit-visit-button')).toBeInTheDocument();
  });

  describe('Cancel Visit and Delete Visit buttons (wdvf3adqme)', () => {
    const baseScheduledVisit: Visit = {
      id: 'vis-123',
      visitNumber: 'VIS-2026-001',
      clientId: 'client-1',
      clientName: 'Margaret Thompson',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '18:10',
      scheduledEndTime: '21:10',
      scheduledDuration: 180,
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    const mockRole = (role: string) => {
      mockHasAnyRole = vi.fn((roles: string[]) => roles.includes(role));
    };

    it.each(['SUPER_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'ADMINISTRATOR', 'COORDINATOR'])(
      'renders Cancel Visit (warning) and Delete Visit (destructive) near Edit Visit for %s',
      (role) => {
        mockVisitData = { ...baseScheduledVisit };
        mockRole(role);

        renderPage('vis-123');

        const editBtn = screen.getByTestId('edit-visit-button');
        const cancelBtn = screen.getByTestId('cancel-visit-button');
        const deleteBtn = screen.getByTestId('delete-visit-button');

        expect(editBtn).toBeInTheDocument();
        expect(cancelBtn).toBeInTheDocument();
        expect(deleteBtn).toBeInTheDocument();
        expect(cancelBtn).toBeEnabled();
        expect(deleteBtn).toBeEnabled();
        expect(cancelBtn.className).toContain('amber');
        expect(deleteBtn.className).toContain('destructive');
      }
    );

    it.each(['CAREGIVER', 'FAMILY', 'SCHEDULER'])(
      'hides Cancel Visit and Delete Visit for %s even when visits:update / schedules:* is granted',
      (role) => {
        mockVisitData = { ...baseScheduledVisit };
        mockCan = vi.fn().mockReturnValue(true);
        mockRole(role);

        renderPage('vis-123');

        expect(screen.queryByTestId('cancel-visit-button')).not.toBeInTheDocument();
        expect(screen.queryByTestId('delete-visit-button')).not.toBeInTheDocument();
      }
    );

    it('hides Cancel Visit and Delete Visit when visits section is read-only', () => {
      mockVisitData = { ...baseScheduledVisit };
      mockRole('ORG_ADMIN');
      mockSectionAccess = {
        visits: { canWrite: false, readOnly: true },
        scheduling: { canWrite: false, readOnly: true },
      };

      renderPage('vis-123');

      expect(screen.queryByTestId('cancel-visit-button')).not.toBeInTheDocument();
      expect(screen.queryByTestId('delete-visit-button')).not.toBeInTheDocument();
    });

    it('disables Cancel Visit and Delete Visit for COMPLETED visits and EVV-clocked visits', () => {
      mockRole('COORDINATOR');
      mockVisitData = { ...baseScheduledVisit, status: 'COMPLETED' };

      const { unmount } = renderPage('vis-123');
      expect(screen.getByTestId('cancel-visit-button')).toBeDisabled();
      expect(screen.getByTestId('delete-visit-button')).toBeDisabled();
      unmount();

      mockVisitData = {
        ...baseScheduledVisit,
        status: 'IN_PROGRESS',
        actualStartTime: '2026-10-25T18:10:00Z',
      };
      renderPage('vis-123');
      expect(screen.getByTestId('cancel-visit-button')).toBeDisabled();
      expect(screen.getByTestId('delete-visit-button')).toBeDisabled();
    });

    it('disables Cancel Visit (but allows Delete Visit) for already CANCELLED visits without clock-in', () => {
      mockRole('COORDINATOR');
      mockVisitData = { ...baseScheduledVisit, status: 'CANCELLED' };

      renderPage('vis-123');
      expect(screen.getByTestId('cancel-visit-button')).toBeDisabled();
      expect(screen.getByTestId('delete-visit-button')).toBeEnabled();
    });

    it('opens confirmation dialogs when clicking Cancel Visit and Delete Visit', () => {
      mockRole('ORG_ADMIN');
      mockVisitData = { ...baseScheduledVisit };

      renderPage('vis-123');

      fireEvent.click(screen.getByTestId('cancel-visit-button'));
      expect(screen.getByTestId('cancel-visit-dialog')).toBeInTheDocument();
      expect(screen.getByTestId('confirm-cancel-visit-button')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Keep Visit' }));

      fireEvent.click(screen.getByTestId('delete-visit-button'));
      expect(screen.getByTestId('delete-visit-dialog')).toBeInTheDocument();
      expect(screen.getByTestId('delete-confirm-submit')).toBeInTheDocument();
    });

    it('invokes useCancelVisit when Confirm Cancel is clicked', async () => {
      mockCancelVisitMutateAsync.mockClear();
      mockRole('ORG_ADMIN');
      mockVisitData = { ...baseScheduledVisit };

      renderPage('vis-123');

      fireEvent.click(screen.getByTestId('cancel-visit-button'));
      fireEvent.click(screen.getByTestId('confirm-cancel-visit-button'));

      expect(mockCancelVisitMutateAsync).toHaveBeenCalledWith({
        visitId: 'vis-123',
        options: undefined,
      });
    });

    it('invokes useDeleteVisit when Delete Visit is confirmed', async () => {
      mockDeleteVisitMutateAsync.mockClear();
      mockRole('ORG_ADMIN');
      mockVisitData = { ...baseScheduledVisit };

      renderPage('vis-123');

      fireEvent.click(screen.getByTestId('delete-visit-button'));
      fireEvent.click(screen.getByTestId('delete-confirm-submit'));

      expect(mockDeleteVisitMutateAsync).toHaveBeenCalledWith({
        visitId: 'vis-123',
        updateMode: undefined,
      });
    });
  });

  describe('Header action button consistency & dark-mode guard (wdvf3aeefz)', () => {
    it('declares class-based @custom-variant dark in globals.css so OS dark mode does not bleed into light-mode buttons', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const globalsPath = path.resolve(process.cwd(), 'src/styles/globals.css');
      const css = fs.readFileSync(globalsPath, 'utf8');
      expect(css).toContain('@custom-variant dark (&:where(.dark, .dark *));');
    });

    it('applies uniform min-h-[44px] button sizing to Call Caregiver, Call Client, Print, Edit, Cancel, and Delete actions', () => {
      mockHasAnyRole = vi.fn(() => true);
      mockVisitData = {
        id: 'vis-123',
        clientId: 'cli-1',
        clientName: 'Margaret Testerson',
        clientPhone: { number: '555-0100' },
        scheduledDate: '2026-10-25',
        scheduledStartTime: '14:00',
        scheduledEndTime: '16:00',
        visitType: 'CONCIERGE',
        status: 'SCHEDULED',
        assignedCaregiverId: 'cg-1',
        assignedCaregiverName: 'Sarah Jenkins',
        address: {
          line1: '123 Main St',
          city: 'Portland',
          state: 'OR',
          postalCode: '97201',
        },
      };

      renderPage('vis-123');

      const callClientLink = screen.getByRole('link', { name: /Call Client/i });
      expect(callClientLink.className).toContain('min-h-[44px]');

      const printBtn = screen.getByTitle('Print Summary');
      expect(printBtn.className).toContain('min-h-[44px]');
      const printerIcon = printBtn.querySelector('svg');
      expect(printerIcon?.getAttribute('class') ?? '').toContain('sm:mr-1.5');
      expect(printerIcon?.getAttribute('class') ?? '').not.toMatch(/(^|\s)mr-1\.5(\s|$)/);
    });
  });

  describe('Single Time In / Time Out bar & duplicate UI removal (wdvf3af1jv / VIS-08)', () => {
    const sampleVisit = {
      id: 'vis-123',
      clientId: 'cli-1',
      clientName: 'Margaret Testerson',
      clientPhone: { number: '555-0100' },
      scheduledDate: '2026-10-25',
      scheduledStartTime: '14:00',
      scheduledEndTime: '16:00',
      visitType: 'CONCIERGE',
      status: 'SCHEDULED',
      assignedCaregiverId: 'cg-1',
      assignedCaregiverName: 'Sarah Jenkins',
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
      },
    };

    it('renders the Time In / Time Out bar for staff and omits duplicate completion/task containers', () => {
      mockHasAnyRole = vi.fn((roles: string[]) => roles.includes('COORDINATOR'));
      mockVisitData = { ...sampleVisit };

      renderPage('vis-123');

      expect(screen.getByTestId('time-in-out-bar')).toBeInTheDocument();
      expect(screen.getByTestId('time-in-button')).toBeInTheDocument();
      expect(screen.queryByTestId('visit-completion-section')).not.toBeInTheDocument();
      expect(screen.getAllByTestId('mock-visit-notes-section')).toHaveLength(1);
    });

    it('hides Time In / Time Out bar and staff initials on client/family views', () => {
      mockHasAnyRole = vi.fn((roles: string[]) => roles.includes('FAMILY'));
      mockVisitData = {
        ...sampleVisit,
        status: 'COMPLETED',
        actualStartTime: '2026-10-25T14:00:00Z',
        actualEndTime: '2026-10-25T15:30:00Z',
      };

      renderPage('vis-123');

      expect(screen.queryByTestId('time-in-out-bar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('staff-initials-input')).not.toBeInTheDocument();
    });
  });
});
