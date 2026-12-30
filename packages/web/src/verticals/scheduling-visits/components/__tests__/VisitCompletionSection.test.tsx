import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { VisitCompletionSection } from '../VisitCompletionSection';
import type { Visit } from '../../types';

const mockGet = vi.fn();
const mockPatch = vi.fn();

vi.mock('@/core/hooks/index.js', () => ({
  useApiClient: () => ({
    get: mockGet,
    patch: mockPatch,
  }),
  useAuth: () => ({
    user: { name: 'Sarah Jenkins' },
  }),
}));

const baseVisit: Visit = {
  id: 'visit-1',
  visitNumber: 'VST-001',
  clientId: 'client-1',
  scheduledDate: '2026-12-04',
  scheduledStartTime: '09:00',
  scheduledEndTime: '10:00',
  scheduledDuration: 60,
  serviceTypeId: 'svc-1',
  serviceTypeName: 'Personal Care',
  visitType: 'HOME_CARE',
  status: 'SCHEDULED',
  address: {
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
  },
} as Visit;

describe('VisitCompletionSection', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPatch.mockReset();
  });

  it('does not fetch /completion for UNASSIGNED visits without actual times', () => {
    render(
      <VisitCompletionSection
        visit={{ ...baseVisit, status: 'UNASSIGNED', actualStartTime: undefined, actualEndTime: undefined }}
        initialTasks={[]}
        canEditCompletion={false}
        onCompleted={vi.fn()}
      />
    );

    expect(mockGet).not.toHaveBeenCalled();
  });

  it('does not fetch /completion for SCHEDULED visits without actual times', () => {
    render(
      <VisitCompletionSection
        visit={{ ...baseVisit, status: 'SCHEDULED', actualStartTime: undefined, actualEndTime: undefined }}
        initialTasks={[]}
        canEditCompletion={false}
        onCompleted={vi.fn()}
      />
    );

    expect(mockGet).not.toHaveBeenCalled();
  });

  it('fetches /completion for COMPLETED visits', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: null });

    render(
      <VisitCompletionSection
        visit={{ ...baseVisit, status: 'COMPLETED' }}
        initialTasks={[]}
        canEditCompletion={true}
        onCompleted={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/visits/visit-1/completion');
    });
  });
});
