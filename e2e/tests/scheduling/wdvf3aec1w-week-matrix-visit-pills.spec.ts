import { test, expect, type Page } from '@playwright/test';
import { Database, type DatabaseConfig } from '../../../packages/core/src/db/connection.js';
import { PasswordUtils } from '../../../packages/core/src/utils/password-utils.js';
import { E2E_UUIDS } from '../../fixtures/test-data.js';

const SCHEDULER_USER_ID = '00000000-0000-4000-8009-00000000ec1a';
const SCHEDULER_EMAIL = 'e2e-week-pills@e2e-test.local';
const SCHEDULER_PASSWORD = 'Admin123!';
const BRANCH_ID = '00000000-0000-4000-8000-00000000ec1a';
const CLIENT_ID = '00000000-0000-4000-8001-00000000ec1a';
const CAREGIVER_ID = '00000000-0000-4000-8002-00000000ec1a';
const SERVICE_TYPE_ID = '00000000-0000-4000-8000-00000005ec01';
const VISIT_1_ID = '00000000-0000-4000-8003-00000000ec1a';
const VISIT_2_ID = '00000000-0000-4000-8003-00000000ec1b';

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

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function seedWeekMatrixFixtures(): Promise<void> {
  const dbName = process.env['E2E_DATABASE_NAME'] || 'folkcare_e2e_test';
  const dbUrl =
    process.env['E2E_DATABASE_URL'] || `postgresql://postgres:postgres@localhost:5432/${dbName}`;
  const db = new Database(parseDatabaseUrl(dbUrl));
  const orgId = E2E_UUIDS.ORG_E2E;
  const adminId = E2E_UUIDS.ADMIN_USER;
  const today = getTodayIsoDate();
  const address = JSON.stringify({
    street: '100 Main St',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    country: 'USA',
  });

  try {
    await db.query(
      `INSERT INTO users (id, organization_id, username, email, password_hash, first_name, last_name, status, roles, permissions, created_at, created_by, updated_at, updated_by, version)
       VALUES ($1, $2, 'e2e-week-pills', $3, $4, 'E2E', 'Scheduler', 'ACTIVE', $5, $6, NOW(), $7, NOW(), $7, 1)
       ON CONFLICT DO NOTHING`,
      [
        SCHEDULER_USER_ID,
        orgId,
        SCHEDULER_EMAIL,
        PasswordUtils.hashPassword(SCHEDULER_PASSWORD),
        ['SUPER_ADMIN'],
        ['*:*'],
        adminId,
      ]
    );

    await db.query(
      `INSERT INTO branches (id, organization_id, name, code, address, status, created_at, created_by, updated_at, updated_by, version)
       VALUES ($1, $2, 'E2E Week Pills Branch', 'E2E-EC1W', $3, 'ACTIVE', NOW(), $4, NOW(), $4, 1)
       ON CONFLICT DO NOTHING`,
      [BRANCH_ID, orgId, address, adminId]
    );

    await db.query(
      `INSERT INTO clients (
         id, organization_id, branch_id, client_number, first_name, last_name, date_of_birth,
         primary_address, service_eligibility, status, created_at, created_by, updated_at, updated_by, version
       )
       VALUES ($1, $2, $3, 'CL-EC1W', 'E2E', 'Client', '1950-01-15', $4, '{}'::jsonb, 'ACTIVE', NOW(), $5, NOW(), $5, 1)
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
         $1, $2, $3, $4, 'Pill', 'Caregiver', 'CG-EC1W',
         '1985-06-15', 'pill.ec1w@folkcare.example', $5, $6, 'CAREGIVER', 'FULL_TIME', '2024-01-01',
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
        JSON.stringify({ hourlyRate: 25.0, currency: 'USD' }),
        JSON.stringify({ monday: true, tuesday: true, wednesday: true, thursday: true, friday: true }),
        adminId,
      ]
    );

    // Seed 2 assigned visits for today so the week matrix cell shows "2 visits"
    await db.query(
      `INSERT INTO visits (
         id, organization_id, branch_id, client_id, visit_number, visit_type, service_type_id, service_type_name,
         scheduled_date, scheduled_start_time, scheduled_end_time, scheduled_duration, timezone,
         assigned_caregiver_id, status, address, is_urgent, is_priority, requires_supervision,
         created_at, created_by, updated_at, updated_by, version
       )
       VALUES
         ($1, $2, $3, $4, 'V-EC1W-1', 'HOME_CARE', $5, 'Personal Care', $6, '09:00', '11:00', 120, 'America/Chicago', $7, 'ASSIGNED', $8, false, false, false, NOW(), $9, NOW(), $9, 1),
         ($10, $2, $3, $4, 'V-EC1W-2', 'HOME_CARE', $5, 'Personal Care', $6, '13:00', '15:00', 120, 'America/Chicago', $7, 'ASSIGNED', $8, false, false, false, NOW(), $9, NOW(), $9, 1)
       ON CONFLICT DO NOTHING`,
      [
        VISIT_1_ID,
        orgId,
        BRANCH_ID,
        CLIENT_ID,
        SERVICE_TYPE_ID,
        today,
        CAREGIVER_ID,
        address,
        adminId,
        VISIT_2_ID,
      ]
    );
  } finally {
    await db.close();
  }
}

async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/login');
  await page.fill('input[type="email"]', SCHEDULER_EMAIL);
  await page.fill('input[type="password"]', SCHEDULER_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(admin|dashboard|clients|scheduling)/, { timeout: 15000 });
}

test.describe('Week matrix cells: visit count pills with status dot (wdvf3aec1w)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    await seedWeekMatrixFixtures();
  });

  test('week view cell shows visit count pill with status dot and clicks through to day view', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/scheduling/builder');

    // Switch to Week view
    const weekBtn = page.getByRole('button', { name: /^Week$/i });
    await expect(weekBtn).toBeVisible({ timeout: 15000 });
    await weekBtn.click();

    // Locate the pill for Pill Caregiver showing "2 visits"
    const pill = page.locator('[data-testid="week-cell-visit-pill"]', { hasText: '2 visits' }).first();
    await expect(pill).toBeVisible({ timeout: 15000 });

    const dot = pill.locator('[data-testid="week-cell-status-dot"]');
    await expect(dot).toBeVisible();
    await expect(dot).toHaveAttribute('data-status', 'assigned');

    // Click the pill button to drill into day view
    await pill.click();

    // Verify we switched to day view (Week Total & Status header disappears, time slots appear)
    await expect(page.getByText('Week Total & Status')).toHaveCount(0);
    await expect(page.getByText('09:00', { exact: true })).toBeVisible({ timeout: 10000 });
  });
});
