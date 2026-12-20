import type { ApiClient } from '@/core/services';
import type { PaginatedResult, SearchParams } from '@/core/types';
import type {
  Client,
  CreateClientInput,
  UpdateClientInput,
  ClientSearchFilters,
  FamilyPortalAccessRow,
  ClientPortalAccess,
  CreateFamilyMemberInput,
  UpdateFamilyMemberInput,
  ClientImportantNote,
  CreateClientImportantNoteInput,
  UpdateClientImportantNoteInput,
  ClientPreferredSchedule,
  UpdateClientPreferredScheduleInput,
} from '../types';

export type EmergencyContactInput = Omit<import('../types').EmergencyContact, 'id'> & { id?: string };

export interface DashboardClient {
  id: string;
  clientNumber: string;
  fullName: string;
  preferredName?: string;
  age: number;
  status: string;
  primaryPhone?: string | null;
  address?: {
    line1: string;
    city: string;
    state: string;
  } | null;
  alertsCount: number;
  criticalAlerts: number;
  hasCriticalRisks: boolean;
  programs: Array<{
    id: string;
    name: string;
  }>;
  nextVisit?: {
    date: Date;
    startTime: string;
  } | null;
  lastVisitDate?: Date | null;
  outstandingTasks: number;
}

export interface ClientVisitHistoryEntry {
  id: string;
  visitNumber: string;
  visitType: string;
  serviceTypeName: string;
  scheduledDate: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  scheduledDuration: number;
  actualStartTime?: string;
  actualEndTime?: string;
  actualDuration?: number;
  status: string;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    timestamp: string;
    automatic: boolean;
  }>;
  caregiverFirstName?: string;
  caregiverLastName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientVisitHistoryPage {
  items: ClientVisitHistoryEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ClientApiService {
  getClientVisitHistory(clientId: string, params?: { page?: number; limit?: number }): Promise<ClientVisitHistoryPage>;
  getClients(filters?: ClientSearchFilters & SearchParams): Promise<PaginatedResult<Client>>;
  getClientsDashboard(filters?: ClientSearchFilters & SearchParams): Promise<PaginatedResult<DashboardClient>>;
  getClientById(id: string): Promise<Client>;
  createClient(input: CreateClientInput): Promise<Client>;
  updateClient(id: string, input: UpdateClientInput): Promise<Client>;
  updateClientStatus(id: string, input: import('../types').UpdateClientStatusInput): Promise<Client>;
  deleteClient(id: string): Promise<void>;
  addEmergencyContact(clientId: string, input: EmergencyContactInput): Promise<Client>;
  updateEmergencyContact(clientId: string, contactId: string, input: Partial<EmergencyContactInput>): Promise<Client>;
  removeEmergencyContact(clientId: string, contactId: string): Promise<Client>;
  getBranches(): Promise<Array<{ id: string; name: string; code?: string; status?: string }>>;
  getFamilyPortalAccess(clientId: string): Promise<FamilyPortalAccessRow[]>;
  createFamilyMember(clientId: string, input: CreateFamilyMemberInput): Promise<FamilyPortalAccessRow>;
  updateFamilyMember(familyMemberId: string, input: UpdateFamilyMemberInput): Promise<FamilyPortalAccessRow>;
  deleteFamilyMember(familyMemberId: string): Promise<void>;
  inviteFamilyPortal(
    familyMemberId: string,
    options?: { sendEmail?: boolean }
  ): Promise<FamilyPortalAccessRow & { inviteUrl?: string }>;
  revokeFamilyPortal(familyMemberId: string, reason: string): Promise<FamilyPortalAccessRow>;
  getClientPortalAccess(clientId: string): Promise<ClientPortalAccess>;
  updateClientPortalSelfAccess(clientId: string, portalSelfAccessAllowed: boolean): Promise<ClientPortalAccess>;
  getClientPortalInviteLink(clientId: string): Promise<{ inviteUrl: string; inviteExpiresAt: string }>;
  inviteClientPortal(clientId: string): Promise<void>;
  revokeClientPortal(clientId: string, reason: string): Promise<void>;
  suspendClientPortal(clientId: string, reason: string): Promise<void>;
  getClientImportantNotes(clientId: string): Promise<ClientImportantNote[]>;
  addClientImportantNote(clientId: string, input: CreateClientImportantNoteInput): Promise<ClientImportantNote>;
  updateClientImportantNote(clientId: string, noteId: string, input: UpdateClientImportantNoteInput): Promise<ClientImportantNote>;
  getClientPreferredSchedule(clientId: string): Promise<ClientPreferredSchedule>;
  updateClientPreferredSchedule(clientId: string, input: UpdateClientPreferredScheduleInput): Promise<ClientPreferredSchedule>;
}

export const createClientApiService = (apiClient: ApiClient): ClientApiService => {
  return {
    async getClientVisitHistory(clientId: string, params?: { page?: number; limit?: number }): Promise<ClientVisitHistoryPage> {
      const qs = new URLSearchParams();
      qs.append('page', String(params?.page ?? 1));
      qs.append('limit', String(params?.limit ?? 10));
      const response = await apiClient.get<{ success: boolean; data: ClientVisitHistoryPage }>(
        `/api/clients/${clientId}/visit-history?${qs.toString()}`
      );
      return response.data;
    },

    async getClients(filters?: ClientSearchFilters & SearchParams): Promise<PaginatedResult<Client>> {
      const params = new URLSearchParams();
      if (filters?.query) params.append('query', filters.query);
      if (filters?.status) for (const s of filters.status) params.append('status', s);
      if (filters?.city) params.append('city', filters.city);
      if (filters?.state) params.append('state', filters.state);
      if (filters?.page) params.append('page', filters.page.toString());
      if (filters?.pageSize) params.append('pageSize', filters.pageSize.toString());
      if (filters?.sortBy) params.append('sortBy', filters.sortBy);
      if (filters?.sortDirection) params.append('sortDirection', filters.sortDirection);

      const queryString = params.toString();
      const response = await apiClient.get<{ success?: boolean; data?: PaginatedResult<Client> } | PaginatedResult<Client>>(
        `/api/clients${queryString ? `?${queryString}` : ''}`
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as PaginatedResult<Client>;
    },

    async getClientsDashboard(filters?: ClientSearchFilters & SearchParams): Promise<PaginatedResult<DashboardClient>> {
      const params = new URLSearchParams();
      if (filters?.query) params.append('q', filters.query);
      if (filters?.status) for (const s of filters.status) params.append('status', s);
      if (filters?.city) params.append('city', filters.city);
      if (filters?.state) params.append('state', filters.state);
      if (filters?.page) params.append('page', filters.page.toString());
      if (filters?.pageSize) params.append('limit', filters.pageSize.toString());

      const queryString = params.toString();
      const response = await apiClient.get<{ success?: boolean; data?: PaginatedResult<DashboardClient> } | PaginatedResult<DashboardClient>>(
        `/api/clients/dashboard${queryString ? `?${queryString}` : ''}`
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as PaginatedResult<DashboardClient>;
    },

    async getClientById(id: string): Promise<Client> {
      const response = await apiClient.get<{ success?: boolean; data?: Client } | Client>(`/api/clients/${id}`);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async createClient(input: CreateClientInput): Promise<Client> {
      const response = await apiClient.post<{ success?: boolean; data?: Client } | Client>('/api/clients', input);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async updateClient(id: string, input: UpdateClientInput): Promise<Client> {
      const response = await apiClient.patch<{ success?: boolean; data?: Client } | Client>(`/api/clients/${id}`, input);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async updateClientStatus(
      id: string,
      input: import('../types').UpdateClientStatusInput
    ): Promise<Client> {
      const response = await apiClient.patch<{ success?: boolean; data?: Client } | Client>(
        `/api/clients/${id}/status`,
        input
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async addEmergencyContact(clientId: string, input: EmergencyContactInput): Promise<Client> {
      const response = await apiClient.post<{ success?: boolean; data?: Client } | Client>(
        `/api/clients/${clientId}/emergency-contacts`,
        input
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async updateEmergencyContact(
      clientId: string,
      contactId: string,
      input: Partial<EmergencyContactInput>
    ): Promise<Client> {
      const response = await apiClient.patch<{ success?: boolean; data?: Client } | Client>(
        `/api/clients/${clientId}/emergency-contacts/${contactId}`,
        input
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async removeEmergencyContact(clientId: string, contactId: string): Promise<Client> {
      const response = await apiClient.delete<{ success?: boolean; data?: Client } | Client>(
        `/api/clients/${clientId}/emergency-contacts/${contactId}`
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as Client;
    },

    async deleteClient(id: string): Promise<void> {
      return apiClient.delete<void>(`/api/clients/${id}`);
    },

    async getBranches(): Promise<Array<{ id: string; name: string; code?: string; status?: string }>> {
      const response = await apiClient.get<{ success?: boolean; data?: Array<{ id: string; name: string; code?: string; status?: string }> } | Array<{ id: string; name: string; code?: string; status?: string }>>('/api/branches');
      if ('data' in response && Array.isArray(response.data)) {
        return response.data;
      }
      if (Array.isArray(response)) {
        return response;
      }
      return [];
    },

    async getFamilyPortalAccess(clientId: string): Promise<FamilyPortalAccessRow[]> {
      const response = await apiClient.get<{ success?: boolean; data?: FamilyPortalAccessRow[] } | FamilyPortalAccessRow[]>(
        `/api/clients/${clientId}/family-portal-access`
      );
      if ('data' in response && Array.isArray(response.data)) {
        return response.data;
      }
      if (Array.isArray(response)) {
        return response;
      }
      return [];
    },

    async createFamilyMember(clientId: string, input: CreateFamilyMemberInput): Promise<FamilyPortalAccessRow> {
      const response = await apiClient.post<{ success?: boolean; data?: FamilyPortalAccessRow } | FamilyPortalAccessRow>(
        `/api/clients/${clientId}/family-members`,
        input
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as FamilyPortalAccessRow;
    },

    async updateFamilyMember(familyMemberId: string, input: UpdateFamilyMemberInput): Promise<FamilyPortalAccessRow> {
      const response = await apiClient.patch<{ success?: boolean; data?: FamilyPortalAccessRow } | FamilyPortalAccessRow>(
        `/api/family-members/${familyMemberId}`,
        input
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as FamilyPortalAccessRow;
    },

    async deleteFamilyMember(familyMemberId: string): Promise<void> {
      await apiClient.delete(`/api/family-members/${familyMemberId}`);
    },

    async inviteFamilyPortal(
      familyMemberId: string,
      options?: { sendEmail?: boolean }
    ): Promise<FamilyPortalAccessRow & { inviteUrl?: string }> {
      const response = options
        ? await apiClient.post<
            { success?: boolean; data?: FamilyPortalAccessRow & { inviteUrl?: string } } | (FamilyPortalAccessRow & { inviteUrl?: string })
          >(`/api/family-members/${familyMemberId}/portal-invite`, options)
        : await apiClient.post<
            { success?: boolean; data?: FamilyPortalAccessRow & { inviteUrl?: string } } | (FamilyPortalAccessRow & { inviteUrl?: string })
          >(`/api/family-members/${familyMemberId}/portal-invite`);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as FamilyPortalAccessRow & { inviteUrl?: string };
    },

    async revokeFamilyPortal(familyMemberId: string, reason: string): Promise<FamilyPortalAccessRow> {
      const response = await apiClient.post<{ success?: boolean; data?: FamilyPortalAccessRow } | FamilyPortalAccessRow>(
        `/api/family-members/${familyMemberId}/portal-revoke`,
        { reason }
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as FamilyPortalAccessRow;
    },

    async getClientPortalAccess(clientId: string): Promise<ClientPortalAccess> {
      const response = await apiClient.get<{ success?: boolean; data?: ClientPortalAccess } | ClientPortalAccess>(
        `/api/clients/${clientId}/portal-access`
      );
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientPortalAccess;
    },

    async updateClientPortalSelfAccess(
      clientId: string,
      portalSelfAccessAllowed: boolean
    ): Promise<ClientPortalAccess> {
      const response = await apiClient.patch<
        { success?: boolean; data?: ClientPortalAccess } | ClientPortalAccess
      >(`/api/clients/${clientId}/portal-access`, { portalSelfAccessAllowed });
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientPortalAccess;
    },

    async getClientPortalInviteLink(
      clientId: string
    ): Promise<{ inviteUrl: string; inviteExpiresAt: string }> {
      const response = await apiClient.get<
        | { success?: boolean; data?: { inviteUrl: string; inviteExpiresAt: string } }
        | { inviteUrl: string; inviteExpiresAt: string }
      >(`/api/clients/${clientId}/portal-invite-link`);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as { inviteUrl: string; inviteExpiresAt: string };
    },

    async inviteClientPortal(clientId: string): Promise<void> {
      await apiClient.post(`/api/clients/${clientId}/portal-invite`);
    },

    async revokeClientPortal(clientId: string, reason: string): Promise<void> {
      await apiClient.post(`/api/clients/${clientId}/portal-revoke`, { reason });
    },

    async suspendClientPortal(clientId: string, reason: string): Promise<void> {
      await apiClient.post(`/api/clients/${clientId}/portal-suspend`, { reason });
    },

    async getClientImportantNotes(clientId: string): Promise<ClientImportantNote[]> {
      const response = await apiClient.get<
        { success?: boolean; data?: ClientImportantNote[] } | ClientImportantNote[]
      >(`/api/clients/${clientId}/important-notes`);
      if ('data' in response && Array.isArray(response.data)) {
        return response.data;
      }
      if (Array.isArray(response)) {
        return response;
      }
      return [];
    },

    async addClientImportantNote(
      clientId: string,
      input: CreateClientImportantNoteInput
    ): Promise<ClientImportantNote> {
      const response = await apiClient.post<
        { success?: boolean; data?: ClientImportantNote } | ClientImportantNote
      >(`/api/clients/${clientId}/important-notes`, input);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientImportantNote;
    },

    async updateClientImportantNote(
      clientId: string,
      noteId: string,
      input: UpdateClientImportantNoteInput
    ): Promise<ClientImportantNote> {
      const response = await apiClient.patch<
        { success?: boolean; data?: ClientImportantNote } | ClientImportantNote
      >(`/api/clients/${clientId}/important-notes/${noteId}`, input);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientImportantNote;
    },

    async getClientPreferredSchedule(
      clientId: string
    ): Promise<ClientPreferredSchedule> {
      const response = await apiClient.get<
        { success?: boolean; data?: ClientPreferredSchedule } | ClientPreferredSchedule
      >(`/api/clients/${clientId}/preferred-schedule`);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientPreferredSchedule;
    },

    async updateClientPreferredSchedule(
      clientId: string,
      input: UpdateClientPreferredScheduleInput
    ): Promise<ClientPreferredSchedule> {
      const response = await apiClient.put<
        { success?: boolean; data?: ClientPreferredSchedule } | ClientPreferredSchedule
      >(`/api/clients/${clientId}/preferred-schedule`, input);
      if ('data' in response && response.data) {
        return response.data;
      }
      return response as ClientPreferredSchedule;
    },
  };
};
