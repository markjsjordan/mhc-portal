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
  useFamilyDashboard: (familyMemberId: string | null) => mockUseFamilyDashboard(familyMemberId),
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

describe('FamilyDashboard greeting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFamilyDashboard.mockReturnValue({
      data: {
        client: { name: 'Margaret Johnson' },
        unreadMessages: 0,
        upcomingVisits: [],
        recentActivity: [],
      },
      isLoading: false,
      error: null,
    });
  });

  it('displays the logged-in family member first name when available', () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'fm-1',
        name: 'Sarah Johnson',
      },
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

    renderDashboard();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Family Member');
  });
});
