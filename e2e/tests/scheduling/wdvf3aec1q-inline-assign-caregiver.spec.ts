import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';
import { createUnassignedVisit } from '../../fixtures/factories.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('SCH-1 Inline Assign Caregiver on unassigned visit cards (wdvf3aec1q)', () => {
  test('opens AssignCaregiverDrawer from unassigned visit card, supports Escape, and assigns a caregiver', async ({
    page,
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    await createUnassignedVisit(page.request, {
      scheduledDate: today,
      scheduledStartTime: '10:00',
      scheduledEndTime: '11:00',
    });

    await page.goto('/scheduling/builder');

    // Switch unassigned sidebar to Week scope so UTC vs local timezone midnight
    // differences never hide the newly created visit.
    const scopeToggle = page.getByTestId('unassigned-scope-toggle');
    await expect(scopeToggle).toBeVisible({ timeout: 15000 });
    await scopeToggle.getByRole('button', { name: /Week/i }).click();

    const unassignedCards = page.getByTestId('builder-unassigned-visit');
    await expect(unassignedCards.first()).toBeVisible({ timeout: 15000 });

    const initialCount = await unassignedCards.count();
    expect(initialCount).toBeGreaterThan(0);

    // Click inline Assign Caregiver button on the first unassigned card
    const assignBtn = unassignedCards.first().getByTestId('assign-caregiver-btn');
    await expect(assignBtn).toBeVisible();
    await assignBtn.click();

    // Drawer opens and lists caregivers
    const drawer = page.getByTestId('assign-caregiver-drawer');
    await expect(drawer).toBeVisible();

    const caregiverOptions = drawer.locator('[data-testid^="assign-caregiver-option-"]');
    await expect(caregiverOptions.first()).toBeVisible({ timeout: 10000 });

    // Escape closes the drawer
    await page.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();

    // Re-open drawer and select the first caregiver
    await assignBtn.click();
    await expect(drawer).toBeVisible();
    await caregiverOptions.first().click();

    // Drawer closes on success and unassigned count decreases
    await expect(drawer).not.toBeVisible({ timeout: 10000 });
    await expect(unassignedCards).toHaveCount(initialCount - 1, { timeout: 10000 });
  });
});
