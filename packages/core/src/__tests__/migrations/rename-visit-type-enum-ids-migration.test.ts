import { describe, it, expect, vi } from 'vitest';
import type { Knex } from 'knex';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationFilePath = path.join(
  __dirname,
  '../../../migrations/20261217000000_rename_visit_type_enum_ids.ts'
);

function createMockKnex(existingTables: Set<string>) {
  const rawQueries: string[] = [];
  const hasTableCalls: string[] = [];

  const mockKnex = {
    raw: vi.fn().mockImplementation(async (sql: string) => {
      rawQueries.push(sql);
      return { rows: [] };
    }),
    schema: {
      hasTable: vi.fn().mockImplementation(async (tableName: string) => {
        hasTableCalls.push(tableName);
        return existingTables.has(tableName);
      }),
    },
  } as unknown as Knex;

  return { mockKnex, rawQueries, hasTableCalls };
}

describe('rename_visit_type_enum_ids migration', () => {
  it('up drops constraint before updating rows and adds canonical 5-value CHECK constraint', async () => {
    const { up } = await import(pathToFileURL(migrationFilePath).href);
    const { mockKnex, rawQueries, hasTableCalls } = createMockKnex(
      new Set(['visits', 'schedule_snapshots', 'schedule_change_history'])
    );

    await up(mockKnex);

    expect(hasTableCalls).toEqual(['visits', 'schedule_snapshots', 'schedule_change_history']);

    const dropConstraintIdx = rawQueries.findIndex((q) =>
      q.includes('DROP CONSTRAINT IF EXISTS visits_visit_type_check')
    );
    const dynamicDropIdx = rawQueries.findIndex((q) =>
      q.includes("pg_get_constraintdef(oid) ILIKE '%visit_type%'")
    );
    const columnDefaultIdx = rawQueries.findIndex((q) =>
      q.includes('information_schema.columns') && q.includes("column_name = 'visit_type'")
    );
    const updateVisitsIdx = rawQueries.findIndex(
      (q) =>
        q.includes('UPDATE visits') &&
        q.includes("WHEN 'REGULAR' THEN 'HOME_CARE'") &&
        q.includes("WHEN 'INITIAL' THEN 'MED_CHECK'") &&
        q.includes("WHEN 'SUPERVISION' THEN 'NURSING'") &&
        q.includes("WHEN 'ASSESSMENT' THEN 'CARE_MANAGEMENT'")
    );
    const addCanonicalCheckIdx = rawQueries.findIndex(
      (q) =>
        q.includes('ADD CONSTRAINT visits_visit_type_check') &&
        q.includes("'HOME_CARE'") &&
        q.includes("'MED_CHECK'") &&
        q.includes("'NURSING'") &&
        q.includes("'CARE_MANAGEMENT'") &&
        q.includes("'CONCIERGE'")
    );

    expect(dropConstraintIdx).toBeGreaterThanOrEqual(0);
    expect(dynamicDropIdx).toBeGreaterThan(dropConstraintIdx);
    expect(columnDefaultIdx).toBeGreaterThan(dynamicDropIdx);
    expect(updateVisitsIdx).toBeGreaterThan(columnDefaultIdx);
    expect(addCanonicalCheckIdx).toBeGreaterThan(updateVisitsIdx);

    // Ensure the canonical CHECK constraint no longer allows legacy values
    const addCheckSql = rawQueries[addCanonicalCheckIdx]!;
    expect(addCheckSql).not.toContain("'REGULAR'");
    expect(addCheckSql).not.toContain("'INITIAL'");
    expect(addCheckSql).not.toContain("'SUPERVISION'");
    expect(addCheckSql).not.toContain("'ASSESSMENT'");

    // JSONB tables are migrated
    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_snapshots') &&
          q.includes('snapshot_data') &&
          q.includes('"HOME_CARE"')
      )
    ).toBe(true);
    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_change_history') &&
          q.includes('before_state') &&
          q.includes('"HOME_CARE"')
      )
    ).toBe(true);
    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_change_history') &&
          q.includes('after_state') &&
          q.includes('{entities}')
      )
    ).toBe(true);
  });

  it('up skips optional tables when they do not exist', async () => {
    const { up } = await import(pathToFileURL(migrationFilePath).href);
    const { mockKnex, rawQueries } = createMockKnex(new Set(['visits']));

    await up(mockKnex);

    expect(rawQueries.some((q) => q.includes('UPDATE visits'))).toBe(true);
    expect(rawQueries.some((q) => q.includes('schedule_snapshots'))).toBe(false);
    expect(rawQueries.some((q) => q.includes('schedule_change_history'))).toBe(false);
  });

  it('down reverses row values, column defaults, JSONB states, and restores legacy 5-value CHECK constraint', async () => {
    const { down } = await import(pathToFileURL(migrationFilePath).href);
    const { mockKnex, rawQueries } = createMockKnex(
      new Set(['visits', 'schedule_snapshots', 'schedule_change_history'])
    );

    await down(mockKnex);

    const dropCanonicalCheckIdx = rawQueries.findIndex((q) =>
      q.includes('DROP CONSTRAINT IF EXISTS visits_visit_type_check')
    );
    const revertVisitsIdx = rawQueries.findIndex(
      (q) =>
        q.includes('UPDATE visits') &&
        q.includes("WHEN 'HOME_CARE' THEN 'REGULAR'") &&
        q.includes("WHEN 'MED_CHECK' THEN 'INITIAL'") &&
        q.includes("WHEN 'NURSING' THEN 'SUPERVISION'") &&
        q.includes("WHEN 'CARE_MANAGEMENT' THEN 'ASSESSMENT'")
    );
    const restoreLegacyCheckIdx = rawQueries.findIndex(
      (q) =>
        q.includes('ADD CONSTRAINT visits_visit_type_check') &&
        q.includes("'REGULAR'") &&
        q.includes("'INITIAL'") &&
        q.includes("'SUPERVISION'") &&
        q.includes("'ASSESSMENT'") &&
        q.includes("'CONCIERGE'")
    );

    expect(dropCanonicalCheckIdx).toBeGreaterThanOrEqual(0);
    expect(revertVisitsIdx).toBeGreaterThan(dropCanonicalCheckIdx);
    expect(restoreLegacyCheckIdx).toBeGreaterThan(revertVisitsIdx);

    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_snapshots') &&
          q.includes('"REGULAR"')
      )
    ).toBe(true);
    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_change_history') &&
          q.includes('before_state') &&
          q.includes('"REGULAR"')
      )
    ).toBe(true);
    expect(
      rawQueries.some(
        (q) =>
          q.includes('UPDATE schedule_change_history') &&
          q.includes('after_state') &&
          q.includes('{entities}')
      )
    ).toBe(true);
  });
});
