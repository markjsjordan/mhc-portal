import { test, expect } from '@playwright/test';

test.describe('Client Important Notes (wdvf3aenat)', () => {
  test('allows authorized staff to add, view, edit important notes on Client Detail and records HIPAA audit events', async ({
    page,
    request,
  }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('admin@folkcare.example');
    await page.locator('input[type="password"]').fill('Admin123!');
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });

    const loginRes = await request.post('/api/auth/login', {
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

    const cookies = await page.context().cookies();
    const csrfCookie = cookies.find((c) => c.name === 'csrf_token' || c.name === '_csrf');
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(csrfCookie ? { 'X-CSRF-Token': csrfCookie.value } : {}),
    };

    const suffix = Date.now().toString().slice(-6);
    const createRes = await request.post('/api/clients', {
      headers,
      data: {
        organizationId,
        firstName: 'NotesTest',
        lastName: `Client${suffix}`,
        dateOfBirth: '1952-04-10',
        primaryAddress: {
          type: 'HOME',
          line1: '456 Oak Ave',
          city: 'Austin',
          state: 'TX',
          postalCode: '78702',
          country: 'US',
        },
        emergencyContacts: [
          {
            name: 'Bob Contact',
            relationship: 'Son',
            phone: { number: '(512) 555-0199', type: 'MOBILE', canReceiveSMS: false },
            isPrimary: true,
            canMakeHealthcareDecisions: true,
          },
        ],
      },
    });
    expect(createRes.status(), await createRes.text()).toBe(201);
    const createdBody = (await createRes.json()) as { data?: { id: string }; id?: string };
    const clientId = createdBody.data?.id ?? createdBody.id;
    expect(clientId).toBeTruthy();

    // Navigate to Client Detail and verify Important Notes card
    await page.goto(`/clients/${clientId}`);
    const card = page.getByTestId('client-important-notes-card');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText('No important notes recorded for this client yet.');

    // Add a new important note
    const initialNote = `Use side entrance; gate code 9876 (${suffix})`;
    await page.getByTestId('add-important-note-btn').click();
    await page.getByLabel('Important Note').fill(initialNote);
    await card.getByRole('button', { name: 'Save Note' }).click();

    const noteItem = card.getByTestId('important-note-item').first();
    await expect(noteItem).toBeVisible({ timeout: 10000 });
    await expect(noteItem).toContainText(initialNote);
    await expect(noteItem.locator('time')).toBeVisible();

    // Reload and verify persistence
    await page.reload();
    const reloadedCard = page.getByTestId('client-important-notes-card');
    await expect(reloadedCard).toBeVisible({ timeout: 15000 });
    const reloadedItem = reloadedCard.getByTestId('important-note-item').first();
    await expect(reloadedItem).toContainText(initialNote);

    // Edit the note and verify persistence
    const updatedNote = `Updated gate code 4321 (${suffix})`;
    await reloadedItem.getByRole('button', { name: /edit note/i }).click();
    await page.getByLabel('Important Note').fill(updatedNote);
    await reloadedCard.getByRole('button', { name: 'Update Note' }).click();

    await expect(reloadedItem).toContainText(updatedNote, { timeout: 10000 });
    await expect(reloadedItem).toContainText('(Edited)');

    await page.reload();
    await expect(
      page.getByTestId('client-important-notes-card').getByTestId('important-note-item').first()
    ).toContainText(updatedNote, { timeout: 15000 });

    // Verify HIPAA audit trail records access/edit events
    const auditRes = await request.get(`/api/clients/${clientId}/audit-trail`, {
      headers,
    });
    expect(auditRes.status()).toBe(200);
    const auditBody = (await auditRes.json()) as {
      data?: { entries?: Array<{ accessType?: string; accessReason?: string }> };
    };
    const entries = auditBody.data?.entries ?? [];
    const reasons = entries.map((e) => e.accessReason ?? '');
    expect(reasons.some((r) => r.includes('Added important note'))).toBe(true);
    expect(reasons.some((r) => r.includes('Updated important note'))).toBe(true);
    expect(reasons.some((r) => r.includes('Viewed client important notes'))).toBe(true);
  });
});
