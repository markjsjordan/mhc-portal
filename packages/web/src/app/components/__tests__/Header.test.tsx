import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Header } from '../Header';

// Mock useAuth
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
  }),
}));

function renderHeader(onMenuClick = vi.fn()) {
  return render(
    <MemoryRouter>
      <Header onMenuClick={onMenuClick} />
    </MemoryRouter>
  );
}

describe('Header component', () => {
  it('renders hamburger menu button with accessible label and minimum 44px tap target on all screen sizes', () => {
    const handleMenuClick = vi.fn();
    renderHeader(handleMenuClick);

    const menuButton = screen.getByRole('button', { name: /open navigation menu/i });
    expect(menuButton).toBeInTheDocument();
    expect(menuButton.className).toMatch(/min-w-\[44px\]/);
    expect(menuButton.className).toMatch(/min-h-\[44px\]/);
    expect(menuButton.className).not.toContain('lg:hidden');

    fireEvent.click(menuButton);
    expect(handleMenuClick).toHaveBeenCalledTimes(1);
  });

  it('renders notification bell button with accessible label and minimum 44px tap target', () => {
    renderHeader();

    const bellButton = screen.getByRole('button', { name: /notifications/i });
    expect(bellButton).toBeInTheDocument();
    expect(bellButton.className).toMatch(/min-w-\[44px\]/);
    expect(bellButton.className).toMatch(/min-h-\[44px\]/);
  });

  it('renders user profile avatar button with accessible label and minimum 44px tap target', () => {
    renderHeader();

    const profileButton = screen.getByRole('button', { name: /user profile/i });
    expect(profileButton).toBeInTheDocument();
    expect(profileButton.className).toMatch(/min-w-\[44px\]/);
    expect(profileButton.className).toMatch(/min-h-\[44px\]/);
  });

  it('renders icon-only logo mark for small mobile (< 360px) and full logo for >= 360px', () => {
    renderHeader();

    const iconMark = screen.getByTestId('header-logo-icon');
    expect(iconMark).toBeInTheDocument();
    expect(iconMark.className).toContain('block min-[360px]:hidden');

    const fullLogo = screen.getByTestId('header-logo-full');
    expect(fullLogo).toBeInTheDocument();
    expect(fullLogo.className).toContain('hidden min-[360px]:block');
    expect(fullLogo.className).toContain('max-w-full');
    expect(fullLogo.className).toContain('object-contain');
  });

  it('renders user info and role badge for desktop/tablet view', () => {
    renderHeader();

    expect(screen.getByText('Jane Admin')).toBeInTheDocument();
    expect(screen.getByText('Administrator')).toBeInTheDocument();
  });

  it('renders the shield icon inside the header role pill container with gap spacing', () => {
    renderHeader();

    const rolePill = screen.getByTestId('header-role-pill');
    expect(rolePill).toBeInTheDocument();
    expect(rolePill.className).toContain('inline-flex');
    expect(rolePill.className).toContain('items-center');
    expect(rolePill.className).toContain('gap-1');
    expect(rolePill.querySelector('svg')).not.toBeNull();
  });
});
