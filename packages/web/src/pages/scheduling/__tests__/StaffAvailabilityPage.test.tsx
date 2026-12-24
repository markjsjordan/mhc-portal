import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/core/hooks/auth.js';
import { requestDeduplicator, requestThrottler } from '@/core/utils/request-utils.js';
import StaffAvailabilityPage, {
  getStartOfWeek,
  formatIsoDate,
  addDays,
} from '../StaffAvailabilityPage.js';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function buildMockResponse(weekStart: Date) {
  const mon = formatIsoDate(weekStart);
  const tue = formatIsoDate(addDays(weekStart, 1));
  const wed = formatIsoDate(addDays(weekStart, 2));
  const thu = formatIsoDate(addDays(weekStart, 3));

  return {
    success: true,
    data: {
      caregivers: [
        {
          caregiverId: 'cg-1',
          name: 'Sarah Jenkins',
          credential: 'RN',
          complianceStatus: 'COMPLIANT',
          bookedHours: 24,
          maxHoursPerWeek: 40,
          remainingHours: 16,
          days: {
            [mon]: {
              date: mon,
              slots: [{ startTime: '08:00', endTime: '16:00' }],
              bookedVisitCount: 3,
            },
            [tue]: {
              date: tue,
              isPto: true,
              slots: [],
              bookedVisitCount: 0,
            },
            [wed]: {
              date: wed,
              slots: [{ startTime: '09:00', endTime: '17:00' }],
              bookedVisitCount: 1,
            },
          },
        },
        {
          caregiverId: 'cg-2',
          name: 'Marcus Reed',
          role: 'HHA',
          complianceStatus: 'EXPIRING_SOON',
          bookedHours: 40,
          maxHoursPerWeek: 40,
          remainingHours: 0,
          days: {
            [mon]: {
              date: mon,
              slots: [{ startTime: '12:00', endTime: '20:00' }],
              bookedVisitCount: 2,
            },
            [thu]: {
              date: thu,
              isUnavailable: true,
              slots: [],
              bookedVisitCount: 0,
            },
          },
        },
        {
          caregiverId: 'cg-3',
          name: 'Elena Gomez',
          credential: 'CNA',
          complianceStatus: 'NON_COMPLIANT',
          bookedHours: 10,
          maxHoursPerWeek: 30,
          remainingHours: 20,
          days: {
            [tue]: {
              date: tue,
              slots: [{ startTime: '07:00', endTime: '15:00' }],
              bookedVisitCount: 1,
            },
          },
        },
      ],
    },
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/scheduling/availability']}>
      <StaffAvailabilityPage />
    </MemoryRouter>
  );
}

describe('StaffAvailabilityPage', () => {
  const currentWeekStart = getStartOfWeek(new Date());
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    requestDeduplicator.clear();
    requestThrottler.clear();
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => buildMockResponse(currentWeekStart),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches weekly availability and renders caregiver rows, slots, PTO, Off, and utilization', async () => {
    renderPage();

    expect(screen.getByText('Loading staff availability...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });

    const expectedStart = formatIsoDate(currentWeekStart);
    const expectedEnd = formatIsoDate(addDays(currentWeekStart, 6));
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/visits/caregivers/availability/range?startDate=${expectedStart}&endDate=${expectedEnd}`,
      expect.objectContaining({ credentials: 'include' })
    );

    // Caregiver summary info
    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    expect(screen.getByText('RN')).toBeInTheDocument();
    expect(screen.getByText('24h / 40h')).toBeInTheDocument();
    expect(screen.getByText('16h remaining')).toBeInTheDocument();

    // Cell contents: time slot, PTO, Off, Not Set, booked visits
    expect(screen.getByText('08:00–16:00')).toBeInTheDocument();
    expect(screen.getByText('3 visits')).toBeInTheDocument();
    expect(screen.getAllByText('PTO')).toHaveLength(1);
    expect(screen.getAllByText('Off')).toHaveLength(1);
    expect(screen.getAllByText('Not Set').length).toBeGreaterThan(0);
    expect(screen.queryByText('PTO / Unavailable')).not.toBeInTheDocument();
  });

  it('navigates between weeks using Next, Previous, and Today buttons', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    const nextStart = formatIsoDate(addDays(currentWeekStart, 7));
    const nextEnd = formatIsoDate(addDays(currentWeekStart, 13));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/visits/caregivers/availability/range?startDate=${nextStart}&endDate=${nextEnd}`,
        expect.anything()
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    const currStart = formatIsoDate(currentWeekStart);
    const currEnd = formatIsoDate(addDays(currentWeekStart, 6));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/visits/caregivers/availability/range?startDate=${currStart}&endDate=${currEnd}`,
        expect.anything()
      );
    });
  });

  it('filters by name, available-only capacity, and day/time window while hiding compliance UI (wdvf3aeeyv)', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    });

    // Compliance filter and badges are hidden when SHOW_CAREGIVER_CREDENTIALS is false
    expect(screen.queryByLabelText('Filter by compliance status')).not.toBeInTheDocument();
    expect(screen.queryByText('Expiring Soon')).not.toBeInTheDocument();
    expect(screen.queryByText('Non-Compliant')).not.toBeInTheDocument();
    expect(screen.queryByText('Compliant')).not.toBeInTheDocument();

    // Search by name
    fireEvent.change(screen.getByLabelText('Search caregiver'), {
      target: { value: 'Marcus' },
    });
    expect(screen.getByText('Marcus Reed')).toBeInTheDocument();
    expect(screen.queryByText('Sarah Jenkins')).not.toBeInTheDocument();

    // Clear filters
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();

    // Toggle "Available only / has capacity" (Marcus has 0 remaining hours)
    fireEvent.click(screen.getByLabelText('Available only / has capacity'));
    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    expect(screen.getByText('Elena Gomez')).toBeInTheDocument();
    expect(screen.queryByText('Marcus Reed')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));

    // Filter by day-of-week (Monday = 0) + time window (09:00 to 15:00)
    fireEvent.change(screen.getByLabelText('Filter by day of week'), {
      target: { value: '0' },
    });
    fireEvent.change(screen.getByLabelText('Available from time'), {
      target: { value: '09:00' },
    });
    fireEvent.change(screen.getByLabelText('Available until time'), {
      target: { value: '15:00' },
    });
    expect(screen.getByText('Sarah Jenkins')).toBeInTheDocument();
    expect(screen.queryByText('Marcus Reed')).not.toBeInTheDocument();
    expect(screen.queryByText('Elena Gomez')).not.toBeInTheDocument();
  });

  it('navigates to caregiver profile on row click and Schedule Builder on button click', async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId('caregiver-row-cg-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('caregiver-row-cg-1'));
    expect(mockNavigate).toHaveBeenCalledWith('/caregivers/cg-1');

    const builderButtons = screen.getAllByRole('button', { name: 'Schedule Builder' });
    fireEvent.click(builderButtons[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/scheduling/builder?caregiverId=cg-1');
  });

  it('renders graceful error state and retries on button click', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: 'Database unavailable' }),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });
  });

  it('renders graceful empty state when API returns no caregivers', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { caregivers: [] } }),
    });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText('No caregiver availability found for this week')
      ).toBeInTheDocument();
    });
  });

  it('sends Authorization Bearer token from auth store without relying on legacy localStorage keys', async () => {
    window.localStorage.removeItem('token');
    window.localStorage.removeItem('auth_token');
    useAuthStore.setState({ token: 'coordinator-jwt-token' });

    try {
      renderPage();

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit | undefined];
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer coordinator-jwt-token');
    } finally {
      useAuthStore.setState({ token: null });
    }
  });

  it('uses wrapping responsive filter layout with consistent control heights so time inputs cannot overlap adjacent filters', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });

    const filterCard = screen.getByTestId('availability-filter-card');
    expect(filterCard).toHaveClass('@container');

    const filtersRow = screen.getByTestId('availability-filters');
    expect(filtersRow).toHaveClass('flex', 'flex-wrap');
    expect(filtersRow).not.toHaveClass('lg:grid-cols-12');

    const availableAtControls = screen.getByTestId('available-at-controls');
    expect(availableAtControls).toHaveClass('flex', 'flex-wrap');

    const searchInput = screen.getByLabelText('Search caregiver');
    const daySelect = screen.getByLabelText('Filter by day of week');
    const fromTimeInput = screen.getByLabelText('Available from time');
    const untilTimeInput = screen.getByLabelText('Available until time');

    expect(searchInput).toHaveClass('h-9');
    expect(daySelect).toHaveClass('h-9');
    expect(fromTimeInput).toHaveClass('h-9', 'w-auto');
    expect(fromTimeInput).not.toHaveClass('w-full');
    expect(untilTimeInput).toHaveClass('h-9', 'w-auto');
    expect(untilTimeInput).not.toHaveClass('w-full');
    expect(screen.queryByLabelText('Filter by compliance status')).not.toBeInTheDocument();

    const availableOnlyLabel = screen
      .getByLabelText('Available only / has capacity')
      .closest('label');
    expect(availableOnlyLabel).toHaveClass('whitespace-nowrap');
  });

  it('does not render the redundant in-page scheduling navigation bar', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });

    expect(
      screen.queryByRole('navigation', { name: 'Scheduling navigation' })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Visits List')).not.toBeInTheDocument();
    expect(screen.queryByText('Recurring Patterns')).not.toBeInTheDocument();
  });

  it('separates available, split-shift, PTO, recurring Off, and unconfigured Not Set states (SCH-08)', async () => {
    const mon = formatIsoDate(currentWeekStart);
    const tue = formatIsoDate(addDays(currentWeekStart, 1));
    const wed = formatIsoDate(addDays(currentWeekStart, 2));
    const thu = formatIsoDate(addDays(currentWeekStart, 3));
    const fri = formatIsoDate(addDays(currentWeekStart, 4));
    const sat = formatIsoDate(addDays(currentWeekStart, 5));

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          caregivers: [
            {
              caregiverId: 'cg-sch08',
              name: 'Jordan Taylor',
              credential: 'RN',
              complianceStatus: 'COMPLIANT',
              bookedHours: 16,
              maxHoursPerWeek: 40,
              remainingHours: 24,
              days: {
                [mon]: {
                  date: mon,
                  status: 'AVAILABLE',
                  slots: [{ startTime: '08:00', endTime: '12:00' }],
                  bookedVisitCount: 1,
                },
                [tue]: {
                  date: tue,
                  status: 'AVAILABLE',
                  slots: [
                    { startTime: '07:00', endTime: '11:00' },
                    { startTime: '15:00', endTime: '19:00' },
                  ],
                  bookedVisitCount: 2,
                },
                [wed]: {
                  date: wed,
                  status: 'PTO',
                  isPto: true,
                  slots: [],
                  bookedVisitCount: 0,
                },
                [thu]: {
                  date: thu,
                  status: 'UNAVAILABLE',
                  isUnavailable: true,
                  slots: [],
                  bookedVisitCount: 0,
                },
                [fri]: {
                  date: fri,
                  status: 'OFF',
                  slots: [],
                  bookedVisitCount: 0,
                },
                // sat is intentionally omitted (unconfigured)
              },
            },
          ],
        },
      }),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('availability-matrix-table')).toBeInTheDocument();
    });

    // Available (single slot)
    const monCell = screen.getByTestId(`cell-cg-sch08-${mon}`);
    expect(monCell).toHaveTextContent('08:00–12:00');
    expect(monCell.querySelector('.bg-emerald-50')).toBeInTheDocument();

    // Split-shift (two slots)
    const tueCell = screen.getByTestId(`cell-cg-sch08-${tue}`);
    expect(tueCell).toHaveTextContent('07:00–11:00');
    expect(tueCell).toHaveTextContent('15:00–19:00');
    expect(tueCell.querySelectorAll('.bg-emerald-50')).toHaveLength(2);

    // Explicit PTO (red styling)
    const wedCell = screen.getByTestId(`cell-cg-sch08-${wed}`);
    const ptoBadge = wedCell.querySelector('span');
    expect(ptoBadge).toHaveTextContent('PTO');
    expect(ptoBadge).not.toHaveTextContent('Unavailable');
    expect(ptoBadge).toHaveClass('bg-rose-100', 'text-rose-800');

    // Unavailable / non-PTO day (neutral Off styling, never red PTO)
    const thuCell = screen.getByTestId(`cell-cg-sch08-${thu}`);
    const thuBadge = thuCell.querySelector('span');
    expect(thuBadge).toHaveTextContent('Off');
    expect(thuBadge).toHaveClass('bg-slate-100', 'text-slate-600');
    expect(thuBadge).not.toHaveClass('bg-rose-100');

    // Recurring OFF (neutral Off styling)
    const friCell = screen.getByTestId(`cell-cg-sch08-${fri}`);
    const friBadge = friCell.querySelector('span');
    expect(friBadge).toHaveTextContent('Off');
    expect(friBadge).toHaveClass('bg-slate-100', 'text-slate-600');
    expect(friBadge).not.toHaveClass('bg-rose-100');

    // Unconfigured day (neutral Not Set styling)
    const satCell = screen.getByTestId(`cell-cg-sch08-${sat}`);
    const satBadge = satCell.querySelector('span');
    expect(satBadge).toHaveTextContent('Not Set');
    expect(satBadge).toHaveClass('bg-slate-100', 'text-slate-500');
    expect(satBadge).not.toHaveClass('bg-rose-100');
  });
});
