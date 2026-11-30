import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MediaGallery } from '../../components/media-gallery/media-gallery';
import { SessionsService } from '../../core/sessions.service';
import { SettingsService } from '../../core/settings.service';
import { MediaService } from '../../core/media.service';
import { MediaItem, Session } from '../../core/models';
import {
  dateKey,
  formatDayLabel,
  formatDuration,
  formatHours,
  formatTime,
} from '../../core/date.utils';

@Component({
  selector: 'app-day-detail',
  imports: [RouterLink, MediaGallery],
  template: `
    <header class="page-head">
      <div>
        <a class="back" routerLink="/calendar">‹ Calendario</a>
        <h1>{{ label() }}</h1>
        <p>{{ sessions().length }} salida(s) · {{ formatHours(totalHours()) }}</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="addSession()">
        + Registrar salida
      </button>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }

    @if (sessions().length) {
      <div class="timeline">
        @for (session of sessions(); track session.id) {
          <article class="session">
            <div
              class="rail"
              [style.background]="session.categories?.color_hex ?? '#94A3B8'"
            ></div>
            <div class="session-body">
              <header>
                <div>
                  <span class="time">
                    {{ formatTime(session.started_at) }}
                    @if (session.ended_at) {
                      – {{ formatTime(session.ended_at) }}
                    }
                  </span>
                  <h2>
                    {{ session.title || session.categories?.name || 'Sin categoría' }}
                  </h2>
                </div>
                @if (session.ended_at) {
                  <span class="duration">
                    {{ formatDuration(durationSeconds(session)) }}
                  </span>
                }
              </header>

              <div class="tags">
                <span class="chip">{{ session.categories?.name ?? 'Sin categoría' }}</span>
                @if (authorOf(session); as author) {
                  <span class="chip">Por {{ author }}</span>
                }
                @if (session.had_intimacy) {
                  <span class="chip">Amorcito</span>
                }
                @if (session.status === 'PENDING_DETAILS') {
                  <span class="chip warn">Por completar</span>
                }
              </div>

              @if (session.notes) {
                <p class="notes">{{ session.notes }}</p>
              }

              @if (mediaFor(session.id).length) {
                <app-media-gallery [items]="mediaFor(session.id)" />
              }

              <footer>
                <a class="edit" [routerLink]="['/sessions', session.id, 'edit']">
                  Editar y agregar fotos
                </a>
              </footer>
            </div>
          </article>
        }
      </div>
    } @else {
      <div class="empty-state">
        <p>No hay salidas registradas este día.</p>
        <button type="button" class="btn btn-secondary" (click)="addSession()">
          Registrar salida
        </button>
      </div>
    }
  `,
  styleUrl: './day-detail.css',
})
export class DayDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sessionsService = inject(SessionsService);
  private readonly settings = inject(SettingsService);
  private readonly media = inject(MediaService);

  readonly key = signal(
    this.route.snapshot.paramMap.get('date') ?? dateKey(new Date()),
  );
  readonly sessions = signal<Session[]>([]);
  readonly mediaBySession = signal<Map<string, MediaItem[]>>(new Map());
  readonly error = signal<string | null>(null);

  readonly label = computed(() => formatDayLabel(this.key()));
  readonly totalHours = computed(() =>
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

  readonly formatHours = formatHours;
  readonly formatTime = formatTime;
  readonly formatDuration = formatDuration;

  constructor() {
    void this.load();
    effect(() => {
      const revision = this.sessionsService.revision();
      if (revision > 0) void this.load();
    });
  }

  private async load(): Promise<void> {
    this.error.set(null);
    try {
      const sessions = await this.sessionsService.loadDay(this.key());
      this.sessions.set(sessions);

      const entries = await Promise.all(
        sessions.map(async (session) => {
          const items = await this.media.loadForSession(session.id);
          return [session.id, items] as const;
        }),
      );
      this.mediaBySession.set(new Map(entries));
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  authorOf(session: Session): string | null {
    return this.settings.userNameById(session.created_by);
  }

  mediaFor(sessionId: string): MediaItem[] {
    return this.mediaBySession().get(sessionId) ?? [];
  }

  durationSeconds(session: Session): number {
    if (!session.ended_at) {
      return (Date.now() - new Date(session.started_at).getTime()) / 1000;
    }
    return (
      (new Date(session.ended_at).getTime() -
        new Date(session.started_at).getTime()) /
      1000
    );
  }

  addSession(): void {
    void this.router.navigate(['/sessions/new'], {
      queryParams: { date: this.key() },
    });
  }
}
