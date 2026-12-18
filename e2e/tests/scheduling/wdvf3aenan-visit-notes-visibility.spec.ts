import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { Database, type DatabaseConfig } from '../../../packages/core/src/db/connection.js';
import { E2E_UUIDS, E2E_PERSONAS, E2E_PASSWORD } from '../../fixtures/test-data.js';

const VISIT_ID = '00000000-0000-4000-8003-00000000ae01';
const SERVICE_TYPE_ID = '00000000-0000-0000-0000-000000000000';
const INTERNAL_NOTE_TEXT = 'Internal clinical handoff: check edema';
const FAMILY_NOTE_TEXT = 'Enjoyed afternoon walk and hydrated well';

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

async function seedVisibilityVisit(): Promise<void> {
  const dbName = process.env['E2E_DATABASE_NAME'] || 'folkcare_e2e_test';
  const dbUrl =
    process.env['E2E_DATABASE_URL'] || `postgresql://postgres:postgres@localhost:5432/${dbName}`;
  const db = new Database(parseDatabaseUrl(dbUrl));
  const orgId = E2E_UUIDS.ORG_E2E;
  const branchId = E2E_UUIDS.BRANCH_E2E;
  const adminId = E2E_UUIDS.ADMIN_USER;
  const today = new Date().toISOString().split('T')[0];
  const address = JSON.stringify({
    street1: '100 E2E Visibility Way',
    city: 'Austin',
    state: 'TX',
    zipCode: '78701',
    country: 'US',
  });

  try {
    await db.query(`DELETE FROM visit_notes WHERE visit_id = $1`, [VISIT_ID]);
    await db.query(
      `INSERT INTO visits (
         id, organization_id, branch_id, client_id, assigned_caregiver_id,
         visit_number, visit_type, service_type_id, service_type_name,
         scheduled_date, scheduled_start_time, scheduled_end_time, scheduled_duration,
         address, status,
         created_at, created_by, updated_at, updated_by, version
       )
       VALUES (
         $1, $2, $3, $4, $5,
         'VIS-AE01-001', 'HOME_CARE', $6::uuid, 'Personal Care',
         $7::date, '09:00:00', '11:00:00', 120,
         $8::jsonb, 'IN_PROGRESS',
         NOW(), $9, NOW(), $9, 1
       )
       ON CONFLICT (id) DO UPDATE
       SET scheduled_date = EXCLUDED.scheduled_date,
           assigned_caregiver_id = EXCLUDED.assigned_caregiver_id,
           status = 'IN_PROGRESS',
           deleted_at = NULL`,
      [
        VISIT_ID,
        orgId,
        branchId,
        E2E_UUIDS.CLIENT_001,
        E2E_UUIDS.CAREGIVER_001,
        SERVICE_TYPE_ID,
        today,
        address,
        adminId,
      ]
    );
  } finally {
    await db.close();
  }
}

async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
}

async function getAuthToken(
  request: APIRequestContext,
  email: string,
  password: string
): Promise<string> {
  const res = await request.post('/api/auth/login', {
    data: { email, password },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as {
    accessToken?: string;
    token?: string;
    data?: { accessToken?: string; token?: string; tokens?: { accessToken?: string } };
  };
  const token =
    body.data?.tokens?.accessToken ??
    body.accessToken ??
    body.token ??
    body.data?.accessToken ??
    body.data?.token ??
    '';
  expect(token.length).toBeGreaterThan(0);
  return token;
}

test.describe('wdvf3aenan: Per-Note Visibility (Internal vs. Family-Visible)', () => {
  test.beforeAll(async () => {
    await seedVisibilityVisit();
  });

  test('caregiver creates/toggles visibility and family portal only sees FAMILY_VISIBLE notes', async ({ page, request }) => {
    // 1. Caregiver creates INTERNAL and FAMILY_VISIBLE notes and verifies toggle persistence
    await loginAs(page, E2E_PERSONAS.caregiver.email, E2E_PASSWORD);
    await page.goto('/caregiver/dashboard');

    const notesBtn = page.getByTestId('caregiver-visit-notes-btn').first();
    if (await notesBtn.isVisible().catch(() => false)) {
      await notesBtn.click();
    } else {
      await page.goto(`/visits/${VISIT_ID}#visit-notes`);
    }

    await expect(page.getByTestId('visit-notes-section')).toBeVisible({ timeout: 15000 });

    // Create INTERNAL note (default)
    await page.getByTestId('visit-note-input').fill(INTERNAL_NOTE_TEXT);
    await page.getByTestId('visit-note-submit').click();
    await expect(page.getByText(INTERNAL_NOTE_TEXT)).toBeVisible({ timeout: 10000 });

    // Create FAMILY_VISIBLE note
    await page.getByTestId('visit-note-visibility-select').click();
    await page.getByRole('option', { name: /family-visible/i }).click();
    await page.getByTestId('visit-note-input').fill(FAMILY_NOTE_TEXT);
    await page.getByTestId('visit-note-submit').click();
    await expect(page.getByText(FAMILY_NOTE_TEXT)).toBeVisible({ timeout: 10000 });

    // Toggle visibility on the specific family note card and verify persistence across reload, then restore
    const familyNoteCard = page.locator('li', { hasText: FAMILY_NOTE_TEXT });
    const familyToggleBtn = familyNoteCard.getByTestId('visit-note-toggle-visibility');
    await expect(familyToggleBtn).toContainText(/make internal only/i);
    await familyToggleBtn.click();
    await expect(familyToggleBtn).toContainText(/share with family/i, { timeout: 10000 });

    await page.reload();
    await expect(page.getByTestId('visit-notes-section')).toBeVisible({ timeout: 15000 });
    await expect(familyToggleBtn).toContainText(/share with family/i, { timeout: 10000 });

    // Restore FAMILY_VISIBLE so family persona assertions below see it
    await familyToggleBtn.click();
    await expect(familyToggleBtn).toContainText(/make internal only/i, { timeout: 10000 });

    // 2. Family persona verifies portal UI and API isolation
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await loginAs(page, E2E_PERSONAS.family.email, E2E_PASSWORD);
    const familyToken = await getAuthToken(request, E2E_PERSONAS.family.email, E2E_PASSWORD);

    await page.goto('/family-portal/schedule');
    await expect(page.locator('body')).not.toContainText(INTERNAL_NOTE_TEXT);

    await page.goto('/family-portal/health-updates');
    await expect(page.locator('body')).toContainText(FAMILY_NOTE_TEXT, { timeout: 15000 });
    await expect(page.locator('body')).not.toContainText(INTERNAL_NOTE_TEXT);

    // 3. API-level leak assertions
    const headers = { Authorization: `Bearer ${familyToken}` };
    const notesRes = await request.get(`/api/visits/${VISIT_ID}/notes`, { headers });
    expect(notesRes.status()).toBe(200);
    const notesBody = await notesRes.text();
    expect(notesBody).toContain(FAMILY_NOTE_TEXT);
    expect(notesBody).not.toContain(INTERNAL_NOTE_TEXT);

    const visitRes = await request.get(`/api/visits/${VISIT_ID}`, { headers });
    expect(visitRes.status()).toBe(200);
    expect(await visitRes.text()).not.toContain(INTERNAL_NOTE_TEXT);

    const historyRes = await request.get(`/api/clients/${E2E_UUIDS.CLIENT_001}/visit-history`, { headers });
    expect(await historyRes.text()).not.toContain(INTERNAL_NOTE_TEXT);

    const dashRes = await request.get(`/api/family-engagement/dashboard/family-member/${E2E_UUIDS.FAMILY_USER}`, { headers });
    expect(await dashRes.text()).not.toContain(INTERNAL_NOTE_TEXT);

    // Blocked internal endpoints must return 403
    expect((await request.get('/api/visits', { headers })).status()).toBe(403);
    expect((await request.get('/api/visits/calendar?start_date=2026-01-01&end_date=2026-12-31', { headers })).status()).toBe(403);
    expect((await request.get(`/api/visits/${VISIT_ID}/completion`, { headers })).status()).toBe(403);
  });
});
