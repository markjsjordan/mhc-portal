import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SchedulePage } from '../SchedulePage';
import { CarePlanPage } from '../CarePlanPage';
import { HealthUpdatesPage } from '../HealthUpdatesPage';
import { NotificationsPage } from '../NotificationsPage';
import { MessagesPage } from '../MessagesPage';

const mockRefetchDashboard = vi.fn();
const mockRefetchNotifications = vi.fn();
const mockRefetchThreads = vi.fn();
const mockRefetchMessages = vi.fn();

const mockUseFamilyDashboard = vi.fn();
const mockUseUnreadNotifications = vi.fn();
const mockUseNotificationHistory = vi.fn();
const mockUseFamilyMemberProfile = vi.fn();
const mockUseMessageThreads = vi.fn();
const mockUseMessagesInThread = vi.fn();

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'family-member-1', name: 'Test Family', role: 'FAMILY_MEMBER' },
  }),
}));

vi.mock('../../hooks', () => ({
  useFamilyDashboard: (...args: unknown[]) => mockUseFamilyDashboard(...args),
  useUnreadNotifications: (...args: unknown[]) => mockUseUnreadNotifications(...args),
  useNotificationHistory: (...args: unknown[]) => mockUseNotificationHistory(...args),
  useFamilyMemberProfile: (...args: unknown[]) => mockUseFamilyMemberProfile(...args),
  useMessageThreads: (...args: unknown[]) => mockUseMessageThreads(...args),
  useMessagesInThread: (...args: unknown[]) => mockUseMessagesInThread(...args),
  useSendMessage: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateMessageThread: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('../../components', () => ({
  VisitCard: () => null,
  VisitTimeline: () => null,
  CarePlanSummary: () => null,
  CareTeam: () => null,
  ActivityFeed: () => null,
  NotificationList: () => <div>Empty notifications</div>,
  NotificationSettings: () => null,
  MessageList: () => <div>Empty threads</div>,
  MessageThread: () => <div>Empty messages</div>,
  MessageComposer: () => null,
}));

vi.mock('@folkcare/shared-components', () => ({
  DemoBadge: () => null,
}));

describe('Family Portal page error states [wdvf3af1wq]', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const apiError = new Error('Network failure');
    mockUseFamilyDashboard.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: apiError,
      refetch: mockRefetchDashboard,
    });
    mockUseUnreadNotifications.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: apiError,
      refetch: mockRefetchNotifications,
    });
    mockUseNotificationHistory.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: apiError,
      refetch: mockRefetchNotifications,
    });
    mockUseFamilyMemberProfile.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseMessageThreads.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: apiError,
      refetch: mockRefetchThreads,
    });
    mockUseMessagesInThread.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: apiError,
      refetch: mockRefetchMessages,
    });
  });

  it('SchedulePage renders error state with retry instead of empty state', () => {
    render(<SchedulePage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Unable to Load Care Schedule')).toBeInTheDocument();
    expect(screen.queryByText('No Upcoming Visits')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(mockRefetchDashboard).toHaveBeenCalledTimes(1);
  });

  it('CarePlanPage renders error state with retry instead of empty state', () => {
    render(<CarePlanPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Unable to Load Care Plan')).toBeInTheDocument();
    expect(screen.queryByText('No Active Care Plan')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(mockRefetchDashboard).toHaveBeenCalledTimes(1);
  });

  it('HealthUpdatesPage renders error state with retry instead of empty state', () => {
    render(<HealthUpdatesPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Unable to Load Health Updates')).toBeInTheDocument();
    expect(screen.queryByText('No visit summaries shared yet')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(mockRefetchDashboard).toHaveBeenCalledTimes(1);
  });

  it('NotificationsPage renders error state with retry instead of empty list', () => {
    render(<NotificationsPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Unable to Load Notifications')).toBeInTheDocument();
    expect(screen.queryByText('Empty notifications')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(mockRefetchNotifications).toHaveBeenCalledTimes(1);
  });

  it('MessagesPage renders error states with retry for threads and messages', () => {
    render(
      <MemoryRouter initialEntries={['/family-portal/messages/thread-1']}>
        <Routes>
          <Route path="/family-portal/messages/:threadId" element={<MessagesPage />} />
        </Routes>
      </MemoryRouter>
    );

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(screen.getByText('Unable to load conversations')).toBeInTheDocument();
    expect(screen.getByText('Unable to load messages')).toBeInTheDocument();
    expect(screen.queryByText('Empty threads')).not.toBeInTheDocument();
    expect(screen.queryByText('Empty messages')).not.toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: 'Try Again' });
    fireEvent.click(retryButtons[0]!);
    fireEvent.click(retryButtons[1]!);
    expect(mockRefetchThreads).toHaveBeenCalledTimes(1);
    expect(mockRefetchMessages).toHaveBeenCalledTimes(1);
  });
});
