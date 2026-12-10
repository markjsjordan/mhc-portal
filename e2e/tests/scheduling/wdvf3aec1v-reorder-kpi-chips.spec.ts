import { test, expect } from '@playwright/test';

async function loginAsAdmin(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.fill('input[type="email"]', 'admin@folkcare.example');
  await page.fill('input[type="password"]', 'Admin123!');
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(admin|dashboard|clients|scheduling)/, {
    timeout: 15000,
  });
}

test.describe('Scheduling Calendar KPI chip order and color tokens (wdvf3aec1v)', () => {
  test('renders KPI chips in priority order left-to-right with expected color tokens', async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await page.goto('/scheduling/calendar');

    const kpiRegion = page.getByRole('region', { name: 'Visit summary metrics' });
    await expect(kpiRegion).toBeVisible({ timeout: 15000 });

    const chipIds = await kpiRegion
      .locator('button[data-testid^="kpi-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));

    // Verify required priority order: Unassigned -> In Progress -> Weekly/Today -> Completed -> Needs Review
    expect(chipIds.slice(0, 5)).toEqual([
      'kpi-unassigned',
      'kpi-in-progress',
      'kpi-weekly',
      'kpi-completed',
      'kpi-needs-review',
    ]);

    // Verify Today/Weekly chip uses primary blue (#3B5BDB => rgb(59, 91, 219))
    const weeklyChip = page.getByTestId('kpi-weekly');
    await expect(weeklyChip).toHaveCSS('background-color', 'rgb(59, 91, 219)');

    // Verify Completed chip uses green (#D3F9D8 => rgb(211, 249, 216), #2F9E44 => rgb(47, 158, 68))
    const completedChip = page.getByTestId('kpi-completed');
    await expect(completedChip).toHaveCSS('background-color', 'rgb(211, 249, 216)');
    await expect(completedChip).toHaveCSS('color', 'rgb(47, 158, 68)');

    // Verify Unassigned chip amber tint when count > 0, or non-amber when 0
    const unassignedChip = page.getByTestId('kpi-unassigned');
    const unassignedText = (await unassignedChip.textContent()) ?? '';
    const unassignedCount = parseInt(unassignedText.match(/(\d+)/)?.[1] ?? '0', 10);
    if (unassignedCount > 0) {
      await expect(unassignedChip).toHaveCSS('background-color', 'rgb(255, 243, 191)');
      await expect(unassignedChip).toHaveCSS('color', 'rgb(230, 119, 0)');
    } else {
      await expect(unassignedChip).not.toHaveCSS('background-color', 'rgb(255, 243, 191)');
    }
  });
});
