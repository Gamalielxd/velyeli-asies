import {
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DotsCalendar } from '../../components/dots-calendar/dots-calendar';
import { SessionsService } from '../../core/sessions.service';
import { CategoriesService } from '../../core/categories.service';
import { ImportantDatesService } from '../../core/important-dates.service';
import { MediaService } from '../../core/media.service';
import { Session } from '../../core/models';
import { categoryIconPath } from '../../core/category-icons';
import { dateKey, formatHours, monthName } from '../../core/date.utils';

@Component({
  selector: 'app-calendar',
  imports: [DotsCalendar, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <h1>Calendario</h1>
        <p>Nuestros días, salidas y fechas especiales.</p>
      </div>
      <a class="btn btn-primary" routerLink="/sessions/new">+ Registrar salida</a>
    </header>

    <section class="month-bar">
      <button type="button" class="nav-btn" (click)="move(-1)" aria-label="Mes anterior">
        ‹
      </button>
      <div class="month-title">
        <strong>{{ monthName(month()) }} {{ year() }}</strong>
        <span>{{ formatHours(monthHours()) }} · {{ monthSessions() }} salidas</span>
      </div>
      <button type="button" class="nav-btn" (click)="move(1)" aria-label="Mes siguiente">
        ›
      </button>
    </section>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }

    <app-dots-calendar
      [year]="year()"
      [month]="month()"
      [sessions]="sessions()"
      [importantDates]="importantDates.dates()"
      [dayPhotos]="dayPhotos()"
      (daySelected)="openDay($event)"
    />

    <section class="legend">
      @for (category of categories.categories(); track category.id) {
        <span class="chip">
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            fill="none"
            [style.color]="category.color_hex"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path [attr.d]="iconPath(category.icon_name)" />
          </svg>
          {{ category.name }}
        </span>
      }
      <span class="chip star">★ Fecha especial</span>
    </section>

    <h2 class="section-title">Días con salidas</h2>
    @if (grouped().length) {
      <div class="days">
        @for (group of grouped(); track group.key) {
          <button type="button" class="day-row" (click)="openDay(group.key)">
            <div class="day-row-left">
              @if (dayPhotos()[group.key]; as thumb) {
                <img class="day-thumb" [src]="thumb" alt="" loading="lazy" />
              }
              <div>
                <strong>{{ group.label }}</strong>
                <p>{{ group.sessions.length }} salida(s) · {{ formatHours(group.hours) }}</p>
              </div>
            </div>
            <span class="arrow">›</span>
          </button>
        }
      </div>
    } @else {
      <div class="empty-state">
        <p>Todavía no hay salidas registradas este mes.</p>
        <a class="btn btn-secondary" routerLink="/sessions/new">Registrar la primera</a>
      </div>
    }
  `,
  styleUrl: './calendar.css',
})
export class CalendarPage {
  readonly categories = inject(CategoriesService);
  readonly importantDates = inject(ImportantDatesService);
  private readonly sessionsService = inject(SessionsService);
  private readonly mediaService = inject(MediaService);
  private readonly router = inject(Router);

  readonly today = new Date();
  readonly year = signal(this.today.getFullYear());
  readonly month = signal(this.today.getMonth() + 1);
  readonly sessions = signal<Session[]>([]);
  readonly dayPhotos = signal<Record<string, string>>({});
  readonly error = signal<string | null>(null);

  readonly monthHours = computed(() =>
    this.sessions().reduce((acc, session) => {
      if (!session.ended_at) return acc;
      return (
        acc +
        (new Date(session.ended_at).getTime() -
          new Date(session.started_at).getTime()) /
          3_600_000
      );
    }, 0),
  );

  readonly monthSessions = computed(() => this.sessions().length);

  readonly grouped = computed(() => {
    const map = new Map<string, Session[]>();
    for (const session of this.sessions()) {
      const key = new Date(session.started_at).toLocaleDateString('sv-SE');
      const bucket = map.get(key) ?? [];
      bucket.push(session);
      map.set(key, bucket);
    }

    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, list]) => ({
        key,
        label: new Date(`${key}T12:00:00`).toLocaleDateString('es-MX', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }),
        hours: list.reduce((acc, session) => {
          if (!session.ended_at) return acc;
          return (
            acc +
            (new Date(session.ended_at).getTime() -
              new Date(session.started_at).getTime()) /
              3_600_000
          );
        }, 0),
        sessions: list,
      }));
  });

  constructor() {
    void this.load();
    effect(() => {
      const revision = this.sessionsService.revision();
      if (revision > 0) void this.load();
    });
  }

  readonly monthName = monthName;
  readonly formatHours = formatHours;
  readonly iconPath = categoryIconPath;

  private async load(): Promise<void> {
    this.error.set(null);
    try {
      await Promise.all([this.categories.load(), this.importantDates.load()]);
      const rows = await this.sessionsService.loadMonth(this.year(), this.month());
      this.sessions.set(rows);

      const sessionPhotoUrls = await this.mediaService.loadFirstImagesBySessionIds(
        rows.map((s) => s.id),
      );
      const photosByDay: Record<string, string> = {};
      for (const session of rows) {
        const key = dateKey(new Date(session.started_at));
        const url = sessionPhotoUrls[session.id];
        if (url && !photosByDay[key]) {
          photosByDay[key] = url;
        }
      }
      this.dayPhotos.set(photosByDay);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  move(delta: number): void {
    const date = new Date(this.year(), this.month() - 1 + delta, 1);
    this.year.set(date.getFullYear());
    this.month.set(date.getMonth() + 1);
    void this.load();
  }

  openDay(key: string): void {
    void this.router.navigate(['/day', key]);
  }
}
