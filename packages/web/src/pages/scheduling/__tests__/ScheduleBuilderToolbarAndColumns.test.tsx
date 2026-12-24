import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ScheduleBuilderPage from '../ScheduleBuilderPage.js';

vi.mock('@/core/hooks', () => ({
  useIsMobile: () => false,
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
        { id: 'cg-3', firstName: 'Carol', lastName: 'Jones', role: 'CNA' },
        { id: 'cg-4', firstName: 'David', lastName: 'Brown', role: 'LPN' },
        { id: 'cg-5', firstName: 'Eve', lastName: 'Miller', role: 'RN' },
      ],
    },
    isLoading: false,
  }),
}));

vi.mock('@/verticals/scheduling-visits/hooks/useVisits', () => ({
  useCalendarVisits: () => ({
    data: [],
    isLoading: false,
    refetch: vi.fn(),
  }),
  useVisitApi: () => ({
    assignCaregiver: vi.fn(),
    createVisit: vi.fn(),
  }),
  useCaregiverAvailability: () => ({ data: [] }),
  useCaregiverAvailabilityRange: () => ({ data: [] }),
}));

vi.mock('@/verticals/client-demographics/hooks/useClients', () => ({
  useClients: () => ({
    data: { items: [] },
    isLoading: false,
  }),
}));

describe('ScheduleBuilderPage toolbar layout and 5th+ caregiver column affordance [wdvf3aewy5]', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ScheduleBuilderPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('keeps Day/Week, date dropdown, and navigation controls in a single horizontal non-wrapping toolbar row on desktop', () => {
    renderPage();

    const toolbar = screen.getByTestId('schedule-builder-toolbar');
    expect(toolbar.style.display).toBe('flex');
    expect(toolbar.style.flexDirection).toBe('row');
    expect(toolbar.style.flexWrap).toBe('nowrap');
    expect(toolbar.style.alignItems).toBe('center');
    expect(toolbar.style.flexShrink).toBe('0');

    expect(screen.getByRole('button', { name: 'Day' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Week' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeInTheDocument();
  });

  it('renders a keyboard-accessible horizontal scroll region with scroll cue when 5+ caregivers are present', () => {
    renderPage();

    const scrollRegion = screen.getByRole('region', { name: 'Caregiver schedule grid' });
    expect(scrollRegion).toBeInTheDocument();
    expect(scrollRegion).toHaveAttribute('tabindex', '0');
    expect(scrollRegion.style.minWidth).toBe('0px');
    expect(scrollRegion.style.overflowX).toBe('auto');

    const scrollCue = screen.getByTestId('calendar-scroll-cue');
    expect(scrollCue).toBeInTheDocument();
    expect(scrollCue).toHaveAttribute('aria-hidden', 'true');

    const fifthColumn = screen.getByTestId('caregiver-column-cg-5');
    expect(fifthColumn).toBeInTheDocument();
    expect(fifthColumn).toHaveTextContent('Eve Miller');
    expect(fifthColumn.style.minWidth).toBe('180px');
  });
});
