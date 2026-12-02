import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TimerCard } from '../../components/timer-card/timer-card';
import { YouTubeClipPlayer } from '../../components/youtube-clip-player/youtube-clip-player';
import { SessionsService } from '../../core/sessions.service';
import { SettingsService } from '../../core/settings.service';
import { ImportantDatesService } from '../../core/important-dates.service';
import { SummariesService } from '../../core/summaries.service';
import { MediaService } from '../../core/media.service';
import { SongsService } from '../../core/songs.service';
import { ImportantDate, MonthlySummary, Session } from '../../core/models';
import {
  daysSince,
  formatHours,
  nextAnniversary,
  parseDateKey,
} from '../../core/date.utils';
import { remainingNoveltyLabel } from '../../core/song.utils';

interface UpcomingEvent {
  title: string;
  label: string;
  days: number;
  isToday: boolean;
  color: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, TimerCard, YouTubeClipPlayer],
  template: `
    <section class="hero hero-row">
      <a class="hero-avatar" routerLink="/settings" aria-label="Cambiar foto de perfil">
        @if (avatarUrl(); as src) {
          <img [src]="src" [alt]="currentUser()?.display_name ?? 'Perfil'" />
        } @else {
          <span>{{ (currentUser()?.display_name ?? 'V').slice(0, 1) }}</span>
        }
      </a>
      <div>
        <h1>{{ greeting() }}</h1>
      </div>
      <a class="game-pill" routerLink="/game" aria-label="Jugar mini juego Flappy">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="2" y="7" width="20" height="12" rx="5" />
          <path d="M6 13h4M8 11v4M15 12h.01M18 14h.01" />
        </svg>
        <span>Jugar</span>
      </a>
    </section>

    @if (featuredSong(); as song) {
      <section class="song-hero" aria-label="Canción dedicada reciente">
        <div class="song-hero-top">
          <span class="song-badge">🎵 {{ songAuthorLabel(song.created_by) }}</span>
          <span class="song-ttl">{{ songRemainingLabel() }}</span>
        </div>

        <blockquote class="song-hero-msg">“{{ song.message }}”</blockquote>

        @if (song.song_title) {
          <p class="song-hero-title">{{ song.song_title }}</p>
        }

        <app-youtube-clip-player
          [videoId]="song.youtube_video_id"
          [startSeconds]="song.start_seconds"
          [endSeconds]="song.end_seconds"
          mode="dedication"
        />

        <div class="song-hero-foot">
          @if (song.spotify_url) {
            <a
              class="song-spotify"
              [href]="song.spotify_url"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir en Spotify ↗
            </a>
          }
          <a class="song-all-link" routerLink="/songs">Ver mixtape o dedicar otra →</a>
        </div>
      </section>
    }

    <app-timer-card
      [active]="active()"
      [startedBy]="activeStartedBy()"
      [elapsed]="elapsed()"
      [busy]="busy()"
      [error]="error()"
      (toggle)="toggle()"
    />

    @if (justStopped(); as stopped) {
      <div class="banner">
        <span>Sesión guardada.</span>
        <a [routerLink]="['/sessions', stopped, 'edit']">Agregar detalles y fotos</a>
      </div>
    }

    @if (pending().length) {
      <div class="banner soft">
        <span>{{ pending().length }} sesión(es) por completar.</span>
        <a [routerLink]="['/sessions', pending()[0].id, 'edit']">Completar ahora</a>
      </div>
    }

    <section class="stats">
      <article class="stat">
        <span class="stat-label">Desde que nos conocimos</span>
        <strong>{{ stats().metDays }}</strong>
        <span class="stat-unit">días</span>
      </article>
      <article class="stat">
        <span class="stat-label">Siendo novios</span>
        <strong>{{ stats().relationshipDays }}</strong>
        <span class="stat-unit">días</span>
      </article>
      <article class="stat">
        <span class="stat-label">Horas este mes</span>
        <strong>{{ formatHours(stats().monthHours) }}</strong>
        <span class="stat-unit">{{ stats().monthSessions }} salidas</span>
      </article>
      <article class="stat">
        <span class="stat-label">Días juntos este mes</span>
        <strong>{{ stats().monthDays }}</strong>
        <span class="stat-unit">días</span>
      </article>
    </section>

    <section class="split">
      <article class="panel">
        <header>
          <h2>Próximo momento</h2>
          <a routerLink="/dates">Ver fechas</a>
        </header>
        @if (upcoming(); as event) {
          <div class="event">
            <span class="event-dot" [style.background]="event.color"></span>
            <div>
              <strong>{{ event.title }}</strong>
              <p>{{ event.isToday ? '¡Es hoy!' : event.label }}</p>
            </div>
            <span class="countdown" [class.today]="event.isToday">
              {{ event.isToday ? 'Hoy' : event.days + 'd' }}
            </span>
          </div>
        } @else {
          <p class="empty">Agrega sus fechas importantes para ver cuentas regresivas.</p>
        }
      </article>

      <article class="panel">
        <header>
          <h2>Acciones</h2>
        </header>
        <div class="actions">
          <a class="action" routerLink="/sessions/new">Registrar salida</a>
          <a class="action" routerLink="/drawings">🎨 Dibujar juntos</a>
          <a class="action" routerLink="/songs">🎵 Canciones</a>
          <a class="action" routerLink="/calendar">Abrir calendario</a>
          <a class="action span-2" routerLink="/themes">Cambiar tema</a>
        </div>
      </article>
    </section>
  `,
  styleUrl: './dashboard.css',
})
export class DashboardPage implements OnDestroy {
  private readonly sessions = inject(SessionsService);
  private readonly settings = inject(SettingsService);
  private readonly importantDates = inject(ImportantDatesService);
  private readonly summaries = inject(SummariesService);
  private readonly media = inject(MediaService);
  private readonly songs = inject(SongsService);

  readonly now = signal(Date.now());
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly justStopped = signal<string | null>(null);
  readonly pending = signal<Session[]>([]);
  readonly monthSummary = signal<MonthlySummary | null>(null);
  readonly avatarUrl = signal<string | null>(null);

  readonly active = this.sessions.active;
  private readonly timer = setInterval(() => this.now.set(Date.now()), 1000);

  readonly elapsed = computed(() => {
    const active = this.active();
    if (!active) return 0;
    return Math.max(0, (this.now() - new Date(active.started_at).getTime()) / 1000);
  });

  readonly formatHours = formatHours;

  readonly currentUser = this.settings.currentUser;
  readonly greeting = computed(() => this.settings.welcomeTitle());
  readonly activeStartedBy = computed(() =>
    this.settings.userNameById(this.active()?.created_by),
  );
  readonly featuredSong = computed(() => this.songs.latestNovelty(this.now()));
  readonly songRemainingLabel = computed(() => {
    const song = this.featuredSong();
    return song ? remainingNoveltyLabel(song, this.now()) : '';
  });

  readonly stats = computed(() => {
    const settings = this.settings.settings();
    const summary = this.monthSummary();
    return {
      metDays: daysSince(settings?.first_met_date ?? null),
      relationshipDays: daysSince(settings?.relationship_start_date ?? null),
      monthHours: summary?.total_hours ?? 0,
      monthSessions: summary?.total_sessions ?? 0,
      monthDays: summary?.total_days_together ?? 0,
    };
  });

  readonly upcoming = computed<UpcomingEvent | null>(() => {
    const events = this.importantDates
      .dates()
      .map((date) => this.toUpcoming(date))
      .filter((e): e is UpcomingEvent => e !== null)
      .sort((a, b) => a.days - b.days);
    return events[0] ?? null;
  });

  constructor() {
    void this.load();
    effect(() => {
      const revision = this.sessions.revision();
      if (revision > 0) void this.refreshPending();
    });
    effect(() => {
      const raw = this.currentUser()?.avatar_url;
      if (!raw) {
        this.avatarUrl.set(null);
        return;
      }
      void this.media.resolveAvatarUrl(raw).then((url) => this.avatarUrl.set(url));
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  private async load(): Promise<void> {
    try {
      await this.settings.ensureLoaded();
      this.songs.ensureRealtime();
      await Promise.all([
        this.sessions.refreshActive(),
        this.importantDates.load(),
        this.songs.load().catch(() => undefined),
      ]);
      await Promise.all([this.refreshPending(), this.refreshSummary()]);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private async refreshPending(): Promise<void> {
    try {
      this.pending.set(await this.sessions.pendingDetails());
    } catch {
      // silencioso: no bloquea el dashboard
    }
  }

  private async refreshSummary(): Promise<void> {
    try {
      const all = await this.summaries.monthly();
      const now = new Date();
      this.monthSummary.set(
        all.find(
          (s) => s.year === now.getFullYear() && s.month === now.getMonth() + 1,
        ) ?? null,
      );
    } catch {
      // silencioso
    }
  }

  async toggle(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.justStopped.set(null);

    try {
      if (this.active()) {
        const stopped = await this.sessions.stop();
        this.justStopped.set(stopped?.id ?? null);
        await this.refreshPending();
        await this.refreshSummary();
      } else {
        await this.sessions.start();
      }
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'No se pudo actualizar el cronómetro.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  songAuthorLabel(userId: string | null): string {
    const name = this.settings.userNameById(userId);
    const me = this.currentUser()?.id;
    if (name && userId && me && userId !== me) {
      return `${name} te dedicó una canción`;
    }
    if (name) {
      return `Canción dedicada por ${name}`;
    }
    return 'Nueva canción dedicada';
  }

  private toUpcoming(date: ImportantDate): UpcomingEvent | null {
    if (date.date_type === 'ONE_TIME') {
      const target = parseDateKey(date.event_date.slice(0, 10));
      const today = new Date();
      const days = Math.round(
        (Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) -
          Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
        86_400_000,
      );
      if (days < 0) return null;
      return {
        title: date.title,
        label: target.toLocaleDateString('es-MX', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        days,
        isToday: days === 0,
        color: date.color_hex,
      };
    }

    if (date.date_type === 'RECURRING_REMINDER') {
      const next = this.nextReminder(date);
      if (!next) return null;
      return {
        title: date.title,
        label: next.date.toLocaleDateString('es-MX', {
          day: 'numeric',
          month: 'long',
        }),
        days: next.days,
        isToday: next.days === 0,
        color: date.color_hex,
      };
    }

    const next = nextAnniversary(date.event_date);
    if (!next) return null;
    return {
      title: date.title,
      label: next.label,
      days: next.days,
      isToday: next.isToday,
      color: date.color_hex,
    };
  }

  private nextReminder(date: ImportantDate): { date: Date; days: number } | null {
    const today = new Date();
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

    if (date.recurrence_day_of_month) {
      for (let offset = 0; offset < 3; offset++) {
        const candidate = new Date(
          today.getFullYear(),
          today.getMonth() + offset,
          date.recurrence_day_of_month,
        );
        const candidateUtc = Date.UTC(
          candidate.getFullYear(),
          candidate.getMonth(),
          candidate.getDate(),
        );
        if (candidateUtc >= todayUtc) {
          return {
            date: candidate,
            days: Math.round((candidateUtc - todayUtc) / 86_400_000),
          };
        }
      }
      return null;
    }

    if (date.recurrence_interval_days) {
      const base = date.last_completed_at
        ? new Date(date.last_completed_at)
        : parseDateKey(date.event_date.slice(0, 10));
      const candidate = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
      );
      if (date.last_completed_at) {
        candidate.setDate(candidate.getDate() + date.recurrence_interval_days);
      }
      while (
        Date.UTC(candidate.getFullYear(), candidate.getMonth(), candidate.getDate()) <
        todayUtc
      ) {
        candidate.setDate(candidate.getDate() + date.recurrence_interval_days);
      }
      return {
        date: candidate,
        days: Math.max(
          0,
          Math.round(
            (Date.UTC(candidate.getFullYear(), candidate.getMonth(), candidate.getDate()) -
              todayUtc) /
            86_400_000,
          ),
        ),
      };
    }

    return null;
  }
}
