import { test, expect, type Page } from '@playwright/test';
import { Database, type DatabaseConfig } from '../../../packages/core/src/db/connection.js';
import { PasswordUtils } from '../../../packages/core/src/utils/password-utils.js';
import { E2E_UUIDS } from '../../fixtures/test-data.js';

const SCHEDULER_USER_ID = '00000000-0000-4000-8009-00000000ec1a';
const SCHEDULER_EMAIL = 'e2e-sch3@e2e-test.local';
const SCHEDULER_PASSWORD = 'Admin123!';
const BRANCH_ID = '00000000-0000-4000-8000-00000000ec1a';
const CLIENT_ID = '00000000-0000-4000-8001-00000000ec1a';
const PLACEHOLDER_CAREGIVER_ID = '00000000-0000-4000-8002-00000000ec1a';
const VALID_CAREGIVER_ID = '00000000-0000-4000-8002-00000000ec1b';
const VISIT_INVALID_1_ID = '00000000-0000-4000-8003-00000000ec11';
const VISIT_INVALID_2_ID = '00000000-0000-4000-8003-00000000ec12';
const VISIT_VALID_ID = '00000000-0000-4000-8003-00000000ec13';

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

async function seedPlaceholderCaregiverFixtures(): Promise<void> {
  const dbName = process.env['E2E_DATABASE_NAME'] || 'folkcare_e2e_test';
  const dbUrl =
    process.env['E2E_DATABASE_URL'] || `postgresql://postgres:postgres@localhost:5432/${dbName}`;
  const db = new Database(parseDatabaseUrl(dbUrl));
  const orgId = E2E_UUIDS.ORG_E2E;
  const adminId = E2E_UUIDS.ADMIN_USER;
  const address = JSON.stringify({
    line1: '100 Main St',
    street: '100 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    zipCode: '78701',
    country: 'US',
  });
  const today = getTodayIsoDate();

  try {
    await db.query(
      `INSERT INTO users (id, organization_id, username, email, password_hash, first_name, last_name, status, roles, permissions, created_at, created_by, updated_at, updated_by, version)
       VALUES ($1, $2, 'e2e-sch3', $3, $4, 'E2E', 'Scheduler', 'ACTIVE', $5, $6, NOW(), $7, NOW(), $7, 1)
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
       VALUES ($1, $2, 'E2E SCH3 Branch', 'E2E-SCH3', $3, 'ACTIVE', NOW(), $4, NOW(), $4, 1)
       ON CONFLICT DO NOTHING`,
      [BRANCH_ID, orgId, address, adminId]
    );

    await db.query(
      `INSERT INTO clients (
         id, organization_id, branch_id, client_number, first_name, last_name, date_of_birth,
         primary_address, service_eligibility, status, created_at, created_by, updated_at, updated_by, version
       )
       VALUES ($1, $2, $3, 'CL-EC1T', 'Eleanor', 'Vance', '1950-01-15', $4, '{}'::jsonb, 'ACTIVE', NOW(), $5, NOW(), $5, 1)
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
         $1, $2, $3, $4, 'Care', 'Giver', 'CG-EC1A',
         '1985-06-15', 'care.giver.ec1t@folkcare.example', $5, $6, 'CAREGIVER', 'FULL_TIME', '2024-01-01',
         $7, $8, '[]'::jsonb, '{}'::jsonb, 'COMPLIANT', 'ACTIVE',
         NOW(), $9, NOW(), $9, 1
       )
       ON CONFLICT DO NOTHING`,
      [
        PLACEHOLDER_CAREGIVER_ID,
        orgId,
        BRANCH_ID,
        [BRANCH_ID],
        JSON.stringify({ number: '512-555-0191', type: 'MOBILE' }),
        address,
        JSON.stringify({ hourlyRate: 25.0, currency: 'USD' }),
        JSON.stringify({ monday: true, tuesday: true, wednesday: true, thursday: true, friday: true }),
        adminId,
      ]
    );

    await db.query(
      `INSERT INTO caregivers (
         id, organization_id, primary_branch_id, branch_ids, first_name, last_name, employee_number,
         date_of_birth, email, primary_phone, primary_address, role, employment_type, hire_date,
         pay_rate, availability, credentials, background_check, compliance_status, status,
         created_at, created_by, updated_at, updated_by, version
       )
       VALUES (
         $1, $2, $3, $4, 'Jane', 'Doe', 'CG-EC1B',
         '1985-06-15', 'jane.doe.ec1t@folkcare.example', $5, $6, 'CAREGIVER', 'FULL_TIME', '2024-01-01',
         $7, $8, '[]'::jsonb, '{}'::jsonb, 'COMPLIANT', 'ACTIVE',
         NOW(), $9, NOW(), $9, 1
       )
       ON CONFLICT DO NOTHING`,
      [
        VALID_CAREGIVER_ID,
        orgId,
        BRANCH_ID,
        [BRANCH_ID],
        JSON.stringify({ number: '512-555-0192', type: 'MOBILE' }),
        address,
        JSON.stringify({ hourlyRate: 25.0, currency: 'USD' }),
        JSON.stringify({ monday: true, tuesday: true, wednesday: true, thursday: true, friday: true }),
        adminId,
      ]
    );

    const visitRows = [
      { id: VISIT_INVALID_1_ID, num: 'VIS-EC1T-01', cgId: PLACEHOLDER_CAREGIVER_ID, start: '09:00:00', end: '10:00:00' },
      { id: VISIT_INVALID_2_ID, num: 'VIS-EC1T-02', cgId: PLACEHOLDER_CAREGIVER_ID, start: '11:00:00', end: '12:00:00' },
      { id: VISIT_VALID_ID, num: 'VIS-EC1T-03', cgId: VALID_CAREGIVER_ID, start: '13:00:00', end: '14:00:00' },
    ];

    for (const v of visitRows) {
      await db.query(
        `INSERT INTO visits (
           id, organization_id, branch_id, client_id, assigned_caregiver_id,
           visit_number, visit_type, service_type_id, service_type_name,
           scheduled_date, scheduled_start_time, scheduled_end_time, scheduled_duration,
           address, status, created_at, created_by, updated_at, updated_by
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, 'HOME_CARE', $1, 'Personal Care',
           $7::date, $8::time, $9::time, 60,
           $10::jsonb, 'SCHEDULED', NOW(), $11, NOW(), $11
         )
         ON CONFLICT DO NOTHING`,
        [v.id, orgId, BRANCH_ID, CLIENT_ID, v.cgId, v.num, today, v.start, v.end, address, adminId]
      );
    }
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

test.describe('Flag placeholder caregiver records (wdvf3aec1t)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    await seedPlaceholderCaregiverFixtures();
  });

  test('CalendarView shows invalid caregiver banner and filters to flagged visits', async ({ page }) => {
    await loginAsAdmin(page);

    await page.goto('/scheduling/calendar');
    const banner = page.getByTestId('invalid-caregiver-banner');
    await expect(banner).toBeVisible({ timeout: 15000 });
    await expect(banner).toContainText('2 visits have invalid caregiver records — these will fail EVV submission');

    const filterLink = page.getByTestId('view-invalid-caregiver-visits-link');
    await expect(filterLink).toBeVisible();
    await filterLink.click();

    await expect(page).toHaveURL(/filter=invalid-caregiver/);
    await expect(page.getByTestId('clear-invalid-caregiver-filter')).toBeVisible();
  });

  test('VisitList renders red "Invalid record" badge on placeholder caregiver visit cards', async ({ page }) => {
    await loginAsAdmin(page);

    await page.goto('/scheduling');
    const invalidBadges = page.getByTestId('invalid-caregiver-badge');
    await expect(invalidBadges.first()).toBeVisible({ timeout: 15000 });
    await expect(invalidBadges.first()).toHaveText('Invalid record');
  });
});
