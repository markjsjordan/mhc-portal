import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS, getPersonaUser } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('SCH-7 Last-caregiver continuity hint (wdvf3aec1x)', () => {
  test('unassigned visit card shows "Last: Maria G." chip when history exists and opens assign modal on click', async ({
    page,
  }) => {
    const today = new Date().toISOString().split('T')[0]!;

    await page.route('**/api/visits/calendar*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: '00000000-0000-4000-8000-000000000101',
              organizationId: '00000000-0000-4000-8000-000000000001',
              branchId: '00000000-0000-4000-8000-000000000002',
              clientId: '00000000-0000-4000-8000-000000000011',
              visitNumber: 'V-SCH7-01',
              visitType: 'HOME_CARE',
              serviceTypeId: '00000000-0000-4000-8000-000000000021',
              serviceTypeName: 'Personal Care',
              scheduledDate: today,
              scheduledStartTime: '09:00',
              scheduledEndTime: '11:00',
              scheduledDuration: 120,
              timezone: 'America/Chicago',
              clientFirstName: 'Eleanor',
              clientLastName: 'Vance',
              lastCaregiverId: '00000000-0000-4000-8000-000000000099',
              lastCaregiverName: 'Maria G.',
              address: {
                line1: '123 Oak St',
                city: 'Austin',
                state: 'TX',
                postalCode: '78701',
                country: 'US',
              },
              status: 'UNASSIGNED',
              isUrgent: false,
              isPriority: false,
              requiresSupervision: false,
              createdAt: `${today}T00:00:00.000Z`,
              updatedAt: `${today}T00:00:00.000Z`,
            },
            {
              id: '00000000-0000-4000-8000-000000000102',
              organizationId: '00000000-0000-4000-8000-000000000001',
              branchId: '00000000-0000-4000-8000-000000000002',
              clientId: '00000000-0000-4000-8000-000000000012',
              visitNumber: 'V-SCH7-02',
              visitType: 'HOME_CARE',
              serviceTypeId: '00000000-0000-4000-8000-000000000021',
              serviceTypeName: 'Personal Care',
              scheduledDate: today,
              scheduledStartTime: '13:00',
              scheduledEndTime: '15:00',
              scheduledDuration: 120,
              timezone: 'America/Chicago',
              clientFirstName: 'Arthur',
              clientLastName: 'Pendleton',
              address: {
                line1: '456 Pine St',
                city: 'Austin',
                state: 'TX',
                postalCode: '78701',
                country: 'US',
              },
              status: 'UNASSIGNED',
              isUrgent: false,
              isPriority: false,
              requiresSupervision: false,
              createdAt: `${today}T00:00:00.000Z`,
              updatedAt: `${today}T00:00:00.000Z`,
            },
          ],
          meta: { startDate: today, endDate: today, count: 2 },
        }),
      });
    });

    await page.goto('/scheduling');
    await expect(page.getByTestId('visit-list')).toBeVisible({ timeout: 15000 });

    const chips = page.getByTestId('last-caregiver-chip');
    await expect(chips).toHaveCount(1);
    await expect(chips.first()).toHaveText('Last: Maria G.');
    await expect(chips.first()).toHaveAttribute('aria-label', 'Last caregiver: Maria G.');

    await chips.first().click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10000 });
  });

  test('GET /api/visits returns 200 with continuity lookup SQL intact', async ({ page }) => {
    await page.goto('/scheduling/visits');
    const admin = getPersonaUser('admin');
    expect(admin.token).toBeTruthy();

    const res = await page.request.get('/api/visits?limit=5', {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });
});
