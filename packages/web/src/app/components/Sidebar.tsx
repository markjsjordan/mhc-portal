import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  Users,
  Calendar,
  CalendarClock,
  ClipboardList,
  CheckSquare,
  DollarSign,
  Settings,
  LogOut,
  X,
  ClipboardCheck,
  AlertTriangle,
  Shield,
  MessageCircle,
  Construction,
} from 'lucide-react';
import { cn, isCarePlansSuperAdmin } from '@/core/utils';
import { useAuth, usePermissions } from '@/core/hooks';
import type { Section } from '@/core/types';
import { Button } from '@/components/ui/button.js';

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isDesktopOpen?: boolean;
}

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  permission?: string;
  section?: Section;
  devOnly?: boolean;
}

// eslint-disable-next-line react-refresh/only-export-components
export const HIDDEN_NAV_LABELS: readonly string[] = [
  'Tasks',
  'Time Tracking',
  'Billing',
  'Quality Assurance',
  'Compliance',
];

const navItems: NavItem[] = [
  { label: 'Dashboard', path: '/', icon: <Home className="h-5 w-5" /> },
  {
    label: 'My Schedule',
    path: '/caregiver/schedule',
    icon: <Calendar className="h-5 w-5" />,
    permission: 'availability:read-own',
  },
  {
    label: 'Messages',
    path: '/caregiver/messages',
    icon: <MessageCircle className="h-5 w-5" />,
  },
  {
    label: 'Clients',
    path: '/clients',
    icon: <Users className="h-5 w-5" />,
    permission: 'clients:read',
    section: 'clients',
  },
  {
    label: 'Caregivers',
    path: '/caregivers',
    icon: <Users className="h-5 w-5" />,
    permission: 'caregivers:read',
    section: 'caregivers',
  },
  {
    label: 'Visits',
    path: '/scheduling',
    icon: <Calendar className="h-5 w-5" />,
    permission: 'visits:read',
    section: 'visits',
  },
  {
    label: 'Calendar',
    path: '/scheduling/calendar',
    icon: <Calendar className="h-5 w-5" />,
    permission: 'visits:read',
    section: 'scheduling',
  },
  {
    label: 'Schedule Builder',
    path: '/scheduling/builder',
    icon: <CalendarClock className="h-5 w-5" />,
    permission: 'visits:read',
    section: 'scheduling',
  },
  {
    label: 'Staff Availability',
    path: '/scheduling/availability',
    icon: <Users className="h-5 w-5" />,
    permission: 'visits:read',
    section: 'scheduling',
  },
  {
    label: 'Care Plans',
    path: '/care-plans',
    icon: <ClipboardList className="h-5 w-5" />,
    permission: 'care_plans:read',
    section: 'care-plans',
    devOnly: true,
  },
  {
    label: 'Tasks',
    path: '/tasks',
    icon: <CheckSquare className="h-5 w-5" />,
    permission: 'tasks:read',
    section: 'tasks',
  },
  {
    label: 'Billing',
    path: '/billing',
    icon: <DollarSign className="h-5 w-5" />,
    permission: 'billing:read',
    section: 'billing',
  },
  {
    label: 'Messages',
    path: '/messages',
    icon: <MessageCircle className="h-5 w-5" />,
    permission: 'messages:view',
    section: 'messages',
  },
  {
    label: 'Incidents',
    path: '/incidents',
    icon: <AlertTriangle className="h-5 w-5" />,
    permission: 'incidents:read',
    section: 'incidents',
    devOnly: true,
  },
  {
    label: 'Quality Assurance',
    path: '/quality-assurance',
    icon: <ClipboardCheck className="h-5 w-5" />,
    permission: 'audits:view',
    section: 'compliance',
  },
  {
    label: 'Compliance',
    path: '/compliance',
    icon: <Shield className="h-5 w-5" />,
    permission: 'compliance:read',
    section: 'compliance',
  },
  {
    label: 'Admin',
    path: '/admin',
    icon: <Settings className="h-5 w-5" />,
    permission: 'admin:access',
    section: 'admin-settings',
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, isDesktopOpen = false }) => {
  const { logout, user } = useAuth();
  const { can, canSection } = usePermissions();

  const isAdminRole = !!user?.roles.some((role) =>
    ['SUPER_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN', 'ADMIN'].includes(role)
  );

  const handleNavClick = () => {
    onClose();
  };

  // Filter navigation items based on permissions and roles
  const filteredNavItems = navItems.filter((item) => {
    // Hide items specified in HIDDEN_NAV_LABELS
    if (HIDDEN_NAV_LABELS.includes(item.label)) {
      return false;
    }

    // Care Plans area is restricted to super admin (markjsjordan@gmail.com)
    if (item.path === '/care-plans' && !isCarePlansSuperAdmin(user)) {
      return false;
    }

    // Incidents are restricted to SUPER_ADMIN
    if (item.path === '/incidents') {
      return !!user?.roles.includes('SUPER_ADMIN');
    }

    // Staff Messages: visible to all staff roles
    if (item.path === '/messages') {
      const staffMessageRoles = [
        'SUPER_ADMIN',
        'ORG_ADMIN',
        'ADMIN',
        'BRANCH_ADMIN',
        'COORDINATOR',
        'SCHEDULER',
        'NURSE',
        'RN',
        'CLINICAL_SUPERVISOR',
        'CARE_MANAGER',
      ];
      return !!user?.roles.some((role) => staffMessageRoles.includes(role));
    }

    // Caregiver Messages: visible to CAREGIVER role
    if (item.path === '/caregiver/messages') {
      return !!user?.roles.includes('CAREGIVER');
    }

    // Section-based access control: if item has a section, check READ access
    if (item.section && !canSection(item.section, 'READ')) {
      return false;
    }

    // Always show dashboard
    if (item.path === '/') return true;

    // Admin section: visible to admin-tier roles regardless of the
    // granular admin:access permission, since SUPER_ADMIN/ORG_ADMIN users
    // are commonly granted broad resource wildcards (e.g. "clients:*")
    // rather than an explicit "admin:access" entry.
    if (item.path === '/admin' || item.path === '/admin/data') {
      const adminRoles = ['SUPER_ADMIN', 'ORG_ADMIN', 'BRANCH_ADMIN', 'ADMIN'];
      if (user?.roles.some((role) => adminRoles.includes(role))) {
        return true;
      }
      if (item.permission && !can(item.permission)) return false;
      return true;
    }

    // My Schedule: visible to CAREGIVER role or users with availability:read-own
    if (item.path === '/caregiver/schedule') {
      const caregiverRoles = ['CAREGIVER'];
      return can('availability:read-own') || !!user?.roles.some((role) => caregiverRoles.includes(role));
    }

    // Check permission if specified
    if (item.permission && !can(item.permission)) return false;

    return true;
  });

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-gray-900 bg-opacity-50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 h-[100dvh] bg-white border-r border-gray-200',
          'transform transition-transform duration-200 ease-in-out',
          isOpen ? 'translate-x-0' : '-translate-x-full',
          isDesktopOpen ? 'lg:translate-x-0' : 'lg:-translate-x-full'
        )}
      >
        <div className="flex flex-col h-full overflow-hidden">
          {/* Close button */}
          <div className="shrink-0 flex items-center justify-between h-16 px-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold">Menu</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto">
            {filteredNavItems.map((item) => {
              // Add IDs for tour targeting
              let id: string | undefined;
              if (item.path === '/clients') id = 'clients-nav';
              if (item.path === '/scheduling') id = 'scheduling';
              if (item.path === '/care-plans') id = 'care-plan';
              if (item.path === '/tasks') id = 'tasks';

              const linkTo = item.path === '/' && isAdminRole ? '/dashboard' : item.path;

              return (
                <NavLink
                  key={item.path}
                  id={id}
                  to={linkTo}
                  end={item.path === '/scheduling' || item.path === '/'}
                  onClick={handleNavClick}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    )
                  }
                >
                  {item.icon}
                  <span className="flex-1">{item.label}</span>
                  {item.devOnly && (
                    <span
                      title="In development — not live (Super Admin only)"
                      aria-label="In development — not live"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800"
                    >
                      <Construction className="h-3 w-3 text-amber-600" aria-hidden="true" />
                      Not Live
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Footer */}
          <div
            data-testid="sidebar-footer"
            className="shrink-0 sticky bottom-0 bg-white border-t border-gray-200 p-3 space-y-1"
          >
            <NavLink
              to="/settings"
              onClick={handleNavClick}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-gray-700 hover:bg-gray-100'
                )
              }
            >
              <Settings className="h-5 w-5" />
              Settings
            </NavLink>
            <Button
              variant="ghost"
              className="w-full justify-start gap-3 px-3 py-2 h-auto text-sm font-medium text-gray-700 hover:bg-gray-100 font-normal"
              onClick={() => {
                logout();
                onClose();
              }}
            >
              <LogOut className="h-5 w-5" />
              Logout
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
};
