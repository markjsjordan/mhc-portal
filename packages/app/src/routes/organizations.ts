/**
 * Organization Management Routes
 * 
 * Handles multi-tenant organization registration and team invitations
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  OrganizationService,
  SignupService,
  Database,
  CreateOrganizationRequest,
  CreateInviteRequest,
  AcceptInviteRequest,
  ValidationError,
  ConflictError,
  NotFoundError,
  ADMIN_ROLES,
  AuthMiddleware,
  DemoDataService,
  SeedNotAllowedError,
  AuditService,
  UserContext,
  PermissionService,
  getPermissionService,
  getCacheService,
  CacheKeys,
  SECTIONS,
  SectionAccessService,
  PortalAccessService,
  PermissionError,
  resolvePortalLinks,
  deriveRoles,
} from '@folkcare/core';

export function createOrganizationRouter(db: Database): Router {
  const router = Router();
  const organizationService = new OrganizationService(db);
  const signupService = new SignupService(db);
  const authMiddleware = new AuthMiddleware(db);
  const demoDataService = new DemoDataService(db);
  const auditService = new AuditService(db);
  const sectionAccessService = new SectionAccessService(db, auditService, getPermissionService());

  /**
   * @openapi
   * /api/signup:
   *   post:
   *     tags:
   *       - Signup
   *     summary: Public organization signup
   *     description: Register a new organization with trial subscription
   *     security: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - organizationName
   *               - organizationEmail
   *               - stateCode
   *               - adminFirstName
   *               - adminLastName
   *               - adminEmail
   *               - adminPassword
   *             properties:
   *               organizationName:
   *                 type: string
   *                 example: "Acme Home Care"
   *               organizationEmail:
   *                 type: string
   *                 format: email
   *                 example: "contact@acmehomecare.com"
   *               organizationPhone:
   *                 type: string
   *                 example: "+1-555-123-4567"
   *               stateCode:
   *                 type: string
   *                 example: "TX"
   *               adminFirstName:
   *                 type: string
   *                 example: "John"
   *               adminLastName:
   *                 type: string
   *                 example: "Doe"
   *               adminEmail:
   *                 type: string
   *                 format: email
   *                 example: "john@acmehomecare.com"
   *               adminPassword:
   *                 type: string
   *                 format: password
   *                 minLength: 8
   *               adminPhone:
   *                 type: string
   *                 example: "+1-555-987-6543"
   *               planName:
   *                 type: string
   *                 enum: [STARTER, PROFESSIONAL, ENTERPRISE]
   *                 default: STARTER
   *     responses:
   *       201:
   *         description: Organization created successfully with trial subscription
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: object
   *                   properties:
   *                     organizationId:
   *                       type: string
   *                       format: uuid
   *                     adminUserId:
   *                       type: string
   *                       format: uuid
   *                     subscriptionId:
   *                       type: string
   *                       format: uuid
   *                     message:
   *                       type: string
   *       400:
   *         description: Invalid input
   *       409:
   *         description: Organization or email already exists
   *       500:
   *         description: Server error
   */
  router.post('/signup', async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await signupService.registerOrganization(req.body);
      
      res.status(201).json({
        success: true,
        data: {
          organizationId: result.organizationId,
          adminUserId: result.adminUserId,
          subscriptionId: result.subscriptionId,
          message: result.message,
          // Include user and tokens for auto-login
          user: result.user,
          tokens: result.tokens,
        },
      });
    } catch (error) {
      if (error instanceof ValidationError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof ConflictError) {
        res.status(409).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('[Signup] Registration error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to register organization',
      });
    }
  });

  /**
   * @openapi
   * /api/organizations/register:
   *   post:
   *     tags:
   *       - Organizations
   *     summary: Register new organization
   *     description: Register a new organization with initial admin user
   *     security: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - name
   *               - adminEmail
   *               - adminPassword
   *             properties:
   *               name:
   *                 type: string
   *                 description: Organization name
   *                 example: Acme Home Care
   *               adminEmail:
   *                 type: string
   *                 format: email
   *                 description: Admin user email
   *                 example: admin@acmehomecare.com
   *               adminPassword:
   *                 type: string
   *                 format: password
   *                 description: Admin user password
   *               adminFirstName:
   *                 type: string
   *                 description: Admin first name
   *               adminLastName:
   *                 type: string
   *                 description: Admin last name
   *     responses:
   *       201:
   *         description: Organization registered successfully
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: object
   *                   properties:
   *                     organization:
   *                       type: object
   *                     adminUserId:
   *                       type: string
   *                       format: uuid
   *       400:
   *         description: Invalid input
   *       409:
   *         description: Organization or email already exists
   *       500:
   *         description: Server error
   */
  router.post('/organizations/register', async (req: Request, res: Response): Promise<void> => {
    try {
      const request: CreateOrganizationRequest = req.body;

      const result = await organizationService.registerOrganization(request);

      res.status(201).json({
        success: true,
        data: {
          organization: result.organization,
          adminUserId: result.adminUserId,
        },
      });
    } catch (error) {
      if (error instanceof ValidationError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof ConflictError) {
        res.status(409).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('Organization registration error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to register organization',
      });
    }
  });

  /**
   * @openapi
   * /api/organizations/{id}:
   *   get:
   *     tags:
   *       - Organizations
   *     summary: Get organization by ID
   *     description: Retrieve organization details by unique identifier
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Organization UUID
   *     responses:
   *       200:
   *         description: Organization found
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: object
   *       401:
   *         description: Not authenticated
   *       403:
   *         description: Access denied to different organization
   *       404:
   *         description: Organization not found
   *       500:
   *         description: Server error
   */
  router.get('/organizations/:id', 
    authMiddleware.requireAuth, 
    authMiddleware.requireSameOrganization('id'), 
    async (req: Request, res: Response): Promise<void> => {
      try {
        const id = req.params['id'];
        if (id === undefined || id.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const organization = await organizationService.getOrganizationById(id);

        res.json({
          success: true,
          data: organization,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Get organization error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve organization',
        });
      }
    }
  );

  /**
   * @openapi
   * /api/organizations/{id}:
   *   put:
   *     tags:
   *       - Organizations
   *     summary: Update organization profile
   *     description: Update organization details (for onboarding and settings)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Organization UUID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name:
   *                 type: string
   *               legalName:
   *                 type: string
   *               taxId:
   *                 type: string
   *               licenseNumber:
   *                 type: string
   *               phone:
   *                 type: string
   *               email:
   *                 type: string
   *               website:
   *                 type: string
   *               primaryAddress:
   *                 type: object
   *                 properties:
   *                   street1:
   *                     type: string
   *                   street2:
   *                     type: string
   *                   city:
   *                     type: string
   *                   state:
   *                     type: string
   *                   zipCode:
   *                     type: string
   *                   country:
   *                     type: string
   *     responses:
   *       200:
   *         description: Organization updated successfully
   *       400:
   *         description: Invalid input
   *       401:
   *         description: Not authenticated
   *       403:
   *         description: Access denied
   *       404:
   *         description: Organization not found
   */
  router.put('/organizations/:id',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole(['SUPER_ADMIN', 'ORG_ADMIN']),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const id = req.params['id'];
        if (id === undefined || id.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const userId = (req as { user?: { userId?: string } }).user?.userId;
        if (userId === undefined) {
          res.status(401).json({
            success: false,
            error: 'User not authenticated',
          });
          return;
        }

        // Validate settings if provided
        const updateOrgSchema = z.object({
          name: z.string().optional(),
          legalName: z.string().nullable().optional(),
          taxId: z.string().nullable().optional(),
          licenseNumber: z.string().nullable().optional(),
          phone: z.string().nullable().optional(),
          email: z.string().email().optional(),
          website: z.string().nullable().optional(),
          primaryAddress: z.any().optional(),
          billingAddress: z.any().nullable().optional(),
          settings: z.object({
            timezone: z.string().optional(),
            dateFormat: z.string().optional(),
            currency: z.string().optional(),
            features: z.array(z.string()).optional(),
            evv: z.object({
              locationRequired: z.boolean().optional(),
            }).passthrough().optional(),
          }).passthrough().optional(),
        }).passthrough();

        const parseResult = updateOrgSchema.safeParse(req.body);
        if (!parseResult.success) {
          res.status(400).json({
            success: false,
            error: 'Validation error: ' + parseResult.error.message,
          });
          return;
        }

        const userContext: UserContext = {
          userId,
          organizationId: id,
          roles: req.user?.roles ?? [],
          permissions: req.user?.permissions ?? [],
          branchIds: req.user?.branchIds ?? [],
        };

        const existingOrg = await organizationService.getOrganizationById(id);
        const existingSettings = existingOrg.settings as Record<string, unknown> | undefined;
        const existingEvv = existingSettings?.['evv'] as Record<string, unknown> | undefined;
        const oldLocationRequired = existingEvv?.['locationRequired'];
        const newLocationRequired = req.body.settings?.evv?.locationRequired;

        // If toggling evv.locationRequired, gate on admin:state-config permission
        if (newLocationRequired !== undefined) {
          const permissionService = getPermissionService();
          const hasStateConfigPerm = permissionService.hasPermission(userContext, 'admin:state-config');
          if (!hasStateConfigPerm) {
            res.status(403).json({
              success: false,
              error: 'Forbidden: admin:state-config permission required to modify evv.locationRequired',
            });
            return;
          }
        }

        const organization = await organizationService.updateOrganization(
          id,
          req.body,
          userId
        );

        if (newLocationRequired !== undefined && newLocationRequired !== oldLocationRequired) {
          await auditService.logEvent(userContext, {
            eventType: 'CONFIGURATION',
            resource: 'organization',
            resourceId: id,
            action: 'UPDATE_ORGANIZATION_EVV_LOCATION_POLICY',
            result: 'SUCCESS',
            metadata: {
              organizationId: id,
              oldValue: oldLocationRequired,
              newValue: newLocationRequired,
              timestamp: new Date().toISOString(),
            },
          });

          // Invalidate cache
          try {
            const cache = getCacheService();
            await cache.del(CacheKeys.evvLocationPolicy(id));
          } catch (cacheErr) {
            console.error('Failed to invalidate evv location policy cache:', cacheErr);
          }
        }

        res.json({
          success: true,
          data: organization,
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(400).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Update organization error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to update organization',
        });
      }
    }
  );

  /**
   * POST /api/organizations/:id/invitations
   * Create a new team member invitation
   */
  router.post('/organizations/:id/invitations', 
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }
        
        // Check user has permission to invite members
        const userRoles = req.user?.roles ?? [];
        if (
          !userRoles.includes('ORG_ADMIN') &&
          !userRoles.includes('BRANCH_ADMIN') &&
          !userRoles.includes('SUPER_ADMIN') &&
          !userRoles.includes('ADMIN')
        ) {
          res.status(403).json({
            success: false,
            error: 'You do not have permission to invite team members',
            code: 'INSUFFICIENT_PERMISSIONS',
          });
          return;
        }
        
        const request: CreateInviteRequest = req.body;
        
        // Use authenticated user ID from JWT
        const createdBy = req.user!.userId;

        const invitation = await organizationService.createInvitation(
          organizationId,
          request,
          createdBy
        );

        res.status(201).json({
          success: true,
          data: invitation,
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(400).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof ConflictError) {
          res.status(409).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Create invitation error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to create invitation',
        });
      }
    }
  );

  /**
   * GET /api/organizations/:id/invitations
   * List all invitations for an organization
   */
  router.get('/organizations/:id/invitations', 
    authMiddleware.requireAuth,
    authMiddleware.requireRole([...ADMIN_ROLES]),
    authMiddleware.requireSameOrganization('id'),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const invitations = await organizationService.getOrganizationInvitations(
          organizationId
        );

        res.json({
          success: true,
          data: invitations,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Get invitations error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve invitations',
        });
      }
    }
  );

  /**
   * GET /api/organizations/:id/users
   * List all users/team members for an organization (Settings > Team)
   */
  router.get('/organizations/:id/users',
    authMiddleware.requireAuth,
    authMiddleware.requireRole([...ADMIN_ROLES]),
    authMiddleware.requireSameOrganization('id'),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const users = await organizationService.getOrganizationUsers(organizationId);

        // Batch query active caregiver links and active family client counts
        const userIds = users.map((u) => u.id);
        const caregiverMap = new Map<string, { id: string; firstName: string | null; lastName: string | null }>();
        const familyCountMap = new Map<string, number>();

        if (userIds.length > 0) {
          const cgRes = await db.query<{
            id: string;
            user_id: string;
            first_name: string | null;
            last_name: string | null;
          }>(
            `SELECT id, user_id, first_name, last_name FROM caregivers
             WHERE user_id = ANY($1) AND portal_access_status = 'ACTIVE' AND deleted_at IS NULL`,
            [userIds]
          );
          for (const row of cgRes.rows) {
            caregiverMap.set(row.user_id, {
              id: row.id,
              firstName: row.first_name,
              lastName: row.last_name,
            });
          }

          const fmRes = await db.query<{ user_id: string; client_count: string | number }>(
            `SELECT user_id, COUNT(DISTINCT client_id) as client_count
             FROM family_members
             WHERE user_id = ANY($1) AND portal_access_status = 'ACTIVE'
             GROUP BY user_id`,
            [userIds]
          );
          for (const row of fmRes.rows) {
            familyCountMap.set(row.user_id, Number(row.client_count));
          }
        }

        const enrichedUsers = users.map((u) => {
          const linkedCaregiver = caregiverMap.get(u.id);
          const caregiverFirstName = linkedCaregiver?.firstName?.trim();
          const caregiverLastName = linkedCaregiver?.lastName?.trim();
          return {
            ...u,
            firstName: caregiverFirstName || u.firstName,
            lastName: caregiverLastName || u.lastName,
            linkedCaregiverId: linkedCaregiver?.id ?? null,
            linkedFamilyClientCount: familyCountMap.get(u.id) ?? 0,
          };
        });

        res.json({
          success: true,
          data: enrichedUsers,
        });
      } catch (error) {
        console.error('Get organization users error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve team members',
        });
      }
    }
  );

  /**
   * GET /api/organizations/:id/staff-options
   * Narrow staff picker list ({ id, firstName, lastName }) for care-plan & messaging consumers.
   */
  router.get('/organizations/:id/staff-options',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const userContext = req.userContext ?? (req.user as UserContext | undefined);
        if (!userContext) {
          res.status(401).json({
            success: false,
            error: 'Authentication required',
            code: 'AUTHENTICATION_REQUIRED',
          });
          return;
        }

        const options = await organizationService.getStaffOptions(organizationId, userContext);
        res.json({
          success: true,
          data: options,
        });
      } catch (error) {
        if (error instanceof PermissionError) {
          const userContext = req.userContext ?? (req.user as UserContext | undefined);
          if (userContext) {
            await auditService.logEvent(userContext, {
              eventType: 'SECURITY',
              resource: 'organization_staff_options',
              resourceId: req.params['id'] ?? 'unknown',
              action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
              result: 'FAILURE',
              metadata: { error: error.message },
            });
          }
          res.status(403).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }
        console.error('Get organization staff options error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve staff options',
        });
      }
    }
  );

  /**
   * PUT /api/organizations/:id/users/:userId
   * Update a team member's information and roles
   */
  router.put('/organizations/:id/users/:userId',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const userId = req.params['userId'];
        if (organizationId === undefined || organizationId.length === 0 || userId === undefined || userId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID and User ID are required',
          });
          return;
        }

        const { firstName, lastName, email, roles } = req.body;
        const currentUserId = req.user?.userId ?? '00000000-0000-0000-0000-000000000000';

        const updatedUser = await organizationService.updateOrganizationUser(
          organizationId,
          userId,
          { firstName, lastName, email, roles },
          currentUserId
        );

        res.json({
          success: true,
          data: updatedUser,
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(400).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
          });
          return;
        }

        console.error('Update organization user error:', error);
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Failed to update team member',
        });
      }
    }
  );

  /**
   * POST /api/organizations/:id/users/:userId/deactivate
   * Deactivate a team member (admin-only)
   */
  router.post('/organizations/:id/users/:userId/deactivate',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const userId = req.params['userId'];
        if (organizationId === undefined || organizationId.length === 0 || userId === undefined || userId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID and User ID are required',
          });
          return;
        }

        const userRoles = req.user?.roles ?? [];
        if (
          !userRoles.includes('ORG_ADMIN') &&
          !userRoles.includes('BRANCH_ADMIN') &&
          !userRoles.includes('SUPER_ADMIN') &&
          !userRoles.includes('ADMIN')
        ) {
          res.status(403).json({
            success: false,
            error: 'Insufficient permissions',
            code: 'INSUFFICIENT_PERMISSIONS',
          });
          return;
        }

        const currentUserId = req.user?.userId ?? '00000000-0000-0000-0000-000000000000';
        const updatedUser = await organizationService.setOrganizationUserStatus(
          organizationId,
          userId,
          'INACTIVE',
          currentUserId
        );

        const userContext: UserContext = {
          userId: currentUserId,
          organizationId,
          roles: req.user?.roles ?? [],
          permissions: req.user?.permissions ?? [],
          branchIds: req.user?.branchIds ?? [],
        };

        void auditService.logEvent(userContext, {
          eventType: 'DATA_MODIFICATION',
          resource: 'user',
          resourceId: userId,
          action: 'DEACTIVATE_USER',
          result: 'SUCCESS',
          metadata: {
            organizationId,
            userId,
            status: 'INACTIVE',
          },
          ipAddress: req.ip ?? req.socket.remoteAddress,
          userAgent: req.headers['user-agent'],
        }).catch((err) => {
          console.error('Failed to log audit event for user deactivation:', err);
        });

        res.json({
          success: true,
          data: updatedUser,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
          });
          return;
        }

        console.error('Deactivate organization user error:', error);
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Failed to deactivate team member',
        });
      }
    }
  );

  /**
   * Resolve the target user's context (roles/permissions) inside the caller's organization.
   * Returns null when the user does not exist, is deleted, or belongs to another org.
   */
  const loadSectionAccessTarget = async (
    organizationId: string,
    userId: string
  ): Promise<UserContext | null> => {
    const result = await db.query<{
      id: string;
      roles: string[] | null;
      permissions: string[] | null;
      branch_ids: string[] | null;
    }>(
      'SELECT id, roles, permissions, branch_ids FROM users WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
      [userId, organizationId]
    );
    const row = result.rows[0];
    if (row === undefined) {
      return null;
    }
    // Use derived (effective) roles, same two calls login uses, so role defaults match what the user receives
    const links = await resolvePortalLinks(db, row.id);
    return {
      userId: row.id,
      organizationId,
      roles: deriveRoles(row.roles ?? [], links),
      permissions: row.permissions ?? [],
      branchIds: row.branch_ids ?? [],
    };
  };

  const sectionAccessActorContext = (req: Request): UserContext | undefined => {
    if (req.userContext !== undefined) {
      return req.userContext;
    }
    if (req.user === undefined) {
      return undefined;
    }
    return {
      userId: req.user.userId,
      organizationId: req.user.organizationId,
      roles: req.user.roles,
      permissions: req.user.permissions,
      branchIds: Array.isArray(req.user.branchIds) ? req.user.branchIds : [],
    };
  };

  const sectionAccessUpdateSchema = z.object({
    overrides: z
      .array(
        z.object({
          section: z.enum(SECTIONS),
          access: z.enum(['READ', 'WRITE', 'NONE']).nullable(),
        })
      )
      .min(1)
      .max(SECTIONS.length),
  });

  /**
   * GET /api/organizations/:id/users/:userId/section-access
   * Role defaults, per-user overrides and effective section access (SUPER_ADMIN / ORG_ADMIN only)
   */
  router.get('/organizations/:id/users/:userId/section-access',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole(['SUPER_ADMIN', 'ORG_ADMIN']),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const userId = req.params['userId'];
        if (organizationId === undefined || userId === undefined) {
          res.status(400).json({ success: false, error: 'Organization ID and User ID are required' });
          return;
        }
        const target = await loadSectionAccessTarget(organizationId, userId);
        if (target === null) {
          res.status(404).json({ success: false, error: 'User not found' });
          return;
        }
        const data = await sectionAccessService.getEffective(target);
        res.json({ success: true, data });
      } catch (error) {
        console.error('Get section access error:', error);
        res.status(500).json({ success: false, error: 'Failed to load section access' });
      }
    }
  );

  /**
   * PUT /api/organizations/:id/users/:userId/section-access
   * Set (READ|WRITE|NONE) or clear (null) section overrides. Overrides only restrict (SUPER_ADMIN / ORG_ADMIN only)
   */
  router.put('/organizations/:id/users/:userId/section-access',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole(['SUPER_ADMIN', 'ORG_ADMIN']),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const userId = req.params['userId'];
        const actor = sectionAccessActorContext(req);
        if (organizationId === undefined || userId === undefined || actor === undefined) {
          res.status(400).json({ success: false, error: 'Organization ID and User ID are required' });
          return;
        }

        if (actor.userId === userId) {
          res.status(403).json({
            success: false,
            error: 'Administrators cannot change their own section access',
            code: 'SELF_SECTION_ACCESS_EDIT',
          });
          return;
        }

        const parsed = sectionAccessUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            error: 'Invalid section access payload',
            code: 'VALIDATION_ERROR',
            details: parsed.error.issues,
          });
          return;
        }

        const target = await loadSectionAccessTarget(organizationId, userId);
        if (target === null) {
          res.status(404).json({ success: false, error: 'User not found' });
          return;
        }
        if (target.roles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
          res.status(403).json({
            success: false,
            error: 'Only a SUPER_ADMIN can change a SUPER_ADMIN\'s section access',
            code: 'INSUFFICIENT_PERMISSIONS',
          });
          return;
        }

        const roleDefaults = sectionAccessService.getRoleDefaults(target);
        const granting = parsed.data.overrides.find(
          ({ section, access }) =>
            access !== null && sectionAccessService.exceedsDefault(roleDefaults[section], access)
        );
        if (granting) {
          res.status(400).json({
            success: false,
            error: `Override ${granting.access} for section ${granting.section} exceeds role default`,
            code: 'SECTION_ACCESS_GRANT_NOT_ALLOWED',
          });
          return;
        }

        const actorWithOrg: UserContext = { ...actor, organizationId };
        for (const { section, access } of parsed.data.overrides) {
          await sectionAccessService.setOverride(actorWithOrg, userId, section, access);
        }

        const data = await sectionAccessService.getEffective(target);
        res.json({ success: true, data });
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(400).json({ success: false, error: error.message, code: error.code });
          return;
        }
        if (error instanceof NotFoundError) {
          res.status(404).json({ success: false, error: error.message });
          return;
        }
        console.error('Update section access error:', error);
        res.status(500).json({ success: false, error: 'Failed to update section access' });
      }
    }
  );

  /**
   * POST /api/organizations/:id/users/:userId/reactivate
   * Reactivate a team member (admin-only)
   */
  router.post('/organizations/:id/users/:userId/reactivate',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const userId = req.params['userId'];
        if (organizationId === undefined || organizationId.length === 0 || userId === undefined || userId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID and User ID are required',
          });
          return;
        }

        const userRoles = req.user?.roles ?? [];
        if (
          !userRoles.includes('ORG_ADMIN') &&
          !userRoles.includes('BRANCH_ADMIN') &&
          !userRoles.includes('SUPER_ADMIN') &&
          !userRoles.includes('ADMIN')
        ) {
          res.status(403).json({
            success: false,
            error: 'Insufficient permissions',
            code: 'INSUFFICIENT_PERMISSIONS',
          });
          return;
        }

        const currentUserId = req.user?.userId ?? '00000000-0000-0000-0000-000000000000';
        const updatedUser = await organizationService.setOrganizationUserStatus(
          organizationId,
          userId,
          'ACTIVE',
          currentUserId
        );

        const userContext: UserContext = {
          userId: currentUserId,
          organizationId,
          roles: req.user?.roles ?? [],
          permissions: req.user?.permissions ?? [],
          branchIds: req.user?.branchIds ?? [],
        };

        void auditService.logEvent(userContext, {
          eventType: 'DATA_MODIFICATION',
          resource: 'user',
          resourceId: userId,
          action: 'REACTIVATE_USER',
          result: 'SUCCESS',
          metadata: {
            organizationId,
            userId,
            status: 'ACTIVE',
          },
          ipAddress: req.ip ?? req.socket.remoteAddress,
          userAgent: req.headers['user-agent'],
        }).catch((err) => {
          console.error('Failed to log audit event for user reactivation:', err);
        });

        res.json({
          success: true,
          data: updatedUser,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
          });
          return;
        }

        console.error('Reactivate organization user error:', error);
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Failed to reactivate team member',
        });
      }
    }
  );

  /**
   * POST /api/organizations/:id/invitations/:invitationId/resend
   * Resend an invitation
   */
  router.post('/organizations/:id/invitations/:invitationId/resend',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const invitationId = req.params['invitationId'];
        if (organizationId === undefined || organizationId.length === 0 || invitationId === undefined || invitationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID and Invitation ID are required',
          });
          return;
        }

        const userId = req.user?.userId ?? '00000000-0000-0000-0000-000000000000';
        await organizationService.resendInvitation(invitationId, organizationId, userId);
        res.json({
          success: true,
          message: 'Invitation resent successfully',
        });
      } catch (error) {
        console.error('Resend invitation error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to resend invitation',
        });
      }
    }
  );

  /**
   * DELETE /api/organizations/:id/invitations/:invitationId
   * Revoke an invitation by ID
   */
  router.delete('/organizations/:id/invitations/:invitationId',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        const invitationId = req.params['invitationId'];
        if (organizationId === undefined || organizationId.length === 0 || invitationId === undefined || invitationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID and Invitation ID are required',
          });
          return;
        }

        const userId = req.user?.userId ?? '00000000-0000-0000-0000-000000000000';
        await organizationService.revokeInvitationById(invitationId, organizationId, userId);
        res.json({
          success: true,
          message: 'Invitation revoked successfully',
        });
      } catch (error) {
        console.error('Revoke invitation error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to revoke invitation',
        });
      }
    }
  );

  /**
   * GET /api/invitations/:token
   * Get invitation details for validation
   */
  router.get('/invitations/:token', async (req: Request, res: Response): Promise<void> => {
    try {
      const token = req.params['token'];
      if (token === undefined || token.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Invitation token is required',
        });
        return;
      }

      const details = await organizationService.getInvitationDetails(token);

      res.json({
        success: true,
        data: details,
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        res.status(404).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof ValidationError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('Get invitation details error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve invitation details',
      });
    }
  });

  /**
   * POST /api/invitations/accept
   * Accept an invitation and create user account
   */
  router.post('/invitations/accept', async (req: Request, res: Response): Promise<void> => {
    try {
      const request: AcceptInviteRequest = req.body;

      // Check if token has target_type CAREGIVER or FAMILY
      const tokenRes = await db.query<{ target_type: string | null; target_id: string | null; status: string }>(
        `SELECT target_type, target_id, status FROM invite_tokens WHERE token = $1`,
        [request.token]
      );
      const inviteTokenRow = tokenRes.rows[0];

      const userId = await organizationService.acceptInvitation(request);

      if (
        inviteTokenRow?.target_type === 'CAREGIVER' ||
        inviteTokenRow?.target_type === 'FAMILY' ||
        inviteTokenRow?.target_type === 'CLIENT'
      ) {
        const permissionService = new PermissionService();
        const portalAccessService = new PortalAccessService(db, permissionService, auditService);
        await portalAccessService.acceptPortalInvite(request.token, userId);
      }

      res.status(201).json({
        success: true,
        data: {
          userId,
          message: 'Invitation accepted successfully',
        },
      });
    } catch (error) {
      if (error instanceof ValidationError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof NotFoundError) {
        res.status(404).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof ConflictError) {
        res.status(409).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof PermissionError) {
        res.status(403).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('Accept invitation error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to accept invitation',
      });
    }
  });

  /**
   * POST /api/portal-invitations/accept
   * Accept a portal invitation for an already-authenticated user
   */
  router.post('/portal-invitations/accept',
    authMiddleware.requireAuth,
    async (req: Request, res: Response): Promise<void> => {
      try {
        const bodySchema = z.object({
          token: z.string().min(1, 'Invitation token is required'),
        });
        const parseResult = bodySchema.safeParse(req.body);
        if (!parseResult.success) {
          res.status(400).json({
            success: false,
            error: parseResult.error.issues[0]?.message ?? 'Invalid invitation token',
          });
          return;
        }

        const permissionService = new PermissionService();
        const portalAccessService = new PortalAccessService(db, permissionService, auditService);

        await portalAccessService.acceptPortalInvite(parseResult.data.token, req.user!.userId);

        res.json({
          success: true,
          data: {
            message: 'Portal invitation accepted successfully',
          },
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          res.status(400).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof ConflictError) {
          res.status(409).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (error instanceof PermissionError) {
          res.status(403).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Accept portal invitation error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to accept portal invitation',
        });
      }
    }
  );

  /**
   * DELETE /api/invitations/:token
   * Revoke an invitation
   */
  router.delete('/invitations/:token',
    authMiddleware.requireAuth,
    authMiddleware.requireRole([...ADMIN_ROLES]),
    async (req: Request, res: Response): Promise<void> => {
    try {
      const token = req.params['token'];
      if (token === undefined || token.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Invitation token is required',
        });
        return;
      }
      
      // Use authenticated user ID from JWT
      const revokedBy = req.user!.userId;

      // Validate invitation belongs to user's organization before revoking
      const invitationDetails = await organizationService.getInvitationDetails(token);
      if (invitationDetails.organizationId !== req.user!.organizationId) {
        res.status(403).json({
          success: false,
          error: 'Cannot revoke invitations from different organization',
          code: 'ORGANIZATION_MISMATCH'
        });
        return;
      }

      await organizationService.revokeInvitation(token, revokedBy);

      res.json({
        success: true,
        message: 'Invitation revoked successfully',
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        res.status(404).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      if (error instanceof ValidationError) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('Revoke invitation error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to revoke invitation',
      });
    }
  });

  /**
   * @openapi
   * /api/organizations/{id}/seed-demo:
   *   post:
   *     tags:
   *       - Organizations
   *       - Demo Data
   *     summary: Seed demo data for organization
   *     description: |
   *       Creates sample data for a new organization to help them explore the platform.
   *       All data is marked with `is_demo_data: true` for easy cleanup.
   *       
   *       Creates:
   *       - 60 clients
   *       - 35 caregivers
   *       - 600+ visits
   *       - 50+ care plans
   *       - 40+ family members
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Organization UUID
   *     responses:
   *       201:
   *         description: Demo data seeded successfully
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: object
   *                   properties:
   *                     clients:
   *                       type: number
   *                     caregivers:
   *                       type: number
   *                     visits:
   *                       type: number
   *                     carePlans:
   *                       type: number
   *                     familyMembers:
   *                       type: number
   *       401:
   *         description: Not authenticated
   *       403:
   *         description: Access denied
   *       404:
   *         description: Organization not found
   */
  router.post('/organizations/:id/seed-demo',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole(['SUPER_ADMIN', 'ORG_ADMIN']),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const stats = await demoDataService.seedDemoData(organizationId);

        res.status(201).json({
          success: true,
          data: stats,
        });
      } catch (error) {
        if (error instanceof SeedNotAllowedError) {
          res.status(403).json({
            success: false,
            error: error.message,
            code: 'SEED_NOT_ALLOWED',
          });
          return;
        }
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Seed demo data error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to seed demo data',
        });
      }
    }
  );

  /**
   * @openapi
   * /api/organizations/{id}/demo-data:
   *   delete:
   *     tags:
   *       - Organizations
   *       - Demo Data
   *     summary: Clear demo data for organization
   *     description: |
   *       Removes all demo data (records marked with `is_demo_data: true`).
   *       Safe operation - only deletes demo records, never touches real data.
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Organization UUID
   *     responses:
   *       200:
   *         description: Demo data cleared successfully
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 message:
   *                   type: string
   *       401:
   *         description: Not authenticated
   *       403:
   *         description: Access denied
   *       404:
   *         description: Organization not found
   */
  router.delete('/organizations/:id/demo-data',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    authMiddleware.requireRole(['SUPER_ADMIN', 'ORG_ADMIN']),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        await demoDataService.clearDemoData(organizationId);

        res.json({
          success: true,
          message: 'Demo data cleared successfully',
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          res.status(404).json({
            success: false,
            error: error.message,
            code: error.code,
          });
          return;
        }

        console.error('Clear demo data error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to clear demo data',
        });
      }
    }
  );

  /**
   * @openapi
   * /api/organizations/{id}/demo-data/status:
   *   get:
   *     tags:
   *       - Organizations
   *       - Demo Data
   *     summary: Check demo data status
   *     description: Check if organization has demo data and get statistics
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *           format: uuid
   *         description: Organization UUID
   *     responses:
   *       200:
   *         description: Demo data status
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: object
   *                   properties:
   *                     hasDemoData:
   *                       type: boolean
   *                     stats:
   *                       type: object
   */
  router.get('/organizations/:id/demo-data/status',
    authMiddleware.requireAuth,
    authMiddleware.requireSameOrganization('id'),
    async (req: Request, res: Response): Promise<void> => {
      try {
        const organizationId = req.params['id'];
        if (organizationId === undefined || organizationId.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Organization ID is required',
          });
          return;
        }

        const hasDemoData = await demoDataService.hasDemoData(organizationId);
        const stats = hasDemoData === true
          ? await demoDataService.getDemoDataStats(organizationId)
          : null;

        res.json({
          success: true,
          data: {
            hasDemoData,
            stats,
          },
        });
      } catch (error) {
        console.error('Get demo data status error:', error);
        res.status(500).json({
          success: false,
          error: 'Failed to get demo data status',
        });
      }
    }
  );

  return router;
}
