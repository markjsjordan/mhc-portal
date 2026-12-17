import type { Knex } from 'knex';

/**
 * Rename legacy visit-type enum identifiers to canonical domain identifiers.
 *
 * Mapping:
 * - REGULAR     -> HOME_CARE       (Home Care Visit)
 * - INITIAL     -> MED_CHECK       (Med Check)
 * - SUPERVISION -> NURSING         (Nurse Visit)
 * - ASSESSMENT  -> CARE_MANAGEMENT (Care Management)
 * - CONCIERGE   -> CONCIERGE       (Concierge Visit, unchanged)
 */
export async function up(knex: Knex): Promise<void> {
  const hasVisits = await knex.schema.hasTable('visits');

  if (hasVisits) {
    // 1. Drop old CHECK constraint(s) on visits.visit_type FIRST so row updates are not blocked
    await knex.raw(`
      ALTER TABLE visits
      DROP CONSTRAINT IF EXISTS visits_visit_type_check;
    `);

    await knex.raw(`
      DO $$
      DECLARE
        constraint_row RECORD;
      BEGIN
        FOR constraint_row IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'visits'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) ILIKE '%visit_type%'
        LOOP
          EXECUTE format('ALTER TABLE visits DROP CONSTRAINT IF EXISTS %I', constraint_row.conname);
        END LOOP;
      END $$;
    `);

    // 2. Update column DEFAULT if one is present
    await knex.raw(`
      DO $$
      DECLARE
        col_def TEXT;
      BEGIN
        SELECT column_default INTO col_def
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'visits'
          AND column_name = 'visit_type';

        IF col_def IS NOT NULL THEN
          IF col_def ~ '''REGULAR''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'HOME_CARE';
          ELSIF col_def ~ '''INITIAL''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'MED_CHECK';
          ELSIF col_def ~ '''SUPERVISION''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'NURSING';
          ELSIF col_def ~ '''ASSESSMENT''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'CARE_MANAGEMENT';
          END IF;
        END IF;
      END $$;
    `);

    // 3. Migrate existing rows in visits (idempotent)
    await knex.raw(`
      UPDATE visits
      SET visit_type = CASE visit_type
        WHEN 'REGULAR' THEN 'HOME_CARE'
        WHEN 'INITIAL' THEN 'MED_CHECK'
        WHEN 'SUPERVISION' THEN 'NURSING'
        WHEN 'ASSESSMENT' THEN 'CARE_MANAGEMENT'
        ELSE visit_type
      END
      WHERE visit_type IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT');
    `);

    // 4. Add canonical 5-value CHECK constraint
    await knex.raw(`
      ALTER TABLE visits
      ADD CONSTRAINT visits_visit_type_check
      CHECK (visit_type IN (
        'HOME_CARE',
        'MED_CHECK',
        'NURSING',
        'CARE_MANAGEMENT',
        'CONCIERGE'
      ));
    `);
  }

  // 5. Update schedule_snapshots.snapshot_data JSONB entries (if table exists)
  const hasScheduleSnapshots = await knex.schema.hasTable('schedule_snapshots');
  if (hasScheduleSnapshots) {
    await knex.raw(`
      UPDATE schedule_snapshots
      SET snapshot_data = (
        SELECT COALESCE(
          jsonb_agg(
            CASE
              WHEN elem->>'visitType' = 'REGULAR' THEN jsonb_set(elem, '{visitType}', '"HOME_CARE"'::jsonb)
              WHEN elem->>'visitType' = 'INITIAL' THEN jsonb_set(elem, '{visitType}', '"MED_CHECK"'::jsonb)
              WHEN elem->>'visitType' = 'SUPERVISION' THEN jsonb_set(elem, '{visitType}', '"NURSING"'::jsonb)
              WHEN elem->>'visitType' = 'ASSESSMENT' THEN jsonb_set(elem, '{visitType}', '"CARE_MANAGEMENT"'::jsonb)
              ELSE elem
            END
            ORDER BY ord
          ),
          '[]'::jsonb
        )
        FROM jsonb_array_elements(snapshot_data) WITH ORDINALITY AS t(elem, ord)
      )
      WHERE jsonb_typeof(snapshot_data) = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(snapshot_data) AS elem
          WHERE elem->>'visitType' IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT')
        );
    `);
  }

  // 6. Update schedule_change_history JSONB states (if table exists)
  const hasScheduleChangeHistory = await knex.schema.hasTable('schedule_change_history');
  if (hasScheduleChangeHistory) {
    await knex.raw(`
      UPDATE schedule_change_history
      SET before_state = jsonb_set(
        before_state,
        '{visitType}',
        CASE before_state->>'visitType'
          WHEN 'REGULAR' THEN '"HOME_CARE"'::jsonb
          WHEN 'INITIAL' THEN '"MED_CHECK"'::jsonb
          WHEN 'SUPERVISION' THEN '"NURSING"'::jsonb
          WHEN 'ASSESSMENT' THEN '"CARE_MANAGEMENT"'::jsonb
        END
      )
      WHERE jsonb_typeof(before_state) = 'object'
        AND before_state->>'visitType' IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT');
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET before_state = jsonb_set(
        before_state,
        '{entities}',
        (
          SELECT COALESCE(
            jsonb_agg(
              CASE
                WHEN elem #>> '{state,visitType}' = 'REGULAR' THEN jsonb_set(elem, '{state,visitType}', '"HOME_CARE"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'INITIAL' THEN jsonb_set(elem, '{state,visitType}', '"MED_CHECK"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'SUPERVISION' THEN jsonb_set(elem, '{state,visitType}', '"NURSING"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'ASSESSMENT' THEN jsonb_set(elem, '{state,visitType}', '"CARE_MANAGEMENT"'::jsonb)
                ELSE elem
              END
              ORDER BY ord
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(before_state->'entities') WITH ORDINALITY AS t(elem, ord)
        )
      )
      WHERE jsonb_typeof(before_state) = 'object'
        AND jsonb_typeof(before_state->'entities') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(before_state->'entities') AS elem
          WHERE elem #>> '{state,visitType}' IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT')
        );
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET after_state = jsonb_set(
        after_state,
        '{visitType}',
        CASE after_state->>'visitType'
          WHEN 'REGULAR' THEN '"HOME_CARE"'::jsonb
          WHEN 'INITIAL' THEN '"MED_CHECK"'::jsonb
          WHEN 'SUPERVISION' THEN '"NURSING"'::jsonb
          WHEN 'ASSESSMENT' THEN '"CARE_MANAGEMENT"'::jsonb
        END
      )
      WHERE jsonb_typeof(after_state) = 'object'
        AND after_state->>'visitType' IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT');
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET after_state = jsonb_set(
        after_state,
        '{entities}',
        (
          SELECT COALESCE(
            jsonb_agg(
              CASE
                WHEN elem #>> '{state,visitType}' = 'REGULAR' THEN jsonb_set(elem, '{state,visitType}', '"HOME_CARE"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'INITIAL' THEN jsonb_set(elem, '{state,visitType}', '"MED_CHECK"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'SUPERVISION' THEN jsonb_set(elem, '{state,visitType}', '"NURSING"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'ASSESSMENT' THEN jsonb_set(elem, '{state,visitType}', '"CARE_MANAGEMENT"'::jsonb)
                ELSE elem
              END
              ORDER BY ord
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(after_state->'entities') WITH ORDINALITY AS t(elem, ord)
        )
      )
      WHERE jsonb_typeof(after_state) = 'object'
        AND jsonb_typeof(after_state->'entities') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(after_state->'entities') AS elem
          WHERE elem #>> '{state,visitType}' IN ('REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT')
        );
    `);
  }
}

export async function down(knex: Knex): Promise<void> {
  const hasVisits = await knex.schema.hasTable('visits');

  if (hasVisits) {
    // 1. Drop canonical CHECK constraint(s) first
    await knex.raw(`
      ALTER TABLE visits
      DROP CONSTRAINT IF EXISTS visits_visit_type_check;
    `);

    await knex.raw(`
      DO $$
      DECLARE
        constraint_row RECORD;
      BEGIN
        FOR constraint_row IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'visits'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) ILIKE '%visit_type%'
        LOOP
          EXECUTE format('ALTER TABLE visits DROP CONSTRAINT IF EXISTS %I', constraint_row.conname);
        END LOOP;
      END $$;
    `);

    // 2. Reverse column DEFAULT if set to a canonical ID
    await knex.raw(`
      DO $$
      DECLARE
        col_def TEXT;
      BEGIN
        SELECT column_default INTO col_def
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'visits'
          AND column_name = 'visit_type';

        IF col_def IS NOT NULL THEN
          IF col_def ~ '''HOME_CARE''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'REGULAR';
          ELSIF col_def ~ '''MED_CHECK''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'INITIAL';
          ELSIF col_def ~ '''NURSING''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'SUPERVISION';
          ELSIF col_def ~ '''CARE_MANAGEMENT''' THEN
            ALTER TABLE visits ALTER COLUMN visit_type SET DEFAULT 'ASSESSMENT';
          END IF;
        END IF;
      END $$;
    `);

    // 3. Revert visit_type rows back to legacy enum IDs
    await knex.raw(`
      UPDATE visits
      SET visit_type = CASE visit_type
        WHEN 'HOME_CARE' THEN 'REGULAR'
        WHEN 'MED_CHECK' THEN 'INITIAL'
        WHEN 'NURSING' THEN 'SUPERVISION'
        WHEN 'CARE_MANAGEMENT' THEN 'ASSESSMENT'
        ELSE visit_type
      END
      WHERE visit_type IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT');
    `);

    // 4. Restore legacy 5-value CHECK constraint
    await knex.raw(`
      ALTER TABLE visits
      ADD CONSTRAINT visits_visit_type_check
      CHECK (visit_type IN (
        'REGULAR',
        'INITIAL',
        'SUPERVISION',
        'ASSESSMENT',
        'CONCIERGE'
      ));
    `);
  }

  // 5. Reverse schedule_snapshots.snapshot_data JSONB entries
  const hasScheduleSnapshots = await knex.schema.hasTable('schedule_snapshots');
  if (hasScheduleSnapshots) {
    await knex.raw(`
      UPDATE schedule_snapshots
      SET snapshot_data = (
        SELECT COALESCE(
          jsonb_agg(
            CASE
              WHEN elem->>'visitType' = 'HOME_CARE' THEN jsonb_set(elem, '{visitType}', '"REGULAR"'::jsonb)
              WHEN elem->>'visitType' = 'MED_CHECK' THEN jsonb_set(elem, '{visitType}', '"INITIAL"'::jsonb)
              WHEN elem->>'visitType' = 'NURSING' THEN jsonb_set(elem, '{visitType}', '"SUPERVISION"'::jsonb)
              WHEN elem->>'visitType' = 'CARE_MANAGEMENT' THEN jsonb_set(elem, '{visitType}', '"ASSESSMENT"'::jsonb)
              ELSE elem
            END
            ORDER BY ord
          ),
          '[]'::jsonb
        )
        FROM jsonb_array_elements(snapshot_data) WITH ORDINALITY AS t(elem, ord)
      )
      WHERE jsonb_typeof(snapshot_data) = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(snapshot_data) AS elem
          WHERE elem->>'visitType' IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT')
        );
    `);
  }

  // 6. Reverse schedule_change_history JSONB states
  const hasScheduleChangeHistory = await knex.schema.hasTable('schedule_change_history');
  if (hasScheduleChangeHistory) {
    await knex.raw(`
      UPDATE schedule_change_history
      SET before_state = jsonb_set(
        before_state,
        '{visitType}',
        CASE before_state->>'visitType'
          WHEN 'HOME_CARE' THEN '"REGULAR"'::jsonb
          WHEN 'MED_CHECK' THEN '"INITIAL"'::jsonb
          WHEN 'NURSING' THEN '"SUPERVISION"'::jsonb
          WHEN 'CARE_MANAGEMENT' THEN '"ASSESSMENT"'::jsonb
        END
      )
      WHERE jsonb_typeof(before_state) = 'object'
        AND before_state->>'visitType' IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT');
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET before_state = jsonb_set(
        before_state,
        '{entities}',
        (
          SELECT COALESCE(
            jsonb_agg(
              CASE
                WHEN elem #>> '{state,visitType}' = 'HOME_CARE' THEN jsonb_set(elem, '{state,visitType}', '"REGULAR"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'MED_CHECK' THEN jsonb_set(elem, '{state,visitType}', '"INITIAL"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'NURSING' THEN jsonb_set(elem, '{state,visitType}', '"SUPERVISION"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'CARE_MANAGEMENT' THEN jsonb_set(elem, '{state,visitType}', '"ASSESSMENT"'::jsonb)
                ELSE elem
              END
              ORDER BY ord
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(before_state->'entities') WITH ORDINALITY AS t(elem, ord)
        )
      )
      WHERE jsonb_typeof(before_state) = 'object'
        AND jsonb_typeof(before_state->'entities') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(before_state->'entities') AS elem
          WHERE elem #>> '{state,visitType}' IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT')
        );
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET after_state = jsonb_set(
        after_state,
        '{visitType}',
        CASE after_state->>'visitType'
          WHEN 'HOME_CARE' THEN '"REGULAR"'::jsonb
          WHEN 'MED_CHECK' THEN '"INITIAL"'::jsonb
          WHEN 'NURSING' THEN '"SUPERVISION"'::jsonb
          WHEN 'CARE_MANAGEMENT' THEN '"ASSESSMENT"'::jsonb
        END
      )
      WHERE jsonb_typeof(after_state) = 'object'
        AND after_state->>'visitType' IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT');
    `);

    await knex.raw(`
      UPDATE schedule_change_history
      SET after_state = jsonb_set(
        after_state,
        '{entities}',
        (
          SELECT COALESCE(
            jsonb_agg(
              CASE
                WHEN elem #>> '{state,visitType}' = 'HOME_CARE' THEN jsonb_set(elem, '{state,visitType}', '"REGULAR"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'MED_CHECK' THEN jsonb_set(elem, '{state,visitType}', '"INITIAL"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'NURSING' THEN jsonb_set(elem, '{state,visitType}', '"SUPERVISION"'::jsonb)
                WHEN elem #>> '{state,visitType}' = 'CARE_MANAGEMENT' THEN jsonb_set(elem, '{state,visitType}', '"ASSESSMENT"'::jsonb)
                ELSE elem
              END
              ORDER BY ord
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(after_state->'entities') WITH ORDINALITY AS t(elem, ord)
        )
      )
      WHERE jsonb_typeof(after_state) = 'object'
        AND jsonb_typeof(after_state->'entities') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(after_state->'entities') AS elem
          WHERE elem #>> '{state,visitType}' IN ('HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT')
        );
    `);
  }
}
