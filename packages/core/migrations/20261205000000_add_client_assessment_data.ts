import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE clients
    ADD COLUMN IF NOT EXISTS assessment_data JSONB;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE clients
    DROP COLUMN IF EXISTS assessment_data;
  `);
}
