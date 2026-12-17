import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CreateVisitPage } from '../CreateVisitPage.js';

const mockNavigate = vi.fn();
const mockCreateVisit = vi.fn();
const mockCreatePattern = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: () => ({}),
}));

vi.mock('@/verticals/scheduling-visits/services/visit-api.js', async () => {
  const actual = await vi.importActual<
    typeof import('@/verticals/scheduling-visits/services/visit-api.js')
  >('@/verticals/scheduling-visits/services/visit-api.js');
  return {
    ...actual,
    createVisitApiService: () => ({
      createVisit: (...args: unknown[]) => mockCreateVisit(...args),
      createPattern: (...args: unknown[]) => mockCreatePattern(...args),
    }),
  };
});

vi.mock('@/core/components/forms/VisitForm.js', () => ({
  VisitForm: ({
    initialClientId,
    initialDate,
    initialStartTime,
    initialEndTime,
    initialVisitType,
    onSubmit,
    onCancel,
  }: {
    initialClientId?: string;
    initialDate?: string;
    initialStartTime?: string;
    initialEndTime?: string;
    initialVisitType?: string;
    onSubmit: (data: Record<string, unknown>) => Promise<void>;
    onCancel?: () => void;
  }) => (
    <div data-testid="visit-form">
      <span data-testid="init-client">{initialClientId ?? ''}</span>
      <span data-testid="init-date">{initialDate ?? ''}</span>
      <span data-testid="init-start">{initialStartTime ?? ''}</span>
      <span data-testid="init-end">{initialEndTime ?? ''}</span>
      <span data-testid="init-type">{initialVisitType ?? ''}</span>
      <button
        type="button"
        onClick={() =>
          void onSubmit({
            clientId: initialClientId ?? 'client-1',
            serviceTypeId: 'st-1',
            scheduledDate: initialDate ?? '2026-12-01',
            scheduledStartTime: initialStartTime ?? '09:00',
            scheduledEndTime: initialEndTime ?? '10:00',
          })
        }
      >
        Submit Mock
      </button>
      <button
        type="button"
        onClick={() =>
          void onSubmit({
            clientId: initialClientId ?? 'client-1',
            serviceTypeId: 'st-1',
            startDate: initialDate ?? '2026-12-01',
            startTime: initialStartTime ?? '09:00',
            duration: 60,
            frequency: 'WEEKLY',
            horizonDays: 90,
          })
        }
      >
        Submit Recurring Mock
      </button>
      <button type="button" onClick={onCancel}>
        Cancel Mock
      </button>
    </div>
  ),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

describe('CreateVisitPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateVisit.mockResolvedValue({ id: 'visit-1' });
    mockCreatePattern.mockResolvedValue({
      pattern: { id: 'pat-1' },
      generatedVisitsCount: 10,
      skippedVisitsCount: 0,
    });
  });

  it('pre-populates VisitForm from URL query params and navigates to safe returnTo on submit', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={[
            '/visits/new?clientId=c-9&date=2026-12-15&startTime=10:00&endTime=11:30&visitType=MED_CHECK&returnTo=%2Fcalendar',
          ]}
        >
          <CreateVisitPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('init-client')).toHaveTextContent('c-9');
    expect(screen.getByTestId('init-date')).toHaveTextContent('2026-12-15');
    expect(screen.getByTestId('init-start')).toHaveTextContent('10:00');
    expect(screen.getByTestId('init-end')).toHaveTextContent('11:30');
    expect(screen.getByTestId('init-type')).toHaveTextContent('MED_CHECK');

    fireEvent.click(screen.getByRole('button', { name: 'Submit Mock' }));

    await waitFor(() => {
      expect(mockCreateVisit).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/calendar');
    });
  });

  it('falls back to /visits when returnTo is unsafe', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/visits/new?returnTo=//evil.com']}>
          <CreateVisitPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Mock' }));
    expect(mockNavigate).toHaveBeenCalledWith('/visits');
  });

  it('calls createPattern when submitting a recurring schedule from standard scheduling page (wdvf3aeeyx)', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={['/visits/new?clientId=c-9&returnTo=%2Fscheduling']}
        >
          <CreateVisitPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Submit Recurring Mock' }));

    await waitFor(() => {
      expect(mockCreatePattern).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'c-9',
          horizonDays: 90,
        })
      );
      expect(mockCreateVisit).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/scheduling');
    });
  });
});
