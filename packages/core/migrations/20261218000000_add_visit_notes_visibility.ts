/**
 * Migration: Add per-note visibility flag on visit_notes (ticket wdvf3aenan)
 *
 * Distinguishes internal care-team observations ('INTERNAL', default for all
 * existing and new notes) from family-safe summaries ('FAMILY_VISIBLE').
 */

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE visit_notes
      ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'INTERNAL';
  `);

  await knex.raw(`
    ALTER TABLE visit_notes DROP CONSTRAINT IF EXISTS chk_visit_notes_visibility;
  `);

  await knex.raw(`
    ALTER TABLE visit_notes
      ADD CONSTRAINT chk_visit_notes_visibility
      CHECK (visibility IN ('INTERNAL', 'FAMILY_VISIBLE'));
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_visit_notes_visit_visibility
      ON visit_notes (visit_id, visibility)
      WHERE deleted_at IS NULL;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_visit_notes_visit_visibility;');
  await knex.raw('ALTER TABLE visit_notes DROP CONSTRAINT IF EXISTS chk_visit_notes_visibility;');
  await knex.raw('ALTER TABLE visit_notes DROP COLUMN IF EXISTS visibility;');
}
