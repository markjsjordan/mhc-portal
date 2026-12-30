import { describe, it, expect, vi } from 'vitest';
import type { Database, UUID } from '@folkcare/core';
import { FamilyVisitSummaryRepository } from '../repositories/family-visit-summary-repository.js';

function createMockDb(rows: Record<string, unknown>[] = []) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { db: { query } as unknown as Database, query };
}

const CLIENT_ID = '11111111-1111-4111-8111-111111111111' as UUID;
const ORG_ID = '22222222-2222-4222-8222-222222222222' as UUID;

describe('FamilyVisitSummaryRepository.getVisitSummariesForClient (wdvf3af1wk)', () => {
  it('defaults to upcoming visits (scheduled_date >= CURRENT_DATE) ordered ASC when no dateRange is passed', async () => {
    const { db, query } = createMockDb([]);
    const repo = new FamilyVisitSummaryRepository(db);

    await repo.getVisitSummariesForClient(CLIENT_ID, ORG_ID);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('v.scheduled_date >= CURRENT_DATE');
    expect(sql).toContain('ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC');
    expect(sql).not.toContain('DESC');
    expect(sql).toContain('LIMIT $3');
    expect(params).toEqual([CLIENT_ID, ORG_ID, 25]);
  });

  it('filters by startDate and endDate and orders ASC when both are provided', async () => {
    const { db, query } = createMockDb([]);
    const repo = new FamilyVisitSummaryRepository(db);

    await repo.getVisitSummariesForClient(CLIENT_ID, ORG_ID, 50, {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('CURRENT_DATE');
    expect(sql).toContain('v.scheduled_date >= $3::date');
    expect(sql).toContain('v.scheduled_date <= $4::date');
    expect(sql).toContain('ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC');
    expect(sql).toContain('LIMIT $5');
    expect(params).toEqual([CLIENT_ID, ORG_ID, '2026-12-01', '2026-12-31', 50]);
  });

  it('filters by startDate only when endDate is omitted', async () => {
    const { db, query } = createMockDb([]);
    const repo = new FamilyVisitSummaryRepository(db);

    await repo.getVisitSummariesForClient(CLIENT_ID, ORG_ID, 10, {
      startDate: '2026-11-01',
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('CURRENT_DATE');
    expect(sql).toContain('v.scheduled_date >= $3::date');
    expect(sql).not.toContain('v.scheduled_date <=');
    expect(sql).toContain('ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC');
    expect(sql).toContain('LIMIT $4');
    expect(params).toEqual([CLIENT_ID, ORG_ID, '2026-11-01', 10]);
  });

  it('filters by endDate only when startDate is omitted', async () => {
    const { db, query } = createMockDb([]);
    const repo = new FamilyVisitSummaryRepository(db);

    await repo.getVisitSummariesForClient(CLIENT_ID, ORG_ID, 15, {
      endDate: '2026-12-31',
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('CURRENT_DATE');
    expect(sql).not.toContain('v.scheduled_date >=');
    expect(sql).toContain('v.scheduled_date <= $3::date');
    expect(sql).toContain('ORDER BY v.scheduled_date ASC, v.scheduled_start_time ASC');
    expect(sql).toContain('LIMIT $4');
    expect(params).toEqual([CLIENT_ID, ORG_ID, '2026-12-31', 15]);
  });
});
