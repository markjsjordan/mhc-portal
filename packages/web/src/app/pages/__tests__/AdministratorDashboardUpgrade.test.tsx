import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdministratorDashboard } from '../AdministratorDashboard.js';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockUseOperationalKPIs = vi.fn();
const mockUseComplianceAlerts = vi.fn();

vi.mock('@/verticals/analytics-reporting/hooks/useAnalytics', () => ({
  useOperationalKPIs: (filters: unknown) => mockUseOperationalKPIs(filters),
  useComplianceAlerts: () => mockUseComplianceAlerts(),
}));

vi.mock('@/core/hooks', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useAuth: () => ({
      user: { id: 'u-admin', email: 'admin@folkcare.example', roles: ['SUPER_ADMIN'] },
    }),
  };
});

const renderDashboard = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdministratorDashboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('AdministratorDashboard Upgrade (DASH-00)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseOperationalKPIs.mockReturnValue({
      data: {
        clientMetrics: { totalClients: 20, activeClients: 16, newClients: 4 },
        staffing: { activeCaregivers: 8, utilizationRate: 0.8 },
        visits: { unassigned: 3, scheduled: 10, inProgress: 2, completed: 5, total: 20 },
        evvCompliance: { complianceRate: 0.98, compliantVisits: 12, totalVisits: 12 },
        revenueMetrics: {
          outstandingAR: 1000,
          billedAmount: 6000,
          billableHours: 120,
          paidAmount: 5000,
          averageReimbursementRate: 35,
        },
      },
      isLoading: false,
      error: null,
    });

    mockUseComplianceAlerts.mockReturnValue({
      data: [
        {
          type: 'SUPERVISORY_VISIT_OVERDUE',
          message: '2 supervisory visits are overdue',
          severity: 'HIGH',
          count: 2,
        },
        {
          type: 'AUTHORIZATION_EXPIRING',
          message: '4 authorizations expire soon',
          severity: 'WARNING',
          count: 4,
        },
      ],
      isLoading: false,
      error: null,
    });
  });

  it('DASH-01: renders Needs Attention triage strip with interactive filters', () => {
    renderDashboard();

    const strip = screen.getByTestId('needs-attention-strip');
    expect(within(strip).getByText('Needs Attention')).toBeInTheDocument();
    expect(within(strip).getByText(/3 unassigned visits/)).toBeInTheDocument();

    // Filter to Critical Alerts
    const criticalBtn = within(strip).getByRole('button', { name: /Critical Alerts/i });
    fireEvent.click(criticalBtn);
    expect(criticalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Supervision Visits Overdue')).toBeInTheDocument();
    expect(screen.queryByText('Authorization Expiring')).not.toBeInTheDocument();

    // Filter to Unassigned Visits
    const unassignedBtn = within(strip).getByRole('button', { name: /Unassigned Visits/i });
    fireEvent.click(unassignedBtn);
    expect(screen.getByText('3 unassigned visits this week')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Scheduling/i })).toBeInTheDocument();
  });

  it('DASH-02: renders upgraded Organization Snapshot KPI cards', () => {
    renderDashboard();

    expect(screen.getByText('Organization Snapshot')).toBeInTheDocument();
    expect(screen.getByText('Total Clients')).toBeInTheDocument();
    expect(screen.getByText('16 active · 4 new this month')).toBeInTheDocument();
    expect(screen.getByText('Active Caregivers')).toBeInTheDocument();
    expect(screen.getByText('80% utilization')).toBeInTheDocument();
    expect(screen.getByText('Visits This Week')).toBeInTheDocument();
  });

  it('DASH-04: renders alert action buttons and navigates on click', () => {
    renderDashboard();

    const reviewButtons = screen.getAllByRole('button', { name: /Review/i });
    expect(reviewButtons).toHaveLength(2);
    fireEvent.click(reviewButtons[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/scheduling');
  });

  it('DASH-04: shows filter-empty state with Show all alerts reset when filter has no matches', () => {
    mockUseComplianceAlerts.mockReturnValue({
      data: [
        {
          type: 'AUTHORIZATION_EXPIRING',
          message: '1 authorization expires soon',
          severity: 'WARNING',
          count: 1,
        },
      ],
      isLoading: false,
      error: null,
    });

    renderDashboard();
    const strip = screen.getByTestId('needs-attention-strip');
    fireEvent.click(within(strip).getByRole('button', { name: /Critical Alerts/i }));

    expect(screen.getByText('No compliance alerts match the selected filter.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show all alerts/i }));
    expect(screen.getByText('Authorization Expiring')).toBeInTheDocument();
  });

  it('DASH-06: renders Quick Actions in a compact 2x2 grid', () => {
    renderDashboard();

    const grid = screen.getByTestId('quick-actions-grid');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).not.toContain('lg:grid-cols-4');
  });

  it('DASH-07: relocates Force Update Link into a utility modal', () => {
    renderDashboard();

    // Not rendered as an open dialog on initial load
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Open utility modal
    const trigger = screen.getByRole('button', { name: /Force Update Link/i });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Support Utility')).toBeInTheDocument();

    // Close utility modal
    fireEvent.click(within(dialog).getByRole('button', { name: /Close Force Update Link modal/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('DASH-03: renders Care Hours Trend bar strip and Visit Status stacked progress bar', () => {
    renderDashboard();

    const card = screen.getByTestId('care-hours-and-visit-status');
    expect(within(card).getByText('Care Hours Trend')).toBeInTheDocument();
    expect(within(card).getByText('120 hrs (30d)')).toBeInTheDocument();
    expect(within(card).getByLabelText('Care hours trend bars')).toBeInTheDocument();
    expect(within(card).getByText('Visit Status')).toBeInTheDocument();
    expect(within(card).getByText('20 total visits')).toBeInTheDocument();
    expect(
      within(card).getByRole('img', {
        name: /Visit status breakdown: 5 completed, 2 in progress, 10 scheduled, 3 unassigned/i,
      })
    ).toBeInTheDocument();
  });

  it('DASH-05: renders Caregiver Capacity utilization bars and safe empty state', () => {
    renderDashboard();

    const capacityCard = screen.getByTestId('caregiver-capacity-card');
    expect(within(capacityCard).getByText('Caregiver Capacity')).toBeInTheDocument();
    expect(within(capacityCard).getByRole('progressbar', { name: 'Overall Utilization' })).toHaveAttribute(
      'aria-valuenow',
      '80'
    );
    expect(within(capacityCard).getByRole('progressbar', { name: 'Weekly Shift Coverage' })).toHaveAttribute(
      'aria-valuenow',
      '85'
    );
    expect(within(capacityCard).getByText('80%')).toBeInTheDocument();
    expect(within(capacityCard).getByText('85%')).toBeInTheDocument();

    // Safe empty state when no active caregivers
    mockUseOperationalKPIs.mockReturnValue({
      data: {
        clientMetrics: { totalClients: 0, activeClients: 0, newClients: 0 },
        staffing: { activeCaregivers: 0, utilizationRate: 0 },
        visits: { unassigned: 0, scheduled: 0, inProgress: 0, completed: 0, total: 0 },
        evvCompliance: { complianceRate: 0, compliantVisits: 0, totalVisits: 0 },
        revenueMetrics: {
          outstandingAR: 0,
          billedAmount: 0,
          billableHours: 0,
          paidAmount: 0,
          averageReimbursementRate: 0,
        },
      },
      isLoading: false,
      error: null,
    });
    renderDashboard();
    expect(
      screen.getByText('No active caregivers available to calculate capacity.')
    ).toBeInTheDocument();
  });
});
