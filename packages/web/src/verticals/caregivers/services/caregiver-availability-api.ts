/**
 * Caregiver Weekly Availability API client and React Query hooks
 */

import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/core/hooks/index.js';
import type { ApiClient } from '@/core/services/index.js';
import type { TimeSlot, WeeklyAvailability } from '../types/index.js';

export type ComplianceStatus = 'compliant' | 'expiring' | 'non_compliant';
export type AvailabilityDayStatus = 'available' | 'unavailable' | 'pto';
export type AvailabilityDaySource = 'BLACKOUT' | 'OVERRIDE' | 'TEMPLATE';

export interface TeamAvailabilityVisit {
  id: string;
  scheduled_date: string;
  scheduled_start_time: string;
  scheduled_end_time: string;
  status: string;
  client_name: string;
}

export interface ResolvedDayAvailability {
  date: string;
  status: AvailabilityDayStatus;
  available: boolean;
  timeSlots: TimeSlot[];
  label: string;
  source: AvailabilityDaySource;
  visits: TeamAvailabilityVisit[];
}

export interface TeamCaregiverAvailability {
  caregiver_id: string;
  first_name: string;
  last_name: string;
  caregiver_status: string;
  days: Record<string, ResolvedDayAvailability>;
  visits: TeamAvailabilityVisit[];
  bookedHours: number;
  maxHoursPerWeek: number;
  remainingHours: number;
  overtimeRisk: boolean;
  complianceStatus: ComplianceStatus;
}

export interface TeamAvailabilityRangeResponse {
  success: boolean;
  data: TeamCaregiverAvailability[];
  meta: {
    startDate: string;
    endDate: string;
    count: number;
  };
}

export interface BookedVisitConflict {
  visitId: string;
  date: string;
  start: string;
  end: string;
}

export interface ResolvedCaregiverAvailability {
  schedule: WeeklyAvailability;
  editable: boolean;
  cutoffAt: string;
  conflicts: BookedVisitConflict[];
  version: number;
  source: 'OVERRIDE' | 'TEMPLATE';
}

export interface SaveCaregiverAvailabilityInput {
  weekStart: string;
  schedule: WeeklyAvailability;
  expectedVersion: number;
}

export interface SaveCaregiverAvailabilityResult {
  success: boolean;
  version: number;
  schedule: WeeklyAvailability;
}

export interface CaregiverAvailabilityApiService {
  getMyAvailability(weekStart: string): Promise<ResolvedCaregiverAvailability>;
  saveMyAvailability(input: SaveCaregiverAvailabilityInput): Promise<SaveCaregiverAvailabilityResult>;
  getTeamAvailability(
    startDate: string,
    endDate: string,
    branchIds?: string[]
  ): Promise<TeamAvailabilityRangeResponse>;
  getCaregiverAvailabilityById(
    caregiverId: string,
    weekStart?: string
  ): Promise<ResolvedCaregiverAvailability>;
  updateCaregiverAvailability(
    caregiverId: string,
    input: SaveCaregiverAvailabilityInput
  ): Promise<SaveCaregiverAvailabilityResult>;
}

export const createCaregiverAvailabilityApiService = (
  apiClient: ApiClient
): CaregiverAvailabilityApiService => {
  return {
    async getMyAvailability(weekStart: string): Promise<ResolvedCaregiverAvailability> {
      const params = new URLSearchParams();
      params.append('weekStart', weekStart);
      return apiClient.get<ResolvedCaregiverAvailability>(`/api/caregivers/me/availability?${params}`);
    },

    async saveMyAvailability(
      input: SaveCaregiverAvailabilityInput
    ): Promise<SaveCaregiverAvailabilityResult> {
      return apiClient.put<SaveCaregiverAvailabilityResult>(
        '/api/caregivers/me/availability',
        input
      );
    },

    async getTeamAvailability(
      startDate: string,
      endDate: string,
      branchIds?: string[]
    ): Promise<TeamAvailabilityRangeResponse> {
      const params = new URLSearchParams();
      params.append('startDate', startDate);
      params.append('endDate', endDate);
      if (branchIds && branchIds.length > 0) {
        params.append('branch_ids', branchIds.join(','));
      }
      return apiClient.get<TeamAvailabilityRangeResponse>(
        `/api/visits/caregivers/availability/range?${params}`
      );
    },

    async getCaregiverAvailabilityById(
      caregiverId: string,
      weekStart?: string
    ): Promise<ResolvedCaregiverAvailability> {
      const params = new URLSearchParams();
      if (weekStart) {
        params.append('weekStart', weekStart);
      }
      const query = params.toString();
      return apiClient.get<ResolvedCaregiverAvailability>(
        `/api/caregivers/${caregiverId}/availability${query ? `?${query}` : ''}`
      );
    },

    async updateCaregiverAvailability(
      caregiverId: string,
      input: SaveCaregiverAvailabilityInput
    ): Promise<SaveCaregiverAvailabilityResult> {
      return apiClient.put<SaveCaregiverAvailabilityResult>(
        `/api/caregivers/${caregiverId}/availability`,
        input
      );
    },
  };
};

export const useCaregiverAvailabilityApi = (): CaregiverAvailabilityApiService => {
  const apiClient = useApiClient();
  return useMemo(() => createCaregiverAvailabilityApiService(apiClient), [apiClient]);
};

export function useMyAvailability(weekStart: string) {
  const availabilityApi = useCaregiverAvailabilityApi();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['caregiver-availability-me', weekStart],
    queryFn: () => availabilityApi.getMyAvailability(weekStart),
    enabled: !!weekStart,
    staleTime: 30000,
  });

  const saveMutation = useMutation({
    mutationFn: (input: SaveCaregiverAvailabilityInput) =>
      availabilityApi.saveMyAvailability(input),
    onSuccess: (data) => {
      queryClient.setQueryData(
        ['caregiver-availability-me', weekStart],
        (old: ResolvedCaregiverAvailability | undefined) => {
          if (!old) return old;
          return {
            ...old,
            version: data.version,
            schedule: data.schedule,
            source: 'OVERRIDE' as const,
          };
        }
      );
      void queryClient.invalidateQueries({
        queryKey: ['caregiver-availability-me', weekStart],
      });
    },
  });

  return {
    ...query,
    saveAvailability: saveMutation.mutateAsync,
    isSaving: saveMutation.isPending,
    saveError: saveMutation.error,
  };
}

export function useTeamAvailability(
  startDate: string,
  endDate: string,
  branchIds?: string[]
) {
  const availabilityApi = useCaregiverAvailabilityApi();
  const branchKey = branchIds && branchIds.length > 0
    ? branchIds.slice().sort((a, b) => a.localeCompare(b)).join(',')
    : '';

  return useQuery({
    queryKey: ['team-caregiver-availability', startDate, endDate, branchKey],
    queryFn: () => availabilityApi.getTeamAvailability(startDate, endDate, branchIds),
    enabled: Boolean(startDate && endDate),
    staleTime: 30000,
  });
}

export function useCaregiverAvailabilityById(caregiverId: string, weekStart?: string) {
  const availabilityApi = useCaregiverAvailabilityApi();

  return useQuery({
    queryKey: ['caregiver-availability', caregiverId, weekStart ?? ''],
    queryFn: () => availabilityApi.getCaregiverAvailabilityById(caregiverId, weekStart),
    enabled: Boolean(caregiverId),
    staleTime: 30000,
  });
}

export function useUpdateCaregiverAvailability(caregiverId: string) {
  const availabilityApi = useCaregiverAvailabilityApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SaveCaregiverAvailabilityInput) =>
      availabilityApi.updateCaregiverAvailability(caregiverId, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['caregiver-availability', caregiverId, variables.weekStart],
      });
      void queryClient.invalidateQueries({
        queryKey: ['team-caregiver-availability'],
      });
    },
  });
}
