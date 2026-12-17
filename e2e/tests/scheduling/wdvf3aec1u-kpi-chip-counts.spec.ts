import { test, expect } from '@playwright/test';
import { STORAGE_STATE_PATHS } from '../../fixtures/auth.fixture.js';

test.use({ storageState: STORAGE_STATE_PATHS.admin });

test.describe('SCH-4 Calendar KPI chip counts (wdvf3aec1u)', () => {
  test('shows em-dash while loading and consistent KPI counts matching visits array once loaded', async ({
    page,
  }) => {
    const todayIso = new Date().toISOString().split('T')[0]!;
    const mockVisits = [
      {
        id: 'e2e-kpi-visit-1',
        organizationId: 'org-e2e',
        branchId: 'branch-e2e',
        clientId: 'client-1',
        visitNumber: 'V-KPI-1',
        visitType: 'HOME_CARE',
        serviceTypeId: 'st-1',
        serviceTypeName: 'Personal Care',
        scheduledDate: `${todayIso}T09:00:00.000Z`,
        scheduledStartTime: '09:00',
        scheduledEndTime: '10:00',
        scheduledDuration: 60,
        timezone: 'America/Chicago',
        clientFirstName: 'Alice',
        clientLastName: 'Unassigned',
        address: {
          line1: '100 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'USA',
        },
        status: 'UNASSIGNED',
        isUrgent: false,
        isPriority: false,
        requiresSupervision: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'e2e-kpi-visit-2',
        organizationId: 'org-e2e',
        branchId: 'branch-e2e',
        clientId: 'client-2',
        visitNumber: 'V-KPI-2',
        visitType: 'HOME_CARE',
        serviceTypeId: 'st-1',
        serviceTypeName: 'Personal Care',
        scheduledDate: `${todayIso}T11:00:00.000Z`,
        scheduledStartTime: '11:00',
        scheduledEndTime: '12:00',
        scheduledDuration: 60,
        timezone: 'America/Chicago',
        assignedCaregiverId: 'cg-e2e-1',
        caregiverFirstName: 'Sam',
        caregiverLastName: 'Caregiver',
        clientFirstName: 'Bob',
        clientLastName: 'InProgress',
        address: {
          line1: '200 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'USA',
        },
        status: 'IN_PROGRESS',
        isUrgent: false,
        isPriority: false,
        requiresSupervision: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'e2e-kpi-visit-3',
        organizationId: 'org-e2e',
        branchId: 'branch-e2e',
        clientId: 'client-3',
        visitNumber: 'V-KPI-3',
        visitType: 'HOME_CARE',
        serviceTypeId: 'st-1',
        serviceTypeName: 'Personal Care',
        scheduledDate: `${todayIso}T14:00:00.000Z`,
        scheduledStartTime: '14:00',
        scheduledEndTime: '15:00',
        scheduledDuration: 60,
        timezone: 'America/Chicago',
        assignedCaregiverId: 'cg-e2e-1',
        caregiverFirstName: 'Sam',
        caregiverLastName: 'Caregiver',
        clientFirstName: 'Carol',
        clientLastName: 'Completed',
        address: {
          line1: '300 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'USA',
        },
        status: 'COMPLETED',
        isUrgent: false,
        isPriority: false,
        requiresSupervision: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    let releaseVisits!: () => void;
    const visitsGate = new Promise<void>((resolve) => {
      releaseVisits = resolve;
    });

    await page.route('**/api/visits/calendar**', async (route) => {
      await visitsGate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: mockVisits,
          meta: { count: mockVisits.length },
        }),
      });
    });

    await page.goto('/scheduling/calendar');

    // While loading, KPI chips must display '—' instead of 0
    await expect(page.getByTestId('kpi-weekly')).toContainText('— Visits This Week', {
      timeout: 15000,
    });
    await expect(page.getByTestId('kpi-unassigned')).toContainText('— Unassigned');
    await expect(page.getByTestId('kpi-in-progress')).toContainText('— In Progress');
    await expect(page.getByTestId('kpi-completed')).toContainText('— Completed');
    await expect(page.getByTestId('kpi-needs-review')).toContainText('— Needs Review');

    // Release the visits response and verify counts sum to visits.length (3)
    releaseVisits();

    await expect(page.getByTestId('kpi-weekly')).toContainText('3 Visits This Week', {
      timeout: 15000,
    });
    await expect(page.getByTestId('kpi-unassigned')).toContainText('1 Unassigned');
    await expect(page.getByTestId('kpi-in-progress')).toContainText('1 In Progress');
    await expect(page.getByTestId('kpi-completed')).toContainText('1 Completed');
    await expect(page.getByTestId('kpi-needs-review')).toContainText('0 Needs Review');
  });
});
