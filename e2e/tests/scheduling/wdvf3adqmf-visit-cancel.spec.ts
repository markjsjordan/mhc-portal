import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS, getPersonaUser } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('Visit Cancel Confirmation Dialog (wdvf3adqmf)', () => {
  test('admin can open Cancel Visit dialog, dismiss it, and confirm cancel to mark visit CANCELLED', async ({
    page,
  }) => {
    await page.goto('/scheduling');
    const admin = getPersonaUser('admin');
    expect(admin.token).toBeTruthy();

    // Find a client to create a dedicated scheduled visit for cancellation
    const clientsRes = await page.request.get('/api/clients?limit=5', {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(clientsRes.ok()).toBeTruthy();
    const clientsBody = (await clientsRes.json()) as {
      data?: Array<{ id: string }> | { items?: Array<{ id: string }>; clients?: Array<{ id: string }> };
      clients?: Array<{ id: string }>;
      items?: Array<{ id: string }>;
    };
    const clients: Array<{ id: string }> = Array.isArray(clientsBody.data)
      ? clientsBody.data
      : clientsBody.data?.items ??
        clientsBody.data?.clients ??
        clientsBody.clients ??
        clientsBody.items ??
        [];

    let clientId = clients[0]?.id;
    if (!clientId) {
      const createClientRes = await page.request.post('/api/clients', {
        headers: {
          Authorization: `Bearer ${admin.token}`,
          'Content-Type': 'application/json',
        },
        data: {
          firstName: 'E2E',
          lastName: 'CancelClient',
          dateOfBirth: '1950-05-15',
          primaryAddress: {
            type: 'HOME',
            line1: '100 Main St',
            city: 'Austin',
            state: 'TX',
            postalCode: '78701',
            country: 'US',
          },
          emergencyContacts: [
            {
              name: 'Cancel Emergency Contact',
              relationship: 'Spouse',
              phone: { number: '(512) 555-0199', type: 'MOBILE', canReceiveSMS: false },
              isPrimary: true,
              canMakeHealthcareDecisions: true,
            },
          ],
        },
      });
      expect(createClientRes.ok()).toBeTruthy();
      const createdClient = (await createClientRes.json()) as { data?: { id: string }; id?: string };
      clientId = createdClient.data?.id ?? createdClient.id;
    }
    expect(clientId).toBeTruthy();

    // Create a fresh scheduled visit via API
    const createRes = await page.request.post('/api/visits', {
      headers: {
        Authorization: `Bearer ${admin.token}`,
        'Content-Type': 'application/json',
      },
      data: {
        clientId,
        serviceTypeId: 'PERSONAL_CARE',
        serviceTypeName: 'Personal Care',
        visitType: 'HOME_CARE',
        scheduledDate: '2026-12-15',
        scheduledStartTime: '10:00',
        scheduledEndTime: '11:00',
        status: 'SCHEDULED',
      },
    });
    expect(createRes.ok()).toBeTruthy();
    const createdBody = (await createRes.json()) as { data?: { id: string } };
    const visitId = createdBody.data?.id;
    expect(visitId).toBeTruthy();

    await page.goto(`/scheduling/visits/${visitId}`);

    const cancelBtn = page.getByTestId('cancel-visit-button');
    await expect(cancelBtn).toBeVisible({ timeout: 15000 });

    // Open confirmation dialog and dismiss
    await cancelBtn.click();
    await expect(
      page.getByText(
        'Cancel this visit? This will mark the visit as cancelled. The record will be kept.'
      )
    ).toBeVisible();
    await expect(page.getByTestId('confirm-cancel-visit-button')).toBeVisible();
    await expect(page.getByTestId('dismiss-cancel-visit-button')).toBeVisible();

    await page.getByTestId('dismiss-cancel-visit-button').click();
    await expect(page.getByTestId('cancel-visit-dialog')).not.toBeVisible();

    // Open again and confirm cancel
    await cancelBtn.click();
    const patchPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/visits/${visitId}/status`) &&
        res.request().method() === 'PATCH'
    );
    await page.getByTestId('confirm-cancel-visit-button').click();
    const patchRes = await patchPromise;
    expect(patchRes.status()).toBe(200);

    // Status badge updates to Cancelled and Cancel Visit button is hidden (visit locked)
    await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible({
      timeout: 15000,
    });
    await expect(cancelBtn).not.toBeVisible();
  });

  test('caregiver and family roles cannot see Cancel Visit button', async () => {
    test.fixme(true, 'needs non-admin seed users: E2E-3 wdvf3acxhp');
  });
});
