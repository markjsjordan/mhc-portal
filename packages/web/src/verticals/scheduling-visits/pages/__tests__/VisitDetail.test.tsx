import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { VisitDetail } from '../VisitDetail';

const mockUseVisit = vi.fn();
const mockUseClient = vi.fn();
const mockUseCaregiver = vi.fn();
const mockUsePermissions = vi.fn();
const mockUseSectionAccess = vi.fn();
const mockRefetch = vi.fn();

vi.mock('../../hooks/useVisits', () => ({
  useVisit: (...args: unknown[]) => mockUseVisit(...args),
  useCancelVisit: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteVisit: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/verticals/client-demographics/hooks', () => ({
  useClient: (...args: unknown[]) => mockUseClient(...args),
}));

vi.mock('@/verticals/caregivers', () => ({
  useCaregiver: (...args: unknown[]) => mockUseCaregiver(...args),
}));

vi.mock('@/core/hooks', () => ({
  usePermissions: () => mockUsePermissions(),
}));

vi.mock('@/core/hooks/permissions', () => ({
  useSectionAccess: (...args: unknown[]) => mockUseSectionAccess(...args),
}));

vi.mock('../../components/VisitNotesSection', () => ({
  VisitNotesSection: ({ visitId }: { visitId: string }) => (
    <div data-testid="visit-notes-section-stub">Notes for {visitId}</div>
  ),
}));

vi.mock('../../components/EditVisitModal', () => ({
  EditVisitModal: () => null,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const BASE_VISIT = {
  id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  visitNumber: 'V-10042',
  clientId: 'c1d2e3f4-5678-4abc-9def-0123456789ab',
  clientFirstName: 'Eleanor',
  clientLastName: 'Vance',
  assignedCaregiverId: 'caregiver-1',
  caregiverFirstName: 'Maria',
  caregiverLastName: 'Lopez',
  serviceTypeName: 'Personal Care',
  visitType: 'PERSONAL_CARE',
  status: 'SCHEDULED',
  scheduledDate: '2026-12-24',
  scheduledStartTime: '09:00',
  scheduledEndTime: '11:30',
  scheduledDuration: 150,
  actualStartTime: '09:05',
  actualEndTime: '11:32',
  address: {
    street1: '123 Maple St',
    city: 'Miami',
    state: 'FL',
    postalCode: '33101',
  },
};

function renderVisitDetail() {
  return render(
    <MemoryRouter initialEntries={[`/visits/${BASE_VISIT.id}`]}>
      <Routes>
        <Route path="/visits/:id" element={<VisitDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('VisitDetail role-aware care sharing (VIS-00)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseVisit.mockReturnValue({
      data: BASE_VISIT,
      isLoading: false,
      error: null,
      refetch: mockRefetch,
    });
    mockUseClient.mockReturnValue({
      data: {
        id: BASE_VISIT.clientId,
        firstName: 'Eleanor',
        lastName: 'Vance',
        primaryAddress: { state: 'FL' },
      },
      isLoading: false,
    });
    mockUseCaregiver.mockReturnValue({
      data: {
        id: 'caregiver-1',
        firstName: 'Maria',
        lastName: 'Lopez',
      },
    });
    mockUseSectionAccess.mockReturnValue({
      canWrite: true,
      readOnly: false,
    });
  });

  it('shows admin/scheduler actions for ADMINISTRATOR role (VIS-01)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('ADMINISTRATOR'),
    });

    renderVisitDetail();
    expect(screen.getByTestId('edit-visit-button')).toBeInTheDocument();
    expect(screen.getByTestId('cancel-visit-button')).toBeInTheDocument();
    expect(screen.getByTestId('delete-visit-button')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-supervision-button')).toBeInTheDocument();
  });

  it('hides admin/scheduler actions from CAREGIVER role even if permissions allow (VIS-01)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    renderVisitDetail();
    expect(screen.queryByTestId('edit-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cancel-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('delete-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-supervision-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cadence-schedule-supervision-button')).not.toBeInTheDocument();
  });

  it('hides admin/scheduler actions from FAMILY role (VIS-01)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => false,
      hasAnyRole: (roles: string[]) => roles.includes('FAMILY'),
    });

    renderVisitDetail();
    expect(screen.queryByTestId('edit-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cancel-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('delete-visit-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-supervision-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cadence-schedule-supervision-button')).not.toBeInTheDocument();
  });

  it('formats visit times in 12-hour format and omits raw UUID from detail card (VIS-02)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('ADMINISTRATOR'),
    });

    renderVisitDetail();
    expect(screen.getByText(/9:00 AM\s*[-–]\s*11:30 AM/)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(BASE_VISIT.id))).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(BASE_VISIT.clientId))).not.toBeInTheDocument();
  });

  it('shows actual clock-in/out times to staff and hides them from FAMILY role (VIS-04)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    const { unmount } = renderVisitDetail();
    expect(screen.getByTestId('visit-actual-times')).toBeInTheDocument();
    expect(screen.getByTestId('visit-actual-start-time')).toHaveTextContent('9:05 AM');
    expect(screen.getByTestId('visit-actual-end-time')).toHaveTextContent('11:32 AM');
    unmount();

    mockUsePermissions.mockReturnValue({
      can: () => false,
      hasAnyRole: (roles: string[]) => roles.includes('FAMILY'),
    });

    renderVisitDetail();
    expect(screen.queryByTestId('visit-actual-times')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-actual-start-time')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-actual-end-time')).not.toBeInTheDocument();
  });

  it('renders interactive care task checklist with Required badges and toggles completion (VIS-05)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    renderVisitDetail();
    expect(screen.getByTestId('care-task-checklist')).toBeInTheDocument();
    expect(screen.getByTestId('care-task-progress-badge')).toHaveTextContent('0 / 5 Completed');
    expect(screen.getByTestId('care-task-required-task-hygiene')).toHaveTextContent('Required');
    expect(screen.queryByTestId('care-task-required-task-hydration')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('care-task-checkbox-task-hygiene'));
    expect(screen.getByTestId('care-task-progress-badge')).toHaveTextContent('1 / 5 Completed');
  });

  it('disables care task checklist checkboxes for FAMILY role (VIS-05)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => false,
      hasAnyRole: (roles: string[]) => roles.includes('FAMILY'),
    });

    renderVisitDetail();
    const checkbox = screen.getByTestId('care-task-checkbox-task-hygiene');
    expect(checkbox).toBeDisabled();
  });

  it('omits Safety Flags banner when no flags exist and renders it when safetyFlags/alerts are present (VIS-03)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    const { unmount } = renderVisitDetail();
    expect(screen.queryByTestId('safety-flags-banner')).not.toBeInTheDocument();
    unmount();

    mockUseVisit.mockReturnValue({
      data: {
        ...BASE_VISIT,
        safetyFlags: ['Fall Risk', 'Oxygen in Use'],
        alerts: ['Dog in Home'],
      },
      isLoading: false,
      error: null,
      refetch: mockRefetch,
    });

    renderVisitDetail();
    const banner = screen.getByTestId('safety-flags-banner');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent('Fall Risk');
    expect(banner).toHaveTextContent('Oxygen in Use');
    expect(banner).toHaveTextContent('Dog in Home');
  });

  it('renders one-tap Google Maps Directions link when service address is present (VIS-03)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    renderVisitDetail();
    const link = screen.getByTestId('visit-directions-link');
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute(
      'href',
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('123 Maple St, Miami, FL, 33101')}`
    );
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('renders Quick Wellness Summary card with Pending RN Sign-Off and Signed Off states (VIS-06)', () => {
    mockUsePermissions.mockReturnValue({
      can: () => true,
      hasAnyRole: (roles: string[]) => roles.includes('CAREGIVER'),
    });

    const { unmount } = renderVisitDetail();
    expect(screen.getByTestId('quick-wellness-summary')).toBeInTheDocument();
    expect(screen.getByTestId('rn-signoff-badge')).toHaveTextContent('Pending RN Sign-Off');
    unmount();

    mockUseVisit.mockReturnValue({
      data: {
        ...BASE_VISIT,
        rnSignedOff: true,
      },
      isLoading: false,
      error: null,
      refetch: mockRefetch,
    });

    renderVisitDetail();
    expect(screen.getByTestId('rn-signoff-badge')).toHaveTextContent('Signed Off');
  });
});
