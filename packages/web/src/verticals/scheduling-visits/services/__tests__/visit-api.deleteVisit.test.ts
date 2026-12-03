import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createVisitApiService } from '../visit-api.js';

const mockDelete = vi.fn();
const mockApiClient = {
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: mockDelete,
};

describe('visitApi.deleteVisit', () => {
  let visitApi: ReturnType<typeof createVisitApiService>;

  beforeEach(() => {
    vi.clearAllMocks();
    visitApi = createVisitApiService(mockApiClient as any);
  });

  it('calls DELETE /visits/:id with no query params when updateMode is omitted', async () => {
    mockDelete.mockResolvedValueOnce({
      success: true,
      data: { id: 'vis-1', deletedCount: 1, deletedIds: ['vis-1'], updateMode: 'THIS_VISIT' },
    });

    const result = await visitApi.deleteVisit('vis-1');

    expect(mockDelete).toHaveBeenCalledWith('/api/visits/vis-1');
    expect(result).toEqual({
      id: 'vis-1',
      deletedCount: 1,
      deletedIds: ['vis-1'],
      updateMode: 'THIS_VISIT',
    });
  });

  it('appends ?updateMode=THIS_VISIT when specified', async () => {
    mockDelete.mockResolvedValueOnce({
      success: true,
      data: { id: 'vis-2', deletedCount: 1, deletedIds: ['vis-2'], updateMode: 'THIS_VISIT' },
    });

    await visitApi.deleteVisit('vis-2', { updateMode: 'THIS_VISIT' });

    expect(mockDelete).toHaveBeenCalledWith('/api/visits/vis-2?updateMode=THIS_VISIT');
  });

  it('appends ?updateMode=ALL_FUTURE when specified', async () => {
    mockDelete.mockResolvedValueOnce({
      success: true,
      data: { id: 'vis-3', deletedCount: 5, deletedIds: ['vis-3'], updateMode: 'ALL_FUTURE' },
    });

    await visitApi.deleteVisit('vis-3', { updateMode: 'ALL_FUTURE' });

    expect(mockDelete).toHaveBeenCalledWith('/api/visits/vis-3?updateMode=ALL_FUTURE');
  });

  it('propagates API errors', async () => {
    mockDelete.mockRejectedValueOnce(
      new Error('Visit is locked due to verified EVV record (VISIT_LOCKED_EVV)'),
    );

    await expect(visitApi.deleteVisit('vis-locked')).rejects.toThrow('VISIT_LOCKED_EVV');
  });
});
