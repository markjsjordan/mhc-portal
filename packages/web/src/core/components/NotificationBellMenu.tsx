import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils.js';

export interface NotificationBellItem {
  id: string;
  title: string;
  summary?: string;
  createdAt?: string;
  read?: boolean;
  actionRequired?: boolean;
  href?: string;
}

export interface NotificationBellMenuProps {
  items: readonly NotificationBellItem[];
  actionRequiredCount: number;
  unreadCount?: number;
  allNotificationsHref?: string;
  onSelectItem?: (item: NotificationBellItem) => void;
  onMarkAllRead?: () => void;
  className?: string;
}

const MAX_PREVIEW_ITEMS = 5;
const DEFAULT_ALL_NOTIFICATIONS_HREF = '/family-portal/notifications';

function formatBadgeCount(count: number): string {
  return count > 9 ? '9+' : String(count);
}

function getPreviewTimestamp(item: NotificationBellItem): number {
  if (!item.createdAt) {
    return 0;
  }
  const parsed = Date.parse(item.createdAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function prioritizeItems(
  items: readonly NotificationBellItem[]
): NotificationBellItem[] {
  return [...items]
    .sort((a, b) => {
      const aAction = a.actionRequired ? 1 : 0;
      const bAction = b.actionRequired ? 1 : 0;
      if (aAction !== bAction) {
        return bAction - aAction;
      }

      const aUnread = a.read ? 0 : 1;
      const bUnread = b.read ? 0 : 1;
      if (aUnread !== bUnread) {
        return bUnread - aUnread;
      }

      return getPreviewTimestamp(b) - getPreviewTimestamp(a);
    })
    .slice(0, MAX_PREVIEW_ITEMS);
}

/**
 * Shared header notification bell button and popover preview menu.
 *
 * Previews are intentionally concise and avoid exposing sensitive ePHI in
 * URLs, browser notifications, or console logs.
 */
export const NotificationBellMenu: React.FC<NotificationBellMenuProps> = ({
  items,
  actionRequiredCount,
  unreadCount = 0,
  allNotificationsHref = DEFAULT_ALL_NOTIFICATIONS_HREF,
  onSelectItem,
  onMarkAllRead,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const previewItems = useMemo(() => prioritizeItems(items), [items]);
  const safeActionCount = Math.max(0, actionRequiredCount);
  const hasActionRequired = safeActionCount > 0;
  const badgeText = formatBadgeCount(safeActionCount);

  const ariaLabel = hasActionRequired
    ? `Notifications, ${badgeText} needing response`
    : 'Notifications';

  const handleSelectItem = (item: NotificationBellItem) => {
    onSelectItem?.(item);
    setOpen(false);
    if (item.href) {
      navigate(item.href);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ariaLabel}
          data-testid="notification-bell-trigger"
          className={cn('relative min-h-11 min-w-11 sm:min-h-9 sm:min-w-9', className)}
        >
          <Bell className="size-5" aria-hidden="true" />
          {hasActionRequired && (
            <Badge
              variant="destructive"
              data-testid="notification-bell-badge"
              className="pointer-events-none absolute -top-0.5 -right-0.5 h-5 min-w-5 bg-destructive px-1 text-[11px] font-semibold text-destructive-foreground"
            >
              {badgeText}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        data-testid="notification-bell-popover"
        className="w-80 p-0 sm:w-96"
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">
              Notifications
            </h2>
            <p className="text-xs text-muted-foreground">
              {hasActionRequired
                ? `${safeActionCount} needing response`
                : 'No items need a response'}
            </p>
          </div>
          {onMarkAllRead && unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onMarkAllRead}
              className="shrink-0 text-xs"
            >
              Mark all read
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto">
          {previewItems.length === 0 ? (
            <div
              data-testid="notification-bell-empty"
              className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center"
            >
              <CheckCircle2
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                You&apos;re all caught up
              </p>
              <p className="text-xs text-muted-foreground">
                There are no notifications needing your response right now.
              </p>
            </div>
          ) : (
            <ul className="divide-y" role="list">
              {previewItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none',
                      !item.read && 'bg-muted/30'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                      {item.actionRequired && (
                        <Badge
                          variant="destructive"
                          className="shrink-0 text-[10px]"
                        >
                          Action needed
                        </Badge>
                      )}
                    </div>
                    {item.summary && (
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {item.summary}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t px-4 py-2.5">
          <Link
            to={allNotificationsHref}
            onClick={() => setOpen(false)}
            className="block text-center text-xs font-medium text-primary hover:underline"
          >
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
};
