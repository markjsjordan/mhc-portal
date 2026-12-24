import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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

describe('AdministratorDashboard Quick Actions (wdvf3acfj0)', () => {
  it('does not render EVV collection quick actions or the EVV Compliance KPI (wdvf3abbtm)', () => {
    mockUseComplianceAlerts.mockReturnValue({ data: [], isLoading: false, error: null });
    mockUseOperationalKPIs.mockReturnValue({
      data: {
        clientMetrics: { totalClients: 14, activeClients: 10, newClients: 2 },
        staffing: { activeCaregivers: 5, utilizationRate: 0.85 },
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

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdministratorDashboard />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByText('Review Exceptions')).not.toBeInTheDocument();
    expect(screen.queryByText('Approve Timesheets')).not.toBeInTheDocument();
    expect(screen.queryByText('EVV Compliance')).not.toBeInTheDocument();
    expect(screen.getByText('Run Reports')).toBeInTheDocument();
  });

  it('renders accurate Total Clients, Active Caregivers utilization %, and current-week Visits This Week (wdvf3ae4y7)', () => {
    mockUseOperationalKPIs.mockReset();
    mockUseOperationalKPIs.mockImplementation((filters: { dateRange: { startDate: Date; endDate: Date } }) => {
      const spanDays = Math.round(
        (filters.dateRange.endDate.getTime() - filters.dateRange.startDate.getTime()) /
          (1000 * 60 * 60 * 24)
      );
      if (spanDays <= 7) {
        return {
          data: {
            clientMetrics: { totalClients: 14, activeClients: 10, newClients: 2 },
            staffing: { activeCaregivers: 5, utilizationRate: 0.85 },
            visits: { unassigned: 4, scheduled: 6, inProgress: 1, completed: 3, total: 14 },
            evvCompliance: { complianceRate: 1, compliantVisits: 3, totalVisits: 3 },
            revenueMetrics: { outstandingAR: 0, billedAmount: 0, billableHours: 0, paidAmount: 0, averageReimbursementRate: 0 },
          },
          isLoading: false,
          error: null,
        };
      }
      return {
        data: {
          clientMetrics: { totalClients: 18, activeClients: 12, newClients: 3 },
          staffing: { activeCaregivers: 7, utilizationRate: 0.85 },
          visits: { unassigned: 10, scheduled: 30, inProgress: 2, completed: 25, total: 67 },
          evvCompliance: { complianceRate: 0.98, compliantVisits: 25, totalVisits: 25 },
          revenueMetrics: { outstandingAR: 1000, billedAmount: 6000, billableHours: 120, paidAmount: 5000, averageReimbursementRate: 35 },
        },
        isLoading: false,
        error: null,
      };
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdministratorDashboard />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Total Clients shows totalClients (18), not just activeClients (12)
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText('12 active · 3 new this month')).toBeInTheDocument();

    // Active Caregivers multiplies 0..1 utilizationRate by 100 -> 85%
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('85% utilization')).toBeInTheDocument();

    // Visits This Week uses weekly KPI total (14), not 30-day scheduled count
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('3 completed')).toBeInTheDocument();
  });

  it('hides caregiver credential, training, and background-check compliance alerts while preserving other alerts (wdvf3aeeyv)', () => {
    mockUseComplianceAlerts.mockReturnValue({
      data: [
        { type: 'CREDENTIAL_EXPIRING', message: '3 credentials expiring soon', severity: 'HIGH', count: 3 },
        { type: 'TRAINING_EXPIRING', message: '2 trainings overdue', severity: 'MEDIUM', count: 2 },
        { type: 'BACKGROUND_CHECK_EXPIRING', message: '1 background check expiring', severity: 'HIGH', count: 1 },
        { type: 'AUTHORIZATION_EXPIRING', message: '4 client authorizations expiring', severity: 'WARNING', count: 4 },
      ],
      isLoading: false,
      error: null,
    });
    mockUseOperationalKPIs.mockReturnValue({
      data: {
        clientMetrics: { totalClients: 10, activeClients: 8, newClients: 1 },
        staffing: { activeCaregivers: 4, utilizationRate: 0.75 },
        visits: { unassigned: 1, scheduled: 5, inProgress: 1, completed: 3, total: 10 },
        evvCompliance: { complianceRate: 1, compliantVisits: 3, totalVisits: 3 },
        revenueMetrics: { outstandingAR: 0, billedAmount: 0, billableHours: 0, paidAmount: 0, averageReimbursementRate: 0 },
      },
      isLoading: false,
      error: null,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdministratorDashboard />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByText('Expiring Credentials')).not.toBeInTheDocument();
    expect(screen.queryByText('Training Expiring')).not.toBeInTheDocument();
    expect(screen.queryByText('Background Checks Expiring')).not.toBeInTheDocument();
    expect(screen.getByText('Authorization Expiring')).toBeInTheDocument();
  });

  it('shows a calm empty-state message when compliance alerts are empty (wdvf3aewyc)', () => {
    mockUseComplianceAlerts.mockReturnValue({ data: [], isLoading: false, error: null });
    mockUseOperationalKPIs.mockReturnValue({
      data: {
        clientMetrics: { totalClients: 10, activeClients: 8, newClients: 1 },
        staffing: { activeCaregivers: 4, utilizationRate: 0.75 },
        visits: { unassigned: 1, scheduled: 5, inProgress: 1, completed: 3, total: 10 },
        evvCompliance: { complianceRate: 1, compliantVisits: 3, totalVisits: 3 },
        revenueMetrics: { outstandingAR: 0, billedAmount: 0, billableHours: 0, paidAmount: 0, averageReimbursementRate: 0 },
      },
      isLoading: false,
      error: null,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdministratorDashboard />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('No active compliance alerts.')).toBeInTheDocument();
  });
});
