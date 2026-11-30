import type { ImportantDate } from './types';

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function monthName(month: number): string {
  return MONTHS_ES[month - 1] ?? '';
}

export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatHours(hours: number): string {
  return `${hours.toFixed(1)} h`;
}

export function daysSince(dateIso: string | null): number {
  if (!dateIso) return 0;
  const start = parseDateKey(dateIso.slice(0, 10));
  const today = new Date();
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.floor((todayUtc - startUtc) / 86_400_000));
}

export interface CountdownInfo {
  date: Date;
  days: number;
  label: string;
  isToday: boolean;
}

export function nextAnniversary(dateIso: string | null): CountdownInfo | null {
  if (!dateIso) return null;
  const base = parseDateKey(dateIso.slice(0, 10));
  const today = new Date();
  const todayUtc = localDayUtc(today);

  for (let year = today.getFullYear(); year <= today.getFullYear() + 2; year++) {
    const candidate = new Date(year, base.getMonth(), base.getDate());
    if (localDayUtc(candidate) >= todayUtc) {
      return countdown(candidate);
    }
  }
  return null;
}

function localDayUtc(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function countdown(date: Date): CountdownInfo {
  const days = Math.round(
    (localDayUtc(date) - localDayUtc(new Date())) / 86_400_000,
  );
  return {
    date,
    days,
    label: date.toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'long',
    }),
    isToday: days === 0,
  };
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export interface UpcomingOccurrence extends CountdownInfo {
  id: string;
  title: string;
  icon_name: string;
  color_hex: string;
}

export function nextImportantOccurrence(
  item: ImportantDate,
): UpcomingOccurrence | null {
  const today = new Date();
  const todayUtc = localDayUtc(today);
  let date: Date | null = null;

  if (item.date_type === 'ONE_TIME') {
    const candidate = parseDateKey(item.event_date.slice(0, 10));
    if (localDayUtc(candidate) >= todayUtc) date = candidate;
  } else if (
    item.date_type === 'RECURRING_REMINDER' &&
    item.recurrence_interval_days
  ) {
    const step = item.recurrence_interval_days;
    const rawBase = item.last_completed_at
      ? new Date(item.last_completed_at)
      : parseDateKey(item.event_date.slice(0, 10));
    let candidate = new Date(
      rawBase.getFullYear(),
      rawBase.getMonth(),
      rawBase.getDate(),
    );
    if (item.last_completed_at) {
      candidate = addDays(candidate, step);
    }
    const baseUtc = localDayUtc(candidate);
    if (baseUtc >= todayUtc) {
      date = candidate;
    } else {
      const diffDays = Math.floor((todayUtc - baseUtc) / 86_400_000);
      const cycles = Math.ceil(diffDays / step);
      date = addDays(candidate, cycles * step);
    }
  } else if (
    item.date_type === 'RECURRING_REMINDER' &&
    item.recurrence_day_of_month
  ) {
    const day = item.recurrence_day_of_month;
    let year = today.getFullYear();
    let month = today.getMonth();
    let candidate = new Date(
      year,
      month,
      Math.min(day, daysInMonth(year, month)),
    );
    if (localDayUtc(candidate) < todayUtc) {
      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
      candidate = new Date(year, month, Math.min(day, daysInMonth(year, month)));
    }
    date = candidate;
  } else {
    const anniversary = nextAnniversary(item.event_date);
    if (anniversary) date = anniversary.date;
  }

  if (!date) return null;

  return {
    ...countdown(date),
    id: item.id,
    title: item.title,
    icon_name: item.icon_name,
    color_hex: item.color_hex,
  };
}
