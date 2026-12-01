import { Component, computed, input, output } from '@angular/core';
import { ImportantDate, Session } from '../../core/models';
import { categoryIconPath } from '../../core/category-icons';
import {
  dateKey,
  parseDateKey,
  weekdayLabels,
} from '../../core/date.utils';

interface CalendarDot {
  color: string;
  label: string;
  iconPath: string;
}

interface CalendarCell {
  day: number;
  key: string | null;
  inMonth: boolean;
  isToday: boolean;
  dots: CalendarDot[];
  hasEvent: boolean;
  photoUrl: string | null;
}

@Component({
  selector: 'app-dots-calendar',
  template: `
    <div class="calendar">
      <div class="weekdays">
        @for (label of weekdays; track $index) {
          <span>{{ label }}</span>
        }
      </div>
      <div class="grid">
        @for (cell of cells(); track cell.key ?? $index) {
          @if (cell.key) {
            <button
              type="button"
              class="day"
              [class.out]="!cell.inMonth"
              [class.today]="cell.isToday"
              [class.has-photo]="!!cell.photoUrl"
              (click)="daySelected.emit(cell.key)"
            >
              @if (cell.photoUrl) {
                <img class="photo-bg" [src]="cell.photoUrl" alt="" loading="lazy" />
                <span class="photo-scrim" aria-hidden="true"></span>
              }
              <span class="num">{{ cell.day }}</span>
              @if (cell.hasEvent) {
                <span class="event">★</span>
              }
              <span class="dots">
                @for (dot of cell.dots; track $index) {
                  <svg
                    class="dot-icon"
                    viewBox="0 0 24 24"
                    [style.color]="dot.color"
                    [attr.aria-label]="dot.label"
                  >
                    <path [attr.d]="dot.iconPath" />
                  </svg>
                }
              </span>
            </button>
          } @else {
            <span class="day empty"></span>
          }
        }
      </div>
    </div>
  `,
  styleUrl: './dots-calendar.css',
})
export class DotsCalendar {
  readonly year = input.required<number>();
  readonly month = input.required<number>();
  readonly sessions = input<Session[]>([]);
  readonly importantDates = input<ImportantDate[]>([]);
  readonly dayPhotos = input<Record<string, string>>({});
  readonly daySelected = output<string>();

  readonly weekdays = weekdayLabels();

  readonly cells = computed<CalendarCell[]>(() => {
    const year = this.year();
    const month = this.month();
    const sessions = this.sessions();
    const dates = this.importantDates();
    const photos = this.dayPhotos();

    const sessionsByDay = new Map<string, Session[]>();
    for (const session of sessions) {
      const key = dateKey(new Date(session.started_at));
      const bucket = sessionsByDay.get(key) ?? [];
      bucket.push(session);
      sessionsByDay.set(key, bucket);
    }

    const first = new Date(year, month - 1, 1);
    const last = new Date(year, month, 0);
    const eventKeys = new Set<string>();
    for (const date of dates) {
      if (date.date_type === 'ONE_TIME') {
        eventKeys.add(date.event_date.slice(0, 10));
      } else if (date.date_type === 'RECURRING_REMINDER') {
        if (date.recurrence_day_of_month) {
          const clamped = Math.min(date.recurrence_day_of_month, last.getDate());
          eventKeys.add(dateKey(new Date(year, month - 1, clamped)));
        } else if (date.recurrence_interval_days) {
          const step = date.recurrence_interval_days;
          const base = date.last_completed_at
            ? new Date(date.last_completed_at)
            : parseDateKey(date.event_date.slice(0, 10));
          const cursor = new Date(
            base.getFullYear(),
            base.getMonth(),
            base.getDate(),
          );
          if (date.last_completed_at) {
            cursor.setDate(cursor.getDate() + step);
          }
          if (cursor < first) {
            const diffDays = Math.floor(
              (Date.UTC(first.getFullYear(), first.getMonth(), first.getDate()) -
                Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())) /
                86_400_000,
            );
            cursor.setDate(cursor.getDate() + Math.ceil(diffDays / step) * step);
          }
          while (cursor <= last) {
            if (cursor >= first) eventKeys.add(dateKey(cursor));
            cursor.setDate(cursor.getDate() + step);
          }
        }
      } else {
        const parsed = parseDateKey(date.event_date.slice(0, 10));
        const occurrence = new Date(year, parsed.getMonth(), parsed.getDate());
        eventKeys.add(dateKey(occurrence));
      }
    }

    const mondayOffset = (first.getDay() + 6) % 7;
    const totalCells = Math.ceil((mondayOffset + last.getDate()) / 7) * 7;
    const todayKey = dateKey(new Date());

    const cells: CalendarCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dayNumber = i - mondayOffset + 1;
      const date = new Date(year, month - 1, dayNumber);
      const inMonth = dayNumber >= 1 && dayNumber <= last.getDate();
      const key = inMonth ? dateKey(date) : null;

      const dots: CalendarDot[] = [];
      if (key) {
        for (const session of sessionsByDay.get(key) ?? []) {
          const color = session.categories?.color_hex ?? '#94A3B8';
          const label = session.categories?.name ?? 'Sin categoría';
          const iconPath = categoryIconPath(session.categories?.icon_name);
          if (!dots.some((d) => d.color === color && d.iconPath === iconPath)) {
            dots.push({ color, label, iconPath });
          }
        }
      }

      cells.push({
        day: date.getDate(),
        key,
        inMonth,
        isToday: key === todayKey,
        dots: dots.slice(0, 3),
        hasEvent: key ? eventKeys.has(key) : false,
        photoUrl: key ? (photos[key] ?? null) : null,
      });
    }
    return cells;
  });
}
