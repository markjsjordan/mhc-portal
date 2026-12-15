import React from 'react';
import { Button } from '@/components/ui/button.js';
import type { DominantVisitStatus } from '../../utils/week-load.js';

interface CaregiverLoadCellProps {
  caregiverName: string;
  date: string;
  hours: number;
  visitCount?: number;
  dominantStatus?: DominantVisitStatus;
  availabilityBadge?: 'PTO' | 'Off' | null;
  onClick: () => void;
}

const STATUS_DOT_COLORS: Record<DominantVisitStatus, string> = {
  assigned: '#16a34a',   // green
  unassigned: '#d97706', // amber
  completed: '#6b7280',  // grey
};

const PILL_STYLES: Record<DominantVisitStatus, { backgroundColor: string; color: string; borderColor: string }> = {
  assigned: {
    backgroundColor: '#dcfce7',
    color: '#14532d',
    borderColor: '#bbf7d0',
  },
  unassigned: {
    backgroundColor: '#fef3c7',
    color: '#78350f',
    borderColor: '#fde68a',
  },
  completed: {
    backgroundColor: '#f3f4f6',
    color: '#1f2937',
    borderColor: '#e5e7eb',
  },
};

export const CaregiverLoadCell: React.FC<CaregiverLoadCellProps> = ({
  caregiverName,
  date,
  hours,
  visitCount = 0,
  dominantStatus = 'assigned',
  availabilityBadge = null,
  onClick,
}) => {
  // Format date readable for aria-label: e.g. Mon Nov 9 (no comma between Mon and Nov to match spec exactly)
  const formattedDate = (() => {
    try {
      const parts = date.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0]!, 10), parseInt(parts[1]!, 10) - 1, parseInt(parts[2]!, 10));
        const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
        const month = d.toLocaleDateString('en-US', { month: 'short' });
        const dayNum = d.getDate();
        return `${weekday} ${month} ${dayNum}`;
      }
    } catch {
      // fallback
    }
    return date;
  })();

  const visitLabel = visitCount === 1 ? '1 visit' : `${visitCount} visits`;
  const visitSuffix = visitCount > 0 ? `, ${visitLabel}` : '';
  const badgeSuffix = availabilityBadge ? `, ${availabilityBadge}` : '';
  const ariaLabel = `${caregiverName}, ${formattedDate}, ${hours > 0 ? `${hours} hours` : '0 hours'}${visitSuffix}${badgeSuffix}`;

  const cellBackground = (() => {
    if (hours > 0) return '#D3F9D8';
    if (availabilityBadge === 'PTO') return '#FFE3E3';
    if (availabilityBadge === 'Off') return '#F8F9FA';
    return 'transparent';
  })();

  const cellBorder = (() => {
    if (hours > 0) return '2px solid #2F9E44';
    if (availabilityBadge === 'PTO') return '2px solid #E03131';
    if (availabilityBadge === 'Off') return '2px solid #ADB5BD';
    return '1px solid #e5e7eb';
  })();

  const pillTheme = PILL_STYLES[dominantStatus];
  const dotColor = STATUS_DOT_COLORS[dominantStatus];

  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="caregiver-load-pill focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3B5BDB] focus-visible:outline-offset-2"
      style={{
        width: '100%',
        minHeight: '44px',
        padding: '6px 4px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        overflow: 'visible',
        whiteSpace: 'nowrap',
        background: cellBackground,
        border: cellBorder,
        borderRadius: '6px',
        cursor: 'pointer',
        transition: 'background-color 0.15s, border-color 0.15s',
        color: hours > 0 ? '#111827' : '#4b5563',
        fontSize: '12px',
        fontWeight: hours > 0 ? 600 : 400,
      }}
    >
      {visitCount > 0 && (
        <span
          data-testid="week-cell-visit-pill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '2px 8px',
            borderRadius: '9999px',
            fontSize: '12px',
            fontWeight: 600,
            lineHeight: 1.4,
            whiteSpace: 'nowrap',
            backgroundColor: pillTheme.backgroundColor,
            color: pillTheme.color,
            border: `1px solid ${pillTheme.borderColor}`,
          }}
        >
          <span
            data-testid="week-cell-status-dot"
            data-status={dominantStatus}
            aria-hidden="true"
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              backgroundColor: dotColor,
              flexShrink: 0,
            }}
          />
          <span>{visitLabel}</span>
        </span>
      )}
      {availabilityBadge && (
        <span
          data-testid={availabilityBadge === 'PTO' ? 'week-cell-pto-badge' : 'week-cell-off-badge'}
          style={{
            fontSize: '10px',
            fontWeight: 600,
            lineHeight: 1.2,
            padding: '1px 5px',
            borderRadius: '4px',
            backgroundColor: availabilityBadge === 'PTO' ? '#fee2e2' : '#e5e7eb',
            color: availabilityBadge === 'PTO' ? '#b91c1c' : '#4b5563',
          }}
        >
          {availabilityBadge}
        </span>
      )}
    </Button>
  );
};

