import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('SCH-10 Focus-visible rings and non-colour block border encoding (wdvf3aec20)', () => {
  test('ScheduleBuilderPage applies focus-visible ring and 2px status border encoding', async ({
    page,
  }) => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    await page.route('**/api/caregivers**', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      const items = [{ id: 'cg-a11y-1', firstName: 'Alice', lastName: 'Caregiver', role: 'CNA' }];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items,
            caregivers: items,
            total: 1,
            page: 1,
            pageSize: 100,
          },
          items,
          caregivers: items,
          total: 1,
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
              id: 'visit-a11y-unassigned',
              clientId: 'client-1',
              clientFirstName: 'Eleanor',
              clientLastName: 'Vance',
              assignedCaregiverId: null,
              scheduledDate: today,
              scheduledStartTime: '09:00',
              scheduledEndTime: '10:00',
              scheduledDuration: 60,
              serviceTypeName: 'Personal Care',
              status: 'SCHEDULED',
            },
            {
              id: 'visit-a11y-assigned',
              clientId: 'client-2',
              clientFirstName: 'Arthur',
              clientLastName: 'Pendelton',
              assignedCaregiverId: 'cg-a11y-1',
              scheduledDate: today,
              scheduledStartTime: '10:00',
              scheduledEndTime: '11:00',
              scheduledDuration: 60,
              serviceTypeName: 'Personal Care',
              status: 'SCHEDULED',
            },
          ],
        }),
      });
    });

    await page.goto('/scheduling/builder');
    await page.waitForSelector('.schedule-builder-container');

    // Verify unassigned visit card has 2px dashed #E67700 border and #FFF3BF background
    const unassignedCard = page.getByTestId('builder-unassigned-visit').first();
    await expect(unassignedCard).toBeVisible();
    const unassignedStyles = await unassignedCard.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return {
        borderStyle: cs.borderTopStyle,
        borderWidth: cs.borderTopWidth,
        borderColor: cs.borderTopColor,
        backgroundColor: cs.backgroundColor,
      };
    });
    expect(unassignedStyles.borderStyle).toBe('dashed');
    expect(unassignedStyles.borderWidth).toBe('2px');
    expect(unassignedStyles.borderColor).toBe('rgb(230, 119, 0)');
    expect(unassignedStyles.backgroundColor).toBe('rgb(255, 243, 191)');

    // Verify assigned visit block has 2px solid #2F9E44 border and #D3F9D8 background
    const assignedBlock = page.getByTestId('builder-visit-block').first();
    await expect(assignedBlock).toBeVisible();
    const assignedStyles = await assignedBlock.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return {
        borderStyle: cs.borderTopStyle,
        borderWidth: cs.borderTopWidth,
        borderColor: cs.borderTopColor,
        backgroundColor: cs.backgroundColor,
      };
    });
    expect(assignedStyles.borderStyle).toBe('solid');
    expect(assignedStyles.borderWidth).toBe('2px');
    expect(assignedStyles.borderColor).toBe('rgb(47, 158, 68)');
    expect(assignedStyles.backgroundColor).toBe('rgb(211, 249, 216)');

    // Focus a button via keyboard Tab and verify focus-visible ring (#3B5BDB, 2px solid, 2px offset)
    const dayButton = page.locator('.schedule-builder-container button', { hasText: 'Day' }).first();
    await dayButton.focus();
    // Trigger keyboard modality so :focus-visible matches
    await page.keyboard.press('Tab');
    const weekButton = page.locator('.schedule-builder-container button', { hasText: 'Week' }).first();
    await expect(weekButton).toBeFocused();
    await expect(weekButton).toHaveCSS('outline-style', 'solid');
    await expect(weekButton).toHaveCSS('outline-width', '2px');
    await expect(weekButton).toHaveCSS('outline-color', 'rgb(59, 91, 219)');
    await expect(weekButton).toHaveCSS('outline-offset', '2px');
  });
});
