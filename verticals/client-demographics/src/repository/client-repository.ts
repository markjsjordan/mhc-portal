/**
 * Client repository - data access layer
 */

import { Repository, Database, PaginatedResult } from '@folkcare/core';
import {
  Client,
  ClientConsents,
  ClientImportantNote,
  ClientPreferredSchedule,
  ClientSearchFilters,
  Gender,
  ContactMethod,
  MaritalStatus,
  ClientStatus,
} from '../types/client.js';

export class ClientRepository extends Repository<Client> {
  constructor(database: Database) {
    super({
      tableName: 'clients',
      database,
      enableAudit: true,
      enableSoftDelete: true,
      encryption: {
        text: ['ssn', 'medical_record_number'],
        json: ['insurance'],
        blindIndex: {
          ssn: 'ssn_bidx',
          medical_record_number: 'medical_record_number_bidx',
        },
      },
    });
  }

  /**
   * Map database row to Client entity
   */
  protected mapRowToEntity(row: Record<string, unknown>): Client {
    const entity: Client = this.mapRequiredFields(row);
    this.mapOptionalPersonalFields(row, entity);
    this.mapOptionalContactFields(row, entity);
    this.mapOptionalMedicalFields(row, entity);
    this.mapOptionalAdministrativeFields(row, entity);
    return entity;
  }

  /**
   * Parse JSON field that might already be an object (from JSONB columns)
   */
  private parseJsonField<T = unknown>(value: unknown, defaultValue?: T): T | unknown {
    if (value === null || value === undefined) {
      return defaultValue;
    }
    // If it's already an object, return it
    if (typeof value === 'object') {
      return value as T;
    }
    // If it's a string, parse it
    if (typeof value === 'string') {
      try {
        return JSON.parse(value) as T;
      } catch {
        return defaultValue;
      }
    }
    return defaultValue;
  }

  /**
   * Map required client fields from database row
   */
  private mapRequiredFields(row: Record<string, unknown>): Client {
    return {
      id: row['id'] as string,
      organizationId: row['organization_id'] as string,
      branchId: row['branch_id'] as string,
      clientNumber: row['client_number'] as string,
      firstName: row['first_name'] as string,
      lastName: row['last_name'] as string,
      dateOfBirth: row['date_of_birth'] as Date,
      primaryAddress: this.parseJsonField(row['primary_address']) as Client['primaryAddress'],
      emergencyContacts: (() => {
        const parsed = this.parseJsonField(row['emergency_contacts'], []);
        return (Array.isArray(parsed) ? parsed : []) as Client['emergencyContacts'];
      })(),
      authorizedContacts: this.parseJsonField(row['authorized_contacts']) as Client['authorizedContacts'],
      programs: this.parseJsonField(row['programs']) as Client['programs'],
      serviceEligibility: this.parseJsonField(row['service_eligibility']) as Client['serviceEligibility'],
      riskFlags: this.parseJsonField(row['risk_flags']) as Client['riskFlags'],
      status: row['status'] as ClientStatus,
      isDemoData: row['is_demo_data'] as boolean | undefined,
      createdAt: row['created_at'] as Date,
      createdBy: row['created_by'] as string,
      updatedAt: row['updated_at'] as Date,
      updatedBy: row['updated_by'] as string,
      version: row['version'] as number,
      deletedAt: row['deleted_at'] as Date | null,
      deletedBy: row['deleted_by'] as string | null,
    };
  }

  /**
   * Map optional personal and demographic fields
   */
  private mapOptionalPersonalFields(row: Record<string, unknown>, entity: Client): void {
    const middleName = row['middle_name'] as string | undefined;
    if (middleName !== undefined) entity.middleName = middleName;

    const preferredName = row['preferred_name'] as string | undefined;
    if (preferredName !== undefined) entity.preferredName = preferredName;

    const ssn = row['ssn'] as string | undefined;
    if (ssn !== undefined) entity.ssn = ssn;

    const gender = row['gender'] as Gender | undefined;
    if (gender !== undefined) entity.gender = gender;

    const pronouns = row['pronouns'] as string | undefined;
    if (pronouns !== undefined) entity.pronouns = pronouns;

    const language = row['language'] as string | undefined;
    if (language !== undefined) entity.language = language;

    const ethnicity = row['ethnicity'] as string | undefined;
    if (ethnicity !== undefined) entity.ethnicity = ethnicity;

    const race = row['race'];
    if (race !== undefined && race !== null) {
      entity.race = this.parseJsonField(race) as typeof entity.race;
    }

    const maritalStatus = row['marital_status'] as MaritalStatus | undefined;
    if (maritalStatus !== undefined) entity.maritalStatus = maritalStatus;

    const veteranStatus = row['veteran_status'] as boolean | undefined;
    if (veteranStatus !== undefined) entity.veteranStatus = veteranStatus;
  }

  /**
   * Map optional contact fields
   */
  private mapOptionalContactFields(row: Record<string, unknown>, entity: Client): void {
    const primaryPhone = row['primary_phone'];
    if (primaryPhone !== undefined && primaryPhone !== null) {
      entity.primaryPhone = this.parseJsonField(primaryPhone) as typeof entity.primaryPhone;
    }

    const alternatePhone = row['alternate_phone'];
    if (alternatePhone !== undefined && alternatePhone !== null) {
      entity.alternatePhone = this.parseJsonField(alternatePhone) as typeof entity.alternatePhone;
    }

    const email = row['email'] as string | undefined;
    if (email !== undefined) entity.email = email;

    const preferredContactMethod = row['preferred_contact_method'] as ContactMethod | undefined;
    if (preferredContactMethod !== undefined) entity.preferredContactMethod = preferredContactMethod;

    const communicationPreferences = row['communication_preferences'];
    if (communicationPreferences !== undefined && communicationPreferences !== null) {
      entity.communicationPreferences = this.parseJsonField(communicationPreferences) as typeof entity.communicationPreferences;
    }

    const secondaryAddresses = row['secondary_addresses'];
    if (secondaryAddresses !== undefined && secondaryAddresses !== null) {
      entity.secondaryAddresses = this.parseJsonField(secondaryAddresses) as typeof entity.secondaryAddresses;
    }

    const livingArrangement = row['living_arrangement'];
    if (livingArrangement !== undefined && livingArrangement !== null) {
      entity.livingArrangement = this.parseJsonField(livingArrangement) as typeof entity.livingArrangement;
    }

    const mobilityInfo = row['mobility_info'];
    if (mobilityInfo !== undefined && mobilityInfo !== null) {
      entity.mobilityInfo = this.parseJsonField(mobilityInfo) as typeof entity.mobilityInfo;
    }

    const accessInstructions = row['access_instructions'] as string | undefined;
    if (accessInstructions !== undefined) entity.accessInstructions = accessInstructions;
  }

  /**
   * Map optional medical fields
   */
  private mapOptionalMedicalFields(row: Record<string, unknown>, entity: Client): void {
    const primaryPhysician = row['primary_physician'];
    if (primaryPhysician !== undefined && primaryPhysician !== null) {
      entity.primaryPhysician = this.parseJsonField(primaryPhysician) as typeof entity.primaryPhysician;
    }

    const pharmacy = row['pharmacy'];
    if (pharmacy !== undefined && pharmacy !== null) {
      entity.pharmacy = this.parseJsonField(pharmacy) as typeof entity.pharmacy;
    }

    const insurance = row['insurance'];
    if (insurance !== undefined && insurance !== null) {
      entity.insurance = this.parseJsonField(insurance) as typeof entity.insurance;
    }

    const medicalRecordNumber = row['medical_record_number'] as string | undefined;
    if (medicalRecordNumber !== undefined) entity.medicalRecordNumber = medicalRecordNumber;

    const fundingSources = row['funding_sources'];
    if (fundingSources !== undefined && fundingSources !== null) {
      entity.fundingSources = this.parseJsonField(fundingSources) as typeof entity.fundingSources;
    }

    const allergies = row['allergies'];
    if (allergies !== undefined && allergies !== null) {
      entity.allergies = this.parseJsonField(allergies) as typeof entity.allergies;
    }

    const specialInstructions = row['special_instructions'] as string | undefined;
    if (specialInstructions !== undefined) entity.specialInstructions = specialInstructions;

    const authorizationInfo = row['authorization_info'];
    if (authorizationInfo !== undefined && authorizationInfo !== null) {
      entity.authorizationInfo = this.parseJsonField(authorizationInfo) as typeof entity.authorizationInfo;
    }

    const assessmentData = row['assessment_data'];
    if (assessmentData !== undefined && assessmentData !== null) {
      entity.assessmentData = this.parseJsonField(assessmentData) as typeof entity.assessmentData;
    }

    const carePlanSummary = row['care_plan_summary'];
    if (carePlanSummary !== undefined && carePlanSummary !== null) {
      entity.carePlanSummary = this.parseJsonField(carePlanSummary) as typeof entity.carePlanSummary;
    }

    const visitSchedule = row['visit_schedule'];
    if (visitSchedule !== undefined && visitSchedule !== null) {
      entity.visitSchedule = this.parseJsonField(visitSchedule) as typeof entity.visitSchedule;
    }
  }

  /**
   * Map optional administrative and status fields
   */
  private mapOptionalAdministrativeFields(row: Record<string, unknown>, entity: Client): void {
    const intakeDate = row['intake_date'] as Date | undefined;
    if (intakeDate !== undefined) entity.intakeDate = intakeDate;

    const dischargeDate = row['discharge_date'] as Date | undefined;
    if (dischargeDate !== undefined) entity.dischargeDate = dischargeDate;

    const dischargeReason = row['discharge_reason'] as string | undefined;
    if (dischargeReason !== undefined) entity.dischargeReason = dischargeReason;

    const referralSource = row['referral_source'] as string | undefined;
    if (referralSource !== undefined) entity.referralSource = referralSource;

    const notes = row['notes'] as string | undefined;
    if (notes !== undefined) entity.notes = notes;

    const customFields = row['custom_fields'];
    if (customFields !== undefined && customFields !== null) {
      const parsed = this.parseJsonField(customFields) as Record<string, unknown> | undefined;
      if (parsed) {
        entity.customFields = parsed;
        if (typeof parsed['noKnownAllergies'] === 'boolean') {
          entity.noKnownAllergies = parsed['noKnownAllergies'];
        }
      }
    }
  }

  /**
   * Map Client entity to database row
   */
  protected mapEntityToRow(entity: Partial<Client>): Record<string, unknown> {
    const row: Record<string, unknown> = {};

    this.mapBasicFields(entity, row);
    this.mapContactFields(entity, row);
    this.mapDemographicFields(entity, row);
    this.mapAddressFields(entity, row);
    this.mapMedicalFields(entity, row);
    this.mapProgramFields(entity, row);
    this.mapStatusFields(entity, row);
    this.mapIntakeFields(entity, row);

    return row;
  }

  /**
   * Map intake Part B JSONB fields
   */
  private mapIntakeFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.authorizationInfo !== undefined) {
      row['authorization_info'] = JSON.stringify(entity.authorizationInfo);
    }
    if (entity.assessmentData !== undefined) {
      row['assessment_data'] = JSON.stringify(entity.assessmentData);
    }
    if (entity.carePlanSummary !== undefined) {
      row['care_plan_summary'] = JSON.stringify(entity.carePlanSummary);
    }
    if (entity.visitSchedule !== undefined) {
      row['visit_schedule'] = JSON.stringify(entity.visitSchedule);
    }
  }

  /**
   * Map basic identification fields
   */
  private mapBasicFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.organizationId !== undefined) row['organization_id'] = entity.organizationId;
    if (entity.branchId !== undefined) row['branch_id'] = entity.branchId;
    if (entity.clientNumber !== undefined) row['client_number'] = entity.clientNumber;
    if (entity.firstName !== undefined) row['first_name'] = entity.firstName;
    if (entity.middleName !== undefined) row['middle_name'] = entity.middleName;
    if (entity.lastName !== undefined) row['last_name'] = entity.lastName;
    if (entity.preferredName !== undefined) row['preferred_name'] = entity.preferredName;
    if (entity.dateOfBirth !== undefined) row['date_of_birth'] = entity.dateOfBirth;
    if (entity.ssn !== undefined) row['ssn'] = entity.ssn;
  }

  /**
   * Map contact and communication fields
   */
  private mapContactFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.primaryPhone !== undefined)
      row['primary_phone'] = JSON.stringify(entity.primaryPhone);
    if (entity.alternatePhone !== undefined)
      row['alternate_phone'] = JSON.stringify(entity.alternatePhone);
    if (entity.email !== undefined) row['email'] = entity.email;
    if (entity.preferredContactMethod !== undefined)
      row['preferred_contact_method'] = entity.preferredContactMethod;
    if (entity.communicationPreferences !== undefined)
      row['communication_preferences'] = JSON.stringify(entity.communicationPreferences);
    if (entity.emergencyContacts !== undefined)
      row['emergency_contacts'] = JSON.stringify(entity.emergencyContacts);
    if (entity.authorizedContacts !== undefined)
      row['authorized_contacts'] = JSON.stringify(entity.authorizedContacts);
  }

  /**
   * Map demographic fields
   */
  private mapDemographicFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.gender !== undefined) row['gender'] = entity.gender;
    if (entity.pronouns !== undefined) row['pronouns'] = entity.pronouns;
    if (entity.language !== undefined) row['language'] = entity.language;
    if (entity.ethnicity !== undefined) row['ethnicity'] = entity.ethnicity;
    if (entity.race !== undefined) row['race'] = JSON.stringify(entity.race);
    if (entity.maritalStatus !== undefined) row['marital_status'] = entity.maritalStatus;
    if (entity.veteranStatus !== undefined) row['veteran_status'] = entity.veteranStatus;
  }

  /**
   * Map address and living situation fields
   */
  private mapAddressFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.primaryAddress !== undefined)
      row['primary_address'] = JSON.stringify(entity.primaryAddress);
    if (entity.secondaryAddresses !== undefined)
      row['secondary_addresses'] = JSON.stringify(entity.secondaryAddresses);
    if (entity.livingArrangement !== undefined)
      row['living_arrangement'] = JSON.stringify(entity.livingArrangement);
    if (entity.mobilityInfo !== undefined)
      row['mobility_info'] = JSON.stringify(entity.mobilityInfo);
    if (entity.accessInstructions !== undefined)
      row['access_instructions'] = entity.accessInstructions;
  }

  /**
   * Map medical and health-related fields
   */
  private mapMedicalFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.primaryPhysician !== undefined)
      row['primary_physician'] = JSON.stringify(entity.primaryPhysician);
    if (entity.pharmacy !== undefined) row['pharmacy'] = JSON.stringify(entity.pharmacy);
    if (entity.insurance !== undefined) row['insurance'] = JSON.stringify(entity.insurance);
    if (entity.medicalRecordNumber !== undefined)
      row['medical_record_number'] = entity.medicalRecordNumber;
    if (entity.allergies !== undefined) row['allergies'] = JSON.stringify(entity.allergies);
    if (entity.riskFlags !== undefined) row['risk_flags'] = JSON.stringify(entity.riskFlags);
    if (entity.specialInstructions !== undefined)
      row['special_instructions'] = entity.specialInstructions;
  }

  /**
   * Map program and service fields
   */
  private mapProgramFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.programs !== undefined) row['programs'] = JSON.stringify(entity.programs);
    if (entity.serviceEligibility !== undefined)
      row['service_eligibility'] = JSON.stringify(entity.serviceEligibility);
    if (entity.fundingSources !== undefined)
      row['funding_sources'] = JSON.stringify(entity.fundingSources);
  }

  /**
   * Map status and administrative fields
   */
  private mapStatusFields(entity: Partial<Client>, row: Record<string, unknown>): void {
    if (entity.status !== undefined) row['status'] = entity.status;
    if (entity.intakeDate !== undefined) row['intake_date'] = entity.intakeDate;
    if (entity.dischargeDate !== undefined) row['discharge_date'] = entity.dischargeDate;
    if (entity.dischargeReason !== undefined) row['discharge_reason'] = entity.dischargeReason;
    if (entity.referralSource !== undefined) row['referral_source'] = entity.referralSource;
    if (entity.notes !== undefined) row['notes'] = entity.notes;
    if (entity.customFields !== undefined || entity.noKnownAllergies !== undefined) {
      const mergedCustomFields: Record<string, unknown> = {
        ...entity.customFields,
        ...(entity.noKnownAllergies !== undefined ? { noKnownAllergies: entity.noKnownAllergies } : {}),
      };
      row['custom_fields'] = JSON.stringify(mergedCustomFields);
    }
  }

  /**
   * Find client by client number
   */
  async findByClientNumber(
    clientNumber: string,
    organizationId: string
  ): Promise<Client | null> {
    const query = `
      SELECT * FROM ${this.tableName}
      WHERE client_number = $1 
        AND organization_id = $2
        AND deleted_at IS NULL
    `;

    const result = await this.database.query(query, [clientNumber, organizationId]);

    if (result.rows.length === 0) {
      return null;
    }

    return this.mapRowToEntity(result.rows[0] as Record<string, unknown>);
  }

  /**
   * Search clients with filters
   */
  async search(
    filters: ClientSearchFilters,
    pagination: { page: number; limit: number }
  ): Promise<PaginatedResult<Client>> {
    const whereClauses: string[] = ['c.deleted_at IS NULL'];
    const params: unknown[] = [];
    const joins: string[] = [];
    let paramIndex = 1;

    // Enhanced text search: name, client number, and address
    if (typeof filters.query === 'string' && filters.query !== '') {
      whereClauses.push(`(
        c.first_name ILIKE $${paramIndex} OR
        c.last_name ILIKE $${paramIndex} OR
        c.client_number ILIKE $${paramIndex} OR
        c.primary_address::jsonb->>'line1' ILIKE $${paramIndex} OR
        c.primary_address::jsonb->>'line2' ILIKE $${paramIndex} OR
        c.primary_address::jsonb->>'city' ILIKE $${paramIndex}
      )`);
      params.push(`%${filters.query}%`);
      paramIndex++;
    }

    if (typeof filters.organizationId === 'string' && filters.organizationId !== '') {
      whereClauses.push(`c.organization_id = $${paramIndex}`);
      params.push(filters.organizationId);
      paramIndex++;
    }

    if (typeof filters.branchId === 'string' && filters.branchId !== '') {
      whereClauses.push(`c.branch_id = $${paramIndex}`);
      params.push(filters.branchId);
      paramIndex++;
    }

    if (filters.status !== null && filters.status !== undefined && filters.status.length > 0) {
      whereClauses.push(`c.status = ANY($${paramIndex})`);
      params.push(filters.status);
      paramIndex++;
    }

    // Service type filtering (via service_patterns table)
    if (typeof filters.serviceTypeId === 'string' && filters.serviceTypeId !== '') {
      joins.push(`
        INNER JOIN service_patterns sp
          ON sp.client_id = c.id
          AND sp.deleted_at IS NULL
          AND sp.status = 'ACTIVE'
      `);
      whereClauses.push(`sp.service_type_id = $${paramIndex}`);
      params.push(filters.serviceTypeId);
      paramIndex++;
    }

    // Coordinator filtering (via care_plans table)
    if (typeof filters.coordinatorId === 'string' && filters.coordinatorId !== '') {
      joins.push(`
        INNER JOIN care_plans cp
          ON cp.client_id = c.id
          AND cp.deleted_at IS NULL
          AND cp.status IN ('ACTIVE', 'DRAFT')
      `);
      whereClauses.push(`cp.coordinator_id = $${paramIndex}`);
      params.push(filters.coordinatorId);
      paramIndex++;
    }

    if (typeof filters.city === 'string' && filters.city !== '') {
      whereClauses.push(`c.primary_address::jsonb->>'city' ILIKE $${paramIndex}`);
      params.push(`%${filters.city}%`);
      paramIndex++;
    }

    if (typeof filters.state === 'string' && filters.state !== '') {
      whereClauses.push(`c.primary_address::jsonb->>'state' = $${paramIndex}`);
      params.push(filters.state);
      paramIndex++;
    }

    const whereClause = whereClauses.join(' AND ');
    const joinClause = joins.join(' ');

    // Determine sort order
    let orderByClause = 'c.last_name, c.first_name'; // Default
    if (filters.sortBy) {
      const sortOrder = filters.sortOrder || 'asc';
      switch (filters.sortBy) {
        case 'name':
          orderByClause = `c.last_name ${sortOrder.toUpperCase()}, c.first_name ${sortOrder.toUpperCase()}`;
          break;
        case 'created_at':
          orderByClause = `c.created_at ${sortOrder.toUpperCase()}`;
          break;
        case 'last_visit_date':
          // Add LEFT JOIN for last visit calculation
          joins.push(`
            LEFT JOIN LATERAL (
              SELECT MAX(v.scheduled_date) as last_visit_date
              FROM visits v
              WHERE v.client_id = c.id
                AND v.deleted_at IS NULL
                AND v.status = 'COMPLETED'
            ) last_visit ON true
          `);
          orderByClause = `last_visit.last_visit_date ${sortOrder.toUpperCase()} NULLS LAST`;
          break;
      }
    }

    // Count total (need to use DISTINCT if JOINs are present)
    const countSelect = joins.length > 0 ? 'COUNT(DISTINCT c.id)' : 'COUNT(*)';
    const countQuery = `
      SELECT ${countSelect} FROM ${this.tableName} c
      ${joinClause}
      WHERE ${whereClause}
    `;
    const countResult = await this.database.query(countQuery, params);
    const countRow = countResult.rows[0];
    if (!countRow) {
      throw new Error('Count query returned no rows');
    }
    const total = parseInt(String(countRow['count']));

    // Get paginated results (use DISTINCT if JOINs are present)
    const offset = (pagination.page - 1) * pagination.limit;
    const selectClause = joins.length > 0 ? 'DISTINCT c.*' : 'c.*';
    const query = `
      SELECT ${selectClause} FROM ${this.tableName} c
      ${joinClause}
      WHERE ${whereClause}
      ORDER BY ${orderByClause}
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const result = await this.database.query(query, [
      ...params,
      pagination.limit,
      offset,
    ]);

    const items = result.rows.map((row) => this.mapRowToEntity(row));

    return {
      items,
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.ceil(total / pagination.limit),
    };
  }

  /**
   * Get clients by branch
   */
  async findByBranch(branchId: string, activeOnly: boolean = true): Promise<Client[]> {
    const statusFilter = activeOnly ? "AND status = 'ACTIVE'" : '';
    const query = `
      SELECT * FROM ${this.tableName}
      WHERE branch_id = $1 
        AND deleted_at IS NULL
        ${statusFilter}
      ORDER BY last_name, first_name
    `;

    const result = await this.database.query(query, [branchId]);

    return result.rows.map((row) => this.mapRowToEntity(row));
  }

  /**
   * Find default branch for an organization
   */
  async findDefaultBranchId(organizationId: string): Promise<string | null> {
    const query = `
      SELECT id FROM branches
      WHERE organization_id = $1
        AND deleted_at IS NULL
      ORDER BY created_at ASC
      LIMIT 1
    `;
    const result = await this.database.query(query, [organizationId]);
    if (result.rows.length > 0 && (result.rows[0] as Record<string, unknown>)['id']) {
      return (result.rows[0] as Record<string, unknown>)['id'] as string;
    }
    return null;
  }

  /**
   * Get existing branch or create a default 'Main Branch' if none exists
   */
  async getOrCreateDefaultBranchId(organizationId: string, createdBy: string): Promise<string> {
    const existing = await this.findDefaultBranchId(organizationId);
    if (existing) {
      return existing;
    }

    const query = `
      INSERT INTO branches (id, organization_id, name, code, phone, address, status, created_by, updated_by)
      VALUES (gen_random_uuid(), $1, 'Main Branch', 'MAIN', '', '{}'::jsonb, 'ACTIVE', $2, $2)
      RETURNING id
    `;
    const result = await this.database.query(query, [organizationId, createdBy]);
    return (result.rows[0] as Record<string, unknown>)['id'] as string;
  }

  /**
   * List all branches for an organization
   */
  async listBranchesByOrganization(
    organizationId: string
  ): Promise<Array<{ id: string; name: string; code?: string; status?: string }>> {
    const query = `
      SELECT id, name, code, status FROM branches
      WHERE organization_id = $1
        AND deleted_at IS NULL
      ORDER BY name ASC
    `;
    const result = await this.database.query(query, [organizationId]);
    return result.rows as Array<{ id: string; name: string; code?: string; status?: string }>;
  }

  /**
   * Find client by SSN using blind index (HIPAA-007)
   */
  async findBySSN(organizationId: string, ssn: string): Promise<Client | null> {
    const service = this.encryption ? (await import('@folkcare/core')).resolveFieldEncryptionService() : null;
    if (service) {
      const bidx = service.blindIndex(ssn);
      const query = `
        SELECT * FROM clients
        WHERE organization_id = $1 AND (ssn_bidx = $2 OR ssn = $3) AND deleted_at IS NULL
        LIMIT 1
      `;
      const result = await this.database.query(query, [organizationId, bidx, ssn]);
      return result.rows[0] ? this.hydrate(result.rows[0] as Record<string, unknown>) : null;
    }
    const query = `
      SELECT * FROM clients
      WHERE organization_id = $1 AND ssn = $2 AND deleted_at IS NULL
      LIMIT 1
    `;
    const result = await this.database.query(query, [organizationId, ssn]);
    return result.rows[0] ? this.hydrate(result.rows[0] as Record<string, unknown>) : null;
  }

  /**
   * Find client by Medical Record Number using blind index (HIPAA-007)
   */
  async findByMedicalRecordNumber(organizationId: string, mrn: string): Promise<Client | null> {
    const service = this.encryption ? (await import('@folkcare/core')).resolveFieldEncryptionService() : null;
    if (service) {
      const bidx = service.blindIndex(mrn);
      const query = `
        SELECT * FROM clients
        WHERE organization_id = $1 AND (medical_record_number_bidx = $2 OR medical_record_number = $3) AND deleted_at IS NULL
        LIMIT 1
      `;
      const result = await this.database.query(query, [organizationId, bidx, mrn]);
      return result.rows[0] ? this.hydrate(result.rows[0] as Record<string, unknown>) : null;
    }
    const query = `
      SELECT * FROM clients
      WHERE organization_id = $1 AND medical_record_number = $2 AND deleted_at IS NULL
      LIMIT 1
    `;
    const result = await this.database.query(query, [organizationId, mrn]);
    return result.rows[0] ? this.hydrate(result.rows[0] as Record<string, unknown>) : null;
  }

  /**
   * Upsert client consents & signature (Lane B1 compliance)
   */
  async upsertConsents(
    clientId: string,
    organizationId: string,
    consents: ClientConsents,
    actorId: string
  ): Promise<ClientConsents> {
    const query = `
      INSERT INTO client_consents (
        client_id, organization_id, care_agreement, hipaa,
        financial_responsibility, evv, signature, signed_date,
        recorded_by, recorded_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
      ON CONFLICT (client_id) DO UPDATE SET
        care_agreement = EXCLUDED.care_agreement,
        hipaa = EXCLUDED.hipaa,
        financial_responsibility = EXCLUDED.financial_responsibility,
        evv = EXCLUDED.evv,
        signature = EXCLUDED.signature,
        signed_date = EXCLUDED.signed_date,
        recorded_by = EXCLUDED.recorded_by,
        recorded_at = NOW(),
        updated_at = NOW()
      RETURNING care_agreement, hipaa, financial_responsibility, evv,
                signature, signed_date, recorded_by, recorded_at
    `;
    const result = await this.database.query(query, [
      clientId,
      organizationId,
      consents.careAgreement,
      consents.hipaa,
      consents.financialResponsibility,
      Boolean(consents.evv),
      consents.signature ?? '',
      consents.signedDate ?? '',
      actorId,
    ]);
    const row = result.rows[0] as Record<string, unknown>;
    return {
      careAgreement: Boolean(row['care_agreement']),
      hipaa: Boolean(row['hipaa']),
      financialResponsibility: Boolean(row['financial_responsibility']),
      evv: Boolean(row['evv']),
      signature: String(row['signature'] ?? ''),
      signedDate: String(row['signed_date'] ?? ''),
      recordedBy: row['recorded_by'] ? String(row['recorded_by']) : undefined,
      recordedAt: row['recorded_at'] ? new Date(row['recorded_at'] as string) : undefined,
    };
  }

  /**
   * Fetch client consents & signature by client ID
   */
  async getConsentsByClientId(clientId: string): Promise<ClientConsents | undefined> {
    const query = `
      SELECT care_agreement, hipaa, financial_responsibility, evv,
             signature, signed_date, recorded_by, recorded_at
      FROM client_consents
      WHERE client_id = $1
      LIMIT 1
    `;
    const result = await this.database.query(query, [clientId]);
    if (!result?.rows || result.rows.length === 0) {
      return undefined;
    }
    const row = result.rows[0] as Record<string, unknown>;
    return {
      careAgreement: Boolean(row['care_agreement']),
      hipaa: Boolean(row['hipaa']),
      financialResponsibility: Boolean(row['financial_responsibility']),
      evv: Boolean(row['evv']),
      signature: String(row['signature'] ?? ''),
      signedDate: String(row['signed_date'] ?? ''),
      recordedBy: row['recorded_by'] ? String(row['recorded_by']) : undefined,
      recordedAt: row['recorded_at'] ? new Date(row['recorded_at'] as string) : undefined,
    };
  }

  private mapImportantNoteRow(row: Record<string, unknown>): ClientImportantNote {
    const rawAuthor = typeof row['author_name'] === 'string' ? row['author_name'].trim() : '';
    const rawUpdatedByName =
      typeof row['updated_by_name'] === 'string' ? row['updated_by_name'].trim() : '';

    return {
      id: String(row['id']),
      clientId: String(row['client_id']),
      organizationId: String(row['organization_id']),
      content: String(row['content']),
      createdBy: String(row['created_by']),
      authorName: rawAuthor || 'Staff Member',
      updatedBy: row['updated_by'] ? String(row['updated_by']) : null,
      updatedByName: row['updated_by'] ? rawUpdatedByName || 'Staff Member' : null,
      createdAt:
        row['created_at'] instanceof Date
          ? row['created_at']
          : new Date(String(row['created_at'])),
      updatedAt:
        row['updated_at'] instanceof Date
          ? row['updated_at']
          : new Date(String(row['updated_at'])),
    };
  }

  /**
   * List active important notes for a client, newest first
   */
  async listImportantNotes(
    clientId: string,
    organizationId: string
  ): Promise<ClientImportantNote[]> {
    const query = `
      SELECT
        n.id,
        n.client_id,
        n.organization_id,
        n.content,
        n.created_by,
        n.updated_by,
        n.created_at,
        n.updated_at,
        TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS author_name,
        TRIM(CONCAT(COALESCE(uu.first_name, ''), ' ', COALESCE(uu.last_name, ''))) AS updated_by_name
      FROM client_important_notes n
      LEFT JOIN users cu ON cu.id = n.created_by
      LEFT JOIN users uu ON uu.id = n.updated_by
      WHERE n.client_id = $1
        AND n.organization_id = $2
        AND n.deleted_at IS NULL
      ORDER BY n.created_at DESC
    `;
    const result = await this.database.query(query, [clientId, organizationId]);
    return (result.rows as Record<string, unknown>[]).map((row) =>
      this.mapImportantNoteRow(row)
    );
  }

  /**
   * Create an important note for a client and return hydrated note with authorName
   */
  async createImportantNote(
    clientId: string,
    organizationId: string,
    content: string,
    userId: string
  ): Promise<ClientImportantNote> {
    const query = `
      WITH inserted AS (
        INSERT INTO client_important_notes (
          organization_id,
          client_id,
          content,
          created_by
        )
        VALUES ($1, $2, $3, $4)
        RETURNING
          id,
          client_id,
          organization_id,
          content,
          created_by,
          updated_by,
          created_at,
          updated_at
      )
      SELECT
        i.id,
        i.client_id,
        i.organization_id,
        i.content,
        i.created_by,
        i.updated_by,
        i.created_at,
        i.updated_at,
        TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS author_name,
        NULL::text AS updated_by_name
      FROM inserted i
      LEFT JOIN users cu ON cu.id = i.created_by
    `;
    const result = await this.database.query(query, [
      organizationId,
      clientId,
      content,
      userId,
    ]);
    return this.mapImportantNoteRow(result.rows[0] as Record<string, unknown>);
  }

  /**
   * Update an existing important note for a client
   */
  async updateImportantNote(
    clientId: string,
    organizationId: string,
    noteId: string,
    content: string,
    userId: string
  ): Promise<ClientImportantNote | null> {
    const query = `
      WITH updated AS (
        UPDATE client_important_notes
        SET content = $1,
            updated_by = $2,
            updated_at = NOW()
        WHERE id = $3
          AND client_id = $4
          AND organization_id = $5
          AND deleted_at IS NULL
        RETURNING
          id,
          client_id,
          organization_id,
          content,
          created_by,
          updated_by,
          created_at,
          updated_at
      )
      SELECT
        u.id,
        u.client_id,
        u.organization_id,
        u.content,
        u.created_by,
        u.updated_by,
        u.created_at,
        u.updated_at,
        TRIM(CONCAT(COALESCE(cu.first_name, ''), ' ', COALESCE(cu.last_name, ''))) AS author_name,
        TRIM(CONCAT(COALESCE(uu.first_name, ''), ' ', COALESCE(uu.last_name, ''))) AS updated_by_name
      FROM updated u
      LEFT JOIN users cu ON cu.id = u.created_by
      LEFT JOIN users uu ON uu.id = u.updated_by
    `;
    const result = await this.database.query(query, [
      content,
      userId,
      noteId,
      clientId,
      organizationId,
    ]);
    if (!result.rows || result.rows.length === 0) {
      return null;
    }
    return this.mapImportantNoteRow(result.rows[0] as Record<string, unknown>);
  }

  /**
   * Read reference-only preferred schedule from clients.preferred_schedule.
   */
  async getPreferredSchedule(
    clientId: string,
    organizationId: string
  ): Promise<ClientPreferredSchedule | null> {
    const query = `
      SELECT preferred_schedule
      FROM clients
      WHERE id = $1
        AND organization_id = $2
        AND deleted_at IS NULL
    `;
    const result = await this.database.query(query, [clientId, organizationId]);
    if (!result.rows || result.rows.length === 0) {
      return null;
    }
    const row = result.rows[0] as { preferred_schedule?: ClientPreferredSchedule | string | null };
    if (!row.preferred_schedule) {
      return null;
    }
    if (typeof row.preferred_schedule === 'string') {
      return JSON.parse(row.preferred_schedule) as ClientPreferredSchedule;
    }
    return row.preferred_schedule;
  }

  /**
   * Persist reference-only preferred schedule on clients.preferred_schedule.
   * Does NOT create or modify any visits or service patterns (preserves wdvf3add1a).
   */
  async updatePreferredSchedule(
    clientId: string,
    organizationId: string,
    schedule: ClientPreferredSchedule
  ): Promise<ClientPreferredSchedule | null> {
    const query = `
      UPDATE clients
      SET preferred_schedule = $1::jsonb,
          updated_at = NOW()
      WHERE id = $2
        AND organization_id = $3
        AND deleted_at IS NULL
      RETURNING preferred_schedule
    `;
    const result = await this.database.query(query, [
      JSON.stringify(schedule),
      clientId,
      organizationId,
    ]);
    if (!result.rows || result.rows.length === 0) {
      return null;
    }
    const row = result.rows[0] as { preferred_schedule?: ClientPreferredSchedule | string | null };
    if (!row.preferred_schedule) {
      return null;
    }
    if (typeof row.preferred_schedule === 'string') {
      return JSON.parse(row.preferred_schedule) as ClientPreferredSchedule;
    }
    return row.preferred_schedule;
  }

  /**
   * Check whether a caregiver user is assigned to at least one non-deleted visit for the client (CG-06).
   */
  async isCaregiverAssignedToClient(
    clientId: string,
    userId: string
  ): Promise<boolean> {
    const query = `
      SELECT 1
      FROM visits v
      JOIN caregivers c ON c.id = v.assigned_caregiver_id AND c.deleted_at IS NULL
      WHERE v.client_id = $1
        AND c.user_id = $2
        AND v.deleted_at IS NULL
      LIMIT 1
    `;
    const result = await this.database.query(query, [clientId, userId]);
    return Boolean(result.rows && result.rows.length > 0);
  }
}
