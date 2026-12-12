import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import ScheduleBuilderPage from '../ScheduleBuilderPage.js';

// Mock the hooks
const mockUseIsMobile = vi.fn();
vi.mock('@/core/hooks', () => ({
  useIsMobile: () => mockUseIsMobile(),
}));

vi.mock('@/core/hooks/useTimezone.js', () => ({
  useTimezone: () => ({ timezone: 'America/New_York' }),
}));

vi.mock('@/verticals/caregivers/hooks/useCaregivers', () => ({
  useCaregivers: () => ({
    data: {
      items: [
        { id: 'cg-1', firstName: 'Alice', lastName: 'Walker', role: 'RN' },
        { id: 'cg-2', firstName: 'Bob', lastName: 'Smith', role: 'HHA' },
      ],
    },
    isLoading: false,
  }),
}));

vi.mock('@/verticals/scheduling-visits/hooks/useVisits', () => ({
  useCalendarVisits: () => ({
    visits: [
      {
        id: 'visit-1',
        clientId: 'client-1',
        clientFirstName: 'John',
        clientLastName: 'Doe',
        assignedCaregiverId: null,
        scheduledDate: '2026-10-18T09:00:00.000Z',
        startTime: '09:00',
        endTime: '11:00',
        status: 'SCHEDULED',
        visitType: 'SKILLED_NURSING',
      },
    ],
    isLoading: false,
    refetch: vi.fn(),
  }),
  useVisitApi: () => ({
    assignCaregiver: vi.fn(),
    unassignCaregiver: vi.fn(),
    createPattern: (...args: unknown[]) => mockCreatePattern(...args),
  }),
  useCaregiverAvailability: (date: Date) => mockUseCaregiverAvailability(date),
  useCaregiverAvailabilityRange: (startDate: string, endDate: string) =>
    mockUseCaregiverAvailabilityRange(startDate, endDate),
}));

const {
  mockCreatePattern,
  mockClientsReturn,
  mockUseCaregiverAvailability,
  mockUseCaregiverAvailabilityRange,
} = vi.hoisted(() => ({
  mockCreatePattern: vi.fn().mockResolvedValue({ generatedVisitsCount: 4 }),
  mockClientsReturn: vi.fn(() => ({
    data: {
      items: [
        {
          id: 'client-1',
          firstName: 'John',
          lastName: 'Doe',
          primaryAddress: { state: 'FL' },
        },
      ],
    },
    isLoading: false,
  })),
  mockUseCaregiverAvailability: vi.fn((_date?: Date) => ({
    data: [{ caregiver_id: 'cg-1', available: true }],
  })),
  mockUseCaregiverAvailabilityRange: vi.fn((_startDate?: string, _endDate?: string) => ({
    data: [],
  })),
}));

vi.mock('@/verticals/client-demographics/hooks/useClients', () => ({
  useClients: () => mockClientsReturn(),
}));

describe('ScheduleBuilderPage responsive header (wdvf3abp4v)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ScheduleBuilderPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

  describe('Mobile layout (isMobile = true, 320px–430px)', () => {
    beforeEach(() => {
      mockUseIsMobile.mockReturnValue(true);
    });

    it('renders header controls stacked vertically on mobile', () => {
      const { container } = renderComponent();

      const header = container.querySelector('.schedule-builder-header') as HTMLElement;
      expect(header).toBeInTheDocument();
      expect(header.style.flexDirection).toBe('column');
      expect(header.style.alignItems).toBe('stretch');

      const controls = container.querySelector('.schedule-builder-controls') as HTMLElement;
      expect(controls).toBeInTheDocument();
      expect(controls.style.flexDirection).toBe('column');
      expect(controls.style.alignItems).toBe('stretch');
      expect(controls.style.width).toBe('100%');
    });

    it('places Day/Week toggle and Date select on one row on mobile', () => {
      const { container } = renderComponent();

      const controlsRow = container.querySelector('.schedule-builder-controls-row') as HTMLElement;
      expect(controlsRow).toBeInTheDocument();
      expect(controlsRow.style.display).toBe('flex');
      expect(controlsRow.style.width).toBe('100%');

      // Check toggle buttons inside row
      const dayButton = screen.getByRole('button', { name: /^Day$/i });
      const weekButton = screen.getByRole('button', { name: /^Week$/i });
      expect(controlsRow).toContainElement(dayButton);
      expect(controlsRow).toContainElement(weekButton);

      // Check date select inside row
      const dateSelect = container.querySelector('.schedule-builder-date-select') as HTMLSelectElement;
      expect(dateSelect).toBeInTheDocument();
      expect(controlsRow).toContainElement(dateSelect);
      expect(dateSelect.style.flex).toMatch(/^1/);
      expect(dateSelect.style.minHeight).toBe('44px');
    });

    it('does not render visit or pattern creation buttons in the mobile header', () => {
      renderComponent();

      expect(screen.queryByRole('button', { name: /Manage patterns/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /\+ Recurring Schedule/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /\+ New Visit/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Schedule Supervision Visit/i })).toBeNull();
    });

    it('ensures Day and Week toggle buttons have >= 44px tap target on mobile', () => {
      renderComponent();

      const dayButton = screen.getByRole('button', { name: /^Day$/i });
      const weekButton = screen.getByRole('button', { name: /^Week$/i });

      expect(dayButton.style.minHeight).toBe('44px');
      expect(dayButton.style.minWidth).toBe('44px');
      expect(weekButton.style.minHeight).toBe('44px');
      expect(weekButton.style.minWidth).toBe('44px');
    });

    it('sets container to prevent horizontal overflow on mobile', () => {
      const { container } = renderComponent();

      const rootContainer = container.querySelector('.schedule-builder-container') as HTMLElement;
      expect(rootContainer).toBeInTheDocument();
      expect(rootContainer.style.overflowX).toBe('hidden');
      expect(rootContainer.style.maxWidth).toBe('100%');
    });
  });

  describe('Desktop layout (isMobile = false, >= 768px)', () => {
    beforeEach(() => {
      mockUseIsMobile.mockReturnValue(false);
    });

    it('preserves desktop horizontal header and controls layout', () => {
      const { container } = renderComponent();

      const header = container.querySelector('.schedule-builder-header') as HTMLElement;
      expect(header).toBeInTheDocument();
      expect(header.style.display).toBe('flex');
      expect(header.style.justifyContent).toBe('space-between');
      expect(header.style.alignItems).toBe('flex-start');

      const controls = container.querySelector('.schedule-builder-controls') as HTMLElement;
      expect(controls).toBeInTheDocument();
      expect(controls.style.display).toBe('flex');
      expect(controls.style.gap).toBe('12px');
      expect(controls.style.alignItems).toBe('center');

      // No separate controls-row container in desktop
      const controlsRow = container.querySelector('.schedule-builder-controls-row');
      expect(controlsRow).toBeNull();

      // Visit and pattern creation buttons are not rendered in the desktop header
      expect(screen.queryByRole('button', { name: /Manage patterns/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /\+ Recurring Schedule/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /\+ New Visit/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Schedule Supervision Visit/i })).toBeNull();
    });
  });

  describe('Unassigned Visits Day/Week scope toggle (wdvf3add17)', () => {
    beforeEach(() => {
      mockUseIsMobile.mockReturnValue(false);
    });

    it('renders Day and Week scope toggle buttons in the Unassigned Visits sidebar', () => {
      renderComponent();

      const scopeToggle = screen.getByTestId('unassigned-scope-toggle');
      expect(scopeToggle).toBeInTheDocument();

      const dayBtn = screen.getByRole('button', { name: /^Day \(/i });
      const weekBtn = screen.getByRole('button', { name: /^Week \(/i });
      expect(dayBtn).toHaveAttribute('aria-pressed', 'true');
      expect(weekBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(weekBtn);
      expect(dayBtn).toHaveAttribute('aria-pressed', 'false');
      expect(weekBtn).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('ScheduleBuilderPage date navigation arrows (wdvf3aeedt)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-11T15:00:00Z'));
      mockUseIsMobile.mockReturnValue(false);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('steps selectedDate by 1 day in Day view and keeps date selector populated across week boundaries', () => {
      renderComponent();

      const dateSelect = document.getElementById('schedule-builder-date-select-desktop')!;
      expect(dateSelect).toHaveTextContent('Fri, Dec 11');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-06', '2026-12-12');

      const nextBtn = screen.getByRole('button', { name: 'Next day' });
      fireEvent.click(nextBtn);

      expect(dateSelect).toHaveTextContent('Sat, Dec 12');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-06', '2026-12-12');
      const afterSatDate = mockUseCaregiverAvailability.mock.calls.at(-1)?.[0];
      expect(afterSatDate?.toISOString().slice(0, 10)).toBe('2026-12-12');

      // Cross Saturday -> Sunday week boundary
      fireEvent.click(nextBtn);

      expect(dateSelect).toHaveTextContent('Sun, Dec 13');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-13', '2026-12-19');
      const afterSunDate = mockUseCaregiverAvailability.mock.calls.at(-1)?.[0];
      expect(afterSunDate?.toISOString().slice(0, 10)).toBe('2026-12-13');
    });

    it('steps selectedDate back 1 day across Sunday -> Saturday week boundary without blanking selector', () => {
      vi.setSystemTime(new Date('2026-12-06T15:00:00Z'));
      renderComponent();

      const dateSelect = document.getElementById('schedule-builder-date-select-desktop')!;
      expect(dateSelect).toHaveTextContent('Sun, Dec 6');

      const prevBtn = screen.getByRole('button', { name: 'Previous day' });
      fireEvent.click(prevBtn);

      expect(dateSelect).toHaveTextContent('Sat, Dec 5');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-11-29', '2026-12-05');
      const afterPrevDate = mockUseCaregiverAvailability.mock.calls.at(-1)?.[0];
      expect(afterPrevDate?.toISOString().slice(0, 10)).toBe('2026-12-05');
    });

    it('steps selectedDate and weekAnchor by 7 days in Week view and resets on Today', () => {
      renderComponent();

      const dateSelect = document.getElementById('schedule-builder-date-select-desktop')!;
      expect(dateSelect).toHaveTextContent('Fri, Dec 11');

      fireEvent.click(screen.getByRole('button', { name: /^Week$/i }));

      const nextWeekBtn = screen.getByRole('button', { name: 'Next week' });
      const prevWeekBtn = screen.getByRole('button', { name: 'Previous week' });

      fireEvent.click(nextWeekBtn);
      expect(dateSelect).toHaveTextContent('Fri, Dec 18');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-13', '2026-12-19');

      fireEvent.click(prevWeekBtn);
      expect(dateSelect).toHaveTextContent('Fri, Dec 11');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-06', '2026-12-12');

      fireEvent.click(nextWeekBtn);
      expect(dateSelect).toHaveTextContent('Fri, Dec 18');

      fireEvent.click(screen.getByRole('button', { name: 'Today' }));
      expect(dateSelect).toHaveTextContent('Fri, Dec 11');
      expect(mockUseCaregiverAvailabilityRange).toHaveBeenLastCalledWith('2026-12-06', '2026-12-12');
    });
  });
});
