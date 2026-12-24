import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../Dashboard.js';
import type { DemoDataStats } from '@/core/hooks/useDemoData.js';

const mockUseDemoData = vi.fn();
const mockUseOrganizationStats = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      name: 'Mark Jordan',
      role: 'admin',
      organizationId: 'org-1',
    },
  }),
  useDemoData: () => mockUseDemoData(),
  useOrganizationStats: () => mockUseOrganizationStats(),
}));

vi.mock('@/core/utils', () => ({
  isCarePlansSuperAdmin: () => false,
}));

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );
}

describe('Dashboard onboarding gate [ADM-02]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseOrganizationStats.mockReturnValue({
      activeClients: 8,
      todayVisits: 4,
      pendingTasks: 2,
      alerts: 1,
      isLoading: false,
    });
  });

  it('hides onboarding and shows active dashboard KPIs when org has data', () => {
    const stats: DemoDataStats = { clients: 8, caregivers: 5, visits: 29 };
    mockUseDemoData.mockReturnValue({
      isLoading: false,
      isOrganizationEmpty: true,
      stats,
      seedDemoData: vi.fn(),
      isSeeding: false,
    });

    renderDashboard();

    expect(screen.queryByText(/Welcome to MHC Portal/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Welcome back, Mark/i)).toBeInTheDocument();
    expect(screen.getByText('Active Clients')).toBeInTheDocument();
    expect(screen.getByText("Today's Visits")).toBeInTheDocument();
    expect(screen.getByText('Pending Tasks')).toBeInTheDocument();
    expect(screen.getByText('Alerts')).toBeInTheDocument();
    expect(screen.getByText('Recent Activity')).toBeInTheDocument();
    expect(screen.getByText('Upcoming Visits')).toBeInTheDocument();
  });

  it('shows onboarding prompt when org is completely empty', () => {
    const stats: DemoDataStats = { clients: 0, caregivers: 0, visits: 0 };
    mockUseDemoData.mockReturnValue({
      isLoading: false,
      isOrganizationEmpty: false,
      stats,
      seedDemoData: vi.fn(),
      isSeeding: false,
    });

    renderDashboard();

    expect(screen.getByText(/Welcome to MHC Portal, Mark!/i)).toBeInTheDocument();
    expect(screen.queryByText('Active Clients')).not.toBeInTheDocument();
  });
});
