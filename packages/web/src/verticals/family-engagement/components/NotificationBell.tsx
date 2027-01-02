/**
 * Notification Bell Component
 *
 * Header notification icon with unread badge
 */

import React from 'react';
import { NotificationBellMenu } from '@/core/components';

interface NotificationBellProps {
  unreadCount: number;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ unreadCount }) => {
  return (
    <NotificationBellMenu
      items={[]}
      actionRequiredCount={unreadCount}
      unreadCount={unreadCount}
    />
  );
};
