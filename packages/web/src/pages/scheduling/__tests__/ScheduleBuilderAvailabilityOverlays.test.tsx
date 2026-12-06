import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTodayDateString } from '@/verticals/scheduling-visits/utils/week-load.js';

const { mockAssignCaregiver, mockRangeData, mockToastWarning } = vi.hoisted(() => ({
  mockAssignCaregiver: vi.fn().mockResolvedValue({}),
  mockRangeData: { current: [] as unknown[] },
  mockToastWarning: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: (...args: unknown[]) => mockToastWarning(...args),
  },
}));

vi.mock('@/core/hooks', () => ({
  useIsMobile: () => false,
}));

vi.mock('@/core/hooks/useTimezone.js', () => ({
  useTimezone: () => ({ timezone: 'UTC' }),
}));

vi.mock('@/verticals/caregivers/hooks/useCaregivers', () => ({
  useCaregivers: () => ({
    data: {
      items: [
        { id: 'cg-1', firstName: 'Jane', lastName: 'Doe', role: 'CNA' },
        { id: 'cg-2', firstName: 'Bob', lastName: 'Smith', role: 'HHA' },
      ],
    },
  }),
}));

vi.mock('@/verticals/scheduling-visits/hooks/useVisits', () => ({
  useCalendarVisits: () => ({
    data: [
      {
        id: 'visit-unassigned-1',
        clientId: 'client-1',
        clientFirstName: 'Alice',
        clientLastName: 'Client',
        assignedCaregiverId: null,
        scheduledDate: getTodayDateString('UTC'),
        scheduledStartTime: '07:00',
        scheduledEndTime: '08:00',
        scheduledDuration: 60,
        status: 'SCHEDULED',
      },
    ],
    isLoading: false,
    refetch: vi.fn().mockResolvedValue({}),
  }),
  useVisitApi: () => ({
    assignCaregiver: (...args: unknown[]) => mockAssignCaregiver(...args),
    createVisit: vi.fn(),
    createPattern: vi.fn(),
  }),
  useCaregiverAvailability: () => ({
    data: [
      { caregiver_id: 'cg-1', available: true },
      { caregiver_id: 'cg-2', available: true },
    ],
  }),
  useCaregiverAvailabilityRange: () => ({
    data: mockRangeData.current,
  }),
}));

vi.mock('@/verticals/client-demographics/hooks/useClients', () => ({
  useClients: () => ({
    data: {
      items: [
        {
          id: 'client-1',
          firstName: 'Alice',
          lastName: 'Client',
          primaryAddress: { state: 'FL' },
          intakeDate: '2025-01-01T00:00:00.000Z',
          createdAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    },
  }),
}));

vi.mock('@/verticals/scheduling-visits/utils/supervisory-cadence', () => ({
  calculateSupervisoryCadence: () => ({ showAlert: false }),
}));

import ScheduleBuilderPage from '../ScheduleBuilderPage.js';

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ScheduleBuilderPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ScheduleBuilderPage availability overlays (wdvf3ae5c8)', () => {
  const today = getTodayDateString('UTC');

  beforeEach(() => {
    vi.clearAllMocks();
    mockRangeData.current = [
      {
        caregiverId: 'cg-1',
        maxHoursPerWeek: 30,
        bookedHours: 32,
        overtimeRisk: true,
        complianceStatus: 'COMPLIANT',
        days: {
          [today]: {
            date: today,
            isAvailable: true,
            windows: [{ startTime: '09:00', endTime: '17:00' }],
          },
        },
      },
      {
        caregiverId: 'cg-2',
        maxHoursPerWeek: 40,
        bookedHours: 16,
        overtimeRisk: false,
        complianceStatus: 'EXPIRING_SOON',
        days: {
          [today]: {
            date: today,
            isAvailable: false,
            isBlackout: true,
            blackoutReason: 'Vacation',
          },
        },
      },
    ];
  });

  it('renders per-hour available, outside, and blackout shading plus PTO banner', () => {
    renderPage();

    // cg-1 is available 09:00-17:00, outside at 07:00
    expect(screen.getByTestId('slot-cg-1-7').getAttribute('data-availability')).toBe('outside');
    expect(screen.getByTestId('slot-cg-1-9').getAttribute('data-availability')).toBe('available');
    expect(screen.getByTestId('slot-cg-1-18').getAttribute('data-availability')).toBe('outside');

    // cg-2 is on blackout PTO
    expect(screen.getByTestId('slot-cg-2-10').getAttribute('data-availability')).toBe('blackout');
    expect(screen.getByTestId('caregiver-blackout-banner-cg-2')).toHaveTextContent('PTO: Vacation');
  });

  it('shows bookedHours / maxHoursPerWeek utilization badge with overtimeRisk indicator', () => {
    renderPage();

    const cg1Badge = screen.getByTestId('caregiver-utilization-cg-1');
    expect(cg1Badge).toHaveTextContent('32h / 30h');
    expect(cg1Badge.getAttribute('data-overtime-risk')).toBe('true');

    const cg2Badge = screen.getByTestId('caregiver-utilization-cg-2');
    expect(cg2Badge).toHaveTextContent('16h / 40h');
    expect(cg2Badge.getAttribute('data-overtime-risk')).toBe('false');
  });

  it('shows a non-blocking warning indicator when dropping a visit onto an unavailable or PTO slot', async () => {
    renderPage();

    const unassignedCard = screen.getByTestId('builder-unassigned-visit');
    fireEvent.dragStart(unassignedCard);

    const ptoSlot = screen.getByTestId('slot-cg-2-10');
    fireEvent.drop(ptoSlot);

    await waitFor(() => {
      expect(mockAssignCaregiver).toHaveBeenCalledWith('visit-unassigned-1', 'cg-2', false);
    });

    expect(mockToastWarning).toHaveBeenCalled();
    expect(screen.getByTestId('availability-drop-warning')).toHaveTextContent(
      'Bob Smith is on PTO / Unavailable (Vacation)'
    );
  });
});
