import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('Untruncated calendar blocks: initials badge + visit ID on tooltip (wdvf3aec1y)', () => {
  test('hovering a visit block shows tooltip with full visit ID matching API response and Exports button is clearly labeled', async ({
    page,
  }) => {
    const visitsResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/visits') && res.request().method() === 'GET' && res.status() === 200
    );

    await page.goto('/scheduling/calendar');

    // Verify Exports button label (renamed from ambiguous "Backups")
    const exportsBtn = page.getByTestId('calendar-schedule-backups-btn');
    await expect(exportsBtn).toBeVisible({ timeout: 15000 });
    await expect(exportsBtn).toContainText('Exports');

    const visitsResponse = await visitsResponsePromise;
    const payload = (await visitsResponse.json()) as {
      data?: Array<{ id: string }>;
      visits?: Array<{ id: string }>;
    };
    const apiVisits = payload.data ?? payload.visits ?? [];
    const apiVisitIds = new Set(apiVisits.map((v) => v.id));

    // Locate the first rendered calendar visit block
    const firstVisitBlock = page.locator('[data-testid^="calendar-visit-block-"]').first();
    await expect(firstVisitBlock).toBeVisible({ timeout: 15000 });

    const blockVisitId = await firstVisitBlock.getAttribute('data-visit-id');
    expect(blockVisitId).toBeTruthy();
    if (apiVisitIds.size > 0 && blockVisitId) {
      expect(apiVisitIds.has(blockVisitId)).toBe(true);
    }

    // Truncated 8-char visit ID is visible inside the block
    const shortId = firstVisitBlock.getByTestId('visit-id-short');
    await expect(shortId).toBeVisible();
    await expect(shortId).toContainText(`#${(blockVisitId ?? '').slice(0, 8)}`);

    // Hover the visit block and verify tooltip shows full visit ID
    await firstVisitBlock.hover();
    const tooltip = firstVisitBlock.getByTestId('visit-block-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip.getByTestId('visit-tooltip-id')).toContainText(blockVisitId ?? '');
  });
});
