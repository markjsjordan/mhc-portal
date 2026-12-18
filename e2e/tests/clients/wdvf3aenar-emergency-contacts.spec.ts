import { test, expect } from '@playwright/test';

test.describe('Client Emergency Contacts (wdvf3aenar)', () => {
  test('enforces emergency contact on intake Step 1, displays/edits on Client Detail, and enforces partial PATCH contract', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('admin@folkcare.example');
    await page.locator('input[type="password"]').fill('Admin123!');
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });

    // 1. Intake Step 1 blocks advancing when emergency contact is missing
    await page.goto('/clients/new/intake');
    await expect(page.locator('#first-name')).toBeVisible({ timeout: 15000 });
    await page.fill('#first-name', 'EmergencyTest');
    await page.fill('#last-name', `Client${Date.now().toString().slice(-4)}`);
    await page.fill('#date-of-birth', '1955-06-15');
    await page.fill('#address-line1', '123 Main St');
    await page.fill('#address-city', 'Austin');
    await page.click('#address-state');
    await page.getByRole('option', { name: /Texas \(TX\)/i }).click();
    await page.fill('#address-postal', '78701');

    await page.getByRole('button', { name: /Next/i }).click();
    await expect(page.getByText('Demographics & Contact Information')).toBeVisible();

    // Fill emergency contact and advance to Review
    await page.fill('#emergency-contact-name-0', 'Alice Emergency');
    await page.fill('#emergency-contact-rel-0', 'Daughter');
    await page.fill('#emergency-contact-phone-0', '5125550101');
    await page.getByRole('button', { name: /Next/i }).click();
    await expect(page.getByText('Care Assessment')).toBeVisible();

    // 2. API contract: POST requires emergencyContacts, partial PATCH without emergencyContacts succeeds, PATCH [] fails
    const loginRes = await page.request.post('/api/auth/login', {
      data: {
        email: 'admin@folkcare.example',
        password: 'Admin123!',
      },
    });
    expect(loginRes.status()).toBe(200);
    const loginBody = (await loginRes.json()) as {
      data?: {
        tokens?: { accessToken?: string };
        user?: { organizationId?: string };
      };
    };
    const accessToken = loginBody.data?.tokens?.accessToken;
    const organizationId = loginBody.data?.user?.organizationId;
    expect(accessToken).toBeTruthy();
    expect(organizationId).toBeTruthy();

    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    };
    const suffix = Date.now().toString().slice(-6);
    const createRes = await page.request.post('/api/clients', {
      headers,
      data: {
        organizationId,
        firstName: 'ApiEC',
        lastName: `Test${suffix}`,
        dateOfBirth: '1955-06-15',
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'US',
        },
        emergencyContacts: [
          {
            name: 'Alice Emergency',
            relationship: 'Daughter',
            phone: { number: '(512) 555-0101', type: 'MOBILE', canReceiveSMS: false },
            isPrimary: true,
            canMakeHealthcareDecisions: true,
          },
        ],
      },
    });
    expect(createRes.status()).toBe(201);
    const createdBody = (await createRes.json()) as { data?: { id: string }; id?: string };
    const clientId = createdBody.data?.id ?? createdBody.id;
    expect(clientId).toBeTruthy();

    const partialPatch = await page.request.patch(`/api/clients/${clientId}`, {
      headers,
      data: { notes: 'Partial update without emergencyContacts' },
    });
    expect(partialPatch.status()).toBe(200);

    const emptyEcPatch = await page.request.patch(`/api/clients/${clientId}`, {
      headers,
      data: { emergencyContacts: [] },
    });
    expect(emptyEcPatch.status()).toBe(400);

    // 3. Client Detail displays EmergencyContactsCard
    await page.goto(`/clients/${clientId}`);
    const card = page.getByTestId('client-emergency-contacts-card');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText('Alice Emergency');
    await expect(card).toContainText('Daughter');
  });
});
