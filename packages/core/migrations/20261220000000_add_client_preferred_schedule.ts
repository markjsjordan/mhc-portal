/**
 * Migration: Add preferred_schedule JSONB column to clients (ticket wdvf3aenau)
 *
 * Stores reference-only preferred days of week and time windows on a client record
 * for schedulers. Saving preferred schedule does NOT create visits.
 */

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE clients
      ADD COLUMN IF NOT EXISTS preferred_schedule JSONB NULL;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE clients
      DROP COLUMN IF EXISTS preferred_schedule;
  `);
}
