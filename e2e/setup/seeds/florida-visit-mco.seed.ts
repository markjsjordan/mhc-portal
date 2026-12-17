import { Database } from '../../../packages/core/src/db/connection.js';

import { E2E_UUIDS } from '../../fixtures/test-data.js';

export async function seedDatabase(db: Database): Promise<void> {
  console.log('Seeding Florida MCO visit test data...');

  const orgId = E2E_UUIDS.ORG_E2E;
  const branchId = 'branch-fl-001';
  const clientId = 'client-fl-mco-001';
  const caregiverId = 'caregiver-fl-001';
  const visitId = 'visit-fl-mco-001';

  await db.query(
    `INSERT INTO branches (id, organization_id, name, address, settings, status, created_at, created_by, updated_at, updated_by, version)
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7, NOW(), $7, 1)
     ON CONFLICT (id) DO NOTHING`,
    [
      branchId,
      orgId,
      'Florida Branch',
      JSON.stringify({
        line1: '200 Orange Ave',
        city: 'Orlando',
        state: 'FL',
        postalCode: '32801',
        country: 'USA',
      }),
      JSON.stringify({
        evv_config: {
          aggregator: 'SANDATA',
          requiresClientSignature: true,
          requiresLevel2Screening: true,
        },
      }),
      'ACTIVE',
      '00000000-e2e0-4000-8000-000000000100',
    ]
  );

  await db.query(
    `INSERT INTO clients (
      id, organization_id, branch_id, client_number, first_name, last_name, date_of_birth,
      primary_address, service_eligibility, medicaid_number, mco_name, state_program, status,
      created_at, created_by, updated_at, updated_by, version
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), $14, NOW(), $14, 1)
    ON CONFLICT (id) DO NOTHING`,
    [
      clientId,
      orgId,
      branchId,
      'CL-FL-MCO-001',
      'Robert',
      'Johnson',
      '1940-08-22',
      JSON.stringify({
        line1: '555 Lake St',
        city: 'Orlando',
        state: 'FL',
        postalCode: '32803',
        country: 'USA',
        latitude: 28.5383,
        longitude: -81.3792,
        geofence_radius: 150,
      }),
      JSON.stringify({}),
      'FL-MCD-789012',
      'Sunshine Health',
      'Medicaid Managed Care',
      'ACTIVE',
      '00000000-e2e0-4000-8000-000000000100',
    ]
  );

  await db.query(
    `INSERT INTO caregivers (
      id, organization_id, branch_id, first_name, last_name, employee_number,
      credentials, background_check, compliance_status, status,
      created_at, created_by, updated_at, updated_by, version
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), $11, NOW(), $11, 1)
    ON CONFLICT (id) DO NOTHING`,
    [
      caregiverId,
      orgId,
      branchId,
      'Linda',
      'Garcia',
      'CG-FL-001',
      JSON.stringify([
        {
          type: 'HHA',
          number: 'HHA-FL-456',
          issueDate: '2023-09-01',
          expirationDate: '2025-09-01',
          issuingAuthority: 'Florida AHCA',
          status: 'VALID',
        },
      ]),
      JSON.stringify({
        level_2_screening: {
          status: 'CLEARED',
          clearanceDate: '2023-09-01',
          expirationDate: '2028-09-01',
          checkType: 'LEVEL_2_BACKGROUND_SCREENING',
          verificationNumber: 'FL-L2-123456',
          agency: 'Florida Agency for Health Care Administration',
        },
      }),
      'COMPLIANT',
      'ACTIVE',
      '00000000-e2e0-4000-8000-000000000100',
    ]
  );

  await db.query(
    `INSERT INTO visits (
      id, organization_id, branch_id, client_id, visit_number, visit_type,
      service_type_id, service_type_name, scheduled_date,
      scheduled_start_time, scheduled_end_time, scheduled_duration, timezone,
      assigned_caregiver_id, assigned_at, assigned_by, assignment_method,
      address, status, status_history,
      created_at, created_by, updated_at, updated_by, version
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 180, $12, $13, NOW(), $14, $15, $16::jsonb, $17, $18::jsonb, NOW(), $14, NOW(), $14, 1)
    ON CONFLICT (id) DO NOTHING`,
    [
      visitId,
      orgId,
      branchId,
      clientId,
      'VIS-FL-MCO-001',
      'HOME_CARE',
      '00000000-0000-4000-8000-00000005ec01', // PERSONAL_CARE placeholder; no FK on visits.service_type_id
      'PERSONAL_CARE',
      '2025-01-25',
      '14:00:00',
      '17:00:00',
      'America/New_York',
      caregiverId,
      '00000000-e2e0-4000-8000-000000000100',
      'MANUAL',
      JSON.stringify({ line1: '200 Orange Ave', city: 'Orlando', state: 'FL', postalCode: '32801', country: 'USA' }),
      'SCHEDULED',
      JSON.stringify([]),
    ]
  );

  console.log('✅ Florida MCO visit seed data created');
}
