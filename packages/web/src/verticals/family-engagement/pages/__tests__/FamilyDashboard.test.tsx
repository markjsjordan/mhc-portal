import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FamilyDashboard } from '../FamilyDashboard';

const mockUseFamilyDashboard = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'fm-1', role: 'FAMILY_MEMBER' },
  }),
}));

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (...args: unknown[]) => mockUseFamilyDashboard(...args),
}));

vi.mock('../../components', () => ({
  UpcomingVisits: () => <div data-testid="upcoming-visits" />,
  ActivityFeed: () => <div data-testid="activity-feed" />,
  VisitNotifications: () => null,
}));

describe('FamilyDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

    render(
      <MemoryRouter>
        <FamilyDashboard />
      </MemoryRouter>
    );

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

    render(
      <MemoryRouter>
        <FamilyDashboard />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Margaret/i)).not.toBeInTheDocument();
    expect(screen.getByText("Here's what's happening with Eleanor's care")).toBeInTheDocument();
    expect(screen.getByText('See upcoming visits for Eleanor')).toBeInTheDocument();
  });
});
