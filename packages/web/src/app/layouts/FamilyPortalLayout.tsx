/**
 * Family Portal Layout
 *
 * Simplified layout for family members with left sidebar navigation
 */

import React, { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { Home, Settings, LogOut, X, Menu, MessageCircle, Calendar, ClipboardList, Heart, Bell } from 'lucide-react';
import { useAuth } from '@/core/hooks';
import { AppFooter, NotificationBellMenu } from '@/core/components';
import { Button } from '@/components/ui/button.js';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', path: '/family-portal', icon: <Home className="h-5 w-5" /> },
  { label: 'Messages', path: '/family-portal/messages', icon: <MessageCircle className="h-5 w-5" /> },
  { label: 'Schedule', path: '/family-portal/schedule', icon: <Calendar className="h-5 w-5" /> },
  { label: 'Care Plan', path: '/family-portal/care-plan', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'Health Updates', path: '/family-portal/health-updates', icon: <Heart className="h-5 w-5" /> },
  { label: 'Notifications', path: '/family-portal/notifications', icon: <Bell className="h-5 w-5" /> },
];

export const FamilyPortalLayout: React.FC = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const handleLogout = async () => {
    sessionStorage.removeItem('familyMemberId');
    sessionStorage.removeItem('clientId');
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-gray-900 bg-opacity-50 z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 h-[100dvh] bg-white border-r border-gray-200 transform transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          {/* Header */}
          <div className="shrink-0 flex items-center justify-between h-16 px-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">Family Portal</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsSidebarOpen(false)}
              className="lg:hidden text-gray-600"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/family-portal'}
                onClick={() => setIsSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary-50 text-primary-700'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Footer with Settings and Logout */}
          <div className="shrink-0 sticky bottom-0 bg-white border-t border-gray-200 p-3 space-y-1">
            <NavLink
              to="/family-portal/settings"
              onClick={() => setIsSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-gray-700 hover:bg-gray-100'
                }`
              }
            >
              <Settings className="h-5 w-5" />
              Settings
            </NavLink>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                handleLogout();
                setIsSidebarOpen(false);
              }}
              className="flex items-center justify-start gap-3 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 w-full h-auto"
            >
              <LogOut className="h-5 w-5" />
              Logout
            </Button>
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div className="min-h-screen flex flex-col lg:pl-64">
        {/* Top header bar for mobile menu button */}
        <header className="bg-white border-b border-gray-200 lg:hidden">
          <div className="flex items-center justify-between h-16 px-4">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsSidebarOpen(true)}
              className="text-gray-600"
              aria-label="Open sidebar"
            >
              <Menu className="h-6 w-6" />
            </Button>
            <h1 className="text-lg font-semibold text-gray-900">Family Portal</h1>
            <NotificationBellMenu items={[]} actionRequiredCount={0} />
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>

        <AppFooter />
      </div>
    </div>
  );
};
