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

const WEEKDAYS_ES = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function monthName(month: number): string {
  return MONTHS_ES[month - 1] ?? '';
}

export function weekdayLabels(): string[] {
  return [...WEEKDAYS_ES];
}

/** YYYY-MM-DD en zona horaria local */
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

export function parseTimestamp(value: string): Date {
  return new Date(value);
}

export function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDayLabel(key: string): string {
  const date = parseDateKey(key);
  return date.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatHours(hours: number | string | null | undefined): string {
  const value = Number(hours ?? 0);
  return `${value.toFixed(1)} h`;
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

export function nextAnniversary(
  dateIso: string | null,
  withYear = false,
): CountdownInfo | null {
  if (!dateIso) return null;
  const base = parseDateKey(dateIso.slice(0, 10));
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

  for (let year = today.getFullYear(); year <= today.getFullYear() + 2; year++) {
    const candidate = new Date(year, base.getMonth(), base.getDate());
    const candidateUtc = Date.UTC(
      candidate.getFullYear(),
      candidate.getMonth(),
      candidate.getDate(),
    );
    if (candidateUtc >= todayUtc) {
      const days = Math.round((candidateUtc - todayUtc) / 86_400_000);
      return {
        date: candidate,
        days,
        label: withYear
          ? candidate.toLocaleDateString('es-MX', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : candidate.toLocaleDateString('es-MX', {
              day: 'numeric',
              month: 'long',
            }),
        isToday: days === 0,
      };
    }
  }
  return null;
}

/** Formatea Date para input datetime-local */
export function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
