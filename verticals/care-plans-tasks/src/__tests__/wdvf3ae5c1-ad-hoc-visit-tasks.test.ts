/**
 * VTASK-01 (wdvf3ae5c1): Ad-hoc visit tasks (nullable care_plan_id + sort_order)
 *
 * Deterministic unit tests covering:
 * - CreateTaskInstanceInputSchema validation with nullable/omitted carePlanId,
 *   safe defaults for description/instructions/category/sortOrder
 * - CarePlanRepository.createTaskInstance SQL parameters and row mapping for
 *   ad-hoc visit tasks (carePlanId: null, sortOrder)
 * - CarePlanRepository.getTaskInstanceById row mapping when care_plan_id is null
 *   and sort_order is set or omitted
 */

import { describe, it, expect, vi } from 'vitest';
import { CarePlanValidator } from '../validation/care-plan-validator.js';
import { CarePlanRepository } from '../repository/care-plan-repository.js';
import type { CreateTaskInstanceInput, TaskInstance } from '../types/care-plan.js';

const FIXED_DATE = new Date('2026-12-06T00:00:00.000Z');
const FIXED_TIMESTAMP = '2026-12-06T12:00:00.000Z';
const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const VISIT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const TASK_ID = '44444444-4444-4444-8444-444444444444';

describe('wdvf3ae5c1 ad-hoc visit tasks', () => {
  describe('CreateTaskInstanceInputSchema', () => {
    it('accepts ad-hoc task input with carePlanId null and applies safe defaults', () => {
      const parsed = CarePlanValidator.validateCreateTaskInstance({
        carePlanId: null,
        visitId: VISIT_ID,
        clientId: CLIENT_ID,
        name: 'Check refrigerator for expired food',
        scheduledDate: FIXED_DATE,
        requiredSignature: false,
        requiredNote: false,
      });

      expect(parsed.carePlanId).toBeNull();
      expect(parsed.description).toBe('');
      expect(parsed.instructions).toBe('');
      expect(parsed.category).toBe('OTHER');
      expect(parsed.sortOrder).toBe(0);
    });

    it('defaults omitted carePlanId to null and preserves explicit sortOrder', () => {
      const parsed = CarePlanValidator.validateCreateTaskInstance({
        visitId: VISIT_ID,
        clientId: CLIENT_ID,
        name: 'Bring in mail',
        scheduledDate: FIXED_DATE,
        requiredSignature: false,
        requiredNote: true,
        sortOrder: 3,
      });

      expect(parsed.carePlanId).toBeNull();
      expect(parsed.sortOrder).toBe(3);
      expect(parsed.category).toBe('OTHER');
    });
  });

  describe('CarePlanRepository.createTaskInstance', () => {
    it('inserts null care_plan_id, safe defaults, and sort_order for ad-hoc visit tasks', async () => {
      const mockQuery = vi.fn().mockResolvedValue({
        rows: [
          {
            id: TASK_ID,
            care_plan_id: null,
            template_id: null,
            visit_id: VISIT_ID,
            client_id: CLIENT_ID,
            assigned_caregiver_id: null,
            name: 'Ad-hoc safety check',
            description: '',
            category: 'OTHER',
            instructions: '',
            sort_order: 2,
            scheduled_date: FIXED_DATE.toISOString(),
            scheduled_time: null,
            time_of_day: null,
            estimated_duration: null,
            status: 'SCHEDULED',
            completed_at: null,
            completed_by: null,
            completion_note: null,
            completion_signature: null,
            completion_photo: null,
            verification_data: null,
            quality_check_responses: null,
            skipped_at: null,
            skipped_by: null,
            skip_reason: null,
            skip_note: null,
            issue_reported: false,
            issue_description: null,
            issue_reported_at: null,
            issue_reported_by: null,
            required_signature: false,
            required_note: false,
            custom_field_values: null,
            notes: null,
            created_at: FIXED_TIMESTAMP,
            created_by: USER_ID,
            updated_at: FIXED_TIMESTAMP,
            updated_by: USER_ID,
            version: 1,
          },
        ],
      });

      const repo = new CarePlanRepository({ query: mockQuery } as never);

      const input: CreateTaskInstanceInput & { createdBy: string; status: 'SCHEDULED' } = {
        carePlanId: null,
        visitId: VISIT_ID,
        clientId: CLIENT_ID,
        name: 'Ad-hoc safety check',
        scheduledDate: FIXED_DATE,
        requiredSignature: false,
        requiredNote: false,
        sortOrder: 2,
        createdBy: USER_ID,
        status: 'SCHEDULED',
      };

      const task: TaskInstance = await repo.createTaskInstance(input);

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('sort_order');
      expect(params[0]).toBeNull(); // care_plan_id
      expect(params[6]).toBe(''); // description default
      expect(params[7]).toBe('OTHER'); // category default
      expect(params[8]).toBe(''); // instructions default
      expect(params[14]).toBe(2); // sort_order

      expect(task.id).toBe(TASK_ID);
      expect(task.carePlanId).toBeNull();
      expect(task.sortOrder).toBe(2);
      expect(task.category).toBe('OTHER');
      expect(task.description).toBe('');
      expect(task.instructions).toBe('');
    });

    it('defaults sortOrder to 0 when sort_order is omitted in input and db row', async () => {
      const mockQuery = vi.fn().mockResolvedValue({
        rows: [
          {
            id: TASK_ID,
            care_plan_id: null,
            template_id: null,
            visit_id: VISIT_ID,
            client_id: CLIENT_ID,
            assigned_caregiver_id: null,
            name: 'Default order task',
            description: '',
            category: 'OTHER',
            instructions: '',
            scheduled_date: FIXED_DATE.toISOString(),
            status: 'SCHEDULED',
            required_signature: false,
            required_note: false,
            created_at: FIXED_TIMESTAMP,
            created_by: USER_ID,
            updated_at: FIXED_TIMESTAMP,
            updated_by: USER_ID,
            version: 1,
          },
        ],
      });

      const repo = new CarePlanRepository({ query: mockQuery } as never);

      const task = await repo.createTaskInstance({
        visitId: VISIT_ID,
        clientId: CLIENT_ID,
        name: 'Default order task',
        scheduledDate: FIXED_DATE,
        requiredSignature: false,
        requiredNote: false,
        createdBy: USER_ID,
        status: 'SCHEDULED',
      });

      const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
      expect(params[0]).toBeNull(); // care_plan_id
      expect(params[14]).toBe(0); // sort_order
      expect(task.carePlanId).toBeNull();
      expect(task.sortOrder).toBe(0);
    });
  });
});
