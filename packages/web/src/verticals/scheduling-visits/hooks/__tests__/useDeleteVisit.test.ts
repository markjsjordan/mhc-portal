import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockDeleteVisit = vi.fn();

vi.mock('../../services/visit-api.js', () => ({
  createVisitApiService: () => ({
    deleteVisit: mockDeleteVisit,
  }),
}));

vi.mock('@/core/hooks', () => ({
  useApiClient: () => ({}),
}));

// Import after mocks
const { useDeleteVisit } = await import('../useVisits.js');

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return React.createElement(QueryClientProvider, { client: qc }, children);
}

describe('useDeleteVisit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls visitApi.deleteVisit with visitId and updateMode', async () => {
    mockDeleteVisit.mockResolvedValueOnce({
      id: 'vis-1',
      deletedCount: 1,
      deletedIds: ['vis-1'],
      updateMode: 'THIS_VISIT',
    });

    const { result } = renderHook(() => useDeleteVisit(), { wrapper });

    await result.current.mutateAsync({ visitId: 'vis-1', updateMode: 'THIS_VISIT' });

    expect(mockDeleteVisit).toHaveBeenCalledWith('vis-1', { updateMode: 'THIS_VISIT' });
  });

  it('propagates errors from visitApi.deleteVisit', async () => {
    mockDeleteVisit.mockRejectedValueOnce(new Error('VISIT_LOCKED_EVV'));

    const { result } = renderHook(() => useDeleteVisit(), { wrapper });

    await expect(
      result.current.mutateAsync({ visitId: 'vis-locked', updateMode: 'THIS_VISIT' }),
    ).rejects.toThrow('VISIT_LOCKED_EVV');
  });

  it('reports isPending as false when idle', () => {
    const { result } = renderHook(() => useDeleteVisit(), { wrapper });
    expect(result.current.isPending).toBe(false);
  });
});
