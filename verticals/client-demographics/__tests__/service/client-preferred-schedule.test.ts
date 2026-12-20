import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ClientValidator } from '../../src/validation/client-validator.js';
import { ClientService } from '../../src/service/client-service.js';
import type { ClientRepository } from '../../src/repository/client-repository.js';
import type { ClientAuditService } from '../../src/service/client-audit-service.js';
import type { ClientAccessContext } from '../../src/types/client.js';

describe('Client Preferred Schedule (CLI-06 / wdvf3aenau)', () => {
  const validator = new ClientValidator();

  describe('validation', () => {
    it('accepts valid preferred days and time windows with optional notes', () => {
      const result = validator.validatePreferredSchedule({
        windows: [
          { dayOfWeek: 'MON', startTime: '09:00', endTime: '12:00' },
          { dayOfWeek: 'WED', startTime: '13:30', endTime: '16:00' },
        ],
        notes: 'Prefers morning visits on Mondays.',
      });
      expect(result.success).toBe(true);
      expect(result.data?.windows).toHaveLength(2);
    });

    it('rejects windows where endTime is not after startTime', () => {
      const result = validator.validatePreferredSchedule({
        windows: [{ dayOfWeek: 'TUE', startTime: '14:00', endTime: '10:00' }],
      });
      expect(result.success).toBe(false);
      expect(result.errors?.[0]?.message).toContain('End time must be after start time');
    });

    it('rejects invalid dayOfWeek values', () => {
      const result = validator.validatePreferredSchedule({
        windows: [{ dayOfWeek: 'FUNDAY', startTime: '09:00', endTime: '12:00' }],
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid time format', () => {
      const result = validator.validatePreferredSchedule({
        windows: [{ dayOfWeek: 'FRI', startTime: '9am', endTime: '12:00' }],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('service', () => {
    let mockRepo: {
      findById: ReturnType<typeof vi.fn>;
      getPreferredSchedule: ReturnType<typeof vi.fn>;
      updatePreferredSchedule: ReturnType<typeof vi.fn>;
    };
    let mockAudit: {
      logAccess: ReturnType<typeof vi.fn>;
    };
    let service: ClientService;
    const context: ClientAccessContext = {
      userId: 'user-1',
      organizationId: 'org-1',
      role: 'admin',
      permissions: ['clients:read', 'clients:write'],
    };

    beforeEach(() => {
      mockRepo = {
        findById: vi.fn().mockResolvedValue({
          id: 'client-1',
          organizationId: 'org-1',
          firstName: 'Jane',
          lastName: 'Doe',
        }),
        getPreferredSchedule: vi.fn().mockResolvedValue(null),
        updatePreferredSchedule: vi.fn().mockImplementation(async (_cid, _oid, payload) => payload),
      };
      mockAudit = {
        logAccess: vi.fn().mockResolvedValue(undefined),
      };
      service = new ClientService(
        mockRepo as unknown as ClientRepository,
        mockAudit as unknown as ClientAuditService
      );
    });

    it('returns empty windows when no preferred schedule is saved', async () => {
      const res = await service.getPreferredSchedule('client-1', context);
      expect(res).toEqual({ windows: [] });
      expect(mockAudit.logAccess).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          accessType: 'VIEW',
        })
      );
    });

    it('saves preferred schedule as reference only and logs HIPAA audit event', async () => {
      const input = {
        windows: [{ dayOfWeek: 'MON' as const, startTime: '08:30', endTime: '11:30' }],
        notes: 'Morning preferred',
      };
      const saved = await service.updatePreferredSchedule('client-1', input, context);

      expect(saved.windows).toEqual(input.windows);
      expect(saved.notes).toBe('Morning preferred');
      expect(saved.updatedBy).toBe('user-1');
      expect(mockRepo.updatePreferredSchedule).toHaveBeenCalledTimes(1);
      expect(mockAudit.logAccess).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 'client-1',
          accessType: 'UPDATE',
          accessReason: expect.stringContaining('reference only'),
        })
      );
    });
  });
});
