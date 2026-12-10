import React from 'react';
import { Button } from '@/components/ui/button.js';

interface CaregiverLoadCellProps {
  caregiverName: string;
  date: string;
  hours: number;
  availabilityBadge?: 'PTO' | 'Off' | null;
  onClick: () => void;
}

export const CaregiverLoadCell: React.FC<CaregiverLoadCellProps> = ({
  caregiverName,
  date,
  hours,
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

  const formatHoursText = (h: number): string => {
    if (h <= 0) return '—';
    return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
  };

  const hoursDisplay = formatHoursText(hours);
  const badgeSuffix = availabilityBadge ? `, ${availabilityBadge}` : '';
  const ariaLabel = `${caregiverName}, ${formattedDate}, ${hours > 0 ? `${hours} hours` : '0 hours'}${badgeSuffix}`;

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

  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-label={ariaLabel}
      className="caregiver-load-pill focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3B5BDB] focus-visible:outline-offset-2"
      style={{
        width: '100%',
        minHeight: '44px',
        padding: '6px 4px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '2px',
        background: cellBackground,
        border: cellBorder,
        borderRadius: '6px',
        cursor: 'pointer',
        transition: 'background-color 0.15s, border-color 0.15s',
        color: hours > 0 ? '#111827' : '#4b5563',
        fontSize: '13px',
        fontWeight: hours > 0 ? 600 : 400,
      }}
    >
      <span>{hoursDisplay}</span>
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

