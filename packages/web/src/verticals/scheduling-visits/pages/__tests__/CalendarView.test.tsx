import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { CalendarView } from '../CalendarView';
import { computeVisitMetrics } from '../../utils/visit-metrics.js';
import type { Visit } from '../../types';

// Mock react-router-dom
const mockNavigate = vi.fn();
const mockSetSearchParams = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams],
}));

// Mock react-query
const mockInvalidateQueries = vi.fn();
const mockRemoveQueries = vi.fn();
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: mockInvalidateQueries,
    removeQueries: mockRemoveQueries,
  }),
}));

// Mock sonner
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useAuth — mutable so individual tests can exercise different roles
let mockAuthUser: { id: string; roles: string[] } = {
  id: 'user-1',
  roles: ['COORDINATOR', 'ADMINISTRATOR'],
};
vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: mockAuthUser,
  }),
}));

// Mock visits data
const mockVisits: Visit[] = [
  {
    id: 'visit-1',
    organizationId: 'org-1',
    branchId: 'branch-1',
    clientId: 'client-1',
    visitNumber: 'V-001',
    visitType: 'HOME_CARE',
    serviceTypeId: 'st-1',
    serviceTypeName: 'Personal Care',
    scheduledDate: new Date('2026-10-18T10:00:00Z'),
    scheduledStartTime: '09:00',
    scheduledEndTime: '11:00',
    scheduledDuration: 120,
    timezone: 'America/New_York',
    assignedCaregiverId: undefined, // Unassigned
    clientFirstName: 'Eleanor',
    clientLastName: 'Vance',
    address: {
      line1: '123 Main St',
      city: 'Austin',
      state: 'TX',
      postalCode: '78701',
      country: 'USA',
    },
    status: 'UNASSIGNED',
    isUrgent: false,
    isPriority: false,
    requiresSupervision: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'visit-2',
    organizationId: 'org-1',
    branchId: 'branch-1',
    clientId: 'client-2',
    visitNumber: 'V-002',
    visitType: 'HOME_CARE',
    serviceTypeId: 'st-2',
    serviceTypeName: 'Companion Care',
    scheduledDate: new Date('2026-10-18T14:00:00Z'),
    scheduledStartTime: '14:00',
    scheduledEndTime: '16:00',
    scheduledDuration: 120,
    timezone: 'America/New_York',
    assignedCaregiverId: 'cg-1',
    clientFirstName: 'Arthur',
    clientLastName: 'Dent',
    address: {
      line1: '42 Galaxy Way',
      city: 'Austin',
      state: 'TX',
      postalCode: '78702',
      country: 'USA',
    },
    status: 'IN_PROGRESS',
    isUrgent: false,
    isPriority: false,
    requiresSupervision: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'visit-3',
    organizationId: 'org-1',
    branchId: 'branch-1',
    clientId: 'client-3',
    visitNumber: 'V-003',
    visitType: 'HOME_CARE',
    serviceTypeId: 'st-1',
    serviceTypeName: 'Personal Care',
    scheduledDate: new Date('2026-10-18T16:00:00Z'),
    scheduledStartTime: '16:00',
    scheduledEndTime: '18:00',
    scheduledDuration: 120,
    timezone: 'America/New_York',
    assignedCaregiverId: 'cg-2',
    clientFirstName: 'Ford',
    clientLastName: 'Prefect',
    address: {
      line1: '43 Galaxy Way',
      city: 'Austin',
      state: 'TX',
      postalCode: '78702',
      country: 'USA',
    },
    status: 'COMPLETED',
    isUrgent: false,
    isPriority: false,
    requiresSupervision: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

const mockAssignCaregiver = vi.fn().mockResolvedValue({ success: true });
const mockCheckConflicts = vi.fn().mockResolvedValue({ hasConflicts: false, conflicts: [] });
const mockRefetch = vi.fn();

let mockCalendarVisitsData: Visit[] = mockVisits;
let mockCalendarVisitsLoading = false;

// Mock useVisits hooks
vi.mock('../../hooks/useVisits', () => ({
  useCalendarVisits: () => ({
    data: mockCalendarVisitsData,
    isLoading: mockCalendarVisitsLoading,
    error: null,
    refetch: mockRefetch,
    isRefetching: false,
  }),
  useVisit: () => ({
    data: null,
    isLoading: false,
    error: null,
  }),
  useCaregiverAvailability: () => ({
    data: [],
    isLoading: false,
    error: null,
  }),
  useCaregiverAvailabilityRange: () => ({
    data: [],
    isLoading: false,
    error: null,
  }),
  useVisitApi: () => ({
    assignCaregiver: mockAssignCaregiver,
    checkConflicts: mockCheckConflicts,
  }),
}));

// Mock useCaregivers hook
vi.mock('@/verticals/caregivers/hooks/useCaregivers', () => ({
  useCaregivers: () => ({
    data: {
      items: [
        { id: 'cg-1', firstName: 'Sarah', lastName: 'Connor', status: 'ACTIVE' },
        { id: 'cg-2', firstName: 'John', lastName: 'Doe', status: 'ACTIVE' },
      ],
      total: 2,
    },
  }),
}));

// Mock useMyCaregiverId hook (default filter resolution) — mutable so
// individual tests can exercise a resolved caregiverId.
let mockMyCaregiverId: string | undefined = undefined;
vi.mock('@/verticals/caregivers/hooks/useMyCaregiverId', () => ({
  useMyCaregiverId: () => ({
    caregiverId: mockMyCaregiverId,
    isLoading: false,
  }),
}));

// Mock react-big-calendar to render a controllable mock calendar
vi.mock('react-big-calendar', () => {
  return {
    Calendar: ({ events, onSelectEvent, view, toolbar }: any) => (
      <div
        data-testid="big-calendar"
        data-view={view}
        data-toolbar={toolbar !== undefined ? String(toolbar) : undefined}
      >
        {events.map((evt: any) => (
          <div
            key={evt.id}
            data-testid={`calendar-event-${evt.id}`}
            onClick={() => onSelectEvent(evt)}
            style={{ backgroundColor: evt.color }}
          >
            <span>{evt.title}</span>
          </div>
        ))}
      </div>
    ),
    momentLocalizer: () => ({}),
  };
});

vi.mock('react-big-calendar/lib/addons/dragAndDrop', () => ({
  default: (component: any) => component,
}));

describe('CalendarView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCalendarVisitsData = mockVisits;
    mockCalendarVisitsLoading = false;
    mockAuthUser = { id: 'user-1', roles: ['COORDINATOR', 'ADMINISTRATOR'] };
    mockMyCaregiverId = undefined;
  });

  it('renders page header and responsive KPI metrics row with status color tokens', () => {
    render(<CalendarView />);

    const heading = screen.getByText('Scheduling Calendar');
    expect(heading).toBeInTheDocument();
    expect(heading.parentElement?.textContent).not.toContain('|');

    // Verify KPI metric chips
    expect(screen.getByTestId('kpi-unassigned')).toBeInTheDocument();
    expect(screen.getByText(/1 Unassigned/)).toBeInTheDocument();

    expect(screen.getByTestId('kpi-in-progress')).toBeInTheDocument();
    expect(screen.getByText(/1 In Progress/)).toBeInTheDocument();

    expect(screen.getByTestId('kpi-completed')).toBeInTheDocument();
    expect(screen.getByText(/1 Completed/)).toBeInTheDocument();
  });

  it('renders unified segmented control for Day, Week, and Month views and disables duplicate calendar toolbar', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    const dayBtn = screen.getByTestId('view-day');
    const weekBtn = screen.getByTestId('view-week');
    const monthBtn = screen.getByTestId('view-month');

    expect(dayBtn).toBeInTheDocument();
    expect(weekBtn).toBeInTheDocument();
    expect(monthBtn).toBeInTheDocument();

    // Verify calendar component has toolbar disabled to prevent duplicate Day/Week/Month selectors in the grid
    expect(screen.getByTestId('big-calendar')).toHaveAttribute('data-toolbar', 'false');

    // Switch to Day view
    await user.click(dayBtn);
    expect(screen.getByTestId('big-calendar')).toHaveAttribute('data-view', 'day');

    // Switch to Month view
    await user.click(monthBtn);
    expect(screen.getByTestId('big-calendar')).toHaveAttribute('data-view', 'month');
  });

  it('toggles single-source-of-truth status legend popover', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    // Initially legend popover is hidden
    expect(screen.queryByTestId('legend-popover')).not.toBeInTheDocument();

    // Click legend toggle button
    const legendBtn = screen.getByTestId('legend-toggle-button');
    await user.click(legendBtn);

    // Popover is displayed with legend content
    expect(screen.getByTestId('legend-popover')).toBeInTheDocument();
    expect(screen.getByText('Visit needs caregiver assignment')).toBeInTheDocument();

    // Click close button
    const closeBtn = screen.getByLabelText('Close legend');
    await user.click(closeBtn);

    expect(screen.queryByTestId('legend-popover')).not.toBeInTheDocument();
  });

  it('toggles collapsible left rail for mini calendar and filters', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    // Initially sidebar is closed
    expect(screen.queryByTestId('desktop-sidebar')).not.toBeInTheDocument();

    // Click toggle button
    const sidebarToggle = screen.getByLabelText('Toggle mini calendar and filters');
    await user.click(sidebarToggle);

    // Sidebar is opened
    expect(screen.getByTestId('desktop-sidebar')).toBeInTheDocument();

    // Click again to collapse
    await user.click(sidebarToggle);
    expect(screen.queryByTestId('desktop-sidebar')).not.toBeInTheDocument();
  });

  it('supports tap-to-reassign: clicking a visit opens modal and allows reassignment', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    // Click unassigned visit event
    const eventElement = screen.getByTestId('calendar-event-visit-1');
    await user.click(eventElement);

    // Modal opens with visit details and does not mount VisitDetailsPanel
    expect(screen.getByTestId('visit-action-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('visit-details-panel')).not.toBeInTheDocument();
    expect(screen.getByText('Eleanor Vance')).toBeInTheDocument();
    expect(screen.getByText('Personal Care')).toBeInTheDocument();

    // Select caregiver from dropdown
    const select = screen.getByTestId('reassign-caregiver-select');
    fireEvent.click(select);
    const option = await screen.findByRole('option', { name: /Sarah Connor/i });
    fireEvent.click(option);

    // Submit reassignment
    const submitBtn = screen.getByTestId('reassign-submit-button');
    await user.click(submitBtn);

    await waitFor(() => {
      expect(mockCheckConflicts).toHaveBeenCalledWith('visit-1', 'cg-1');
      expect(mockAssignCaregiver).toHaveBeenCalledWith('visit-1', 'cg-1', false);
    });

    // Modal closes cleanly without mounting a duplicate VisitDetailsPanel drawer
    await waitFor(() => {
      expect(screen.queryByTestId('visit-action-modal')).not.toBeInTheDocument();
    });
    expect(screen.queryByTestId('visit-details-panel')).not.toBeInTheDocument();
  });

  it('closes visit-action-modal without opening a second VisitDetailsPanel drawer (wdvf3ae4x8)', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    await user.click(screen.getByTestId('calendar-event-visit-1'));
    expect(screen.getByTestId('visit-action-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('visit-details-panel')).not.toBeInTheDocument();

    // Click the modal close (X) button
    const closeButton = screen.getByRole('button', { name: /close/i });
    await user.click(closeButton);

    expect(screen.queryByTestId('visit-action-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-details-panel')).not.toBeInTheDocument();
  });

  it('navigates to full visit details from the quick action modal', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    const eventElement = screen.getByTestId('calendar-event-visit-2');
    await user.click(eventElement);

    const fullDetailsBtn = screen.getByText('Full Details');
    await user.click(fullDetailsBtn);

    expect(mockNavigate).toHaveBeenCalledWith('/visits/visit-2');
  });

  it('filters visits when clicking a KPI chip', async () => {
    const user = userEvent.setup();
    render(<CalendarView />);

    // All 3 events are present
    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-3')).toBeInTheDocument();

    // Filter by Unassigned
    const unassignedChip = screen.getByTestId('kpi-unassigned');
    await user.click(unassignedChip);

    // Only visit-1 (unassigned) is shown
    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-event-visit-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-event-visit-3')).not.toBeInTheDocument();

    // Clear filter
    const clearBtn = screen.getByText('Clear filters');
    await user.click(clearBtn);

    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-3')).toBeInTheDocument();
  });

  it('defaults to showing only the logged-in caregiver\'s own visits', () => {
    mockAuthUser = { id: 'user-caregiver-1', roles: ['CAREGIVER'] };
    mockMyCaregiverId = 'cg-1';

    render(<CalendarView />);

    // visit-1 is unassigned, visit-2 is assigned to cg-1, visit-3 is
    // assigned to cg-2 (see mockVisits above) — only cg-1's visit
    // should render by default.
    expect(screen.queryByTestId('calendar-event-visit-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-event-visit-3')).not.toBeInTheDocument();

    // "Show all" is offered while the default is active
    expect(screen.getByText('Show all')).toBeInTheDocument();
  });

  it('removes the caregiver default with one click on "Show all"', async () => {
    mockAuthUser = { id: 'user-caregiver-1', roles: ['CAREGIVER'] };
    mockMyCaregiverId = 'cg-1';
    const user = userEvent.setup();

    render(<CalendarView />);

    expect(screen.queryByTestId('calendar-event-visit-1')).not.toBeInTheDocument();

    await user.click(screen.getByText('Show all'));

    // All visits (including the unassigned one) are now visible
    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-3')).toBeInTheDocument();
    expect(screen.queryByText('Show all')).not.toBeInTheDocument();
  });

  it('does not apply the caregiver default for admin/coordinator roles', () => {
    mockAuthUser = { id: 'user-1', roles: ['COORDINATOR', 'ADMINISTRATOR'] };
    mockMyCaregiverId = undefined;

    render(<CalendarView />);

    // All visits visible, no "Show all" affordance since no default applied
    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-visit-3')).toBeInTheDocument();
    expect(screen.queryByText('Show all')).not.toBeInTheDocument();
  });

  it('filters to unassigned visits when kpi-unassigned chip is clicked (wdvf3add17)', async () => {
    mockAuthUser = { id: 'user-1', roles: ['COORDINATOR', 'ADMINISTRATOR'] };
    mockMyCaregiverId = undefined;
    const user = userEvent.setup();

    render(<CalendarView />);

    await user.click(screen.getByTestId('kpi-unassigned'));

    expect(screen.getByTestId('calendar-event-visit-1')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-event-visit-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-event-visit-3')).not.toBeInTheDocument();
  });

  it('shows invalid caregiver banner with count=2 and filters to flagged visits (wdvf3aec1t)', async () => {
    mockAuthUser = { id: 'user-1', roles: ['COORDINATOR', 'ADMINISTRATOR'] };
    mockMyCaregiverId = undefined;
    const user = userEvent.setup();

    const origName2 = mockVisits[1]!.assignedCaregiverName;
    const origName3 = mockVisits[2]!.assignedCaregiverName;
    mockVisits[1]!.assignedCaregiverName = 'Care Giver';
    mockVisits[2]!.assignedCaregiverName = 'Caregiver Name';

    try {
      render(<CalendarView />);

      const banner = screen.getByTestId('invalid-caregiver-banner');
      expect(banner).toBeInTheDocument();
      expect(banner).toHaveTextContent(
        '2 visits have invalid caregiver records — these will fail EVV submission'
      );

      await user.click(screen.getByTestId('view-invalid-caregiver-visits-link'));

      expect(screen.queryByTestId('calendar-event-visit-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('calendar-event-visit-2')).toBeInTheDocument();
      expect(screen.getByTestId('calendar-event-visit-3')).toBeInTheDocument();
    } finally {
      mockVisits[1]!.assignedCaregiverName = origName2;
      mockVisits[2]!.assignedCaregiverName = origName3;
    }
  });

  it('computeVisitMetrics sums to visits.length for 1 unassigned, 1 in-progress, 1 completed (wdvf3aec1u)', () => {
    const result = computeVisitMetrics(mockVisits);
    expect(result.unassigned).toBe(1);
    expect(result.inProgress).toBe(1);
    expect(result.completed).toBe(1);
    expect(result.needsReview).toBe(0);
    expect(result.cancelled).toBe(0);
    expect(result.total).toBe(3);
    expect(
      result.unassigned +
        result.inProgress +
        result.completed +
        result.needsReview +
        result.cancelled
    ).toBe(mockVisits.length);
  });

  it('shows em-dash placeholder on KPI chips while loading (wdvf3aec1u)', () => {
    mockCalendarVisitsData = [];
    mockCalendarVisitsLoading = true;
    try {
      render(<CalendarView />);
      expect(screen.getByTestId('kpi-weekly')).toHaveTextContent('— Visits This Week');
      expect(screen.getByTestId('kpi-unassigned')).toHaveTextContent('— Unassigned');
      expect(screen.getByTestId('kpi-in-progress')).toHaveTextContent('— In Progress');
      expect(screen.getByTestId('kpi-completed')).toHaveTextContent('— Completed');
      expect(screen.getByTestId('kpi-needs-review')).toHaveTextContent('— Needs Review');
    } finally {
      mockCalendarVisitsData = mockVisits;
      mockCalendarVisitsLoading = false;
    }
  });

  it('shows em-dash placeholder on KPI status chips when metrics are inconsistent with visits.length (wdvf3aec1u)', () => {
    mockCalendarVisitsData = [
      {
        ...mockVisits[1]!,
        id: 'visit-scheduled-assigned',
        status: 'SCHEDULED',
        assignedCaregiverId: 'cg-1',
        requiresSupervision: false,
      },
    ];
    mockCalendarVisitsLoading = false;
    try {
      render(<CalendarView />);
      expect(screen.getByTestId('kpi-unassigned')).toHaveTextContent('— Unassigned');
      expect(screen.getByTestId('kpi-in-progress')).toHaveTextContent('— In Progress');
      expect(screen.getByTestId('kpi-completed')).toHaveTextContent('— Completed');
      expect(screen.getByTestId('kpi-needs-review')).toHaveTextContent('— Needs Review');
    } finally {
      mockCalendarVisitsData = mockVisits;
    }
  });

  it('renders KPI chips in priority order: Unassigned, In Progress, Weekly/Today, Completed, Needs Review (wdvf3aec1v)', () => {
    render(<CalendarView />);

    const kpiRegion = screen.getByRole('region', { name: 'Visit summary metrics' });
    const buttons = Array.from(kpiRegion.querySelectorAll('button[data-testid^="kpi-"]'));
    const testIds = buttons.map((btn) => btn.getAttribute('data-testid'));

    expect(testIds).toEqual([
      'kpi-unassigned',
      'kpi-in-progress',
      'kpi-weekly',
      'kpi-completed',
      'kpi-needs-review',
    ]);
  });

  it('applies amber tint to Unassigned chip when count > 0 and primary blue/green tokens to Weekly and Completed chips (wdvf3aec1v)', () => {
    render(<CalendarView />);

    const unassignedChip = screen.getByTestId('kpi-unassigned');
    expect(unassignedChip.className).toContain('bg-[#FFF3BF]');
    expect(unassignedChip.className).toContain('text-[#E67700]');

    const weeklyChip = screen.getByTestId('kpi-weekly');
    expect(weeklyChip.className).toContain('bg-[#3B5BDB]');

    const completedChip = screen.getByTestId('kpi-completed');
    expect(completedChip.className).toContain('bg-[#D3F9D8]');
    expect(completedChip.className).toContain('text-[#2F9E44]');
  });

  it('renders Unassigned chip without amber tint when count is 0 (wdvf3aec1v)', () => {
    mockCalendarVisitsData = mockVisits.filter((v) => v.status !== 'UNASSIGNED');
    render(<CalendarView />);

    const unassignedChip = screen.getByTestId('kpi-unassigned');
    expect(unassignedChip).toHaveTextContent('0 Unassigned');
    expect(unassignedChip.className).not.toContain('bg-[#FFF3BF]');
    expect(unassignedChip.className).toContain('text-muted-foreground');
  });

  it('renders "Schedule Snapshots" and "On-Call Staff" buttons and no "Backups" button (wdvf3aec1z)', () => {
    mockAuthUser = { id: 'user-1', roles: ['COORDINATOR', 'ADMINISTRATOR'] };
    mockMyCaregiverId = undefined;

    render(<CalendarView />);

    const snapshotsBtn = screen.getByTestId('calendar-schedule-backups-btn');
    expect(snapshotsBtn).toHaveTextContent('Schedule Snapshots');
    expect(screen.queryByRole('button', { name: /^Backups$/i })).not.toBeInTheDocument();

    const onCallBtn = screen.getByTestId('calendar-on-call-staff-btn');
    expect(onCallBtn).toHaveTextContent('On-Call Staff');
  });
});
