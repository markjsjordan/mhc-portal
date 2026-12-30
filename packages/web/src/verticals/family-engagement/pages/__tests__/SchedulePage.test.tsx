import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { VisitSummary } from '@folkcare/family-engagement';
import { SchedulePage } from '../SchedulePage';

const mockUseFamilyDashboard = vi.fn();

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (...args: unknown[]) => mockUseFamilyDashboard(...args),
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'family-1', name: 'Jane Family', role: 'FAMILY_MEMBER' },
  }),
}));

vi.mock('../../components', () => ({
  VisitCard: ({ visit, onClick }: { visit: VisitSummary; onClick: () => void }) => (
    <button type="button" data-testid={`visit-card-${visit.id}`} onClick={onClick}>
      {visit.caregiverName}
    </button>
  ),
  VisitTimeline: () => <div data-testid="visit-timeline" />,
}));

function makeVisit(id: string, caregiverName: string, startIso: string, endIso: string): VisitSummary {
  return {
    id,
    caregiverName,
    scheduledStartTime: startIso,
    scheduledEndTime: endIso,
    status: 'SCHEDULED',
  } as VisitSummary;
}

describe('SchedulePage view toggle and date navigation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Wednesday, May 13, 2026 (local week: Sun May 10 - Sat May 16)
    vi.setSystemTime(new Date(2026, 4, 13, 12, 0, 0));

    const visits: VisitSummary[] = [
      makeVisit(
        'v-this-week',
        'Alice ThisWeek',
        new Date(2026, 4, 14, 9, 0, 0).toISOString(),
        new Date(2026, 4, 14, 11, 0, 0).toISOString(),
      ),
      makeVisit(
        'v-next-week',
        'Bob NextWeek',
        new Date(2026, 4, 21, 9, 0, 0).toISOString(),
        new Date(2026, 4, 21, 11, 0, 0).toISOString(),
      ),
      makeVisit(
        'v-next-month',
        'Carol NextMonth',
        new Date(2026, 5, 10, 9, 0, 0).toISOString(),
        new Date(2026, 5, 10, 11, 0, 0).toISOString(),
      ),
    ];

    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: { name: 'Martha' },
        upcomingVisits: visits,
      },
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('filters visits to the current week by default and updates count label', () => {
    render(<SchedulePage />);

    expect(screen.getByText('This Week')).toBeInTheDocument();
    expect(screen.getByText('Upcoming Visits (1)')).toBeInTheDocument();
    expect(screen.getByTestId('visit-card-v-this-week')).toBeInTheDocument();
    expect(screen.queryByTestId('visit-card-v-next-week')).not.toBeInTheDocument();
    expect(screen.queryByTestId('visit-card-v-next-month')).not.toBeInTheDocument();
  });

  it('toggles between Week View and Month View and updates the reset button label', () => {
    render(<SchedulePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Month View' }));

    expect(screen.getByText('This Month')).toBeInTheDocument();
    expect(screen.getByText('Upcoming Visits (2)')).toBeInTheDocument();
    expect(screen.getByTestId('visit-card-v-this-week')).toBeInTheDocument();
    expect(screen.getByTestId('visit-card-v-next-week')).toBeInTheDocument();
    expect(screen.queryByTestId('visit-card-v-next-month')).not.toBeInTheDocument();
  });

  it('navigates forward and backward by 1 week in week mode and resets to This Week', () => {
    render(<SchedulePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByText('Upcoming Visits (1)')).toBeInTheDocument();
    expect(screen.getByTestId('visit-card-v-next-week')).toBeInTheDocument();
    expect(screen.queryByTestId('visit-card-v-this-week')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(screen.getByTestId('visit-card-v-this-week')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByTestId('visit-card-v-next-week')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /This Week/i }));
    expect(screen.getByTestId('visit-card-v-this-week')).toBeInTheDocument();
  });

  it('navigates by 1 month in month mode and shows empty state when no visits match', () => {
    render(<SchedulePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Month View' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));

    expect(screen.getByText('Upcoming Visits (1)')).toBeInTheDocument();
    expect(screen.getByTestId('visit-card-v-next-month')).toBeInTheDocument();

    // Two months ahead has no visits
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('No Visits This Month')).toBeInTheDocument();
    expect(screen.getByText('There are no scheduled visits for this month.')).toBeInTheDocument();

    // Reset back to current month
    fireEvent.click(screen.getByRole('button', { name: /This Month/i }));
    expect(screen.getByText('Upcoming Visits (2)')).toBeInTheDocument();
  });

  it('shows week empty state when navigating to an empty week', () => {
    render(<SchedulePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(screen.getByText('No Visits This Week')).toBeInTheDocument();
    expect(screen.getByText('There are no scheduled visits for this week.')).toBeInTheDocument();
  });
});
