import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClientPreferredScheduleCard } from '../ClientPreferredScheduleCard';

const mockUseClientPreferredSchedule = vi.fn();
const mockMutateAsync = vi.fn();

vi.mock('../../hooks/useClients', () => ({
  useClientPreferredSchedule: (...args: unknown[]) =>
    mockUseClientPreferredSchedule(...args),
  useUpdateClientPreferredSchedule: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
}));

describe('ClientPreferredScheduleCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state with reference-only disclaimer', () => {
    mockUseClientPreferredSchedule.mockReturnValue({
      data: { windows: [] },
      isLoading: false,
    });

    render(<ClientPreferredScheduleCard clientId="client-1" />);

    expect(screen.getByText('Preferred Schedule')).toBeInTheDocument();
    expect(
      screen.getByText('Reference only — saving does not create visits.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('No preferred schedule recorded.')
    ).toBeInTheDocument();
  });

  it('renders saved preferred windows and notes', () => {
    mockUseClientPreferredSchedule.mockReturnValue({
      data: {
        windows: [{ dayOfWeek: 'MON', startTime: '09:00', endTime: '12:00' }],
        notes: 'Prefers early mornings',
      },
      isLoading: false,
    });

    render(<ClientPreferredScheduleCard clientId="client-1" />);

    expect(screen.getByText('Mon 09:00–12:00')).toBeInTheDocument();
    expect(screen.getByText('Prefers early mornings')).toBeInTheDocument();
  });

  it('renders compact read-only reference banner for schedulers', () => {
    mockUseClientPreferredSchedule.mockReturnValue({
      data: {
        windows: [{ dayOfWeek: 'WED', startTime: '13:00', endTime: '16:00' }],
        notes: 'After lunch',
      },
      isLoading: false,
    });

    render(<ClientPreferredScheduleCard clientId="client-1" readOnly compact />);

    expect(
      screen.getByText('Client Preferred Schedule (Reference Only)')
    ).toBeInTheDocument();
    expect(screen.getByText('Wed 13:00–16:00')).toBeInTheDocument();
    expect(screen.getByText('After lunch')).toBeInTheDocument();
  });

  it('renders nothing in compact read-only mode when no schedule exists', () => {
    mockUseClientPreferredSchedule.mockReturnValue({
      data: { windows: [] },
      isLoading: false,
    });

    const { container } = render(
      <ClientPreferredScheduleCard clientId="client-1" readOnly compact />
    );

    expect(container.firstChild).toBeNull();
  });
});
