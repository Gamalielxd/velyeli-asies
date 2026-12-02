import {
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DotsCalendar } from '../../components/dots-calendar/dots-calendar';
import { SessionsService } from '../../core/sessions.service';
import { CategoriesService } from '../../core/categories.service';
import { ImportantDatesService } from '../../core/important-dates.service';
import { MediaService } from '../../core/media.service';
import { DrawingsService } from '../../core/drawings.service';
import { SettingsService } from '../../core/settings.service';
import { Drawing, Session } from '../../core/models';
import { categoryIconPath } from '../../core/category-icons';
import { dateKey, formatHours, monthName } from '../../core/date.utils';

@Component({
  selector: 'app-calendar',
  imports: [DotsCalendar, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <h1>Calendario</h1>
        <p>
          {{
            calendarMode() === 'sessions'
              ? 'Nuestros días, salidas y fechas especiales.'
              : 'Sus dibujos terminados sin contarlos como salidas.'
          }}
        </p>
      </div>
      @if (calendarMode() === 'sessions') {
        <a class="btn btn-primary" routerLink="/sessions/new">+ Registrar salida</a>
      } @else {
        <a class="btn btn-primary" routerLink="/drawings">🎨 Dibujar</a>
      }
    </header>

    <div class="mode-switch" role="tablist" aria-label="Tipo de calendario">
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="calendarMode() === 'sessions'"
        [class.on]="calendarMode() === 'sessions'"
        (click)="setCalendarMode('sessions')"
      >
        Salidas
      </button>
      <button
        type="button"
        role="tab"
        [attr.aria-selected]="calendarMode() === 'drawings'"
        [class.on]="calendarMode() === 'drawings'"
        (click)="setCalendarMode('drawings')"
      >
        Dibujos
      </button>
    </div>

    <section class="month-bar">
      <button type="button" class="nav-btn" (click)="move(-1)" aria-label="Mes anterior">
        ‹
      </button>
      <div class="month-title">
        <strong>{{ monthName(month()) }} {{ year() }}</strong>
        @if (calendarMode() === 'sessions') {
          <span>{{ formatHours(monthHours()) }} · {{ monthSessions() }} salidas</span>
        } @else {
          <span>{{ monthDrawings().length }} dibujo(s) terminado(s)</span>
        }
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
      [sessions]="calendarMode() === 'sessions' ? sessions() : []"
      [importantDates]="calendarMode() === 'sessions' ? importantDates.dates() : []"
      [dayPhotos]="calendarMode() === 'sessions' ? dayPhotos() : drawingPhotosByDay()"
      (daySelected)="onDayTap($event)"
    />

    @if (calendarMode() === 'sessions') {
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
    } @else {
      <h2 class="section-title">Dibujos de este mes</h2>
      @if (monthDrawings().length) {
        <div class="days">
          @for (item of monthDrawings(); track item.id) {
            <button type="button" class="day-row" (click)="selectedDrawing.set(item)">
              <div class="day-row-left">
                @if (drawingUrls().get(item.id); as thumb) {
                  <img class="day-thumb" [src]="thumb" [alt]="item.title" loading="lazy" />
                }
                <div>
                  <strong>{{ item.title }}</strong>
                  <p>{{ item.drawing_date }} · {{ drawingAuthors(item) }}</p>
                </div>
              </div>
              <span class="arrow">›</span>
            </button>
          }
        </div>
      } @else {
        <div class="empty-state">
          <p>Aún no han terminado dibujos en {{ monthName(month()) }}.</p>
          <a class="btn btn-secondary" routerLink="/drawings">Ir al estudio de dibujo</a>
        </div>
      }
    }

    @if (selectedDrawing(); as item) {
      <div class="drawing-modal" (click)="selectedDrawing.set(null)">
        <div class="drawing-modal-card" (click)="$event.stopPropagation()">
          @if (drawingUrls().get(item.id); as url) {
            <img [src]="url" [alt]="item.title" />
          }
          <div class="drawing-modal-meta">
            <div>
              <strong>{{ item.title }}</strong>
              <p>{{ drawingAuthors(item) }} · {{ item.drawing_date }}</p>
            </div>
            <div class="drawing-modal-actions">
              <button
                type="button"
                class="btn btn-primary"
                (click)="downloadDrawing(item)"
              >
                Descargar PNG
              </button>
              <button
                type="button"
                class="btn btn-secondary"
                (click)="selectedDrawing.set(null)"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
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
  private readonly drawingsService = inject(DrawingsService);
  private readonly settings = inject(SettingsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly today = new Date();
  readonly calendarMode = signal<'sessions' | 'drawings'>(
    this.route.snapshot.queryParamMap.get('view') === 'drawings'
      ? 'drawings'
      : 'sessions',
  );
  readonly year = signal(this.today.getFullYear());
  readonly month = signal(this.today.getMonth() + 1);
  readonly sessions = signal<Session[]>([]);
  readonly dayPhotos = signal<Record<string, string>>({});
  readonly monthDrawings = signal<Drawing[]>([]);
  readonly drawingUrls = signal(new Map<string, string>());
  readonly selectedDrawing = signal<Drawing | null>(null);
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

  readonly drawingPhotosByDay = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    const urls = this.drawingUrls();
    for (const item of this.monthDrawings()) {
      if (!item.drawing_date) continue;
      const url = urls.get(item.id);
      if (url && !out[item.drawing_date]) {
        out[item.drawing_date] = url;
      }
    }
    return out;
  });

  readonly grouped = computed(() => {
    const map = new Map<string, Session[]>();
    for (const session of this.sessions()) {
      const key = dateKey(new Date(session.started_at));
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

  setCalendarMode(mode: 'sessions' | 'drawings'): void {
    if (this.calendarMode() === mode) return;
    this.calendarMode.set(mode);
  }

  drawingAuthors(item: Drawing): string {
    const a = this.settings.userNameById(item.created_by);
    const b = this.settings.userNameById(item.completed_by);
    if (a && b && a !== b) return `${a} y ${b}`;
    return a || b || 'Velyeli';
  }

  async downloadDrawing(item: Drawing): Promise<void> {
    this.error.set(null);
    try {
      await this.drawingsService.downloadPng(item);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private async load(): Promise<void> {
    this.error.set(null);
    try {
      await Promise.all([this.categories.load(), this.importantDates.load()]);
      const [rows, drawings] = await Promise.all([
        this.sessionsService.loadMonth(this.year(), this.month()),
        this.drawingsService.loadCompletedMonth(this.year(), this.month()),
      ]);
      this.sessions.set(rows);
      this.monthDrawings.set(drawings);

      const [sessionPhotoUrls] = await Promise.all([
        this.mediaService.loadFirstImagesBySessionIds(rows.map((s) => s.id)),
        this.resolveDrawingUrls(drawings),
      ]);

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

  private async resolveDrawingUrls(drawings: Drawing[]): Promise<void> {
    const map = new Map<string, string>();
    for (const item of drawings) {
      if (!item.drive_file_id) continue;
      map.set(item.id, await this.drawingsService.imageUrlFor(item.drive_file_id));
    }
    this.drawingUrls.set(map);
  }

  move(delta: number): void {
    const date = new Date(this.year(), this.month() - 1 + delta, 1);
    this.year.set(date.getFullYear());
    this.month.set(date.getMonth() + 1);
    void this.load();
  }

  onDayTap(key: string): void {
    if (this.calendarMode() === 'drawings') {
      const match = this.monthDrawings().find((d) => d.drawing_date === key);
      if (match) {
        this.selectedDrawing.set(match);
      } else {
        void this.router.navigate(['/drawings']);
      }
      return;
    }
    this.openDay(key);
  }

  openDay(key: string): void {
    void this.router.navigate(['/day', key]);
  }
}
