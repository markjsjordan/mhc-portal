import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CaregiverDashboard } from '../CaregiverDashboard';

const mockNavigate = vi.fn();
const mockGet = vi.fn();
const mockPost = vi.fn();
const mockApiClient = {
  get: mockGet,
  post: mockPost,
};

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: { id: 'user-123', name: 'Jane Caregiver', roles: ['CAREGIVER'] },
  }),
  useIsMobile: () => false,
  useApiClient: () => mockApiClient,
}));

vi.mock('@/hooks', () => ({
  useConnectionStatus: () => ({ isConnected: true }),
}));

vi.mock('@/components/sync/NetworkStatusBanner', () => ({
  NetworkStatusBanner: () => null,
}));

vi.mock('@/components/DataFreshness', () => ({
  DataFreshness: () => null,
  StaleDataWarning: () => null,
}));

describe('CaregiverDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetches and renders live visits, tasks, credentials, and stats from the API', async () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const in10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();

    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/visits/my-visits')) {
        return Promise.resolve({
          success: true,
          data: [
            {
              id: 'visit-live-1',
              clientId: 'client-1',
              clientFirstName: 'Elena',
              clientLastName: 'Vance',
              serviceTypeName: 'Skilled Nursing',
              scheduledDate: todayStr,
              scheduledStartTime: '09:30:00',
              scheduledDuration: 90,
              address: { line1: '500 Live Oak Blvd', city: 'Dallas', state: 'TX', postalCode: '75201' },
              status: 'SCHEDULED',
            },
            {
              id: 'visit-live-2',
              clientId: 'client-2',
              clientFirstName: 'Marcus',
              clientLastName: 'Cole',
              serviceTypeName: 'Personal Care',
              scheduledDate: todayStr,
              scheduledStartTime: '13:00:00',
              scheduledDuration: 120,
              actualDuration: 120,
              status: 'COMPLETED',
            },
          ],
        });
      }
      if (url.startsWith('/api/tasks')) {
        return Promise.resolve({
          items: [{ id: 'task-1', visitId: 'visit-live-1', title: 'Check blood pressure' }],
        });
      }
      if (url === '/api/caregivers/me') {
        return Promise.resolve({
          id: 'caregiver-456',
          credentials: [
            { name: 'TX Nurse Aide License', expirationDate: in10Days, status: 'ACTIVE' },
          ],
          training: [],
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <CaregiverDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Elena Vance').length).toBeGreaterThan(0);
    });

    expect(screen.getByTestId('caregiver-status-sync-indicator')).toBeInTheDocument();
    expect(screen.getByTestId('next-shift-hero-card')).toBeInTheDocument();
    expect(screen.getByTestId('compact-weekly-overview')).toBeInTheDocument();
    expect(screen.getByTestId('caregiver-reminders-strip')).toBeInTheDocument();
    expect(screen.getByText(/1 completed visit — confirm visit notes/i)).toBeInTheDocument();
    expect(screen.getByTestId('coming-up-this-week')).toBeInTheDocument();
    expect(screen.getByTestId('caregiver-quick-actions')).toBeInTheDocument();

    expect(screen.getByText('Marcus Cole')).toBeInTheDocument();
    expect(screen.getByText('Check blood pressure')).toBeInTheDocument();
    expect(screen.getAllByText('500 Live Oak Blvd, Dallas, TX 75201').length).toBeGreaterThan(0);
    expect(screen.getByText('3.5 hours scheduled')).toBeInTheDocument();
    expect(screen.getByText(/\/ 3\.5 hrs/)).toBeInTheDocument();

    // CGDASH-06: Duplicate schedule buttons removed, 2x2 Quick Actions present
    expect(screen.queryByRole('button', { name: /^View Schedule$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^View Full Schedule$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^My Schedule$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^My Tasks$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Messages$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Training Materials$/i })).toBeInTheDocument();

    // Caregiver credential reminders and Update Credentials quick action are hidden (wdvf3aeeyv)
    expect(screen.queryByText('Training & Credential Reminders')).not.toBeInTheDocument();
    expect(screen.queryByText('TX Nurse Aide License')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /update credentials/i })).not.toBeInTheDocument();

    // Verify Visit Notes button navigates to /visits/<id>#visit-notes
    const visitNotesBtns = screen.getAllByTestId('caregiver-visit-notes-btn');
    expect(visitNotesBtns.length).toBeGreaterThan(0);
    fireEvent.click(visitNotesBtns[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/visits/visit-live-1#visit-notes');

    // Ensure no hardcoded mock data is rendered
    expect(screen.queryByText('John Smith')).not.toBeInTheDocument();
    expect(screen.queryByText('CPR Certification')).not.toBeInTheDocument();
    expect(screen.queryByText('32.5')).not.toBeInTheDocument();
  });

  it('renders Day Off hero card, empty upcoming week, and zero stats when API returns no visits', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/visits/my-visits')) {
        return Promise.resolve({ success: true, data: [] });
      }
      if (url.startsWith('/api/tasks')) {
        return Promise.resolve({ items: [] });
      }
      if (url === '/api/caregivers/me') {
        return Promise.reject({ status: 404, message: 'Not Found' });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <CaregiverDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No visits scheduled today')).toBeInTheDocument();
    });

    expect(screen.getByTestId('next-shift-day-off-card')).toBeInTheDocument();
    expect(screen.getByText('No shifts scheduled today')).toBeInTheDocument();
    expect(screen.getByText('No additional shifts scheduled later this week.')).toBeInTheDocument();
    expect(screen.getByText('0 hours scheduled')).toBeInTheDocument();
    expect(screen.queryByText('Training & Credential Reminders')).not.toBeInTheDocument();
    expect(screen.queryByText('John Smith')).not.toBeInTheDocument();
  });

  it('renders Coming Up This Week shifts and previews next upcoming shift on a day off', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/visits/my-visits')) {
        // Return empty for today-only query, upcoming shift for weekly query
        if (url.includes(`start_date=${tomorrowStr}`) || !url.includes('start_date=')) {
          return Promise.resolve({ success: true, data: [] });
        }
        const startDateMatch = /start_date=([^&]+)/.exec(url);
        const endDateMatch = /end_date=([^&]+)/.exec(url);
        if (startDateMatch && endDateMatch && startDateMatch[1] === endDateMatch[1]) {
          return Promise.resolve({ success: true, data: [] });
        }
        return Promise.resolve({
          success: true,
          data: [
            {
              id: 'visit-upcoming-1',
              clientId: 'client-9',
              clientFirstName: 'Clara',
              clientLastName: 'Oswald',
              serviceTypeName: 'Companion Care',
              scheduledDate: tomorrowStr,
              scheduledStartTime: '10:00:00',
              scheduledDuration: 180,
              status: 'SCHEDULED',
            },
          ],
        });
      }
      if (url.startsWith('/api/tasks')) {
        return Promise.resolve({ items: [] });
      }
      if (url === '/api/caregivers/me') {
        return Promise.resolve({ id: 'cg-999', credentials: [], training: [] });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <CaregiverDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('next-shift-day-off-card')).toBeInTheDocument();
      expect(screen.getByText('Clara Oswald')).toBeInTheDocument();
    });

    expect(screen.getByText(/Next shift: Tomorrow at 10:00 AM with Clara Oswald/)).toBeInTheDocument();
    expect(screen.getByText(/\/ 3 hrs/)).toBeInTheDocument();
    expect(screen.getByText(/Companion Care · 10:00 AM · 3 hours/)).toBeInTheDocument();
  });

  it('calls EVV clock-in and clock-out endpoints and reverts on failure', async () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/visits/my-visits')) {
        return Promise.resolve({
          success: true,
          data: [
            {
              id: 'visit-evv-1',
              clientId: 'client-1',
              clientFirstName: 'Ada',
              clientLastName: 'Lovelace',
              serviceTypeName: 'Personal Care',
              scheduledDate: todayStr,
              scheduledStartTime: '08:00:00',
              scheduledDuration: 60,
              status: 'SCHEDULED',
            },
          ],
        });
      }
      if (url.startsWith('/api/tasks')) {
        return Promise.resolve({ items: [] });
      }
      if (url === '/api/caregivers/me') {
        return Promise.resolve({ id: 'cg-789', credentials: [], training: [] });
      }
      return Promise.resolve({});
    });

    mockPost.mockResolvedValueOnce({ evvRecordId: 'evv-rec-1' });

    render(
      <MemoryRouter>
        <CaregiverDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Check In/i })[0]!);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/api/evv/clock-in',
        expect.objectContaining({
          visitId: 'visit-evv-1',
          caregiverId: 'cg-789',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Check Out/i }).length).toBeGreaterThan(0);
    });

    // Simulate clock-out failure and verify optimistic state reverts
    mockPost.mockRejectedValueOnce(new Error('Network error'));
    fireEvent.click(screen.getAllByRole('button', { name: /Check Out/i })[0]!);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/api/evv/evv-rec-1/clock-out',
        expect.objectContaining({
          visitId: 'visit-evv-1',
          caregiverId: 'cg-789',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Check In/i }).length).toBeGreaterThan(0);
    });
  });
});
