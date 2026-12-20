import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useApiClient } from '@/core/hooks';
import { createClientApiService } from '../services/client-api';
import type { EmergencyContactInput } from '../services/client-api';
import type {
  Client,
  ClientSearchFilters,
  CreateClientInput,
  UpdateClientInput,
  ManualClientStatus,
  CreateFamilyMemberInput,
  UpdateFamilyMemberInput,
  CreateClientImportantNoteInput,
  UpdateClientImportantNoteInput,
  UpdateClientPreferredScheduleInput,
} from '../types';
import type { SearchParams } from '@/core/types';

export const useClientApi = () => {
  const apiClient = useApiClient();
  return useMemo(() => createClientApiService(apiClient), [apiClient]);
};

export const useClients = (filters?: ClientSearchFilters & SearchParams) => {
  const clientApi = useClientApi();
  
  return useQuery({
    queryKey: ['clients', filters],
    queryFn: () => clientApi.getClients(filters),
    placeholderData: keepPreviousData,
  });
};

export const useClient = (id: string | undefined) => {
  const clientApi = useClientApi();
  
  return useQuery({
    queryKey: ['clients', id],
    queryFn: () => clientApi.getClientById(id!),
    enabled: !!id,
  });
};

export const useCreateClient = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateClientInput) => clientApi.createClient(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client created successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to create client');
    },
  });
};

export const useUpdateClient = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateClientInput }) =>
      clientApi.updateClient(id, input),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      void queryClient.invalidateQueries({ queryKey: ['clients', data.id] });
      toast.success('Client updated successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update client');
    },
  });
};

const useEmergencyContactMutation = <TVars,>(
  run: (api: ReturnType<typeof useClientApi>, vars: TVars) => Promise<Client>,
  successMessage: string
) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: TVars) => run(clientApi, vars),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      void queryClient.invalidateQueries({ queryKey: ['clients', data.id] });
      toast.success(successMessage);
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update emergency contact');
    },
  });
};

export const useAddEmergencyContact = () =>
  useEmergencyContactMutation(
    (api, v: { clientId: string; input: EmergencyContactInput }) =>
      api.addEmergencyContact(v.clientId, v.input),
    'Emergency contact added'
  );

export const useUpdateEmergencyContact = () =>
  useEmergencyContactMutation(
    (api, v: { clientId: string; contactId: string; input: Partial<EmergencyContactInput> }) =>
      api.updateEmergencyContact(v.clientId, v.contactId, v.input),
    'Emergency contact updated'
  );

export const useRemoveEmergencyContact = () =>
  useEmergencyContactMutation(
    (api, v: { clientId: string; contactId: string }) =>
      api.removeEmergencyContact(v.clientId, v.contactId),
    'Emergency contact removed'
  );

const MANUAL_STATUS_LABELS: Record<ManualClientStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ON_HOLD: 'On Hold',
  DISCHARGED: 'Discharged',
  DECEASED: 'Deceased',
};

export const useUpdateClientStatus = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      status,
      reason,
    }: {
      id: string;
      status: ManualClientStatus;
      reason?: string;
    }) => {
      const trimmedReason = reason?.trim();
      return clientApi.updateClientStatus(id, {
        status,
        ...(trimmedReason ? { reason: trimmedReason } : {}),
      });
    },
    onSuccess: (data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      void queryClient.invalidateQueries({ queryKey: ['clients', data.id] });

      const statusLabel = MANUAL_STATUS_LABELS[variables.status];
      if (variables.status === 'DISCHARGED' || variables.status === 'DECEASED') {
        void queryClient.invalidateQueries({ queryKey: ['client-portal-access', data.id] });
        void queryClient.invalidateQueries({ queryKey: ['family-portal-access', data.id] });
        toast.success(
          `Client status updated to ${statusLabel}. Client and family portal access has been revoked.`
        );
      } else {
        toast.success(`Client status updated to ${statusLabel}.`);
      }
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update client status');
    },
  });
};

export const useDeleteClient = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => clientApi.deleteClient(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client deleted successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete client');
    },
  });
};

export const useClientsDashboard = (filters?: ClientSearchFilters & SearchParams) => {
  const clientApi = useClientApi();
  
  return useQuery({
    queryKey: ['clients', 'dashboard', filters],
    queryFn: () => clientApi.getClientsDashboard(filters),
    placeholderData: keepPreviousData,
  });
};

export const useBranches = () => {
  const clientApi = useClientApi();

  return useQuery({
    queryKey: ['branches'],
    queryFn: () => clientApi.getBranches(),
  });
};

export const useFamilyPortalAccess = (clientId: string | undefined) => {
  const clientApi = useClientApi();

  return useQuery({
    queryKey: ['family-portal-access', clientId],
    queryFn: () => clientApi.getFamilyPortalAccess(clientId!),
    enabled: !!clientId,
  });
};

export const useInviteFamilyPortal = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: string | { familyMemberId: string; sendEmail?: boolean }) => {
      const familyMemberId = typeof input === 'string' ? input : input.familyMemberId;
      const options = typeof input === 'string' ? undefined : { sendEmail: input.sendEmail };
      return clientApi.inviteFamilyPortal(familyMemberId, options);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['family-portal-access', clientId] });
      const sendEmail = typeof variables === 'string' ? true : variables.sendEmail !== false;
      if (sendEmail) {
        toast.success('Invitation sent successfully');
      }
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to send invitation');
    },
  });
};

export const useRevokeFamilyPortal = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ familyMemberId, reason }: { familyMemberId: string; reason: string }) =>
      clientApi.revokeFamilyPortal(familyMemberId, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-portal-access', clientId] });
      toast.success('Portal access revoked');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to revoke portal access');
    },
  });
};

export const useCreateFamilyMember = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateFamilyMemberInput) => clientApi.createFamilyMember(clientId!, input),
    onSuccess: (data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['family-portal-access', clientId] });
      if (variables.inviteNow) {
        if (data.emailSent === false) {
          toast.warning(
            data.emailError
              ? `Family member added, but invitation email failed: ${data.emailError}`
              : 'Family member added, but invitation email could not be sent'
          );
        } else {
          toast.success('Family member added and portal invitation sent');
        }
      } else {
        toast.success('Family member added');
      }
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to add family member');
    },
  });
};

export const useUpdateFamilyMember = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ familyMemberId, input }: { familyMemberId: string; input: UpdateFamilyMemberInput }) =>
      clientApi.updateFamilyMember(familyMemberId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-portal-access', clientId] });
      toast.success('Family member updated');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update family member');
    },
  });
};

export const useDeleteFamilyMember = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (familyMemberId: string) => clientApi.deleteFamilyMember(familyMemberId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['family-portal-access', clientId] });
      toast.success('Family member removed');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to remove family member');
    },
  });
};

export const useClientPortalAccess = (clientId: string | undefined, enabled = true) => {
  const clientApi = useClientApi();

  return useQuery({
    queryKey: ['client-portal-access', clientId],
    queryFn: () => clientApi.getClientPortalAccess(clientId!),
    enabled: !!clientId && enabled,
  });
};

export const useUpdateClientPortalSelfAccess = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (portalSelfAccessAllowed: boolean) =>
      clientApi.updateClientPortalSelfAccess(clientId!, portalSelfAccessAllowed),
    onSuccess: (_data, allowed) => {
      void queryClient.invalidateQueries({ queryKey: ['client-portal-access', clientId] });
      toast.success(
        allowed ? 'Client self-portal access enabled' : 'Client self-portal access disabled'
      );
    },
  });
};

export const useGetClientPortalInviteLink = (clientId: string | undefined) => {
  const clientApi = useClientApi();

  return useMutation({
    mutationFn: () => clientApi.getClientPortalInviteLink(clientId!),
  });
};

export const useInviteClientPortal = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => clientApi.inviteClientPortal(clientId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['client-portal-access', clientId] });
      toast.success('Invitation sent successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to send invitation');
    },
  });
};

export const useRevokeClientPortal = (clientId: string | undefined) => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ reason, suspend }: { reason: string; suspend?: boolean }) =>
      suspend === true
        ? clientApi.suspendClientPortal(clientId!, reason)
        : clientApi.revokeClientPortal(clientId!, reason),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['client-portal-access', clientId] });
      toast.success(variables.suspend === true ? 'Portal access suspended' : 'Portal access revoked');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update portal access');
    },
  });
};

export const useClientImportantNotes = (clientId: string | undefined) => {
  const clientApi = useClientApi();

  return useQuery({
    queryKey: ['clients', clientId, 'important-notes'],
    queryFn: () => clientApi.getClientImportantNotes(clientId!),
    enabled: !!clientId,
  });
};

export const useAddClientImportantNote = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      clientId,
      input,
    }: {
      clientId: string;
      input: CreateClientImportantNoteInput;
    }) => clientApi.addClientImportantNote(clientId, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['clients', variables.clientId, 'important-notes'],
      });
      toast.success('Important note added');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to add important note');
    },
  });
};

export const useUpdateClientImportantNote = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      clientId,
      noteId,
      input,
    }: {
      clientId: string;
      noteId: string;
      input: UpdateClientImportantNoteInput;
    }) => clientApi.updateClientImportantNote(clientId, noteId, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['clients', variables.clientId, 'important-notes'],
      });
      toast.success('Important note updated');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update important note');
    },
  });
};

export const useClientPreferredSchedule = (clientId?: string) => {
  const clientApi = useClientApi();

  return useQuery({
    queryKey: ['clients', clientId, 'preferred-schedule'],
    queryFn: () => clientApi.getClientPreferredSchedule(clientId!),
    enabled: Boolean(clientId),
  });
};

export const useUpdateClientPreferredSchedule = () => {
  const clientApi = useClientApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      clientId,
      input,
    }: {
      clientId: string;
      input: UpdateClientPreferredScheduleInput;
    }) => clientApi.updateClientPreferredSchedule(clientId, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['clients', variables.clientId, 'preferred-schedule'],
      });
      toast.success('Preferred schedule saved (reference only — no visits created)');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save preferred schedule');
    },
  });
};
