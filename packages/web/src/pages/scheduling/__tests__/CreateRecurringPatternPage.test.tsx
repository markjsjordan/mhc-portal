import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CreateRecurringPatternPage } from '../CreateRecurringPatternPage.js';

const mockNavigate = vi.fn();
const mockCreatePattern = vi.fn();
const mockCreateVisit = vi.fn();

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
      createPattern: (...args: unknown[]) => mockCreatePattern(...args),
      createVisit: (...args: unknown[]) => mockCreateVisit(...args),
    }),
  };
});

vi.mock('@/core/components/forms/VisitForm.js', () => ({
  VisitForm: ({
    mode,
    initialClientId,
    onSubmit,
    onCancel,
  }: {
    mode?: string;
    initialClientId?: string;
    onSubmit: (data: Record<string, unknown>) => Promise<void>;
    onCancel?: () => void;
  }) => (
    <div data-testid="visit-form">
      <span data-testid="form-mode">{mode}</span>
      <span data-testid="init-client">{initialClientId ?? ''}</span>
      <button
        type="button"
        onClick={() =>
          void onSubmit({
            clientId: initialClientId ?? 'client-1',
            serviceTypeId: 'st-1',
            startDate: '2026-12-01',
            startTime: '09:00',
            duration: 60,
            frequency: 'WEEKLY',
            horizonDays: 90,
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
            scheduledDate: '2026-12-01',
            scheduledStartTime: '09:00',
            scheduledEndTime: '10:00',
          })
        }
      >
        Submit Single Visit Mock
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

describe('CreateRecurringPatternPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreatePattern.mockResolvedValue({
      pattern: { id: 'pat-1' },
      generatedVisitsCount: 12,
      skippedVisitsCount: 0,
    });
    mockCreateVisit.mockResolvedValue({ id: 'visit-1' });
  });

  it('renders VisitForm in recurring mode and navigates to returnTo on submit', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={[
            '/scheduling/patterns/new?clientId=c-2&returnTo=%2Fscheduling%2Fpatterns',
          ]}
        >
          <CreateRecurringPatternPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('form-mode')).toHaveTextContent('recurring');
    expect(screen.getByTestId('init-client')).toHaveTextContent('c-2');

    fireEvent.click(screen.getByRole('button', { name: 'Submit Mock' }));

    await waitFor(() => {
      expect(mockCreatePattern).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'c-2',
          horizonDays: 90,
        })
      );
      expect(mockNavigate).toHaveBeenCalledWith('/scheduling/patterns');
    });
  });

  it('falls back to /scheduling/patterns when returnTo is unsafe', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/scheduling/patterns/new?returnTo=https://evil.com']}>
          <CreateRecurringPatternPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Mock' }));
    expect(mockNavigate).toHaveBeenCalledWith('/scheduling/patterns');
  });

  it('calls createVisit when submitting a non-recurring visit from CreateRecurringPatternPage (wdvf3aeeyx)', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={['/scheduling/patterns/new?clientId=c-2&returnTo=%2Fscheduling']}
        >
          <CreateRecurringPatternPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Submit Single Visit Mock' }));

    await waitFor(() => {
      expect(mockCreateVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'c-2',
          scheduledDate: '2026-12-01',
        })
      );
      expect(mockCreatePattern).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/scheduling');
    });
  });
});
