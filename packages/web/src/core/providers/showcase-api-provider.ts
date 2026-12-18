// @ts-nocheck - Pre-existing showcase code with type mismatches
/**
 * Showcase API Provider
 * 
 * In-browser demo implementation without backend
 */


import type { ApiProvider } from './api-provider.interface';
import type { ApiClient } from '../services/api-client';
import type { AuthResponse, LoginCredentials, User } from '../types/auth';
import type { RequestConfig } from '../types/api';
import { getInitialShowcaseData, type ShowcaseData, type DemoUser } from './showcase-data';

const STORAGE_KEY = 'folkcare-showcase-data';
const AUTH_KEY = 'folkcare-showcase-auth';

export class ShowcaseApiProvider implements ApiProvider {
  private data: ShowcaseData;
  private currentUser: DemoUser | null = null;
  private autoLogin: boolean;
  private defaultRole: string;
  private persistData: boolean;

  constructor(options: {
    autoLogin?: boolean;
    defaultRole?: string;
    persistData?: boolean;
  } = {}) {
    this.autoLogin = options.autoLogin ?? true;
    this.defaultRole = options.defaultRole ?? 'coordinator';
    this.persistData = options.persistData ?? true;
    this.data = getInitialShowcaseData();
  }

  async initialize(): Promise<void> {
    // Load data from localStorage if persistence is enabled
    if (this.persistData) {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          this.data = JSON.parse(stored);
        } catch (error) {
          console.warn('Failed to load showcase data from localStorage', error);
          this.data = getInitialShowcaseData();
        }
      }

      // Load auth state
      const authStored = localStorage.getItem(AUTH_KEY);
      if (authStored) {
        try {
          const auth = JSON.parse(authStored);
          this.currentUser = this.data.users.find(u => u.id === auth.userId) ?? null;
        } catch (error) {
          console.warn('Failed to load auth state', error);
        }
      }
    }

    // Auto-login if enabled and no user is logged in
    if (this.autoLogin && !this.currentUser) {
      const defaultUser = this.data.users.find(u => (u.roles as readonly string[]).includes(this.defaultRole)) ?? this.data.users[0];
      this.currentUser = defaultUser;
      this.saveAuthState();
    }
  }

  getApiClient(): ApiClient {
    return this.createMockApiClient();
  }

  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const user = this.data.users.find(
      u => u.email === credentials.email && u.password === credentials.password
    );

    if (!user) {
      throw {
        message: 'Invalid credentials',
        code: 'INVALID_CREDENTIALS',
      };
    }

    this.currentUser = user;
    this.saveAuthState();

    // Remove password from response
    const userWithoutPassword = { ...user };
    delete (userWithoutPassword as { password?: string }).password;

    return {
      token: `demo-token-${user.id}`,
      user: userWithoutPassword,
    };
  }

  async getCurrentUser(): Promise<User> {
    if (!this.currentUser) {
      throw {
        message: 'Not authenticated',
        code: 'NOT_AUTHENTICATED',
      };
    }

    const userWithoutPassword = { ...this.currentUser };
    delete (userWithoutPassword as { password?: string }).password;
    return userWithoutPassword;
  }

  async logout(): Promise<void> {
    this.currentUser = null;
    if (this.persistData) {
      localStorage.removeItem(AUTH_KEY);
    }
  }

  requiresAuth(): boolean {
    return !this.autoLogin;
  }

  getProviderName(): string {
    return 'Showcase Demo';
  }

  /**
   * Reset all data to initial state
   */
  resetData(): void {
    this.data = getInitialShowcaseData();
    this.saveData();
  }

  /**
   * Switch to a different user role
   */
  switchRole(role: string): void {
    const user = this.data.users.find(u => (u.roles as readonly string[]).includes(role));
    if (user) {
      this.currentUser = user;
      this.saveAuthState();
    }
  }

  private saveData(): void {
    if (this.persistData) {
      // SECURITY NOTE: Showcase demo only - localStorage used for client-side demo
      // lgtm[js/clear-text-storage-of-sensitive-data]
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); // lgtm[js/clear-text-storage-of-sensitive-data]
    }
  }

  private saveAuthState(): void {
    if (this.persistData && this.currentUser) {
      // SECURITY NOTE: This is SHOWCASE/DEMO code only - not production
      // localStorage is used intentionally for client-side demo that has no backend
      // CodeQL js/clear-text-storage-of-sensitive-data: Showcase demo with mock data only
      // In production: Use httpOnly cookies, server-side sessions, encryption
      // lgtm[js/clear-text-storage-of-sensitive-data]
      localStorage.setItem(AUTH_KEY, JSON.stringify({ userId: this.currentUser.id })); // lgtm[js/clear-text-storage-of-sensitive-data]
    }
  }

  private createMockApiClient(): ApiClient {
    const mockClient: ApiClient = {
      get: async <T>(url: string, config?: RequestConfig): Promise<T> => {
        return this.handleRequest('GET', url, undefined, config) as Promise<T>;
      },
      post: async <T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> => {
        return this.handleRequest('POST', url, data, config) as Promise<T>;
      },
      patch: async <T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> => {
        return this.handleRequest('PATCH', url, data, config) as Promise<T>;
      },
      put: async <T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> => {
        return this.handleRequest('PUT', url, data, config) as Promise<T>;
      },
      delete: async <T>(url: string, config?: RequestConfig): Promise<T> => {
        return this.handleRequest('DELETE', url, undefined, config) as Promise<T>;
      },
    };

    return mockClient;
  }

  private async handleRequest(
    method: string,
    url: string,
    data?: unknown,
    _config?: RequestConfig
  ): Promise<unknown> {
    // Simulate network delay
    const delay = 100 + (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % 200);
    await new Promise(resolve => setTimeout(resolve, delay));

    // Route to appropriate handler
    if (url.includes('/api/auth/login')) {
      return this.handleLogin(data as LoginCredentials);
    }
    if (url.includes('/api/auth/me')) {
      return this.getCurrentUser();
    }
    if (url.includes('/api/auth/logout')) {
      return this.logout();
    }
    if (url.includes('/api/caregivers/me/availability')) {
      return this.handleCaregiverAvailabilityEndpoint(method, url, data);
    }
    if (url.includes('/api/clients')) {
      return this.handleClientsEndpoint(method, url, data);
    }
    if (url.includes('/api/care-plans')) {
      return this.handleCarePlansEndpoint(method, url, data);
    }
    if (url.includes('/api/tasks')) {
      return this.handleTasksEndpoint(method, url, data);
    }
    if (url.includes('/api/shifts')) {
      return this.handleShiftsEndpoint(method, url, data);
    }
    if (url.includes('/api/evv-records')) {
      return this.handleEVVEndpoint(method, url, data);
    }
    if (url.includes('/api/invoices')) {
      return this.handleInvoicesEndpoint(method, url, data);
    }
    if (url.includes('/api/payroll')) {
      return this.handlePayrollEndpoint(method, url, data);
    }
    if (url.includes('/api/incidents')) {
      return this.handleIncidentsEndpoint(method, data);
    }
    if (url.includes('/api/users/profile')) {
      return this.handleUserProfileEndpoint();
    }
    if (url.includes('/api/organizations/') && url.includes('/invitations')) {
      return this.handleInvitationsEndpoint(method, url, data);
    }
    if (url.includes('/api/organizations/') && url.includes('/users')) {
      return this.handleOrgUsersEndpoint(method, url, data);
    }

    // Default: return empty success
    return { success: true };
  }

  private handleIncidentsEndpoint(method: string, data?: unknown): unknown {
    if (method === 'POST') {
      return {
        id: `demo-inc-${Date.now()}`,
        status: 'REPORTED',
        createdAt: new Date().toISOString(),
        ...((data as Record<string, unknown> | undefined) ?? {}),
      };
    }
    return [];
  }

  private handleUserProfileEndpoint(): unknown {
    const user = this.currentUser ?? this.data.users[0];
    const nameParts = user?.name.split(' ') ?? [];
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : 'Admin';
    return {
      success: true,
      data: {
        id: user?.id ?? 'demo-user-1',
        firstName: nameParts[0] ?? 'Demo',
        lastName,
        email: user?.email ?? 'admin@folkcare.example',
        organizationId: user?.organizationId ?? 'demo-org-1',
        roles: user?.roles ?? ['ORG_ADMIN'],
      },
    };
  }

  private handleInvitationsEndpoint(method: string, url: string, data?: unknown): unknown {
    const dataRecord = this.data as unknown as { invitations?: Record<string, unknown>[] };
    dataRecord.invitations ??= [];

    if (method === 'POST' && !url.endsWith('/resend')) {
      const body = (data as Record<string, unknown> | undefined) ?? {};
      const randomHex = globalThis.crypto.randomUUID().slice(0, 8);
      const token = `demo-invite-${Date.now().toString(36)}-${randomHex}`;
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invite = {
        id: `inv-${Date.now()}`,
        token,
        email: body.email ?? 'invited@example.com',
        firstName: body.firstName ?? null,
        lastName: body.lastName ?? null,
        roles: body.roles ?? ['CAREGIVER'],
        status: 'PENDING',
        expiresAt,
        createdAt: new Date().toISOString(),
      };
      dataRecord.invitations.unshift(invite);
      this.saveData();
      return {
        success: true,
        data: invite,
      };
    }
    if (method === 'GET') {
      return {
        success: true,
        data: dataRecord.invitations,
      };
    }
    return { success: true };
  }

  private handleOrgUsersEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'PUT') {
      const userIdMatch = /\/users\/([^/]+)$/.exec(url);
      const userId = userIdMatch ? userIdMatch[1] : undefined;
      const updatePayload = (data as Record<string, unknown> | undefined) ?? {};
      const user = this.data.users.find((u) => u.id === userId);
      if (user) {
        if (typeof updatePayload.firstName === 'string' && typeof updatePayload.lastName === 'string') {
          user.name = `${updatePayload.firstName} ${updatePayload.lastName}`;
        } else if (typeof updatePayload.firstName === 'string') {
          user.name = `${updatePayload.firstName} ${user.name.split(' ').slice(1).join(' ')}`;
        }
        if (typeof updatePayload.email === 'string') {
          user.email = updatePayload.email;
        }
        if (Array.isArray(updatePayload.roles)) {
          user.roles = updatePayload.roles as DemoUser['roles'];
        }
        this.saveData();
      }
      return {
        success: true,
        data: user ? {
          id: user.id,
          firstName: user.name.split(' ')[0] ?? 'Team',
          lastName: user.name.split(' ').slice(1).join(' ') || 'Member',
          email: user.email,
          roles: user.roles,
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
        } : undefined,
      };
    }

    return {
      success: true,
      data: this.data.users.map((u) => ({
        id: u.id,
        firstName: u.name.split(' ')[0] ?? 'Team',
        lastName: u.name.split(' ').slice(1).join(' ') || 'Member',
        email: u.email,
        roles: u.roles,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      })),
    };
  }
  private async handleLogin(credentials: LoginCredentials): Promise<AuthResponse> {
    return this.login(credentials);
  }

  private handleClientEmergencyContactsEndpoint(
    method: string,
    url: string,
    data?: unknown
  ): unknown | undefined {
    const ecMatch = /\/api\/clients\/([^/]+)\/emergency-contacts(?:\/([^/]+))?$/.exec(url);
    if (!ecMatch) return undefined;

    const [, id, contactId] = ecMatch;
    const index = this.data.clients.findIndex(c => c.id === id);
    if (index === -1) {
      throw { message: 'Client not found', code: 'NOT_FOUND' };
    }
    const client = this.data.clients[index] as Record<string, unknown>;
    const existing = Array.isArray(client.emergencyContacts)
      ? (client.emergencyContacts as Array<Record<string, unknown>>)
      : [];
    const payload = (data as Record<string, unknown> | undefined) ?? {};
    let nextContacts = existing;

    if (method === 'POST' && !contactId) {
      const newContact: Record<string, unknown> = {
        id: typeof payload.id === 'string' && payload.id ? payload.id : `ec-${Date.now()}`,
        ...payload,
      };
      const isPrimary = newContact.isPrimary === true || existing.length === 0;
      nextContacts = [
        ...existing.map(c => (isPrimary ? { ...c, isPrimary: false } : c)),
        { ...newContact, isPrimary },
      ];
    } else if ((method === 'PATCH' || method === 'PUT') && contactId) {
      if (!existing.some(c => c.id === contactId)) {
        throw { message: 'Emergency contact not found', code: 'NOT_FOUND' };
      }
      const promotePrimary = payload.isPrimary === true;
      nextContacts = existing.map(c => {
        if (c.id === contactId) {
          return { ...c, ...payload, id: contactId };
        }
        return promotePrimary ? { ...c, isPrimary: false } : c;
      });
    } else if (method === 'DELETE' && contactId) {
      const target = existing.find(c => c.id === contactId);
      if (!target) {
        throw { message: 'Emergency contact not found', code: 'NOT_FOUND' };
      }
      if (existing.length <= 1) {
        throw { message: 'At least one emergency contact is required', code: 'VALIDATION_ERROR' };
      }
      nextContacts = existing.filter(c => c.id !== contactId);
      if (target.isPrimary === true && nextContacts.length > 0 && !nextContacts.some(c => c.isPrimary === true)) {
        nextContacts[0] = { ...nextContacts[0], isPrimary: true };
      }
    }

    this.data.clients[index] = {
      ...this.data.clients[index],
      emergencyContacts: nextContacts,
      updatedAt: new Date().toISOString(),
    };
    this.saveData();
    return this.data.clients[index];
  }

  private handleClientsEndpoint(method: string, url: string, data?: unknown): unknown {
    const ecResult = this.handleClientEmergencyContactsEndpoint(method, url, data);
    if (ecResult !== undefined) {
      return ecResult;
    }

    if (method === 'GET') {
      const match = /\/api\/clients\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const client = this.data.clients.find(c => c.id === id);
        if (!client) {
          throw { message: 'Client not found', code: 'NOT_FOUND' };
        }
        return client;
      }
      return this.data.clients;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newClient = {
        id: `client-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.clients as unknown[]).push(newClient);
      this.saveData();
      return newClient;
    }

    if (method === 'PATCH' || method === 'PUT') {
      const match = /\/api\/clients\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.clients.findIndex(c => c.id === id);
        if (index === -1) {
          throw { message: 'Client not found', code: 'NOT_FOUND' };
        }
        const payload = (data as Record<string, unknown> | undefined) ?? {};
        this.data.clients[index] = {
          ...this.data.clients[index],
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        this.saveData();
        return this.data.clients[index];
      }
    }

    if (method === 'DELETE') {
      const match = /\/api\/clients\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.clients.findIndex(c => c.id === id);
        if (index === -1) {
          throw { message: 'Client not found', code: 'NOT_FOUND' };
        }
        this.data.clients.splice(index, 1);
        this.saveData();
        return { success: true };
      }
    }

    return { success: true };
  }

  private handleCarePlansEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/care-plans\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const plan = this.data.carePlans.find(p => p.id === id);
        if (!plan) {
          throw { message: 'Care plan not found', code: 'NOT_FOUND' };
        }
        return plan;
      }
      return this.data.carePlans;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newPlan = {
        id: `plan-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        coordinatorId: this.currentUser?.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.carePlans as unknown[]).push(newPlan);
      this.saveData();
      return newPlan;
    }

    if (method === 'PATCH' || method === 'PUT') {
      const match = /\/api\/care-plans\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.carePlans.findIndex(p => p.id === id);
        if (index === -1) {
          throw { message: 'Care plan not found', code: 'NOT_FOUND' };
        }
        const payload = (data as Record<string, unknown> | undefined) ?? {};
        this.data.carePlans[index] = {
          ...this.data.carePlans[index],
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        this.saveData();
        return this.data.carePlans[index];
      }
    }

    if (method === 'DELETE') {
      const match = /\/api\/care-plans\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.carePlans.findIndex(p => p.id === id);
        if (index === -1) {
          throw { message: 'Care plan not found', code: 'NOT_FOUND' };
        }
        this.data.carePlans.splice(index, 1);
        this.saveData();
        return { success: true };
      }
    }

    return { success: true };
  }

  private handleTasksEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/tasks\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const task = this.data.tasks.find(t => t.id === id);
        if (!task) {
          throw { message: 'Task not found', code: 'NOT_FOUND' };
        }
        return task;
      }
      return this.data.tasks;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newTask = {
        id: `task-${Date.now()}`,
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.tasks as unknown[]).push(newTask);
      this.saveData();
      return newTask;
    }

    if (method === 'PATCH' || method === 'PUT') {
      const match = /\/api\/tasks\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.tasks.findIndex(t => t.id === id);
        if (index === -1) {
          throw { message: 'Task not found', code: 'NOT_FOUND' };
        }
        const payload = (data as Record<string, unknown> | undefined) ?? {};
        this.data.tasks[index] = {
          ...this.data.tasks[index],
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        this.saveData();
        return this.data.tasks[index];
      }
    }

    return { success: true };
  }

  private handleShiftsEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/shifts\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const shift = this.data.shifts.find(s => s.id === id);
        if (!shift) {
          throw { message: 'Shift not found', code: 'NOT_FOUND' };
        }
        return shift;
      }
      return this.data.shifts;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newShift = {
        id: `shift-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.shifts as unknown[]).push(newShift);
      this.saveData();
      return newShift;
    }

    if (method === 'PATCH' || method === 'PUT') {
      const match = /\/api\/shifts\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const index = this.data.shifts.findIndex(s => s.id === id);
        if (index === -1) {
          throw { message: 'Shift not found', code: 'NOT_FOUND' };
        }
        const payload = (data as Record<string, unknown> | undefined) ?? {};
        this.data.shifts[index] = {
          ...this.data.shifts[index],
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        this.saveData();
        return this.data.shifts[index];
      }
    }

    return { success: true };
  }

  private handleEVVEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/evv-records\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const record = this.data.evvRecords.find(r => r.id === id);
        if (!record) {
          throw { message: 'EVV record not found', code: 'NOT_FOUND' };
        }
        return record;
      }
      return this.data.evvRecords;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newRecord = {
        id: `evv-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.evvRecords as unknown[]).push(newRecord);
      this.saveData();
      return newRecord;
    }

    return { success: true };
  }

  private handleInvoicesEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/invoices\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const invoice = this.data.invoices.find(i => i.id === id);
        if (!invoice) {
          throw { message: 'Invoice not found', code: 'NOT_FOUND' };
        }
        return invoice;
      }
      return this.data.invoices;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newInvoice = {
        id: `invoice-${Date.now()}`,
        invoiceNumber: `INV-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.invoices as unknown[]).push(newInvoice);
      this.saveData();
      return newInvoice;
    }

    return { success: true };
  }

  private handlePayrollEndpoint(method: string, url: string, data?: unknown): unknown {
    if (method === 'GET') {
      const match = /\/api\/payroll\/([^/]+)$/.exec(url);
      if (match) {
        const id = match[1];
        const payrun = this.data.payroll.find(p => p.id === id);
        if (!payrun) {
          throw { message: 'Payroll not found', code: 'NOT_FOUND' };
        }
        return payrun;
      }
      return this.data.payroll;
    }

    if (method === 'POST') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newPayrun = {
        id: `payrun-${Date.now()}`,
        ...payload,
        organizationId: this.currentUser?.organizationId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      (this.data.payroll as unknown[]).push(newPayrun);
      this.saveData();
      return newPayrun;
    }

    return { success: true };
  }

  private handleCaregiverAvailabilityEndpoint(method: string, url: string, data?: unknown): unknown {
    const urlObj = new URL(url, 'http://localhost');
    const weekStart = urlObj.searchParams.get('weekStart') ?? new Date().toISOString().split('T')[0]!;

    const defaultSchedule = {
      monday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      tuesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      wednesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      thursday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      friday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
      saturday: { available: false, timeSlots: [] },
      sunday: { available: false, timeSlots: [] },
    };

    if (method === 'GET') {
      const stored = localStorage.getItem(`showcase-availability-${weekStart}`);
      let schedule = defaultSchedule;
      let version = 1;
      let source = 'TEMPLATE';

      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          schedule = parsed.schedule ?? defaultSchedule;
          version = parsed.version ?? 1;
          source = 'OVERRIDE';
        } catch {
          // ignore parsing error
        }
      }

      return {
        schedule,
        editable: true,
        cutoffAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        conflicts: [],
        version,
        source,
      };
    }

    if (method === 'PUT') {
      const payload = (data as Record<string, unknown> | undefined) ?? {};
      const newVersion = typeof payload['expectedVersion'] === 'number' ? (payload['expectedVersion'] as number) + 1 : 2;
      const record = {
        schedule: payload['schedule'] ?? defaultSchedule,
        version: newVersion,
      };
      const targetWeek = typeof payload['weekStart'] === 'string' ? payload['weekStart'] : weekStart;
      localStorage.setItem(`showcase-availability-${targetWeek}`, JSON.stringify(record));

      return {
        success: true,
        version: newVersion,
        schedule: record.schedule,
      };
    }

    return { success: true };
  }
}
