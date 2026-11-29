import { expect } from '@playwright/test';
import { test } from '../../fixtures/auth.fixture.js';
import { createUnassignedVisit, getAuthedHeaders } from '../../fixtures/factories.js';
import { E2E_UUIDS } from '../../fixtures/test-data.js';

/**
 * E2E Regression Tests for wdvf3adqme:
 * [FEAT] Visit Detail: Add Cancel + Delete buttons near Edit (role-gated)
 */
test.describe('Visit Detail: Cancel + Delete buttons (wdvf3adqme)', () => {
  test.describe.configure({ mode: 'serial' });

  let visitId: string;

  test.beforeAll(async ({ request }) => {
    const visit = await createUnassignedVisit(request, {
      clientId: E2E_UUIDS.CLIENT_001,
      scheduledStartTime: '10:00',
      scheduledEndTime: '12:00',
    });
    visitId = visit.id;

    // Assign seeded caregiver so Caregiver persona can also read this visit (HTTP 200)
    const assignRes = await request.put(`/api/visits/${visitId}/assign`, {
      headers: getAuthedHeaders('admin'),
      data: { caregiverId: E2E_UUIDS.CAREGIVER_001 },
    });
    expect(assignRes.ok()).toBe(true);
  });

  test('Admin sees Cancel Visit (warning) and Delete Visit (destructive) near Edit and triggers confirmation dialogs', async ({
    adminPage,
  }) => {
    await adminPage.goto(`/scheduling/visits/${visitId}`);

    const editBtn = adminPage.getByTestId('edit-visit-button');
    const cancelBtn = adminPage.getByTestId('cancel-visit-button');
    const deleteBtn = adminPage.getByTestId('delete-visit-button');

    await expect(editBtn).toBeVisible();
    await expect(cancelBtn).toBeVisible();
    await expect(deleteBtn).toBeVisible();
    await expect(cancelBtn).toHaveText(/Cancel Visit/i);
    await expect(deleteBtn).toHaveText(/Delete Visit/i);
    await expect(cancelBtn).toBeEnabled();
    await expect(deleteBtn).toBeEnabled();

    // Distinct visual treatment: amber warning vs destructive
    await expect(cancelBtn).toHaveClass(/amber/);
    await expect(deleteBtn).toHaveClass(/destructive/);

    // Trigger Cancel confirmation dialog
    await cancelBtn.click();
    const cancelDialog = adminPage.getByTestId('cancel-visit-dialog');
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole('button', { name: /Keep Visit/i }).click();
    await expect(cancelDialog).toBeHidden();

    // Trigger Delete confirmation dialog
    await deleteBtn.click();
    const deleteDialog = adminPage.getByTestId('delete-visit-dialog');
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: /Keep Visit/i }).click();
    await expect(deleteDialog).toBeHidden();
  });

  test('Coordinator sees Cancel Visit and Delete Visit near Edit and triggers both confirmation dialogs', async ({
    coordinatorPage,
  }) => {
    await coordinatorPage.goto(`/scheduling/visits/${visitId}`);

    const cancelBtn = coordinatorPage.getByTestId('cancel-visit-button');
    const deleteBtn = coordinatorPage.getByTestId('delete-visit-button');

    await expect(cancelBtn).toBeVisible();
    await expect(deleteBtn).toBeVisible();
    await expect(cancelBtn).toBeEnabled();
    await expect(deleteBtn).toBeEnabled();

    await cancelBtn.click();
    const cancelDialog = coordinatorPage.getByTestId('cancel-visit-dialog');
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole('button', { name: /Keep Visit/i }).click();
    await expect(cancelDialog).toBeHidden();

    await deleteBtn.click();
    const deleteDialog = coordinatorPage.getByTestId('delete-visit-dialog');
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: /Keep Visit/i }).click();
    await expect(deleteDialog).toBeHidden();
  });

  test('Caregiver cannot see Cancel Visit or Delete Visit buttons', async ({ caregiverPage }) => {
    await caregiverPage.goto(`/scheduling/visits/${visitId}`);

    // Wait for visit detail content to load before asserting button absence
    await expect(caregiverPage.getByText(/Back to Scheduling/i)).toBeVisible();
    await expect(caregiverPage.getByText(/Personal Care/i).first()).toBeVisible();

    await expect(caregiverPage.getByTestId('cancel-visit-button')).toHaveCount(0);
    await expect(caregiverPage.getByTestId('delete-visit-button')).toHaveCount(0);
  });

  test('Family cannot see Cancel Visit or Delete Visit buttons', async ({ familyPage }) => {
    await familyPage.goto(`/scheduling/visits/${visitId}`);

    // Wait for visit detail content to load before asserting button absence
    await expect(familyPage.getByText(/Back to Scheduling/i)).toBeVisible();
    await expect(familyPage.getByText(/Personal Care/i).first()).toBeVisible();

    await expect(familyPage.getByTestId('cancel-visit-button')).toHaveCount(0);
    await expect(familyPage.getByTestId('delete-visit-button')).toHaveCount(0);
  });
});
