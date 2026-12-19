/**
 * Migration: Create client_important_notes table (ticket wdvf3aenat)
 *
 * Stores free-text important notes on a client's file with author attribution,
 * creation/update timestamps, multi-tenant isolation, and HIPAA soft-deletion.
 */

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS client_important_notes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_by UUID NOT NULL REFERENCES users(id),
      updated_by UUID NULL REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted_at TIMESTAMPTZ NULL,
      CONSTRAINT chk_client_important_notes_content
        CHECK (length(trim(content)) > 0 AND length(content) <= 5000)
    );
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_client_important_notes_client_created
      ON client_important_notes (client_id, created_at DESC)
      WHERE deleted_at IS NULL;
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_client_important_notes_org_client
      ON client_important_notes (organization_id, client_id)
      WHERE deleted_at IS NULL;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP TABLE IF EXISTS client_important_notes;');
}
