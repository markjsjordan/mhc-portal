import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderWithQueryClient } from '@/test/renderWithQueryClient.js';
import { useApiClient } from '@/core/hooks/index.js';
import {
  CaregiverAvailabilityManager,
  type CaregiverAvailabilityResponse,
} from '../CaregiverAvailabilityManager.js';

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const BASE_RESPONSE: CaregiverAvailabilityResponse = {
  schedule: {
    monday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
    tuesday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
    wednesday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
    thursday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
    friday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
    saturday: { available: false, timeSlots: [] },
    sunday: { available: false, timeSlots: [] },
  },
  maxHoursPerWeek: 40,
  blackoutDates: [
    { startDate: '2026-12-24', endDate: '2026-12-26', reason: 'Holiday PTO' },
  ],
  source: 'TEMPLATE',
  version: 3,
};

describe('CaregiverAvailabilityManager', () => {
  const mockGet = vi.fn();
  const mockPut = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue(BASE_RESPONSE);
    mockPut.mockResolvedValue({ ...BASE_RESPONSE, version: 4 });
    vi.mocked(useApiClient).mockReturnValue({
      get: mockGet,
      put: mockPut,
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    } as unknown as ReturnType<typeof useApiClient>);
  });

  it('loads default weekly template, maxHoursPerWeek, and blackout dates', async () => {
    renderWithQueryClient(<CaregiverAvailabilityManager caregiverId="cg-123" />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/caregivers/cg-123/availability');
    });

    expect(await screen.findByTestId('day-editor-monday')).toBeInTheDocument();
    expect(screen.getByTestId('max-hours-input')).toHaveValue(40);
    expect(screen.getByText(/2026-12-24/)).toBeInTheDocument();
    expect(screen.getByText('Holiday PTO')).toBeInTheDocument();
  });

  it('switches to per-week override mode and fetches with weekStart query param', async () => {
    renderWithQueryClient(<CaregiverAvailabilityManager caregiverId="cg-123" />);

    await screen.findByTestId('day-editor-monday');

    fireEvent.click(screen.getByTestId('mode-override-btn'));

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/caregivers\/cg-123\/availability\?weekStart=\d{4}-\d{2}-\d{2}$/)
      );
    });

    expect(screen.getByRole('button', { name: /previous week/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next week/i })).toBeInTheDocument();
  });

  it('edits maxHoursPerWeek, adds/removes blackout dates, and saves via PUT', async () => {
    renderWithQueryClient(<CaregiverAvailabilityManager caregiverId="cg-123" />);

    await screen.findByTestId('day-editor-monday');

    // Update maxHoursPerWeek
    fireEvent.change(screen.getByTestId('max-hours-input'), { target: { value: '32' } });

    // Validate invalid blackout date range (start > end)
    fireEvent.change(screen.getByTestId('blackout-start-input'), { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByTestId('blackout-end-input'), { target: { value: '2026-11-18' } });
    fireEvent.click(screen.getByTestId('add-blackout-btn'));
    expect(screen.getByTestId('blackout-error')).toHaveTextContent(/start date must be on or before end date/i);

    // Add valid PTO entry
    fireEvent.change(screen.getByTestId('blackout-start-input'), { target: { value: '2026-11-18' } });
    fireEvent.change(screen.getByTestId('blackout-end-input'), { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByTestId('blackout-reason-input'), { target: { value: 'Training' } });
    fireEvent.click(screen.getByTestId('add-blackout-btn'));

    expect(screen.getByText('Training')).toBeInTheDocument();

    // Remove the original Holiday PTO entry
    fireEvent.click(screen.getByRole('button', { name: /remove pto 2026-12-24 to 2026-12-26/i }));
    expect(screen.queryByText('Holiday PTO')).not.toBeInTheDocument();

    // Save
    fireEvent.click(screen.getByTestId('save-availability-btn'));

    await waitFor(() => {
      expect(mockPut).toHaveBeenCalledWith(
        '/api/caregivers/cg-123/availability',
        expect.objectContaining({
          maxHoursPerWeek: 32,
          blackoutDates: [
            { startDate: '2026-11-18', endDate: '2026-11-20', reason: 'Training' },
          ],
          expectedVersion: 3,
        })
      );
    });

    expect(await screen.findByTestId('availability-status-notice')).toHaveTextContent(
      /saved successfully/i
    );
  });

  it('displays conflict banner when PUT returns AVAILABILITY_CONFLICT_BOOKED_VISITS', async () => {
    mockPut.mockRejectedValueOnce({
      response: {
        data: {
          code: 'AVAILABILITY_CONFLICT_BOOKED_VISITS',
          conflicts: [
            { visitId: 'v-1', date: '2026-12-08', start: '09:00', end: '11:00' },
          ],
        },
      },
    });

    renderWithQueryClient(
      <MemoryRouter>
        <CaregiverAvailabilityManager caregiverId="cg-123" />
      </MemoryRouter>
    );
    await screen.findByTestId('day-editor-monday');

    fireEvent.click(screen.getByTestId('save-availability-btn'));

    expect(await screen.findByTestId('availability-status-notice')).toHaveTextContent(
      /conflict with existing booked visits/i
    );
  });

  it('hides mutation controls in readOnly mode', async () => {
    renderWithQueryClient(<CaregiverAvailabilityManager caregiverId="cg-123" readOnly />);
    await screen.findByTestId('day-editor-monday');

    expect(screen.queryByTestId('save-availability-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('add-blackout-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('max-hours-input')).toBeDisabled();
  });

  it('does not send unchanged blackoutDates or maxHoursPerWeek when saving a Week Override', async () => {
    renderWithQueryClient(<CaregiverAvailabilityManager caregiverId="cg-123" />);
    await screen.findByTestId('day-editor-monday');

    fireEvent.click(screen.getByTestId('mode-override-btn'));
    await screen.findByTestId('day-editor-monday');

    fireEvent.click(screen.getByTestId('save-availability-btn'));

    await waitFor(() => {
      expect(mockPut).toHaveBeenCalledTimes(1);
    });

    const [, payload] = mockPut.mock.calls[0]!;
    expect(payload).toHaveProperty('weekStart');
    expect(payload).toHaveProperty('schedule');
    expect(payload).not.toHaveProperty('blackoutDates');
    expect(payload).not.toHaveProperty('maxHoursPerWeek');
  });
});
