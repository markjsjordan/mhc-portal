export const parseDateOnly = (value: string | Date): Date => {
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[\sT])/.exec(value);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    return new Date(value);
  }
  if (
    value instanceof Date &&
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    return new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  }
  return value;
};

export const formatCalendarDate = (
  date: string | Date | undefined | null,
  options?: Intl.DateTimeFormatOptions
): string => {
  if (!date) return '—';
  const d = parseDateOnly(date);
  return new Intl.DateTimeFormat(
    'en-US',
    options ?? {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }
  ).format(d);
};

export const toDateKey = (date: string | Date): string => {
  if (typeof date === 'string') return date.slice(0, 10);
  return date.toISOString().slice(0, 10);
};

export const formatDate = (date: string | Date, options?: Intl.DateTimeFormatOptions): string => {
  let d: Date;
  if (typeof date === 'string') {
    const plainMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    d = plainMatch
      ? new Date(Number(plainMatch[1]), Number(plainMatch[2]) - 1, Number(plainMatch[3]))
      : new Date(date);
  } else {
    d = date;
  }
  return new Intl.DateTimeFormat('en-US', options ?? { 
    year: 'numeric', 
    month: 'short', 
    day: 'numeric' 
  }).format(d);
};

export const formatDateTime = (date: string | Date): string => {
  return formatDate(date, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const formatTime = (date: string | Date): string => {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
};

export const formatTime12Hour = (
  timeStr: string | undefined | null,
  fallback = '--:--'
): string => {
  if (!timeStr) return fallback;
  const trimmed = timeStr.trim();
  if (!trimmed) return fallback;

  // Already in 12-hour format (e.g. "9:00 AM" or "09:00:00 pm")
  const twelveHourMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)$/i.exec(trimmed);
  if (twelveHourMatch) {
    const hour = Number(twelveHourMatch[1]);
    const minute = twelveHourMatch[2];
    const period = twelveHourMatch[3]!.toUpperCase();
    if (hour >= 1 && hour <= 12) {
      return `${hour}:${minute} ${period}`;
    }
  }

  // 24-hour format (e.g. "09:00", "9:00", "13:30:00", "00:00")
  const twentyFourHourMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (twentyFourHourMatch) {
    const hour = Number(twentyFourHourMatch[1]);
    const minute = twentyFourHourMatch[2];
    if (hour >= 0 && hour <= 23) {
      const period = hour >= 12 ? 'PM' : 'AM';
      const displayHour = hour % 12 || 12;
      return `${displayHour}:${minute} ${period}`;
    }
  }

  return trimmed;
};

export const formatTimeRange12Hour = (
  startTime: string | undefined | null,
  endTime: string | undefined | null,
  separator = ' - '
): string => {
  return `${formatTime12Hour(startTime)}${separator}${formatTime12Hour(endTime)}`;
};

export const formatPhone = (phone: string): string => {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
  }
  return phone;
};

export const formatCurrency = (amount: number, currency = 'USD'): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);
};

export const formatDuration = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
};

export const truncate = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + '...';
};

export const capitalize = (text: string): string => {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
};
