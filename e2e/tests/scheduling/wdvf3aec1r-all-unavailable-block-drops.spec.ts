import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('SCH-2 All-unavailable amber banner and block impossible drops (wdvf3aec1r)', () => {
  test('shows dismissible amber banner when all caregivers are unavailable and rejects drops onto unavailable slots', async ({
    page,
  }) => {
    const today = new Date().toISOString().split('T')[0]!;

    await page.route('**/api/caregivers*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: [
              { id: 'cg-e2e-1', firstName: 'Jane', lastName: 'Doe', role: 'CNA' },
              { id: 'cg-e2e-2', firstName: 'Bob', lastName: 'Smith', role: 'HHA' },
            ],
            total: 2,
            page: 1,
            pageSize: 100,
          },
        }),
      });
    });

    await page.route('**/api/visits/caregivers/availability/range*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              caregiverId: 'cg-e2e-1',
              maxHoursPerWeek: 40,
              bookedHours: 0,
              overtimeRisk: false,
              complianceStatus: 'COMPLIANT',
              days: {
                [today]: { date: today, isAvailable: false, windows: [] },
              },
            },
            {
              caregiverId: 'cg-e2e-2',
              maxHoursPerWeek: 40,
              bookedHours: 0,
              overtimeRisk: false,
              complianceStatus: 'COMPLIANT',
              days: {
                [today]: {
                  date: today,
                  isAvailable: false,
                  isBlackout: true,
                  blackoutReason: 'PTO',
                },
              },
            },
          ],
        }),
      });
    });

    await page.route('**/api/visits/calendar*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 'visit-e2e-unassigned-1',
              clientId: 'client-e2e-1',
              clientFirstName: 'Alice',
              clientLastName: 'Client',
              assignedCaregiverId: null,
              scheduledDate: today,
              scheduledStartTime: '09:00',
              scheduledEndTime: '10:00',
              scheduledDuration: 60,
              status: 'SCHEDULED',
            },
          ],
        }),
      });
    });

    let assignCalled = false;
    await page.route('**/api/visits/*/assign', async (route) => {
      assignCalled = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/scheduling/builder');

    const banner = page.getByTestId('all-unavailable-banner');
    await expect(banner).toBeVisible({ timeout: 15000 });
    await expect(banner).toContainText(
      'All caregivers unavailable for this date — review schedule before assigning'
    );

    // Dismiss the banner
    await page.getByTestId('dismiss-all-unavailable-banner').click();
    await expect(banner).toBeHidden();

    // Drag unassigned visit onto an unavailable slot
    const visitCard = page.getByTestId('builder-unassigned-visit').first();
    await expect(visitCard).toBeVisible();
    const unavailableSlot = page.getByTestId('slot-cg-e2e-1-9');
    await expect(unavailableSlot).toBeVisible();

    await visitCard.dragTo(unavailableSlot);

    // Red error toast appears and assignment API is never called
    await expect(
      page.getByText('Cannot assign — caregiver marked Unavailable')
    ).toBeVisible({ timeout: 10000 });
    expect(assignCalled).toBe(false);

    // Visit card remains in sidebar
    await expect(visitCard).toBeVisible();
  });
});
