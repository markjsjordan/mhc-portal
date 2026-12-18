import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/core/hooks';
import {
  createVisitApiService,
  type UpdateVisitPayload,
  type UpdatePatternPayload,
  type CreateVisitNotePayload,
  type UpdateVisitNotePayload,
} from '../services/visit-api';
import type { VisitSearchFilters } from '../types';

export const useVisitApi = () => {
  const apiClient = useApiClient();
  return useMemo(() => createVisitApiService(apiClient), [apiClient]);
};

/**
 * Hook to fetch visits for the current user (caregiver)
 * within a date range
 */
export const useMyVisits = (startDate: Date, endDate: Date) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'my-visits', startDate.toISOString(), endDate.toISOString()],
    queryFn: () => visitApi.getMyVisits(startDate, endDate),
    staleTime: 1 * 60 * 1000, // 1 minute
  });
};

/**
 * Hook to fetch visits with filters
 */
export const useVisits = (filters?: VisitSearchFilters) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'search', filters],
    queryFn: () => visitApi.getVisitsByFilters(filters ?? {}),
    staleTime: 1 * 60 * 1000, // 1 minute
  });
};

/**
 * Hook to fetch calendar visits within a date range
 * Used for coordinator calendar view
 *
 * Features:
 * - Automatic retry with exponential backoff for 429 errors (via API client)
 * - 60-second cache to reduce API calls on navigation
 * - Keeps previous data during refetches to prevent blank screens
 * - Smart retry logic that skips auth errors
 */
export const useCalendarVisits = (startDate: Date, endDate: Date, branchIds?: string[]) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'calendar', startDate.toISOString(), endDate.toISOString(), branchIds],
    queryFn: () => visitApi.getCalendarVisits(startDate, endDate, branchIds),
    staleTime: 60 * 1000, // 60 seconds - reduce API calls on tab switches
    gcTime: 5 * 60 * 1000, // 5 minutes - keep cached data longer
    retry: (failureCount, error) => {
      // Don't retry if it's a 403 or 401 (auth issues)
      if (
        'status' in error &&
        (error.status === 403 || error.status === 401)
      ) {
        return false;
      }
      // Retry up to 3 times for other errors
      // Note: 429 errors are already retried by the API client
      return failureCount < 3;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
    // Keep previous data during refetch to prevent blank screen
    placeholderData: (previousData) => previousData,
    refetchOnWindowFocus: false, // Don't refetch when window regains focus
    refetchOnReconnect: true, // Refetch when network reconnects
  });
};

/**
 * Hook to fetch caregiver availability for a specific date
 *
 * Features:
 * - Automatic retry with exponential backoff for 429 errors (via API client)
 * - 60-second cache to reduce API calls
 * - Keeps previous data during refetches
 * - Smart retry logic that skips auth errors
 */
export const useCaregiverAvailability = (date: Date, branchIds?: string[]) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'caregiver-availability', date.toISOString(), branchIds],
    queryFn: () => visitApi.getCaregiverAvailability(date, branchIds),
    staleTime: 60 * 1000, // 60 seconds
    gcTime: 5 * 60 * 1000, // 5 minutes
    retry: (failureCount, error) => {
      if (
        'status' in error &&
        (error.status === 403 || error.status === 401)
      ) {
        return false;
      }
      return failureCount < 3;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
    placeholderData: (previousData) => previousData,
    refetchOnWindowFocus: false, // Don't refetch when window regains focus
    refetchOnReconnect: true, // Refetch when network reconnects
  });
};

/**
 * Hook to fetch caregiver availability over a date range
 * (GET /api/visits/caregivers/availability/range?startDate=...&endDate=...)
 * Gracefully falls back to an empty array if the endpoint returns 404 or fails.
 */
export const useCaregiverAvailabilityRange = (
  startDate: string,
  endDate: string,
  branchIds?: string[]
) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'caregiver-availability-range', startDate, endDate, branchIds],
    queryFn: () => visitApi.getCaregiverAvailabilityRange(startDate, endDate, branchIds),
    enabled: Boolean(startDate && endDate),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
    placeholderData: (previousData) => previousData,
    refetchOnWindowFocus: false,
  });
};



/**
 * Hook to fetch patterns for an organization/client
 */
export const usePatterns = (clientId?: string) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'patterns', clientId],
    queryFn: () => visitApi.listPatterns(clientId),
    staleTime: 60 * 1000,
  });
};

/**
 * Hook to fetch a pattern and its generated visits
 */
export const usePattern = (patternId: string | undefined) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'patterns', patternId],
    queryFn: () => (patternId ? visitApi.getPattern(patternId) : null),
    enabled: Boolean(patternId),
    staleTime: 60 * 1000,
  });
};

/**
 * Hook to fetch a single visit by ID
 */
export const useVisit = (visitId: string | undefined) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'detail', visitId],
    queryFn: () => (visitId ? visitApi.getVisitById(visitId) : null),
    enabled: Boolean(visitId),
    staleTime: 60 * 1000,
  });
};

/**
 * Hook to update an existing scheduled visit
 */
export const useUpdateVisit = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({ visitId, data }: { visitId: string; data: UpdateVisitPayload }) =>
      visitApi.updateVisit(visitId, data),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'detail', visitId] });
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await queryClient.invalidateQueries({ queryKey: ['visits', 'calendar'] });
    },
  });
};

/**
 * Hook to cancel a scheduled visit (sets status to CANCELLED, preserves record)
 */
export interface CancelVisitVariables {
  visitId: string;
  options?: {
    reason?: string;
    notes?: string;
    updateMode?: UpdatePatternPayload['updateMode'];
  };
}

export const useCancelVisit = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({ visitId, options }: CancelVisitVariables) =>
      visitApi.updateVisitStatus(visitId, 'CANCELLED', options),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'detail', visitId] });
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await queryClient.invalidateQueries({ queryKey: ['visits', 'calendar'] });
    },
  });
};

/**
 * Hook to assign a caregiver to a scheduled visit
 */
export const useAssignCaregiver = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({
      visitId,
      caregiverId,
      checkConflicts = true,
    }: {
      visitId: string;
      caregiverId: string;
      checkConflicts?: boolean;
    }) => visitApi.assignCaregiver(visitId, caregiverId, checkConflicts),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'detail', visitId] });
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await queryClient.invalidateQueries({ queryKey: ['visits', 'calendar'] });
    },
  });
};

/**
 * Hook to fetch notes/comments for a visit
 */
export const useVisitNotes = (visitId: string | undefined) => {
  const visitApi = useVisitApi();

  return useQuery({
    queryKey: ['visits', 'notes', visitId],
    queryFn: () => (visitId ? visitApi.getVisitNotes(visitId) : []),
    enabled: Boolean(visitId),
    staleTime: 30 * 1000,
  });
};

/**
 * Hook to create a new note/comment on a visit
 */
export const useCreateVisitNote = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({ visitId, payload }: { visitId: string; payload: CreateVisitNotePayload }) =>
      visitApi.createVisitNote(visitId, payload),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'notes', visitId] });
    },
  });
};

/**
 * Hook to update an existing note/comment on a visit (e.g., text, category, or visibility)
 */
export const useUpdateVisitNote = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({
      visitId,
      noteId,
      payload,
    }: {
      visitId: string;
      noteId: string;
      payload: UpdateVisitNotePayload;
    }) => visitApi.updateVisitNote(visitId, noteId, payload),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'notes', visitId] });
    },
  });
};

/**
 * Hook to soft-delete a visit (Coordinator/Admin only).
 * On success, invalidates visit detail, list, and calendar queries.
 */
export const useDeleteVisit = () => {
  const queryClient = useQueryClient();
  const visitApi = useVisitApi();

  return useMutation({
    mutationFn: ({
      visitId,
      updateMode,
    }: {
      visitId: string;
      updateMode?: 'THIS_VISIT' | 'ALL_FUTURE';
    }) => visitApi.deleteVisit(visitId, { updateMode }),
    onSuccess: async (_, { visitId }) => {
      await queryClient.invalidateQueries({ queryKey: ['visits', 'detail', visitId] });
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await queryClient.invalidateQueries({ queryKey: ['visits', 'calendar'] });
    },
  });
};
