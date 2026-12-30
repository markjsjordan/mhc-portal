import { describe, it, expect, vi } from 'vitest';
import type { Database, UUID } from '@folkcare/core';
import { FamilyVisitSummaryRepository } from '../repositories/family-visit-summary-repository.js';

describe('FamilyVisitSummaryRepository', () => {
  it('preserves UNASSIGNED visit status instead of masking it as SCHEDULED', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM visits v')) {
        return {
          rows: [
            {
              id: 'visit-unassigned',
              client_id: 'client-1',
              organization_id: 'org-1',
              branch_id: 'branch-1',
              status: 'UNASSIGNED',
              scheduled_start: '2026-12-30T14:00:00',
              scheduled_end: '2026-12-30T16:00:00',
              actual_start_time: null,
              actual_end_time: null,
              caregiver_first_name: null,
              caregiver_last_name: null,
            },
          ],
        };
      }
      return { rows: [] };
    });

    const repo = new FamilyVisitSummaryRepository({ query } as unknown as Database);
    const summaries = await repo.getVisitSummariesForClient('client-1' as UUID, 'org-1' as UUID);

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.status).toBe('UNASSIGNED');
    expect(summaries[0]?.caregiverName).toBe('');
  });
});
