import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MediaGallery } from '../../components/media-gallery/media-gallery';
import { SummariesService } from '../../core/summaries.service';
import {
  GameRecordsService,
  PlayerRecordSummary,
} from '../../core/game-records.service';
import {
  CategorySummary,
  GameRecord,
  MediaItem,
  MonthlySummary,
  YearlySummary,
} from '../../core/models';
import {
  dateKey,
  formatHours,
  monthName,
  parseDateKey,
} from '../../core/date.utils';

interface CategoryBar {
  name: string;
  color: string;
  sessions: number;
  hours: number;
}

@Component({
  selector: 'app-summaries',
  imports: [MediaGallery, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <h1>Nuestro resumen</h1>
        <p>Todo lo que hemos vivido, medido en tiempo juntos.</p>
      </div>
    </header>

    <div class="mode">
      <button
        type="button"
        [class.on]="mode() === 'monthly'"
        (click)="setMode('monthly')"
      >
        Mensual
      </button>
      <button
        type="button"
        [class.on]="mode() === 'yearly'"
        (click)="setMode('yearly')"
      >
        Anual · Wrapped
      </button>
    </div>

    <section class="selectors">
      @if (mode() === 'monthly') {
        <select [value]="month()" (change)="changeMonth($event)">
          @for (m of months; track m) {
            <option [value]="m">{{ monthName(m) }}</option>
          }
        </select>
      }
      <select [value]="year()" (change)="changeYear($event)">
        @for (y of years(); track y) {
          <option [value]="y">{{ y }}</option>
        }
      </select>
    </section>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }

    @if (mode() === 'monthly') {
      <section class="metrics">
        <article class="metric primary">
          <span>Horas juntos</span>
          <strong>{{ formatHours(monthSummary()?.total_hours) }}</strong>
        </article>
        <article class="metric">
          <span>Días juntos</span>
          <strong>{{ monthSummary()?.total_days_together ?? 0 }}</strong>
        </article>
        <article class="metric">
          <span>Salidas</span>
          <strong>{{ monthSummary()?.total_sessions ?? 0 }}</strong>
        </article>
        <article class="metric">
          <span>Promedio por salida</span>
          <strong>{{ averageLabel() }}</strong>
        </article>
        <article class="metric">
          <span>Momentos especiales</span>
          <strong>{{ monthSummary()?.special_moments_count ?? 0 }}</strong>
        </article>
      </section>
    } @else {
      <section class="metrics">
        <article class="metric primary">
          <span>Horas este año</span>
          <strong>{{ formatHours(yearSummary()?.total_hours) }}</strong>
        </article>
        <article class="metric">
          <span>Días juntos</span>
          <strong>{{ yearSummary()?.total_days_together ?? 0 }}</strong>
        </article>
        <article class="metric">
          <span>Salidas</span>
          <strong>{{ yearSummary()?.total_sessions ?? 0 }}</strong>
        </article>
        <article class="metric">
          <span>Promedio mensual</span>
          <strong>{{ formatHours(monthlyAverage()) }}</strong>
        </article>
        <article class="metric">
          <span>Momentos especiales</span>
          <strong>{{ yearSummary()?.special_moments_count ?? 0 }}</strong>
        </article>
        <article class="metric">
          <span>Racha máxima</span>
          <strong>{{ longestStreak() }} d</strong>
        </article>
      </section>

      @if (recordMonth(); as record) {
        <div class="record">
          <span class="record-label">Mes récord</span>
          <strong>{{ monthName(record.month) }}</strong>
          <span>{{ formatHours(record.total_hours) }} juntos</span>
        </div>
      }
    }

    <section class="card">
      <h2>Categorías favoritas</h2>
      @if (categoryBars().length) {
        <div class="bars">
          @for (bar of categoryBars(); track bar.name) {
            <div class="bar-row">
              <span class="bar-label">{{ bar.name }}</span>
              <div class="bar-track">
                <span
                  class="bar-fill"
                  [style.background]="bar.color"
                  [style.width.%]="barWidth(bar.hours)"
                ></span>
              </div>
              <span class="bar-value">{{ formatHours(bar.hours) }}</span>
            </div>
          }
        </div>
      } @else {
        <p class="muted">Aún no hay categorías registradas en este periodo.</p>
      }
    </section>

    <section class="card game-summary">
      <header class="game-head">
        <div>
          <h2>Mini juego · Flappy Velyeli</h2>
          <p class="game-sub">
            {{
              mode() === 'monthly'
                ? 'Récord de ' + monthName(month()) + ' ' + year()
                : 'Campeón del año ' + year()
            }}
          </p>
        </div>
        <a class="game-link" routerLink="/game">Jugar ›</a>
      </header>

      @if (hasGameData()) {
        <div class="game-grid">
          @for (player of gameLeaderboard(); track player.userId; let idx = $index) {
            <article
              class="game-player"
              [class.winner]="idx === 0 && player.bestScore > 0"
            >
              <div class="gp-name">
                @if (idx === 0 && player.bestScore > 0) {
                  <span>👑</span>
                }
                <strong>{{ player.name }}</strong>
              </div>
              <div class="gp-score">
                <b>{{ player.bestScore }}</b>
                <span>pts</span>
              </div>
              <div class="gp-meta">
                @if (mode() === 'yearly') {
                  <span>{{ player.monthsWon ?? 0 }} mes(es) ganado(s)</span>
                  @if (player.bestMonth) {
                    <span>· Mejor en {{ monthName(player.bestMonth) }}</span>
                  }
                } @else {
                  <span>{{ player.gamesPlayed }} partida(s)</span>
                }
              </div>
            </article>
          }
        </div>
      } @else {
        <p class="muted">
          Aún no han jugado en este periodo. ¡Rompan el primer récord!
        </p>
      }
    </section>

    @if (collage().length) {
      <section class="card">
        <h2>Nuestros recuerdos</h2>
        <app-media-gallery [items]="collage()" />
      </section>
    }
  `,
  styleUrl: './summaries.css',
})
export class SummariesPage {
  private readonly service = inject(SummariesService);
  private readonly gameRecordsService = inject(GameRecordsService);

  readonly mode = signal<'monthly' | 'yearly'>('monthly');
  readonly year = signal(new Date().getFullYear());
  readonly month = signal(new Date().getMonth() + 1);
  readonly monthlyData = signal<MonthlySummary[]>([]);
  readonly yearlyData = signal<YearlySummary[]>([]);
  readonly categoryRows = signal<CategorySummary[]>([]);
  readonly gameRows = signal<GameRecord[]>([]);
  readonly collage = signal<MediaItem[]>([]);
  readonly longestStreak = signal(0);
  readonly error = signal<string | null>(null);

  readonly months = Array.from({ length: 12 }, (_, i) => i + 1);
  readonly monthName = monthName;
  readonly formatHours = formatHours;

  readonly years = computed(() => {
    const set = new Set<number>([new Date().getFullYear()]);
    this.monthlyData().forEach((m) => set.add(m.year));
    this.yearlyData().forEach((y) => set.add(y.year));
    return [...set].sort((a, b) => b - a);
  });

  readonly monthSummary = computed(
    () =>
      this.monthlyData().find(
        (m) => m.year === this.year() && m.month === this.month(),
      ) ?? null,
  );

  readonly yearSummary = computed(
    () => this.yearlyData().find((y) => y.year === this.year()) ?? null,
  );

  readonly monthlyAverage = computed(() => {
    const summary = this.yearSummary();
    if (!summary) return 0;
    const now = new Date();
    const divisor =
      this.year() === now.getFullYear() ? Math.max(1, now.getMonth() + 1) : 12;
    return Number(summary.total_hours) / divisor;
  });

  readonly recordMonth = computed(() => {
    const rows = this.monthlyData().filter((m) => m.year === this.year());
    if (!rows.length) return null;
    return [...rows].sort((a, b) => b.total_hours - a.total_hours)[0];
  });

  readonly categoryBars = computed<CategoryBar[]>(() => {
    const map = new Map<string, CategoryBar>();
    for (const row of this.categoryRows()) {
      const existing = map.get(row.category_name);
      if (existing) {
        existing.sessions += row.sessions_count;
        existing.hours += Number(row.total_hours);
      } else {
        map.set(row.category_name, {
          name: row.category_name,
          color: row.color_hex,
          sessions: row.sessions_count,
          hours: Number(row.total_hours),
        });
      }
    }
    return [...map.values()].sort((a, b) => b.hours - a.hours);
  });

  readonly averageLabel = computed(() => {
    const minutes = Number(this.monthSummary()?.avg_session_minutes ?? 0);
    if (!minutes) return '0 min';
    if (minutes < 60) return `${Math.round(minutes)} min`;
    return `${(minutes / 60).toFixed(1)} h`;
  });

  readonly gameLeaderboard = computed<PlayerRecordSummary[]>(() =>
    this.mode() === 'monthly'
      ? this.gameRecordsService.buildMonthlyLeaderboard(this.gameRows())
      : this.gameRecordsService.buildYearlyLeaderboard(this.gameRows()),
  );

  readonly hasGameData = computed(() =>
    this.gameRows().some((r) => r.games_played > 0 || r.best_score > 0),
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.error.set(null);
    try {
      const [monthly, yearly] = await Promise.all([
        this.service.monthly(),
        this.service.yearly(),
      ]);
      this.monthlyData.set(monthly);
      this.yearlyData.set(yearly);

      if (monthly.length) {
        const latest = monthly[0];
        if (this.mode() === 'monthly') {
          this.year.set(latest.year);
          this.month.set(latest.month);
        }
      }
      await this.loadDetail();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private async loadDetail(): Promise<void> {
    try {
      if (this.mode() === 'monthly') {
        const start = new Date(this.year(), this.month() - 1, 1);
        const end = new Date(this.year(), this.month(), 1);
        const [categories, media, games] = await Promise.all([
          this.service.categoriesByMonth(this.year(), this.month()),
          this.service.mediaForRange(start, end),
          this.gameRecordsService.loadMonth(this.year(), this.month()),
        ]);
        this.categoryRows.set(categories);
        this.collage.set(media);
        this.gameRows.set(games);
      } else {
        const start = new Date(this.year(), 0, 1);
        const end = new Date(this.year() + 1, 0, 1);
        const [categories, media, sessionDates, games] = await Promise.all([
          this.service.categoriesByYear(this.year()),
          this.service.mediaForRange(start, end),
          this.service.sessionDatesForYear(this.year()),
          this.gameRecordsService.loadYear(this.year()),
        ]);
        this.categoryRows.set(categories);
        this.collage.set(media);
        this.longestStreak.set(this.computeLongestStreak(sessionDates));
        this.gameRows.set(games);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  setMode(mode: 'monthly' | 'yearly'): void {
    if (this.mode() === mode) return;
    this.mode.set(mode);
    void this.loadDetail();
  }

  changeMonth(event: Event): void {
    this.month.set(Number((event.target as HTMLSelectElement).value));
    void this.loadDetail();
  }

  changeYear(event: Event): void {
    this.year.set(Number((event.target as HTMLSelectElement).value));
    void this.loadDetail();
  }

  barWidth(hours: number): number {
    const max = Math.max(...this.categoryBars().map((b) => b.hours), 1);
    return Math.max(6, Math.round((hours / max) * 100));
  }

  private computeLongestStreak(isoTimestamps: string[]): number {
    const uniqueKeys = Array.from(
      new Set(isoTimestamps.map((iso) => dateKey(new Date(iso)))),
    ).sort();
    if (!uniqueKeys.length) return 0;

    let best = 1;
    let current = 1;
    for (let i = 1; i < uniqueKeys.length; i++) {
      const prev = parseDateKey(uniqueKeys[i - 1]);
      const curr = parseDateKey(uniqueKeys[i]);
      const diff = Math.round(
        (Date.UTC(curr.getFullYear(), curr.getMonth(), curr.getDate()) -
          Date.UTC(prev.getFullYear(), prev.getMonth(), prev.getDate())) /
          86_400_000,
      );
      if (diff === 1) {
        current += 1;
        if (current > best) best = current;
      } else {
        current = 1;
      }
    }
    return best;
  }
}
