/**
 * Client service - business logic layer
 */

import { v4 as uuidv4 } from 'uuid';
import {
  UserContext,
  ValidationError,
  PermissionError,
  NotFoundError,
  PaginatedResult,
  GeocodingService,
  ClientStatus as CoreClientStatus,
  ADMIN_ROLES,
  isFamilyOrClientOnly,
} from '@folkcare/core';
import { getPermissionService } from '@folkcare/core';
import { getCacheService } from '@folkcare/core/service/cache.service';
import { CacheKeys, CacheTTL } from '@folkcare/core/constants/cache-keys';
import {
  Client,
  ClientImportantNote,
  CreateClientImportantNoteInput,
  UpdateClientImportantNoteInput,
  ClientPreferredSchedule,
  UpdateClientPreferredScheduleInput,
  CreateClientInput,
  UpdateClientInput,
  ClientSearchFilters,
  EmergencyContact,
  CreateEmergencyContactInput,
  UpdateEmergencyContactInput,
  Phone,
  MANUALLY_SELECTABLE_CLIENT_STATUSES,
} from '../types/client.js';
import { ClientRepository } from '../repository/client-repository.js';
import { ClientValidator } from '../validation/client-validator.js';
import type { ClientAuditService, AuditQuery, AuditReport } from './client-audit-service.js';

export interface ClientStatusHook {
  handleClientStatusChange(
    clientId: string,
    previousStatus: CoreClientStatus,
    newStatus: CoreClientStatus,
    context: UserContext
  ): Promise<void>;
}

export class ClientService {
  private repository: ClientRepository;
  private validator: ClientValidator;
  private permissionService = getPermissionService();
  private auditService?: ClientAuditService;
  private geocodingService: GeocodingService;
  private portalAccessHook?: ClientStatusHook;

  constructor(
    repository: ClientRepository,
    auditService?: ClientAuditService,
    portalAccessHook?: ClientStatusHook
  ) {
    this.repository = repository;
    this.validator = new ClientValidator();
    this.auditService = auditService;
    this.portalAccessHook = portalAccessHook;
    // Use environment variable to determine provider, default to mapbox
    const provider = (process.env.GEOCODING_PROVIDER || 'mapbox') as 'google' | 'mapbox' | 'nominatim';
    this.geocodingService = new GeocodingService(provider);
  }

  /**
   * Create a new client
   */
  async createClient(
    input: CreateClientInput,
    context: UserContext
  ): Promise<Client> {
    // Check permissions
    this.permissionService.requirePermission(context, 'clients:create');

    // HIPAA-003: Enforce tenant scoping on client creation for non-SUPER_ADMIN
    if (!context.roles.includes('SUPER_ADMIN') && context.organizationId) {
      if (input.organizationId && input.organizationId !== context.organizationId) {
        throw new PermissionError('No access to this organization');
      }
      input.organizationId = context.organizationId;
    }

    // Resolve branchId if not provided or empty
    let branchId = input.branchId;
    if (!branchId || typeof branchId !== 'string' || branchId.trim() === '') {
      if (context.branchIds && context.branchIds.length > 0 && context.branchIds[0]) {
        branchId = context.branchIds[0];
      } else {
        branchId = await this.repository.getOrCreateDefaultBranchId(input.organizationId, context.userId);
      }
      input.branchId = branchId;
    }

    // Validate input
    const validation = this.validator.validateCreate(input);
    if (!validation.success) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(errorDetails ? `Invalid client data: ${errorDetails}` : 'Invalid client data', {
        errors: validation.errors,
      });
    }

    // Check for duplicate client number
    const clientNumber = await this.generateClientNumber(input.organizationId);
    const existing = await this.repository.findByClientNumber(
      clientNumber,
      input.organizationId
    );
    if (existing) {
      throw new ValidationError('Client number already exists');
    }

    // Geocode address automatically
    let geocodingData: Partial<Client> = {};
    if (input.primaryAddress) {
      try {
        const geocoded = await this.geocodingService.geocodeAddress(input.primaryAddress);
        if (geocoded) {
          geocodingData = {
            coordinates: {
              lat: geocoded.latitude,
              lng: geocoded.longitude
            },
            geocodingConfidence: geocoded.confidence,
            geocodedAt: new Date(),
            geocodingFailed: false
          };
        } else {
          console.warn('Failed to geocode address for new client');
          geocodingData = {
            geocodingFailed: true
          };
        }
      } catch (error) {
        console.error('Geocoding error during client creation:', error);
        geocodingData = {
          geocodingFailed: true
        };
      }
    }

    // Build client entity
    const client: Partial<Client> = {
      organizationId: input.organizationId,
      branchId: input.branchId,
      clientNumber,
      firstName: input.firstName,
      lastName: input.lastName,
      dateOfBirth: input.dateOfBirth,
      primaryAddress: input.primaryAddress,
      emergencyContacts: this.normalizeEmergencyContacts(input.emergencyContacts),
      authorizedContacts: [],
      programs: [],
      serviceEligibility: {
        medicaidEligible: false,
        medicareEligible: false,
        veteransBenefits: false,
        longTermCareInsurance: false,
        privatePayOnly: false,
      },
      riskFlags: [],
      status: input.status || 'PENDING_INTAKE',
      intakeDate: input.intakeDate || new Date(),
      ...geocodingData,
    };

    // Only add optional properties if they have values
    if (input.middleName !== undefined) client.middleName = input.middleName;
    if (input.preferredName !== undefined) client.preferredName = input.preferredName;
    if (input.gender !== undefined) client.gender = input.gender;
    if (input.primaryPhone !== undefined) client.primaryPhone = input.primaryPhone;
    if (input.email !== undefined) client.email = input.email;
    if (input.referralSource !== undefined) client.referralSource = input.referralSource;
    if (input.primaryPhysician !== undefined) client.primaryPhysician = input.primaryPhysician;
    if (input.insurance !== undefined) client.insurance = input.insurance;
    if (input.authorizationInfo !== undefined) client.authorizationInfo = input.authorizationInfo;
    if (input.assessmentData !== undefined) client.assessmentData = input.assessmentData;
    if (input.carePlanSummary !== undefined) client.carePlanSummary = input.carePlanSummary;
    if (input.visitSchedule !== undefined) client.visitSchedule = input.visitSchedule;
    if (input.noKnownAllergies === true) {
      client.noKnownAllergies = true;
      client.allergies = [];
    } else {
      if (input.allergies !== undefined) client.allergies = input.allergies;
      if (input.noKnownAllergies !== undefined) client.noKnownAllergies = input.noKnownAllergies;
    }

    // Create in database
    const created = await this.repository.create(client, context);

    // Persist consents & signature if provided (Lane B1 compliance)
    if (input.consents !== undefined && created.id) {
      created.consents = await this.repository.upsertConsents(
        created.id,
        created.organizationId,
        input.consents,
        context.userId
      );
      if (this.auditService) {
        try {
          await this.auditService.logAccess({
            clientId: created.id,
            accessedBy: context.userId,
            accessType: 'UPDATE',
            accessTimestamp: new Date(),
            accessReason: 'Client intake consents recorded',
          });
        } catch (error) {
          console.error('Failed to write consent audit log:', error);
        }
      }
    }

    // Invalidate organization's client list cache
    if (created.id) {
      const cache = getCacheService();
      await cache.del(CacheKeys.clientsByOrganization(created.organizationId));
    }

    return created;
  }

  /**
   * Get client by ID
   *
   * @param skipAuditLog - When true, suppresses the VIEW audit-log write for this
   *   call. Used by internal callers (updateClient, deleteClient, addEmergencyContact,
   *   etc.) that call getClientById purely as an existence/ownership check before
   *   performing their own mutation — logging a VIEW for those would be audit-trail
   *   noise, not a genuine PHI read. External callers (the GET /clients/:id handler,
   *   getClientAuditTrail's own existence check) leave this false so real reads are
   *   recorded. See FC-AUDIT-CLIENTS: this was previously never logged at all,
   *   leaving the HIPAA access-audit trail always empty in normal usage.
   */
  async getClientById(id: string, context: UserContext, skipAuditLog = false): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:read');
    this.enforceClientSelfScope(id, context);

    const cache = getCacheService();
    const client = await cache.getOrSet(
      CacheKeys.client(id),
      async () => {
        const result = await this.repository.findById(id);
        if (!result) {
          throw new NotFoundError(`Client not found: ${id}`);
        }
        result.consents = await this.repository.getConsentsByClientId?.(id);
        return result;
      },
      CacheTTL.MEDIUM
    );

    // Check organizational scope
    this.checkOrganizationalAccess(client, context);

    // CG-06 / D3: Restrict caregiver-only reads to assigned clients only (403 otherwise)
    const elevated = context.roles.some((r) =>
      ['ADMIN', 'SUPER_ADMIN', 'CARE_MANAGER', 'CARE_COORDINATOR', 'SCHEDULER', 'NURSE', 'OWNER'].includes(
        r.toUpperCase()
      )
    );
    const isCaregiverRole = context.roles.some((r) => r.toUpperCase() === 'CAREGIVER');
    if (isCaregiverRole && !elevated && typeof this.repository.isCaregiverAssignedToClient === 'function') {
      const assigned = await this.repository.isCaregiverAssignedToClient(id, context.userId);
      if (!assigned) {
        throw new PermissionError('Caregivers can only view information for assigned clients');
      }
    }

    // HIPAA §164.312(b) access audit — record every genuine PHI read.
    // Best-effort: a logging failure must never block the read itself.
    if (!skipAuditLog && this.auditService) {
      try {
        await this.auditService.logAccess({
          clientId: id,
          accessedBy: context.userId,
          accessType: 'VIEW',
          accessTimestamp: new Date(),
        });
      } catch (error) {
        console.error('Failed to write client access audit log:', error);
      }
    }

    return this.filterSensitiveData(client, context);
  }

  /**
   * Get client by client number
   */
  async getClientByNumber(
    clientNumber: string,
    organizationId: string,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:read');
    if (this.isClientSelfScoped(context)) {
      // Lookup by client number can't be proven in-scope before the read; resolve then compare.
      const own = await this.getClientById(context.directClientId ?? '', context);
      if (own.clientNumber !== clientNumber) {
        throw new NotFoundError(`Client not found: ${clientNumber}`);
      }
      return own;
    }

    const effectiveOrgId =
      !context.roles.includes('SUPER_ADMIN') && context.organizationId
        ? context.organizationId
        : organizationId;

    if (
      !context.roles.includes('SUPER_ADMIN') &&
      context.organizationId &&
      organizationId &&
      organizationId !== context.organizationId
    ) {
      throw new PermissionError('No access to this organization');
    }

    const client = await this.repository.findByClientNumber(
      clientNumber,
      effectiveOrgId
    );
    if (!client) {
      throw new NotFoundError(`Client not found: ${clientNumber}`);
    }

    this.checkOrganizationalAccess(client, context);

    return this.filterSensitiveData(client, context);
  }

  private normalizePhone(phone: Partial<Phone>): Phone {
    return {
      number: (phone.number ?? '').trim(),
      type: phone.type ?? 'MOBILE',
      canReceiveSMS: phone.canReceiveSMS ?? false,
    };
  }

  private normalizeEmergencyContact(
    contact: CreateEmergencyContactInput & { id?: string },
    defaultPrimary: boolean
  ): EmergencyContact {
    const trimmedEmail = contact.email?.trim();
    const trimmedNotes = contact.notes?.trim();
    return {
      id: contact.id?.trim() || uuidv4(),
      name: contact.name.trim(),
      relationship: contact.relationship.trim(),
      phone: this.normalizePhone(contact.phone),
      ...(contact.alternatePhone !== undefined
        ? { alternatePhone: this.normalizePhone(contact.alternatePhone) }
        : {}),
      ...(trimmedEmail ? { email: trimmedEmail } : {}),
      ...(contact.address !== undefined ? { address: contact.address } : {}),
      isPrimary: contact.isPrimary ?? defaultPrimary,
      canMakeHealthcareDecisions: contact.canMakeHealthcareDecisions ?? false,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    };
  }

  private normalizeEmergencyContacts(contacts: EmergencyContact[]): EmergencyContact[] {
    return contacts.map((contact, index) =>
      this.normalizeEmergencyContact(contact, index === 0)
    );
  }

  private enforceStatusUpdatePermission(
    existingStatus: CoreClientStatus | string,
    nextStatus: CoreClientStatus | string | undefined,
    context: UserContext
  ): void {
    if (nextStatus !== undefined && nextStatus !== existingStatus) {
      const isAdmin = context.roles.some((r) => (ADMIN_ROLES as readonly string[]).includes(r));
      const isIntakeAutoPromotion =
        existingStatus === 'PENDING_INTAKE' && nextStatus === 'ACTIVE';
      if (!isAdmin && !isIntakeAutoPromotion) {
        throw new PermissionError('Only administrators can manually update client status');
      }
    }
  }

  private async applyClientUpdate(
    id: string,
    existing: Client,
    updates: UpdateClientInput,
    context: UserContext
  ): Promise<Client> {
    // Apply updates (consents are stored in client_consents, not clients table)
    const { consents, ...rawClientUpdates } = updates;
    const clientUpdates: Partial<Client> = { ...rawClientUpdates };

    if (updates.emergencyContacts !== undefined) {
      clientUpdates.emergencyContacts = this.normalizeEmergencyContacts(updates.emergencyContacts);
    }

    // If address changed, re-geocode
    if (updates.primaryAddress) {
      try {
        const geocoded = await this.geocodingService.geocodeAddress(updates.primaryAddress);
        if (geocoded) {
          clientUpdates.coordinates = {
            lat: geocoded.latitude,
            lng: geocoded.longitude,
          };
          clientUpdates.geocodingConfidence = geocoded.confidence;
          clientUpdates.geocodedAt = new Date();
          clientUpdates.geocodingFailed = false;
        } else {
          console.warn(`Failed to geocode updated address for client ${id}`);
          clientUpdates.geocodingFailed = true;
        }
      } catch (error) {
        console.error('Geocoding error during client update:', error);
        clientUpdates.geocodingFailed = true;
      }
    }

    if (rawClientUpdates.noKnownAllergies === true) {
      clientUpdates.allergies = [];
    } else if (
      rawClientUpdates.allergies &&
      rawClientUpdates.allergies.length > 0 &&
      rawClientUpdates.noKnownAllergies === undefined
    ) {
      clientUpdates.noKnownAllergies = false;
    }
    if (clientUpdates.noKnownAllergies !== undefined) {
      clientUpdates.customFields = {
        ...existing.customFields,
        noKnownAllergies: clientUpdates.noKnownAllergies,
      };
    }

    const updated = await this.repository.update(id, clientUpdates, context);

    if (consents !== undefined) {
      updated.consents = await this.repository.upsertConsents(
        id,
        existing.organizationId,
        consents,
        context.userId
      );
      if (this.auditService) {
        try {
          await this.auditService.logAccess({
            clientId: id,
            accessedBy: context.userId,
            accessType: 'UPDATE',
            accessTimestamp: new Date(),
            accessReason: 'Client intake consents recorded',
          });
        } catch (error) {
          console.error('Failed to write consent audit log:', error);
        }
      }
    } else {
      updated.consents = await this.repository.getConsentsByClientId?.(id);
    }

    if (
      updates.status &&
      updates.status !== existing.status &&
      this.portalAccessHook
    ) {
      await this.portalAccessHook.handleClientStatusChange(
        id,
        existing.status as CoreClientStatus,
        updates.status as CoreClientStatus,
        context
      );
    }

    // Invalidate cache
    const cache = getCacheService();
    await cache.delPattern(CacheKeys.patterns.client(id));
    await cache.del(CacheKeys.clientsByOrganization(existing.organizationId));

    return updated;
  }

  /**
   * Update client (partial PATCH)
   */
  async updateClient(
    id: string,
    updates: UpdateClientInput,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    // Verify client exists (internal existence check, not a PHI read — skip audit log)
    const existing = await this.getClientById(id, context, true);

    // Defense-in-depth: only administrators can manually change client status.
    // Non-admins (e.g. COORDINATOR) may only trigger the intake auto-promotion (PENDING_INTAKE -> ACTIVE).
    this.enforceStatusUpdatePermission(existing.status, updates.status, context);

    // Validate updates
    const validation = this.validator.validateUpdate(updates);
    if (!validation.success) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(errorDetails ? `Invalid update data: ${errorDetails}` : 'Invalid update data', {
        errors: validation.errors,
      });
    }

    return await this.applyClientUpdate(id, existing, updates, context);
  }

  /**
   * Replace client (full PUT update — requires required client fields and >= 1 emergency contact)
   */
  async replaceClient(
    id: string,
    updates: UpdateClientInput,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    const existing = await this.getClientById(id, context, true);
    this.enforceStatusUpdatePermission(existing.status, updates.status, context);

    const validation = this.validator.validateFullUpdate(updates);
    if (!validation.success) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(errorDetails ? `Invalid update data: ${errorDetails}` : 'Invalid update data', {
        errors: validation.errors,
      });
    }

    return await this.applyClientUpdate(id, existing, updates, context);
  }

  /**
   * Delete (soft delete) client
   */
  async deleteClient(id: string, context: UserContext): Promise<void> {
    this.permissionService.requirePermission(context, 'clients:delete');

    // Verify client exists (internal existence check, not a PHI read — skip audit log)
    const client = await this.getClientById(id, context, true);

    // Revoke family portal access before the soft delete (same contract as a
    // DISCHARGED status change), so a deleted client leaves no live family logins.
    if (this.portalAccessHook) {
      await this.portalAccessHook.handleClientStatusChange(
        id,
        client.status as CoreClientStatus,
        'DISCHARGED',
        context
      );
    }

    await this.repository.delete(id, context);

    // Invalidate cache
    const cache = getCacheService();
    await cache.delPattern(CacheKeys.patterns.client(id));
    await cache.del(CacheKeys.clientsByOrganization(client.organizationId));
  }

  /**
   * Search clients
   */
  async searchClients(
    filters: ClientSearchFilters,
    pagination: { page: number; limit: number },
    context: UserContext
  ): Promise<PaginatedResult<Client>> {
    this.permissionService.requirePermission(context, 'clients:read');

    if (this.isClientSelfScoped(context)) {
      // CLIENT users never run org-wide searches: return only their own record.
      const own = await this.getClientById(context.directClientId ?? '', context);
      return {
        items: [own],
        total: 1,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: 1,
      };
    }

    // Apply organizational scope to filters
    if (!context.roles.includes('SUPER_ADMIN')) {
      // Only apply organizationId filter if the user has an organization assigned
      // This allows caregivers without an org assignment to see all clients (useful for demos)
      // and prevents filtering by empty/undefined organizationId which would return no results
      if (context.organizationId && context.organizationId !== '') {
        filters.organizationId = context.organizationId;
      }

      // Branch-level filtering for branch admins only
      // Caregivers can see clients across all branches in their organization
      // as they may be assigned to clients in multiple branches
      if (
        context.roles.includes('BRANCH_ADMIN') &&
        context.branchIds.length > 0
      ) {
        if (context.branchIds[0] !== undefined) {
          filters.branchId = context.branchIds[0]; // Simplified: use first branch
        }
      }
    }

    const result = await this.repository.search(filters, pagination);

    return {
      ...result,
      items: result.items.map((client) => this.filterSensitiveData(client, context)),
    };
  }

  /**
   * Get clients by branch
   */
  async getClientsByBranch(
    branchId: string,
    context: UserContext,
    activeOnly: boolean = true
  ): Promise<Client[]> {
    this.permissionService.requirePermission(context, 'clients:read');
    if (this.isClientSelfScoped(context)) {
      throw new PermissionError('Client portal users cannot list clients by branch');
    }

    // Check branch access
    if (
      !context.roles.includes('SUPER_ADMIN') &&
      !context.branchIds.includes(branchId)
    ) {
      throw new PermissionError('No access to this branch');
    }

    const clients = await this.repository.findByBranch(branchId, activeOnly);
    return clients
      .filter((c) => context.roles.includes('SUPER_ADMIN') || !context.organizationId || c.organizationId === context.organizationId)
      .map((c) => this.filterSensitiveData(c, context));
  }

  /**
   * Add emergency contact
   */
  async addEmergencyContact(
    clientId: string,
    contact: CreateEmergencyContactInput,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    const validation = this.validator.validateEmergencyContact(contact);
    if (!validation.success) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(
        errorDetails ? `Invalid emergency contact: ${errorDetails}` : 'Invalid emergency contact',
        { errors: validation.errors }
      );
    }

    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);
    const existingContacts = client.emergencyContacts ?? [];
    const newContact = this.normalizeEmergencyContact(contact, existingContacts.length === 0);

    const updatedExisting = newContact.isPrimary
      ? existingContacts.map((existing) => ({ ...existing, isPrimary: false }))
      : existingContacts;

    const emergencyContacts = [...updatedExisting, newContact];

    return await this.updateClient(
      clientId,
      { emergencyContacts },
      context
    );
  }

  /**
   * Update emergency contact
   */
  async updateEmergencyContact(
    clientId: string,
    contactId: string,
    updates: UpdateEmergencyContactInput,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);
    const existingContacts = client.emergencyContacts ?? [];

    const targetIndex = existingContacts.findIndex((c) => c.id === contactId);
    if (targetIndex === -1) {
      throw new NotFoundError('Emergency contact');
    }

    const targetContact = existingContacts[targetIndex]!;
    const mergedPhone: Phone = updates.phone
      ? {
          number: updates.phone.number ?? targetContact.phone?.number ?? '',
          type: updates.phone.type ?? targetContact.phone?.type ?? 'MOBILE',
          canReceiveSMS: updates.phone.canReceiveSMS ?? targetContact.phone?.canReceiveSMS ?? false,
        }
      : targetContact.phone;

    const mergedAlternatePhone =
      updates.alternatePhone !== undefined
        ? {
            number: updates.alternatePhone.number ?? targetContact.alternatePhone?.number ?? '',
            type: updates.alternatePhone.type ?? targetContact.alternatePhone?.type ?? 'MOBILE',
            canReceiveSMS:
              updates.alternatePhone.canReceiveSMS ??
              targetContact.alternatePhone?.canReceiveSMS ??
              false,
          }
        : targetContact.alternatePhone;

    const mergedCandidate = {
      ...targetContact,
      ...updates,
      id: targetContact.id,
      phone: mergedPhone,
      ...(mergedAlternatePhone !== undefined ? { alternatePhone: mergedAlternatePhone } : {}),
    };

    const validation = this.validator.validateEmergencyContact(mergedCandidate);
    if (!validation.success) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(
        errorDetails ? `Invalid emergency contact: ${errorDetails}` : 'Invalid emergency contact',
        { errors: validation.errors }
      );
    }

    const normalizedUpdated = this.normalizeEmergencyContact(
      mergedCandidate,
      targetContact.isPrimary
    );

    const emergencyContacts = existingContacts.map((contact, idx) => {
      if (idx === targetIndex) {
        return normalizedUpdated;
      }
      return updates.isPrimary === true ? { ...contact, isPrimary: false } : contact;
    });

    return await this.updateClient(
      clientId,
      { emergencyContacts },
      context
    );
  }

  /**
   * Remove emergency contact
   */
  async removeEmergencyContact(
    clientId: string,
    contactId: string,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);
    const existingContacts = client.emergencyContacts ?? [];

    const target = existingContacts.find((contact) => contact.id === contactId);
    if (!target) {
      throw new NotFoundError('Emergency contact');
    }

    const remaining = existingContacts.filter(
      (contact) => contact.id !== contactId
    );

    if (remaining.length === 0) {
      throw new ValidationError(
        'At least one emergency contact is required on a client record'
      );
    }

    if (target.isPrimary && !remaining.some((contact) => contact.isPrimary)) {
      remaining[0] = { ...remaining[0]!, isPrimary: true };
    }

    return await this.updateClient(
      clientId,
      { emergencyContacts: remaining },
      context
    );
  }

  /**
   * Add risk flag
   */
  async addRiskFlag(
    clientId: string,
    riskFlag: Omit<import('../types/client').RiskFlag, 'id'>,
    context: UserContext
  ): Promise<Client> {
    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);

    const newFlag = {
      ...riskFlag,
      id: uuidv4(),
      identifiedDate: new Date(),
    };

    const riskFlags = [...client.riskFlags, newFlag];

    return await this.updateClient(clientId, { riskFlags }, context);
  }

  /**
   * Resolve risk flag
   */
  async resolveRiskFlag(
    clientId: string,
    flagId: string,
    context: UserContext
  ): Promise<Client> {
    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);

    const riskFlags = client.riskFlags.map((flag) =>
      flag.id === flagId ? { ...flag, resolvedDate: new Date() } : flag
    );

    return await this.updateClient(clientId, { riskFlags }, context);
  }

  /**
   * Update client status
   */
  async updateClientStatus(
    clientId: string,
    status: import('../types/client').ClientStatus,
    context: UserContext,
    reason?: string
  ): Promise<Client> {
    const isAdmin = context.roles.some((r) => (ADMIN_ROLES as readonly string[]).includes(r));
    if (!isAdmin) {
      throw new PermissionError('Only administrators can manually update client status');
    }

    if (
      typeof status !== 'string' ||
      !(MANUALLY_SELECTABLE_CLIENT_STATUSES as readonly string[]).includes(status)
    ) {
      throw new ValidationError(
        `Invalid client status. Allowed values: ${MANUALLY_SELECTABLE_CLIENT_STATUSES.join(', ')}`
      );
    }

    let trimmedReason: string | undefined;
    if (reason !== undefined) {
      if (typeof reason !== 'string') {
        throw new ValidationError('Reason must be a string');
      }
      trimmedReason = reason.trim();
      if (trimmedReason.length > 500) {
        throw new ValidationError('Reason must be 500 characters or fewer');
      }
    }

    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);

    const updates: UpdateClientInput = { status };

    if (status === 'DISCHARGED') {
      updates.dischargeDate = new Date();
      if (trimmedReason) {
        updates.dischargeReason = trimmedReason;
        updates.notes = client.notes
          ? `${client.notes}\n\nDischarged: ${trimmedReason}`
          : `Discharged: ${trimmedReason}`;
      }
    }

    return await this.updateClient(clientId, updates, context);
  }

  /**
   * Generate unique client number
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private async generateClientNumber(_organizationId: string): Promise<string> {
    // Simple implementation: timestamp-based
    // Production would use a more sophisticated approach
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `CL-${timestamp}-${random}`;
  }

  /**
   * Get audit trail for a client
   * Requires auditor role or compliance permissions
   */
  async getClientAuditTrail(
    clientId: string,
    query: Omit<AuditQuery, 'clientId'>,
    context: UserContext
  ): Promise<AuditReport> {
    // Require elevated permissions for audit access
    this.permissionService.requirePermission(context, 'clients:audit');

    // Verify client exists and check access. This is an auditor inspecting
    // compliance records, not a clinical PHI read — and logging a VIEW here would
    // be confusing self-referential noise inside the very audit trail being
    // inspected — so skip the audit log for this existence check.
    await this.getClientById(clientId, context, true);

    // Check if audit service is available
    if (!this.auditService) {
      throw new Error('Audit service not configured');
    }

    // Query audit log
    const auditReport = await this.auditService.queryAuditLog({
      ...query,
      clientId,
    });

    return auditReport;
  }

  /**
   * Manually geocode a client's address
   * Useful for re-geocoding failed addresses or updating old coordinates
   */
  async geocodeClientAddress(
    clientId: string,
    context: UserContext
  ): Promise<Client> {
    this.permissionService.requirePermission(context, 'clients:update');

    // Internal existence check feeding a mutation, not a standalone PHI read — skip audit log
    const client = await this.getClientById(clientId, context, true);

    if (!client.primaryAddress) {
      throw new ValidationError('Client has no address to geocode');
    }

    try {
      const geocoded = await this.geocodingService.geocodeAddress(client.primaryAddress);

      const updates: Partial<Client> = {};
      if (geocoded) {
        updates.coordinates = {
          lat: geocoded.latitude,
          lng: geocoded.longitude
        };
        updates.geocodingConfidence = geocoded.confidence;
        updates.geocodedAt = new Date();
        updates.geocodingFailed = false;
      } else {
        updates.geocodingFailed = true;
        throw new ValidationError('Failed to geocode address');
      }

      const updated = await this.repository.update(clientId, updates as UpdateClientInput, context);
      return updated;
    } catch (error) {
      console.error('Manual geocoding error:', error);
      // Mark as failed and re-throw
      await this.repository.update(
        clientId,
        { geocodingFailed: true } as UpdateClientInput,
        context
      );
      throw error;
    }
  }

  /**
   * Check organizational access
   */
  /**
   * A user whose ONLY role is CLIENT is a self-service portal user and may see
   * nothing but the client record linked to them (HIPAA minimum necessary).
   */
  private isClientSelfScoped(context: UserContext): boolean {
    return context.roles.includes('CLIENT') && context.roles.every((r) => r === 'CLIENT');
  }

  /**
   * Fail closed: a self-scoped user without a directClientId, or asking for any
   * other client id, gets 404 (indistinguishable from a nonexistent record).
   */
  private enforceClientSelfScope(clientId: string, context: UserContext): void {
    if (!this.isClientSelfScoped(context)) {
      return;
    }
    if (context.directClientId === undefined || context.directClientId === '' || context.directClientId !== clientId) {
      throw new NotFoundError(`Client not found: ${clientId}`);
    }
  }

  private checkOrganizationalAccess(
    client: Client,
    context: UserContext
  ): void {
    if (context.roles.includes('SUPER_ADMIN')) {
      return;
    }

    if (client.organizationId !== context.organizationId) {
      throw new PermissionError('No access to this organization');
    }

    if (
      context.branchIds.length > 0 &&
      !context.branchIds.includes(client.branchId)
    ) {
      throw new PermissionError('No access to this branch');
    }
  }

  /**
   * Filter sensitive PHI/financial fields based on HIPAA Minimum Necessary principle (§164.502(b)).
   * Strips ssn, insurance, and fundingSources for roles that do not require financial/SSN access
   * (such as CAREGIVER, FAMILY, READ_ONLY, SCHEDULER).
   */
  public filterSensitiveData(
    client: Client,
    context: UserContext
  ): Client {
    const canViewSSN =
      context.roles.includes('SUPER_ADMIN') ||
      context.roles.includes('ORG_ADMIN') ||
      context.roles.includes('ADMIN') ||
      context.roles.includes('BRANCH_ADMIN') ||
      context.roles.includes('BILLING') ||
      context.roles.includes('AUDITOR') ||
      context.permissions.includes('clients:read:ssn') ||
      context.permissions.includes('clients:*') ||
      context.permissions.includes('*:*') ||
      context.permissions.includes('*');

    const canViewFinancial =
      canViewSSN ||
      context.roles.includes('COORDINATOR') ||
      context.roles.includes('NURSE') ||
      context.roles.includes('NURSE_RN') ||
      context.roles.includes('NURSE_LPN') ||
      context.roles.includes('CLINICAL') ||
      context.permissions.includes('billing:read') ||
      context.permissions.includes('billing:*');

    if (canViewSSN && canViewFinancial) {
      return client;
    }

    const filtered: Client = { ...client };
    if (!canViewSSN) {
      delete filtered.ssn;
    }
    if (!canViewFinancial) {
      delete filtered.insurance;
      delete filtered.fundingSources;
    }

    return filtered;
  }

  /**
   * List all branches for organization (or auto-create default if none exists)
   */
  async listBranches(
    organizationId: string,
    userId: string
  ): Promise<Array<{ id: string; name: string; code?: string; status?: string }>> {
    let branches = await this.repository.listBranchesByOrganization(organizationId);
    if (branches.length === 0) {
      await this.repository.getOrCreateDefaultBranchId(organizationId, userId);
      branches = await this.repository.listBranchesByOrganization(organizationId);
    }
    return branches;
  }

  /**
   * List important notes on a client file (internal staff only; denied for FAMILY/CLIENT roles)
   */
  async listImportantNotes(
    clientId: string,
    context: UserContext
  ): Promise<ClientImportantNote[]> {
    this.permissionService.requirePermission(context, 'clients:read');

    if (isFamilyOrClientOnly(context)) {
      throw new PermissionError('Family and client portal users cannot access internal client notes');
    }

    const client = await this.getClientById(clientId, context, true);
    const notes = await this.repository.listImportantNotes(clientId, client.organizationId);

    if (this.auditService) {
      await this.auditService.logAccess({
        clientId,
        accessedBy: context.userId,
        accessType: 'VIEW',
        accessTimestamp: new Date(),
        accessReason: 'Viewed client important notes',
      });
    }

    return notes;
  }

  /**
   * Add a new important note on a client file
   */
  async addImportantNote(
    clientId: string,
    input: CreateClientImportantNoteInput,
    context: UserContext
  ): Promise<ClientImportantNote> {
    this.permissionService.requirePermission(context, 'clients:update');

    if (isFamilyOrClientOnly(context)) {
      throw new PermissionError('Family and client portal users cannot access internal client notes');
    }

    const validation = this.validator.validateImportantNote(input);
    if (!validation.success || !validation.data) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(
        errorDetails ? `Invalid important note: ${errorDetails}` : 'Invalid important note',
        { errors: validation.errors }
      );
    }

    const client = await this.getClientById(clientId, context, true);
    const note = await this.repository.createImportantNote(
      clientId,
      client.organizationId,
      validation.data.content,
      context.userId
    );

    if (this.auditService) {
      await this.auditService.logAccess({
        clientId,
        accessedBy: context.userId,
        accessType: 'CREATE',
        accessTimestamp: new Date(),
        accessReason: 'Added important note on client file',
      });
    }

    return note;
  }

  /**
   * Update an existing important note on a client file
   */
  async updateImportantNote(
    clientId: string,
    noteId: string,
    input: UpdateClientImportantNoteInput,
    context: UserContext
  ): Promise<ClientImportantNote> {
    this.permissionService.requirePermission(context, 'clients:update');

    if (isFamilyOrClientOnly(context)) {
      throw new PermissionError('Family and client portal users cannot access internal client notes');
    }

    const validation = this.validator.validateImportantNote(input);
    if (!validation.success || !validation.data) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(
        errorDetails ? `Invalid important note: ${errorDetails}` : 'Invalid important note',
        { errors: validation.errors }
      );
    }

    const client = await this.getClientById(clientId, context, true);
    const updated = await this.repository.updateImportantNote(
      clientId,
      client.organizationId,
      noteId,
      validation.data.content,
      context.userId
    );

    if (!updated) {
      throw new NotFoundError('Important note');
    }

    if (this.auditService) {
      await this.auditService.logAccess({
        clientId,
        accessedBy: context.userId,
        accessType: 'UPDATE',
        accessTimestamp: new Date(),
        accessReason: 'Updated important note on client file',
      });
    }

    return updated;
  }

  /**
   * Read reference-only preferred schedule for a client (CLI-06).
   */
  async getPreferredSchedule(
    clientId: string,
    context: UserContext
  ): Promise<ClientPreferredSchedule> {
    this.permissionService.requirePermission(context, 'clients:read');

    const client = await this.getClientById(clientId, context, true);
    const schedule = await this.repository.getPreferredSchedule(
      clientId,
      client.organizationId
    );
    if (this.auditService) {
      await this.auditService.logAccess({
        clientId,
        accessedBy: context.userId,
        accessType: 'VIEW',
        accessTimestamp: new Date(),
        accessReason: 'Viewed preferred schedule on client file',
      });
    }
    return schedule ?? { windows: [] };
  }

  /**
   * Save reference-only preferred schedule on a client record (CLI-06).
   * Explicitly does NOT create visits or service patterns (preserves wdvf3add1a).
   */
  async updatePreferredSchedule(
    clientId: string,
    input: UpdateClientPreferredScheduleInput,
    context: UserContext
  ): Promise<ClientPreferredSchedule> {
    this.permissionService.requirePermission(context, 'clients:update');

    if (isFamilyOrClientOnly(context)) {
      throw new PermissionError('Family and client portal users cannot modify client preferred schedule');
    }

    const validation = this.validator.validatePreferredSchedule(input);
    if (!validation.success || !validation.data) {
      const errorDetails = validation.errors?.map((e) => e.message).join('; ');
      throw new ValidationError(
        errorDetails
          ? `Invalid preferred schedule: ${errorDetails}`
          : 'Invalid preferred schedule',
        { errors: validation.errors }
      );
    }

    const client = await this.getClientById(clientId, context, true);
    const payload: ClientPreferredSchedule = {
      windows: validation.data.windows,
      ...(validation.data.notes !== undefined ? { notes: validation.data.notes } : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: context.userId,
    };

    const updated = await this.repository.updatePreferredSchedule(
      clientId,
      client.organizationId,
      payload
    );

    if (!updated) {
      throw new NotFoundError('Client');
    }

    if (this.auditService) {
      await this.auditService.logAccess({
        clientId,
        accessedBy: context.userId,
        accessType: 'UPDATE',
        accessTimestamp: new Date(),
        accessReason: 'Updated preferred schedule on client file (reference only)',
      });
    }

    return updated;
  }
}
