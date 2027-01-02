import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Request, Response } from 'express';
import type { UserContext } from '@folkcare/core';
import { FamilyEngagementService } from '../services/family-engagement-service.js';
import { createFamilyEngagementHandlers } from '../routes/family-engagement-handlers.js';
import type { Notification } from '../types/family-engagement.js';

function createMockResponse() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
}

describe('Notification history & actionable count API (wdvf3af5hf)', () => {
  let service: FamilyEngagementService;
  let mockNotificationRepo: {
    getNotificationsPaginated: ReturnType<typeof vi.fn>;
    getNotificationCounts: ReturnType<typeof vi.fn>;
  };
  let mockPermissions: { hasPermission: ReturnType<typeof vi.fn> };
  let staffContext: UserContext;

  const sampleNotification: Notification = {
    id: 'notif-1',
    familyMemberId: 'fm-1',
    clientId: 'client-1',
    category: 'MESSAGE',
    priority: 'HIGH',
    title: 'Caregiver Message',
    message: 'Confidential update text',
    deliveryStatus: 'SENT',
    emailSent: true,
    smsSent: false,
    pushSent: false,
    organizationId: 'org-1',
    createdAt: new Date('2027-01-01T12:00:00Z'),
    createdBy: 'user-1',
    updatedAt: new Date('2027-01-01T12:00:00Z'),
    updatedBy: 'user-1',
    version: 1,
  };

  beforeEach(() => {
    mockNotificationRepo = {
      getNotificationsPaginated: vi.fn(),
      getNotificationCounts: vi.fn(),
    };
    mockPermissions = {
      hasPermission: vi.fn().mockReturnValue(true),
    };

    service = new FamilyEngagementService(
      {} as never,
      mockNotificationRepo as never,
      {} as never,
      {} as never,
      mockPermissions as never,
      {} as never,
      {} as never,
      {} as never
    );

    staffContext = {
      userId: 'user-staff',
      organizationId: 'org-1',
      branchIds: ['branch-1'],
      roles: ['COORDINATOR'],
      permissions: ['notifications:view'],
    };
  });

  describe('FamilyEngagementService.getNotificationHistory', () => {
    it('returns paginated notifications with separate unreadCount and actionRequiredCount', async () => {
      mockNotificationRepo.getNotificationsPaginated.mockResolvedValue({
        items: [sampleNotification],
        total: 12,
        page: 1,
        limit: 10,
        hasMore: true,
      });
      mockNotificationRepo.getNotificationCounts.mockResolvedValue({
        unreadCount: 5,
        actionRequiredCount: 2,
      });

      const result = await service.getNotificationHistory(
        'fm-1',
        { filter: 'action_required', page: 1, limit: 10 },
        staffContext
      );

      expect(mockPermissions.hasPermission).toHaveBeenCalledWith(staffContext, 'notifications:view');
      expect(mockNotificationRepo.getNotificationsPaginated).toHaveBeenCalledWith(
        'fm-1',
        'org-1',
        { filter: 'action_required', page: 1, limit: 10 }
      );
      expect(mockNotificationRepo.getNotificationCounts).toHaveBeenCalledWith('fm-1', 'org-1');
      expect(result).toEqual({
        items: [sampleNotification],
        total: 12,
        page: 1,
        limit: 10,
        hasMore: true,
        unreadCount: 5,
        actionRequiredCount: 2,
      });
    });

    it('rejects callers without notifications:view permission', async () => {
      mockPermissions.hasPermission.mockReturnValue(false);

      await expect(
        service.getNotificationHistory('fm-1', { filter: 'all' }, staffContext)
      ).rejects.toThrow('Insufficient permissions to view notifications');
    });

    it('blocks family/client-only users from accessing another family member', async () => {
      const familyContext: UserContext = {
        userId: 'user-fm-1',
        organizationId: 'org-1',
        branchIds: [],
        roles: ['FAMILY_MEMBER'],
        permissions: ['notifications:view'],
        familyMemberIds: ['fm-1'],
      };

      await expect(
        service.getNotificationHistory('fm-other', { filter: 'unread' }, familyContext)
      ).rejects.toThrow('Insufficient permissions to view notifications for another family member');
      expect(mockNotificationRepo.getNotificationsPaginated).not.toHaveBeenCalled();
    });
  });

  describe('handler.getNotificationHistory', () => {
    it('returns 400 for invalid filter values', async () => {
      const handlers = createFamilyEngagementHandlers(service);
      const req = {
        params: { familyMemberId: 'fm-1' },
        query: { filter: 'invalid_filter' },
        user: staffContext,
      } as unknown as Request;
      const res = createMockResponse();

      await handlers.getNotificationHistory(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "filter must be one of 'all', 'unread', or 'action_required'",
      });
    });

    it('returns 400 for non-positive or non-numeric page', async () => {
      const handlers = createFamilyEngagementHandlers(service);
      const req = {
        params: { familyMemberId: 'fm-1' },
        query: { page: '0' },
        user: staffContext,
      } as unknown as Request;
      const res = createMockResponse();

      await handlers.getNotificationHistory(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'page must be a positive integer' });
    });

    it('clamps limit to 100 and returns history with counts', async () => {
      const handlers = createFamilyEngagementHandlers(service);
      mockNotificationRepo.getNotificationsPaginated.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 100,
        hasMore: false,
      });
      mockNotificationRepo.getNotificationCounts.mockResolvedValue({
        unreadCount: 0,
        actionRequiredCount: 0,
      });

      const req = {
        params: { familyMemberId: 'fm-1' },
        query: { filter: 'unread', page: '1', limit: '250' },
        user: staffContext,
      } as unknown as Request;
      const res = createMockResponse();

      await handlers.getNotificationHistory(req, res);

      expect(mockNotificationRepo.getNotificationsPaginated).toHaveBeenCalledWith(
        'fm-1',
        'org-1',
        { filter: 'unread', page: 1, limit: 100 }
      );
      expect(res.json).toHaveBeenCalledWith({
        items: [],
        total: 0,
        page: 1,
        limit: 100,
        hasMore: false,
        unreadCount: 0,
        actionRequiredCount: 0,
      });
    });

    it('logs only opaque metadata on unexpected errors (HIPAA-safe)', async () => {
      const handlers = createFamilyEngagementHandlers(service);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dbError = Object.assign(new Error('Sensitive patient row leak'), { code: 'ECONNRESET' });
      mockNotificationRepo.getNotificationsPaginated.mockRejectedValue(dbError);

      const req = {
        params: { familyMemberId: 'fm-1' },
        query: { filter: 'all', page: '1', limit: '20' },
        user: staffContext,
      } as unknown as Request;
      const res = createMockResponse();

      await handlers.getNotificationHistory(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
      expect(errorSpy).toHaveBeenCalledWith('Error fetching notification history', {
        operation: 'fetching notification history',
        errorName: 'Error',
        errorCode: 'ECONNRESET',
        filter: 'all',
        page: 1,
        limit: 20,
      });
      errorSpy.mockRestore();
    });
  });
});
