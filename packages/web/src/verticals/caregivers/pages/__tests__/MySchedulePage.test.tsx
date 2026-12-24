import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MySchedulePage } from '../MySchedulePage.js';
import { ProtectedRoute } from '@/core/components/ProtectedRoute.js';
import * as caregiverAvailabilityModule from '../../services/caregiver-availability-api.js';
import * as scheduleHelpers from '../../utils/schedule-helpers.js';
import { formatDayOrdinal, getWeekDayOrdinal } from '../../utils/week-utils.js';
import * as hooks from '@/core/hooks/index.js';

// Mock auth and permissions
vi.mock('@/core/hooks', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/core/hooks');
  return {
    ...actual,
    useAuth: vi.fn(),
    usePermissions: vi.fn(),
    useApiClient: vi.fn(() => ({
      get: vi.fn(),
      put: vi.fn(),
    })),
  };
});

describe('MySchedulePage', () => {
  let queryClient: QueryClient;
  let mockSaveAvailability: ReturnType<typeof vi.fn>;
  let mockRefetch: ReturnType<typeof vi.fn>;

  const defaultAvailabilityData: caregiverAvailabilityModule.ResolvedCaregiverAvailability = {
    schedule: {
      monday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      tuesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      wednesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      thursday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      friday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      saturday: { available: false, timeSlots: [] },
      sunday: { available: false, timeSlots: [] },
    },
    editable: true,
    cutoffAt: '2026-11-15T18:00:00Z',
    conflicts: [],
    version: 1,
    source: 'TEMPLATE',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    mockSaveAvailability = vi.fn().mockResolvedValue({
      success: true,
      version: 2,
      schedule: defaultAvailabilityData.schedule,
    });
    mockRefetch = vi.fn().mockResolvedValue({ data: defaultAvailabilityData });

    vi.spyOn(caregiverAvailabilityModule, 'useMyAvailability').mockReturnValue({
      data: defaultAvailabilityData,
      isLoading: false,
      error: null,
      refetch: mockRefetch,
      saveAvailability: mockSaveAvailability,
      isSaving: false,
      saveError: null,
    } as any);

    vi.mocked(hooks.useAuth).mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      user: { id: 'u-1', email: 'caregiver@example.com', roles: ['CAREGIVER'], permissions: ['availability:read-own', 'availability:update-own'] } as any,
      token: 'test-token',
      login: vi.fn(),
      logout: vi.fn(),
      setInitializing: vi.fn(),
    });

    vi.mocked(hooks.usePermissions).mockReturnValue({
      can: vi.fn(() => true),
      canAny: vi.fn(() => true),
      canAll: vi.fn(() => true),
      hasRole: vi.fn((role: string) => role === 'CAREGIVER'),
      hasAnyRole: vi.fn((roles: string[]) => roles.includes('CAREGIVER')),
    });
  });

  const renderWithProviders = (ui: React.ReactElement) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/caregiver/schedule']}>
          {ui}
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  it('renders required copy and disclosures exactly', () => {
    renderWithProviders(<MySchedulePage />);

    expect(screen.getByText('Availability — not a confirmed shift')).toBeInTheDocument();
    expect(screen.getByText(/Worked time is recorded only through check-in\/check-out and is not set here/i)).toBeInTheDocument();
  });

  it('does not render an internal AppShell wrapper', () => {
    const { container } = renderWithProviders(<MySchedulePage />);

    expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
    expect(screen.queryByTestId('app-shell-content')).not.toBeInTheDocument();
    expect(container.querySelector('header')).not.toBeInTheDocument();
  });

  it('locked week shows cutoff and disables save', () => {
    vi.spyOn(caregiverAvailabilityModule, 'useMyAvailability').mockReturnValue({
      data: {
        ...defaultAvailabilityData,
        editable: false,
        cutoffAt: '2026-11-01T23:59:59Z',
      },
      isLoading: false,
      error: null,
      refetch: mockRefetch,
      saveAvailability: mockSaveAvailability,
      isSaving: false,
      saveError: null,
    } as any);

    renderWithProviders(<MySchedulePage />);

    expect(screen.getByTestId('schedule-locked-banner')).toBeInTheDocument();
    expect(screen.getByText(/The availability cutoff for this week was/i)).toBeInTheDocument();
    
    const saveButton = screen.getByRole('button', { name: /save availability/i });
    expect(saveButton).toBeDisabled();
  });

  it('conflict response renders ConflictBanner with date/time only (no client names)', async () => {
    const conflictError = {
      code: 'AVAILABILITY_CONFLICT_BOOKED_VISITS',
      response: {
        data: {
          code: 'AVAILABILITY_CONFLICT_BOOKED_VISITS',
          conflicts: [
            {
              visitId: 'visit-999',
              date: '2026-11-02',
              start: '10:00',
              end: '14:00',
            },
          ],
        },
      },
    };

    mockSaveAvailability.mockRejectedValueOnce(conflictError);

    renderWithProviders(<MySchedulePage />);

    const saveButton = screen.getByRole('button', { name: /save availability/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(screen.getByTestId('conflict-banner')).toBeInTheDocument();
    });

    // Conflict banner details
    expect(screen.getByText(/2026-11-02 10:00 – 14:00/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view visit visit-999/i })).toHaveAttribute(
      'href',
      '/scheduling/visits/visit-999'
    );

    // Assert that client names are never rendered
    expect(screen.queryByText(/John Smith/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Client/i)).not.toBeInTheDocument();
  });

  it('saves successfully when schedule is valid', async () => {
    renderWithProviders(<MySchedulePage />);

    const saveButton = screen.getByRole('button', { name: /save availability/i });
    expect(saveButton).toBeEnabled();

    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveAvailability).toHaveBeenCalledWith({
        weekStart: expect.any(String),
        schedule: defaultAvailabilityData.schedule,
        expectedVersion: 1,
      });
    });

    expect(await screen.findByText(/Availability schedule saved successfully/i)).toBeInTheDocument();
  });

  it('clears timeSlots when marking a previously available day as unavailable before saving', async () => {
    renderWithProviders(<MySchedulePage />);

    const tuesdayCheckbox = screen.getByRole('checkbox', { name: 'Tuesday available' });
    expect(tuesdayCheckbox).toBeChecked();

    fireEvent.click(tuesdayCheckbox);
    expect(tuesdayCheckbox).not.toBeChecked();

    const saveButton = screen.getByRole('button', { name: /save availability/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveAvailability).toHaveBeenCalledTimes(1);
    });

    const payload = mockSaveAvailability.mock.calls[0][0] as {
      schedule: { tuesday: { available: boolean; timeSlots?: Array<{ startTime: string; endTime: string }> } };
    };
    expect(payload.schedule.tuesday.available).toBe(false);
    expect(payload.schedule.tuesday.timeSlots ?? []).toHaveLength(0);
  });

  it('handles version mismatch error by reloading schedule and notifying user', async () => {
    const mismatchError = {
      code: 'VERSION_MISMATCH',
      status: 409,
      response: {
        data: {
          code: 'VERSION_MISMATCH',
          message: 'Concurrent modification detected',
        },
      },
    };

    mockSaveAvailability.mockRejectedValueOnce(mismatchError);

    renderWithProviders(<MySchedulePage />);

    const saveButton = screen.getByRole('button', { name: /save availability/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockRefetch).toHaveBeenCalled();
    });

    expect(
      screen.getByText(
        /Your edits were not saved because the schedule was updated elsewhere\. The schedule has been refreshed\./i
      )
    ).toBeInTheDocument();
  });

  it('role guard: a non-CAREGIVER user cannot reach the route', async () => {
    vi.mocked(hooks.useAuth).mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      user: { id: 'u-coordinator', email: 'coord@example.com', roles: ['COORDINATOR'], permissions: [] } as any,
      token: 'test-token',
      login: vi.fn(),
      logout: vi.fn(),
      setInitializing: vi.fn(),
    });

    vi.mocked(hooks.usePermissions).mockReturnValue({
      can: vi.fn(() => false),
      canAny: vi.fn(() => false),
      canAll: vi.fn(() => false),
      hasRole: vi.fn((role: string) => role === 'COORDINATOR'),
      hasAnyRole: vi.fn((roles: string[]) => roles.includes('COORDINATOR')),
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/caregiver/schedule']}>
          <Routes>
            <Route
              path="/caregiver/schedule"
              element={
                <ProtectedRoute requiredRoles={['CAREGIVER']}>
                  <MySchedulePage />
                </ProtectedRoute>
              }
            />
            <Route path="/analytics/coordinator" element={<div>Coordinator Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.queryByText('Weekly Schedule')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Coordinator Dashboard')).toBeInTheDocument();
  });

  it('displays ordinal calendar dates next to each day row and updates across week and month/year boundaries', () => {
    vi.spyOn(scheduleHelpers, 'getMondayOfCurrentWeek').mockReturnValue('2026-12-14');

    renderWithProviders(<MySchedulePage />);

    expect(screen.getByText('Dec 14 – Dec 20, 2026')).toBeInTheDocument();
    const expectedDec14Week: Array<[string, string]> = [
      ['monday', '15th'],
      ['tuesday', '16th'],
      ['wednesday', '17th'],
      ['thursday', '18th'],
      ['friday', '19th'],
      ['saturday', '20th'],
      ['sunday', '14th'],
    ];
    for (const [dayKey, expectedOrdinal] of expectedDec14Week) {
      expect(screen.getByTestId(`day-date-${dayKey}`)).toHaveTextContent(expectedOrdinal);
    }

    // Advance one week: Dec 21 – Dec 27, 2026
    fireEvent.click(screen.getByRole('button', { name: /next week/i }));
    expect(screen.getByText('Dec 21 – Dec 27, 2026')).toBeInTheDocument();
    expect(screen.getByTestId('day-date-monday')).toHaveTextContent('21st');
    expect(screen.getByTestId('day-date-tuesday')).toHaveTextContent('22nd');
    expect(screen.getByTestId('day-date-wednesday')).toHaveTextContent('23rd');
    expect(screen.getByTestId('day-date-sunday')).toHaveTextContent('27th');

    // Advance another week across year boundary: Dec 28 – Jan 3, 2027
    fireEvent.click(screen.getByRole('button', { name: /next week/i }));
    expect(screen.getByText('Dec 28 – Jan 3, 2027')).toBeInTheDocument();
    const expectedYearBoundaryWeek: Array<[string, string]> = [
      ['monday', '28th'],
      ['tuesday', '29th'],
      ['wednesday', '30th'],
      ['thursday', '31st'],
      ['friday', '1st'],
      ['saturday', '2nd'],
      ['sunday', '3rd'],
    ];
    for (const [dayKey, expectedOrdinal] of expectedYearBoundaryWeek) {
      expect(screen.getByTestId(`day-date-${dayKey}`)).toHaveTextContent(expectedOrdinal);
    }

    // Navigate back one week
    fireEvent.click(screen.getByRole('button', { name: /previous week/i }));
    expect(screen.getByTestId('day-date-monday')).toHaveTextContent('21st');
  });

  it('spans Sunday across both columns on md+ viewports to balance the 7-day grid (wdvf3aewyd)', () => {
    renderWithProviders(<MySchedulePage />);
    const sundayHeading = screen.getByText('Sunday');
    const spanningWrapper = sundayHeading.closest('.md\\:col-span-2');
    expect(spanningWrapper).not.toBeNull();
  });

  it('grants SUPER_ADMIN full view and edit access through ProtectedRoute', async () => {
    vi.mocked(hooks.useAuth).mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      user: {
        id: 'u-super',
        email: 'superadmin@example.com',
        roles: ['SUPER_ADMIN'],
        permissions: ['availability:read-own', 'availability:update-own'],
      } as any,
      token: 'test-token',
      login: vi.fn(),
      logout: vi.fn(),
      setInitializing: vi.fn(),
    });

    vi.mocked(hooks.usePermissions).mockReturnValue({
      can: vi.fn(() => true),
      canAny: vi.fn(() => true),
      canAll: vi.fn(() => true),
      hasRole: vi.fn((role: string) => role === 'SUPER_ADMIN'),
      hasAnyRole: vi.fn((roles: string[]) => roles.includes('SUPER_ADMIN')),
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/caregiver/schedule']}>
          <Routes>
            <Route
              path="/caregiver/schedule"
              element={
                <ProtectedRoute
                  requiredRoles={[
                    'CAREGIVER',
                    'SUPER_ADMIN',
                    'ORG_ADMIN',
                    'BRANCH_ADMIN',
                    'ADMIN',
                    'COORDINATOR',
                  ]}
                >
                  <MySchedulePage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Weekly Schedule')).toBeInTheDocument();
    const saveButton = screen.getByRole('button', { name: /save availability/i });
    expect(saveButton).not.toBeDisabled();

    fireEvent.click(saveButton);
    await waitFor(() => {
      expect(mockSaveAvailability).toHaveBeenCalledTimes(1);
    });
  });
});

describe('week-utils ordinal formatting', () => {
  it('formats ordinal suffixes accurately including teens and 21st-31st edge cases', () => {
    expect(formatDayOrdinal(1)).toBe('1st');
    expect(formatDayOrdinal(2)).toBe('2nd');
    expect(formatDayOrdinal(3)).toBe('3rd');
    expect(formatDayOrdinal(4)).toBe('4th');
    expect(formatDayOrdinal(11)).toBe('11th');
    expect(formatDayOrdinal(12)).toBe('12th');
    expect(formatDayOrdinal(13)).toBe('13th');
    expect(formatDayOrdinal(14)).toBe('14th');
    expect(formatDayOrdinal(20)).toBe('20th');
    expect(formatDayOrdinal(21)).toBe('21st');
    expect(formatDayOrdinal(22)).toBe('22nd');
    expect(formatDayOrdinal(23)).toBe('23rd');
    expect(formatDayOrdinal(24)).toBe('24th');
    expect(formatDayOrdinal(30)).toBe('30th');
    expect(formatDayOrdinal(31)).toBe('31st');
  });

  it('computes week day ordinals across month and year boundaries', () => {
    // Dec 28, 2026 (Mon) -> Jan 3, 2027 (Sun)
    expect(getWeekDayOrdinal('2026-12-28', 0)).toBe('28th');
    expect(getWeekDayOrdinal('2026-12-28', 3)).toBe('31st');
    expect(getWeekDayOrdinal('2026-12-28', 4)).toBe('1st');
    expect(getWeekDayOrdinal('2026-12-28', 6)).toBe('3rd');

    // Leap year Feb 28, 2028 (Mon) -> Mar 5, 2028 (Sun)
    expect(getWeekDayOrdinal('2028-02-28', 0)).toBe('28th');
    expect(getWeekDayOrdinal('2028-02-28', 1)).toBe('29th');
    expect(getWeekDayOrdinal('2028-02-28', 2)).toBe('1st');
  });
});
