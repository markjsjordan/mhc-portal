import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { AppShell } from '../AppShell';

const mockUser = {
  id: 'usr_123',
  name: 'Jane Admin',
  email: 'admin@folkcare.example',
  roles: ['ADMIN'],
};

vi.mock('@/core/hooks', () => ({
  useAuth: () => ({
    user: mockUser,
    isAuthenticated: true,
    logout: vi.fn(),
  }),
  usePermissions: () => ({
    can: vi.fn(() => true),
    canAny: vi.fn(() => true),
    canAll: vi.fn(() => true),
    hasRole: vi.fn(() => true),
    hasAnyRole: vi.fn(() => true),
    canSection: vi.fn(() => true),
  }),
  useIdleLogout: vi.fn(),
}));

describe('AppShell component', () => {
  let localStorageMock: Record<string, string> = {};

  beforeEach(() => {
    localStorageMock = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => localStorageMock[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        localStorageMock[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete localStorageMock[key];
      }),
      clear: vi.fn(() => {
        localStorageMock = {};
      }),
    });

    // Default to desktop matchMedia
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: query.includes('min-width: 1024px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  const renderShell = (path = '/') =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell>
          <Link to="/other">Go other</Link>
          <div>Page Content</div>
        </AppShell>
      </MemoryRouter>
    );

  it('renders with sidebar closed on desktop by default (no lg:pl-64)', () => {
    renderShell();
    expect(screen.getByText('Page Content')).toBeInTheDocument();
    expect(screen.getByTestId('app-shell-content').className).not.toContain('lg:pl-64');
  });

  it('ignores persisted sidebar_desktop_open=true and stays closed', () => {
    localStorageMock['sidebar_desktop_open'] = 'true';
    renderShell();
    expect(screen.getByTestId('app-shell-content').className).not.toContain('lg:pl-64');
  });

  it('toggles sidebar on desktop when hamburger is clicked', () => {
    renderShell();
    const hamburger = screen.getByRole('button', { name: /open navigation menu/i });
    const contentWrapper = screen.getByTestId('app-shell-content');
    fireEvent.click(hamburger);
    expect(contentWrapper.className).toContain('lg:pl-64');
    fireEvent.click(hamburger);
    expect(contentWrapper.className).not.toContain('lg:pl-64');
  });

  it('closes sidebar when close button (X) is clicked on desktop', () => {
    renderShell();
    const contentWrapper = screen.getByTestId('app-shell-content');
    fireEvent.click(screen.getByRole('button', { name: /open navigation menu/i }));
    expect(contentWrapper.className).toContain('lg:pl-64');
    fireEvent.click(screen.getByRole('button', { name: /close sidebar/i }));
    expect(contentWrapper.className).not.toContain('lg:pl-64');
  });

  it('closes the open desktop sidebar after navigating to a new route', () => {
    renderShell();
    const contentWrapper = screen.getByTestId('app-shell-content');
    fireEvent.click(screen.getByRole('button', { name: /open navigation menu/i }));
    expect(contentWrapper.className).toContain('lg:pl-64');
    fireEvent.click(screen.getByText('Go other'));
    expect(contentWrapper.className).not.toContain('lg:pl-64');
  });

  it('opens mobile sidebar drawer on mobile when hamburger is clicked', () => {
    // Stub mobile matchMedia
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })));

    const { container } = render(
      <MemoryRouter>
        <AppShell>
          <div>Page Content</div>
        </AppShell>
      </MemoryRouter>
    );

    // Initially mobile backdrop is not visible
    expect(container.querySelector('.fixed.inset-0.bg-gray-900')).toBeNull();

    const hamburger = screen.getByRole('button', { name: /open navigation menu/i });
    fireEvent.click(hamburger);

    // Now mobile backdrop is rendered
    expect(container.querySelector('.fixed.inset-0.bg-gray-900')).toBeInTheDocument();
  });

  it('closes the mobile drawer on backdrop click and on navigation', () => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })));
    const { container } = renderShell();
    const backdropSel = '.fixed.inset-0.bg-gray-900';
    fireEvent.click(screen.getByRole('button', { name: /open navigation menu/i }));
    fireEvent.click(container.querySelector(backdropSel) as Element);
    expect(container.querySelector(backdropSel)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /open navigation menu/i }));
    expect(container.querySelector(backdropSel)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Go other'));
    expect(container.querySelector(backdropSel)).toBeNull();
  });
});
