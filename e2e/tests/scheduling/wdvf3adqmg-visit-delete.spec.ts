import { test, expect, type Page } from '@playwright/test';
import { Database, type DatabaseConfig } from '../../../packages/core/src/db/connection.js';
import { PasswordUtils } from '../../../packages/core/src/utils/password-utils.js';
import { E2E_UUIDS } from '../../fixtures/test-data.js';

const DELETE_ADMIN_ID = '00000000-0000-4000-8009-00000000de01';
const DELETE_ADMIN_EMAIL = 'e2e-delete-visit-admin@e2e-test.local';
const DELETE_ADMIN_PASSWORD = 'Admin123!';
const BRANCH_ID = '00000000-0000-4000-8000-00000000de01';
const CLIENT_ID = '00000000-0000-4000-8001-00000000de01';
const CAREGIVER_ID = '00000000-0000-4000-8002-00000000de01';
const SINGLE_VISIT_ID = '00000000-0000-4000-8003-00000000de01';

function parseDatabaseUrl(url: string): DatabaseConfig {
  const match = url.match(/^postgresql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)$/);
  if (!match) {
    throw new Error(`Invalid database URL format: ${url}`);
  }
  const [, user, password, host, port, database] = match;
  return {
    host: host!,
    port: parseInt(port!, 10),
    database: database!,
    user: user!,
    password: password!,
    ssl: false,
    max: 5,
    idleTimeoutMillis: 10000,
  };
}

function getDb(): Database {
  const dbName = process.env['E2E_DATABASE_NAME'] || 'folkcare_e2e_test';
  const dbUrl =
    process.env['E2E_DATABASE_URL'] || `postgresql://postgres:postgres@localhost:5432/${dbName}`;
  return new Database(parseDatabaseUrl(dbUrl));
}

async function seedDeleteVisitFixtures(): Promise<void> {
  const db = getDb();
  const orgId = E2E_UUIDS.ORG_E2E;
  const adminId = E2E_UUIDS.ADMIN_USER;
  const address = JSON.stringify({
    street: '300 Congress Ave',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    country: 'USA',
  });

  try {
    await db.query(
      `INSERT INTO users (id, organization_id, username, email, password_hash, first_name, last_name, status, roles, permissions, created_at, created_by, updated_at, updated_by, version)
       VALUES ($1, $2, 'e2e-delete-visit-admin', $3, $4, 'E2E', 'DeleteAdmin', 'ACTIVE', $5, $6, NOW(), $7, NOW(), $7, 1)
       ON CONFLICT DO NOTHING`,
      [
        DELETE_ADMIN_ID,
        orgId,
        DELETE_ADMIN_EMAIL,
        PasswordUtils.hashPassword(DELETE_ADMIN_PASSWORD),
        ['SUPER_ADMIN'],
        ['*:*'],
        adminId,
      ]
    );

    await db.query(
      `INSERT INTO branches (id, organization_id, name, code, address, status, created_at, created_by, updated_at, updated_by, version)
       VALUES ($1, $2, 'E2E Delete Visit Branch', 'E2E-DELV', $3, 'ACTIVE', NOW(), $4, NOW(), $4, 1)
       ON CONFLICT DO NOTHING`,
      [BRANCH_ID, orgId, address, adminId]
    );

    await db.query(
      `INSERT INTO clients (
         id, organization_id, branch_id, client_number, first_name, last_name, date_of_birth,
         primary_address, service_eligibility, status, created_at, created_by, updated_at, updated_by, version
       )
       VALUES ($1, $2, $3, 'CL-DQMG', 'E2E', 'DeleteClient', '1949-05-12', $4, '{}'::jsonb, 'ACTIVE', NOW(), $5, NOW(), $5, 1)
       ON CONFLICT DO NOTHING`,
      [CLIENT_ID, orgId, BRANCH_ID, address, adminId]
    );

    await db.query(
      `INSERT INTO caregivers (
         id, organization_id, primary_branch_id, branch_ids, first_name, last_name, employee_number,
         date_of_birth, email, primary_phone, primary_address, role, employment_type, hire_date,
         pay_rate, availability, credentials, background_check, compliance_status, status,
         created_at, created_by, updated_at, updated_by, version
       )
       VALUES (
         $1, $2, $3, $4, 'Alex', 'DeleteCaregiver', 'CG-DQMG',
         '1990-04-15', 'alex.dqmg@folkcare.example', $5, $6, 'CAREGIVER', 'FULL_TIME', '2024-01-01',
         $7, $8, '[]'::jsonb, '{}'::jsonb, 'COMPLIANT', 'ACTIVE',
         NOW(), $9, NOW(), $9, 1
       )
       ON CONFLICT DO NOTHING`,
      [
        CAREGIVER_ID,
        orgId,
        BRANCH_ID,
        [BRANCH_ID],
        JSON.stringify({ number: '512-555-0199', type: 'MOBILE' }),
        address,
        JSON.stringify({ regularRate: 25, overtimeRate: 37.5, currency: 'USD' }),
        JSON.stringify({}),
        adminId,
      ]
    );

    // Ensure the visit exists and is NOT soft-deleted (idempotent across reruns)
    await db.query(
      `INSERT INTO visits (
         id, organization_id, branch_id, client_id, assigned_caregiver_id,
         visit_number, visit_type, service_type_id, service_type_name,
         scheduled_date, scheduled_start_time, scheduled_end_time, scheduled_duration,
         address, status, deleted_at, created_at, created_by, updated_at, updated_by, version
       )
       VALUES (
         $1, $2, $3, $4, $5,
         'VIS-DQMG-001', 'HOME_CARE', '00000000-0000-0000-0000-000000000000', 'Personal Care',
         '2026-12-10', '10:00', '12:00', 120,
         $6::jsonb, 'SCHEDULED', NULL, NOW(), $7, NOW(), $7, 1
       )
       ON CONFLICT (id) DO UPDATE SET deleted_at = NULL, deleted_by = NULL, status = 'SCHEDULED'`,
      [SINGLE_VISIT_ID, orgId, BRANCH_ID, CLIENT_ID, CAREGIVER_ID, address, adminId]
    );
  } finally {
    await db.close();
  }
}

async function loginAsDeleteAdmin(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('input[type="email"], input[name="email"]').first().fill(DELETE_ADMIN_EMAIL);
  await page.locator('input[type="password"], input[name="password"]').first().fill(DELETE_ADMIN_PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
}

test.describe('wdvf3adqmg: Visit Delete (Soft delete + confirmation dialog)', () => {
  test.beforeAll(async () => {
    await seedDeleteVisitFixtures();
  });

  test('shows confirmation dialog, soft-deletes visit on confirm, and navigates away', async ({ page }) => {
    await loginAsDeleteAdmin(page);

    await page.goto(`/scheduling/visits/${SINGLE_VISIT_ID}`);

    const deleteButton = page.getByTestId('delete-visit-button');
    await expect(deleteButton).toBeVisible({ timeout: 15000 });

    // Open confirmation dialog
    await deleteButton.click();
    const confirmDialog = page.getByTestId('delete-confirm-dialog');
    await expect(confirmDialog).toBeVisible({ timeout: 10000 });
    await expect(confirmDialog).toContainText('Delete this visit?');
    await expect(confirmDialog).toContainText(
      'This visit was created by accident and will be permanently removed from view.'
    );

    // Cancel closes dialog without deleting
    await page.getByTestId('delete-confirm-cancel').click();
    await expect(confirmDialog).toBeHidden({ timeout: 5000 });

    // Re-open and confirm delete
    await deleteButton.click();
    await expect(confirmDialog).toBeVisible({ timeout: 5000 });

    const deleteResponsePromise = page.waitForResponse(
      (res) => res.url().includes(`/api/visits/${SINGLE_VISIT_ID}`) && res.request().method() === 'DELETE'
    );
    await page.getByTestId('delete-confirm-submit').click();
    const deleteResponse = await deleteResponsePromise;
    expect(deleteResponse.status()).toBe(200);

    // Navigates away from the visit detail page
    await page.waitForURL((url) => !url.pathname.includes(SINGLE_VISIT_ID), { timeout: 15000 });

    // Verify soft delete in DB (row still exists with deleted_at set)
    const db = getDb();
    try {
      const result = await db.query<{ id: string; deleted_at: string | null }>(
        `SELECT id, deleted_at FROM visits WHERE id = $1`,
        [SINGLE_VISIT_ID]
      );
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.deleted_at).not.toBeNull();
    } finally {
      await db.close();
    }
  });
});
