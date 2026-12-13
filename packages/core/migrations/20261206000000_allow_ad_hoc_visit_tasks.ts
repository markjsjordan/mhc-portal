/**
 * Migration: Allow ad-hoc visit tasks on task_instances
 *
 * - Makes care_plan_id nullable so tasks can be created ad-hoc for a visit
 *   without belonging to a care plan.
 * - Adds sort_order (integer, NOT NULL, DEFAULT 0) for explicit task ordering.
 */

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE task_instances ALTER COLUMN care_plan_id DROP NOT NULL');
  await knex.raw(
    'ALTER TABLE task_instances ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0'
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE task_instances DROP COLUMN IF EXISTS sort_order');
  // care_plan_id is intentionally left nullable on rollback so rolling back
  // remains safe if ad-hoc task rows (with care_plan_id IS NULL) exist.
}
