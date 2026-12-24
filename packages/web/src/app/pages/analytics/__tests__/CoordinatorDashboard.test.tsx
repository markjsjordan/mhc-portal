import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CoordinatorDashboard } from '../CoordinatorDashboard';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockUseDashboardStats = vi.fn();
const mockUseComplianceAlerts = vi.fn();
const mockUseClients = vi.fn();

vi.mock('@/verticals/analytics-reporting/hooks/useAnalytics', () => ({
  useDashboardStats: (...args: unknown[]) => mockUseDashboardStats(...args),
  useComplianceAlerts: (...args: unknown[]) => mockUseComplianceAlerts(...args),
}));

vi.mock('@/verticals/client-demographics/hooks/useClients', () => ({
  useClients: (...args: unknown[]) => mockUseClients(...args),
}));

function renderDashboard(props: React.ComponentProps<typeof CoordinatorDashboard> = {}) {
  return render(
    <MemoryRouter>
      <CoordinatorDashboard {...props} />
    </MemoryRouter>,
  );
}

describe('CoordinatorDashboard (CDASH-00)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseDashboardStats.mockReturnValue({
      data: {
        inProgress: 2,
        completedToday: 6,
        upcoming: 4,
        needsReview: 1,
      },
      isLoading: false,
      error: null,
    });
    mockUseComplianceAlerts.mockReturnValue({
      data: [
        {
          type: 'MISSING_SIGNATURE',
          severity: 'HIGH',
          count: 2,
          message: 'Missing EVV signature',
          actionRequired: 'Review and obtain signature',
        },
        {
          type: 'EXPIRING_CREDENTIAL',
          severity: 'WARNING',
          count: 1,
          message: 'Caregiver certification expiring',
          actionRequired: 'Schedule renewal',
        },
      ],
      isLoading: false,
      error: null,
    });
    mockUseClients.mockReturnValue({
      data: { total: 42, items: [] },
      isLoading: false,
    });
  });

  it('renders consolidated Client Caseload and Needs triage row (CDASH-01)', () => {
    renderDashboard();

    const triageSection = screen.getByLabelText('Client Caseload and Triage');
    expect(triageSection).toBeInTheDocument();
    expect(screen.getByText('Active Clients')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getAllByText('Needs Review').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('In Progress').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Upcoming').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('Active Clients'));
    expect(mockNavigate).toHaveBeenCalledWith('/clients');
  });

  it('filters Client Alerts by severity and handles filtered empty state (CDASH-02)', () => {
    renderDashboard();

    expect(screen.getByText('2 Alerts')).toBeInTheDocument();
    expect(screen.getByText('Missing EVV signature')).toBeInTheDocument();
    expect(screen.getByText('Caregiver certification expiring')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Critical / High' }));
    expect(screen.getByText('1 Alert')).toBeInTheDocument();
    expect(screen.getByText('Missing EVV signature')).toBeInTheDocument();
    expect(screen.queryByText('Caregiver certification expiring')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Info' }));
    expect(screen.getByText('0 Alerts')).toBeInTheDocument();
    expect(screen.getByText('No alerts match the selected filter')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show all alerts' }));
    expect(screen.getByText('2 Alerts')).toBeInTheDocument();
  });

  it('renders safe empty state when there are no client alerts (CDASH-02)', () => {
    mockUseComplianceAlerts.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
    });

    renderDashboard();
    expect(screen.getByText('No client alerts at this time')).toBeInTheDocument();
  });

  it('renders Today\'s Client Activity panel with completion progress and empty state (CDASH-03)', () => {
    renderDashboard();

    expect(screen.getByText("Today's Client Activity")).toBeInTheDocument();
    expect(screen.getByText('Completed Today')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: "Today's visit completion progress" })).toHaveAttribute(
      'aria-valuenow',
      '46',
    );

    // Empty state when all counts are zero
    mockUseDashboardStats.mockReturnValue({
      data: { inProgress: 0, completedToday: 0, upcoming: 0, needsReview: 0 },
      isLoading: false,
      error: null,
    });
    renderDashboard();
    expect(screen.getByText('No client visit activity recorded for today yet')).toBeInTheDocument();
  });

  it('renders header New Client Intake CTA and Client Quick Actions grid (CDASH-06)', () => {
    renderDashboard();

    fireEvent.click(screen.getByRole('button', { name: 'New Client Intake' }));
    expect(mockNavigate).toHaveBeenCalledWith('/clients/new');

    fireEvent.click(screen.getByRole('button', { name: /Schedule Visits/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/schedule');

    const carePlansButtons = screen.getAllByRole('button', { name: /Care Plans/i });
    fireEvent.click(carePlansButtons[carePlansButtons.length - 1]!);
    expect(mockNavigate).toHaveBeenCalledWith('/care-plans');

    fireEvent.click(screen.getByRole('button', { name: /Client Directory/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/clients');
  });

  it('renders Recent Visit Notes (48 hrs) empty and populated states (CDASH-04)', () => {
    renderDashboard();
    expect(screen.getByText('Recent Visit Notes (48 hrs)')).toBeInTheDocument();
    expect(screen.getByText('No visit notes recorded in the past 48 hours')).toBeInTheDocument();

    renderDashboard({
      recentVisitNotes: [
        {
          id: 'note-1',
          author: 'Sarah Jenkins, RN',
          timestamp: '2 hours ago',
          clientLabel: 'Client #104',
          summary: 'Completed medication reconciliation; vitals stable.',
        },
      ],
    });
    expect(screen.getByRole('list', { name: 'Recent visit notes' })).toBeInTheDocument();
    expect(screen.getByText(/Sarah Jenkins, RN/)).toBeInTheDocument();
    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
    expect(
      screen.getByText('Completed medication reconciliation; vitals stable.'),
    ).toBeInTheDocument();
  });

  it('renders Upcoming Care Milestones (14 days) empty and populated states (CDASH-05)', () => {
    renderDashboard();
    expect(screen.getByText('Upcoming Care Milestones (14 days)')).toBeInTheDocument();
    expect(
      screen.getByText('No upcoming care milestones in the next 14 days'),
    ).toBeInTheDocument();

    renderDashboard({
      upcomingMilestones: [
        {
          id: 'ms-1',
          title: '60-day care plan reassessment',
          dueDate: 'Due Jan 2',
          category: 'Care Plan',
          clientLabel: 'Client #209',
        },
      ],
    });
    expect(screen.getByRole('list', { name: 'Upcoming care milestones' })).toBeInTheDocument();
    expect(screen.getByText('60-day care plan reassessment')).toBeInTheDocument();
    expect(screen.getByText('Due Jan 2')).toBeInTheDocument();
  });
});
