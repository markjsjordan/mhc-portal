import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('Schedule Snapshots & On-Call Staff labels (wdvf3aec1z)', () => {
  test('Schedule Snapshots button opens Weekly Schedule Backups modal and On-Call Staff button opens On-Call Staff modal', async ({
    page,
  }) => {
    await page.goto('/scheduling/calendar');

    // Trigger button reads "Schedule Snapshots" (not "Backups")
    const snapshotsBtn = page.getByTestId('calendar-schedule-backups-btn');
    await expect(snapshotsBtn).toBeVisible({ timeout: 15000 });
    await expect(snapshotsBtn).toHaveText(/Schedule Snapshots/);
    await expect(page.getByRole('button', { name: /^Backups$/i })).toHaveCount(0);

    // Clicking "Schedule Snapshots" opens the modal with "Weekly Schedule Backups" heading
    await snapshotsBtn.click();
    const backupsModal = page.getByTestId('schedule-backups-modal');
    await expect(backupsModal).toBeVisible();
    await expect(backupsModal).toContainText('Weekly Schedule Backups');

    // Close the backups modal
    await page.keyboard.press('Escape');
    await expect(backupsModal).toBeHidden();

    // Separate "On-Call Staff" button is wired to /api/scheduling/on-call/*
    const onCallBtn = page.getByTestId('calendar-on-call-staff-btn');
    await expect(onCallBtn).toBeVisible();
    await expect(onCallBtn).toHaveText(/On-Call Staff/);

    const onCallResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/scheduling/on-call/current') &&
        res.request().method() === 'GET'
    );
    await onCallBtn.click();

    const onCallModal = page.getByTestId('on-call-staff-modal');
    await expect(onCallModal).toBeVisible();
    await expect(onCallModal).toContainText('On-Call Staff');

    const onCallResponse = await onCallResponsePromise;
    expect(onCallResponse.status()).toBe(200);
  });
});
