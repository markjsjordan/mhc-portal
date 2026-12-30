import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FamilyDashboard } from '../FamilyDashboard';

const mockUseAuth = vi.fn();
const mockUseFamilyDashboard = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (...args: unknown[]) => mockUseFamilyDashboard(...args),
}));

vi.mock('../../components', () => ({
  UpcomingVisits: () => <div data-testid="upcoming-visits" />,
  ActivityFeed: () => <div data-testid="activity-feed" />,
  VisitNotifications: () => null,
}));

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <FamilyDashboard />
    </MemoryRouter>
  );

describe('FamilyDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 'fm-1', role: 'FAMILY_MEMBER' },
    });
  });

  it('does not render hardcoded Margaret Johnson fallback when client name is missing', () => {
    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: undefined,
        upcomingVisits: [],
        recentActivity: [],
        unreadMessages: 0,
      },
      isLoading: false,
      error: null,
    });

    renderDashboard();

    expect(screen.queryByText(/Margaret Johnson/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Margaret/i)).not.toBeInTheDocument();
    expect(screen.getByText("Here's what's happening with your loved one's care")).toBeInTheDocument();
    expect(screen.getByText('See upcoming visits for your loved one')).toBeInTheDocument();
  });

  it('renders the client first name when dashboardData.client.name is provided', () => {
    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: { name: 'Eleanor Vance' },
        upcomingVisits: [],
        recentActivity: [],
        unreadMessages: 0,
      },
      isLoading: false,
      error: null,
    });

    renderDashboard();

    expect(screen.queryByText(/Margaret/i)).not.toBeInTheDocument();
    expect(screen.getByText("Here's what's happening with Eleanor's care")).toBeInTheDocument();
    expect(screen.getByText('See upcoming visits for Eleanor')).toBeInTheDocument();
  });

  it('displays the logged-in family member first name when available', () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'fm-1',
        name: 'Sarah Johnson',
      },
    });
    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: { name: 'Eleanor Vance' },
        unreadMessages: 0,
        upcomingVisits: [],
        recentActivity: [],
      },
      isLoading: false,
      error: null,
    });

    renderDashboard();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Sarah');
  });

  it('falls back to "Welcome, Family Member" when user name is missing or blank', () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'fm-1',
        name: '   ',
      },
    });
    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: { name: 'Eleanor Vance' },
        unreadMessages: 0,
        upcomingVisits: [],
        recentActivity: [],
      },
      isLoading: false,
      error: null,
    });

    renderDashboard();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Family Member');
  });
});
