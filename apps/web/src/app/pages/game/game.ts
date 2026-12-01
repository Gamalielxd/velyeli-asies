import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SettingsService } from '../../core/settings.service';
import { MediaService } from '../../core/media.service';
import { ThemesService } from '../../core/themes.service';
import {
  GameRecordsService,
  PlayerRecordSummary,
} from '../../core/game-records.service';
import { GameRecord } from '../../core/models';
import { monthName } from '../../core/date.utils';

interface Pipe {
  x: number;
  gapY: number;
  gapHeight: number;
  passed: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: string;
}

type GameState = 'READY' | 'PLAYING' | 'GAME_OVER';

const CANVAS_W = 360;
const CANVAS_H = 520;
const GROUND_H = 56;
const BIRD_X = 96;
const BIRD_R = 20;
const PIPE_W = 54;
const GRAVITY = 1280;
const FLAP_VELOCITY = -375;

@Component({
  selector: 'app-game',
  imports: [RouterLink],
  template: `
    <header class="page-head">
      <div>
        <a class="back" routerLink="/">‹ Inicio</a>
        <h1>Flappy {{ partnerName() }}</h1>
        <p>Toca o presiona Espacio para volar · Récords de {{ currentMonthLabel() }}</p>
      </div>
      <div class="head-actions">
        <button
          type="button"
          class="icon-tool"
          [attr.aria-label]="fullscreen() ? 'Salir de pantalla completa' : 'Pantalla completa'"
          (click)="toggleFullscreen()"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
        <button
          type="button"
          class="icon-tool"
          [attr.aria-label]="muted() ? 'Activar sonido' : 'Silenciar'"
          (click)="toggleMute()"
        >
          {{ muted() ? '🔇' : '🔊' }}
        </button>
      </div>
    </header>

    <section #stageWrap class="stage-wrap" [class.fullscreen]="fullscreen()">
      @if (fullscreen()) {
        <div class="fs-bar">
          <button
            type="button"
            class="fs-btn"
            [attr.aria-label]="muted() ? 'Activar sonido' : 'Silenciar'"
            (click)="toggleMute()"
          >
            {{ muted() ? '🔇' : '🔊' }}
          </button>
          <button
            type="button"
            class="fs-btn"
            aria-label="Salir de pantalla completa"
            (click)="exitFullscreen()"
          >
            ✕ Salir
          </button>
        </div>
      }

      <div #canvasShell class="canvas-shell">
        <canvas
          #canvas
          [width]="canvasWidth"
          [height]="canvasHeight"
          (pointerdown)="onCanvasTap($event)"
        ></canvas>

        @if (state() === 'READY') {
          <div class="overlay" (pointerdown)="onCanvasTap($event)">
            <div class="overlay-card">
              <div class="bird-preview">
                <img [src]="birdImageSrc()" [alt]="partnerName()" />
              </div>
              <h2>¡Vuela con {{ partnerName() }}!</h2>
              <p>Esquiva los pilares y rompe el récord de {{ currentMonthLabel() }}.</p>
              <button type="button" class="btn btn-primary">Toca para empezar</button>
            </div>
          </div>
        }

        @if (state() === 'GAME_OVER') {
          <div class="overlay">
            <div class="overlay-card">
              @if (newBest()) {
                <span class="badge-best">🏆 ¡Nuevo récord del mes!</span>
              }
              <h2>¡Buen intento!</h2>
              <div class="score-row">
                <div>
                  <span>Puntos</span>
                  <strong>{{ score() }}</strong>
                </div>
                <div>
                  <span>Tu récord ({{ currentMonthShort() }})</span>
                  <strong>{{ myBest() }}</strong>
                </div>
              </div>
              <div class="over-actions">
                <button type="button" class="btn btn-primary" (click)="restart()">
                  Jugar de nuevo
                </button>
                @if (fullscreen()) {
                  <button
                    type="button"
                    class="btn btn-secondary"
                    (click)="exitFullscreen()"
                  >
                    Salir de pantalla completa
                  </button>
                }
              </div>
            </div>
          </div>
        }
      </div>
    </section>

    <section class="card leaderboard">
      <header class="lb-head">
        <h2>Récords de {{ currentMonthLabel() }}</h2>
        <a routerLink="/summaries">Ver en resumen ›</a>
      </header>
      <div class="lb-grid">
        @for (player of leaderboard(); track player.userId; let idx = $index) {
          <article
            class="lb-card"
            [class.leader]="idx === 0 && player.bestScore > 0"
          >
            <div class="lb-top">
              <strong>
                @if (idx === 0 && player.bestScore > 0) {
                  👑
                }
                {{ player.name }}
              </strong>
              <span class="lb-games">{{ player.gamesPlayed }} partida(s)</span>
            </div>
            <div class="lb-score">
              <b>{{ player.bestScore }}</b>
              <span>pts</span>
            </div>
          </article>
        }
      </div>
    </section>
  `,
  styleUrl: './game.css',
})
export class GamePage implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('canvasShell') canvasShellRef?: ElementRef<HTMLDivElement>;
  @ViewChild('stageWrap') stageWrapRef?: ElementRef<HTMLElement>;

  private readonly settings = inject(SettingsService);
  private readonly media = inject(MediaService);
  private readonly themes = inject(ThemesService);
  private readonly recordsService = inject(GameRecordsService);

  readonly canvasWidth = CANVAS_W;
  readonly canvasHeight = CANVAS_H;

  readonly state = signal<GameState>('READY');
  readonly score = signal(0);
  readonly newBest = signal(false);
  readonly muted = signal(false);
  readonly fullscreen = signal(false);
  readonly monthRecords = signal<GameRecord[]>([]);
  readonly birdImageSrc = signal<string>('logo.png');

  private readonly now = new Date();
  private readonly currentYear = this.now.getFullYear();
  private readonly currentMonth = this.now.getMonth() + 1;

  readonly partner = this.settings.partner;
  readonly partnerName = computed(() => this.partner()?.display_name ?? 'Velyeli');
  readonly currentMonthLabel = computed(
    () => `${monthName(this.currentMonth)} ${this.currentYear}`,
  );
  readonly currentMonthShort = computed(() => monthName(this.currentMonth));

  readonly leaderboard = computed<PlayerRecordSummary[]>(() =>
    this.recordsService.buildMonthlyLeaderboard(this.monthRecords()),
  );

  readonly myBest = computed(() => {
    const me = this.settings.currentUser();
    if (!me) return 0;
    const saved =
      this.monthRecords().find((r) => r.user_id === me.id)?.best_score ?? 0;
    return Math.max(saved, this.score());
  });

  // Canvas & simulation state
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private birdImg: HTMLImageElement | null = null;
  private birdImgReady = false;
  private audioCtx: AudioContext | null = null;

  private birdY = CANVAS_H * 0.44;
  private birdVy = 0;
  private wingPhase = 0;
  private scrollX = 0;
  private pipes: Pipe[] = [];
  private particles: Particle[] = [];
  private pipeSpawnTimer = 0;
  private flashAlpha = 0;
  private lastTouchAt = 0;
  private detachTouchGuards: (() => void) | null = null;

  constructor() {
    void this.loadRecords();

    effect(() => {
      const avatar = this.partner()?.avatar_url;
      if (!avatar) {
        this.loadBirdSprite('logo.png');
        return;
      }
      void this.media.resolveAvatarUrl(avatar).then((url) => {
        this.loadBirdSprite(url || 'logo.png');
      });
    });
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    this.ctx = canvas.getContext('2d');
    this.resetWorld();
    this.lastTs = performance.now();
    this.loop(this.lastTs);

    // Bloquea el zoom por doble toque y gestos de pellizco en Safari iOS.
    const shell = this.canvasShellRef?.nativeElement;
    if (shell) {
      const onTouchStart = (e: TouchEvent) => {
        if (this.state() === 'GAME_OVER') return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('.fs-bar')) return;
        e.preventDefault();
        this.lastTouchAt = performance.now();
        this.flap();
      };
      const blockGesture = (e: Event) => e.preventDefault();
      shell.addEventListener('touchstart', onTouchStart, { passive: false });
      shell.addEventListener('dblclick', blockGesture, { passive: false });
      shell.addEventListener('gesturestart', blockGesture, { passive: false });
      this.detachTouchGuards = () => {
        shell.removeEventListener('touchstart', onTouchStart);
        shell.removeEventListener('dblclick', blockGesture);
        shell.removeEventListener('gesturestart', blockGesture);
      };
    }
  }

  ngOnDestroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachTouchGuards?.();
    this.unlockBodyScroll();
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    void this.audioCtx?.close().catch(() => undefined);
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Escape' && this.fullscreen()) {
      this.exitFullscreen();
      return;
    }
    if (event.code !== 'Space' && event.code !== 'ArrowUp') return;
    event.preventDefault();
    if (this.state() === 'GAME_OVER') {
      this.restart();
      return;
    }
    this.flap();
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    if (typeof document !== 'undefined' && !document.fullscreenElement && this.fullscreen()) {
      // Si el usuario salió del fullscreen nativo con Esc o gesto del navegador.
      this.fullscreen.set(false);
      this.unlockBodyScroll();
    }
  }

  onCanvasTap(event: Event): void {
    event.preventDefault();
    // Evita doble salto si `touchstart` ya disparó hace < 400ms en iOS.
    if (performance.now() - this.lastTouchAt < 400) return;
    if (this.state() === 'GAME_OVER') return;
    this.flap();
  }

  toggleMute(): void {
    this.muted.update((m) => !m);
  }

  toggleFullscreen(): void {
    if (this.fullscreen()) {
      this.exitFullscreen();
      return;
    }
    this.fullscreen.set(true);
    this.lockBodyScroll();
    const wrap = this.stageWrapRef?.nativeElement;
    if (wrap && typeof wrap.requestFullscreen === 'function') {
      void wrap.requestFullscreen().catch(() => {
        // En Safari iOS funciona el modo pantalla completa CSS (100dvh).
      });
    }
  }

  exitFullscreen(): void {
    this.fullscreen.set(false);
    this.unlockBodyScroll();
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }

  private lockBodyScroll(): void {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = 'hidden';
  }

  private unlockBodyScroll(): void {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = '';
  }

  restart(): void {
    this.resetWorld();
    this.state.set('PLAYING');
    this.birdVy = FLAP_VELOCITY;
    this.wingPhase = 1;
    this.playTone(520, 0.08, 'sine');
  }

  private flap(): void {
    if (this.state() === 'READY') {
      this.resetWorld();
      this.state.set('PLAYING');
    }
    if (this.state() !== 'PLAYING') return;
    this.birdVy = FLAP_VELOCITY;
    this.wingPhase = 1;
    this.playTone(520, 0.08, 'sine');
  }

  private resetWorld(): void {
    this.birdY = CANVAS_H * 0.44;
    this.birdVy = 0;
    this.wingPhase = 0;
    this.pipes = [];
    this.particles = [];
    this.pipeSpawnTimer = 0.65;
    this.flashAlpha = 0;
    this.score.set(0);
    this.newBest.set(false);
  }

  private async loadRecords(): Promise<void> {
    await this.settings.ensureLoaded();
    const rows = await this.recordsService.loadMonth(
      this.currentYear,
      this.currentMonth,
    );
    this.monthRecords.set(rows);
  }

  private loadBirdSprite(url: string): void {
    this.birdImageSrc.set(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.birdImg = img;
      this.birdImgReady = true;
    };
    img.onerror = () => {
      if (url !== 'logo.png') {
        this.loadBirdSprite('logo.png');
      }
    };
    img.src = url;
  }

  private loop = (ts: number): void => {
    const dt = Math.min(0.035, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    this.update(dt, ts);
    this.render(ts);

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number, ts: number): void {
    const mode = this.state();
    const speed = 138 + Math.min(58, this.score() * 2.2);

    if (mode === 'READY') {
      this.scrollX = (this.scrollX + 60 * dt) % 48;
      this.birdY = CANVAS_H * 0.44 + Math.sin(ts / 260) * 8;
      return;
    }

    if (mode === 'PLAYING') {
      this.scrollX = (this.scrollX + speed * dt) % 48;
      this.birdVy += GRAVITY * dt;
      this.birdY += this.birdVy * dt;
      this.wingPhase = Math.max(0, this.wingPhase - dt * 5.2);

      this.pipeSpawnTimer -= dt;
      if (this.pipeSpawnTimer <= 0) {
        const gapHeight = Math.max(118, 150 - this.score() * 0.9);
        const minCenter = 74 + gapHeight / 2;
        const maxCenter = CANVAS_H - GROUND_H - 74 - gapHeight / 2;
        const gapY = minCenter + Math.random() * Math.max(20, maxCenter - minCenter);
        this.pipes.push({
          x: CANVAS_W + PIPE_W,
          gapY,
          gapHeight,
          passed: false,
        });
        this.pipeSpawnTimer = Math.max(1.22, 1.62 - this.score() * 0.012);
      }

      const hitR = BIRD_R - 4;
      for (const pipe of this.pipes) {
        pipe.x -= speed * dt;

        if (!pipe.passed && pipe.x + PIPE_W < BIRD_X) {
          pipe.passed = true;
          const nextScore = this.score() + 1;
          this.score.set(nextScore);
          this.spawnHeartBurst(BIRD_X + 12, this.birdY);
          this.playTone(760, 0.09, 'triangle');
        }

        const withinX =
          BIRD_X + hitR > pipe.x && BIRD_X - hitR < pipe.x + PIPE_W;
        if (withinX) {
          const topEdge = pipe.gapY - pipe.gapHeight / 2;
          const bottomEdge = pipe.gapY + pipe.gapHeight / 2;
          if (this.birdY - hitR < topEdge || this.birdY + hitR > bottomEdge) {
            this.triggerGameOver();
            break;
          }
        }
      }

      this.pipes = this.pipes.filter((p) => p.x + PIPE_W > -10);

      if (this.birdY + hitR >= CANVAS_H - GROUND_H) {
        this.birdY = CANVAS_H - GROUND_H - hitR;
        this.triggerGameOver();
      } else if (this.birdY - hitR < 0) {
        this.birdY = hitR;
        this.birdVy = 0;
      }
    }

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    }

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.life -= dt * 1.6;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private triggerGameOver(): void {
    if (this.state() === 'GAME_OVER') return;
    this.state.set('GAME_OVER');
    this.flashAlpha = 0.6;
    this.playTone(210, 0.18, 'sawtooth');

    const finalScore = this.score();
    void this.persistScore(finalScore);
  }

  private async persistScore(finalScore: number): Promise<void> {
    try {
      const { record, isNewBest } = await this.recordsService.submitScore(
        finalScore,
        new Date(this.currentYear, this.currentMonth - 1, 1),
      );
      if (isNewBest && finalScore > 0) {
        this.newBest.set(true);
        this.playTone(880, 0.14, 'sine');
      }
      if (record) {
        this.monthRecords.update((list) => {
          const rest = list.filter((r) => r.user_id !== record.user_id);
          return [...rest, record];
        });
      }
    } catch {
      // Sin conexión: el juego sigue funcionando y el récord local se conserva en pantalla.
    }
  }

  private spawnHeartBurst(x: number, y: number): void {
    const theme = this.themes.activeTheme();
    const palette = [theme.primary_color, theme.accent_color, '#FFFFFF'];
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const spd = 65 + Math.random() * 85;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 45,
        life: 1,
        size: 4 + Math.random() * 3,
        color: palette[i % palette.length],
      });
    }
  }

  private render(ts: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const theme = this.themes.activeTheme();
    const skyTop = theme.background_color;
    const skyBottom = theme.secondary_color;

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H - GROUND_H);
    sky.addColorStop(0, skyTop);
    sky.addColorStop(1, skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Soft floating clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.46)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 120 - (ts * 0.015) % 480) + 480) % (CANVAS_W + 90) - 45;
      const cy = 62 + (i % 3) * 48;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.arc(cx + 16, cy - 6, 22, 0, Math.PI * 2);
      ctx.arc(cx + 34, cy, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pipes
    for (const pipe of this.pipes) {
      const topH = Math.max(0, pipe.gapY - pipe.gapHeight / 2);
      const bottomY = pipe.gapY + pipe.gapHeight / 2;
      const bottomH = Math.max(0, CANVAS_H - GROUND_H - bottomY);

      ctx.fillStyle = theme.primary_color;
      this.roundRect(ctx, pipe.x, -8, PIPE_W, topH + 8, 10);
      ctx.fill();

      this.roundRect(ctx, pipe.x - 4, topH - 16, PIPE_W + 8, 16, 7);
      ctx.fillStyle = theme.accent_color;
      ctx.fill();

      ctx.fillStyle = theme.primary_color;
      this.roundRect(ctx, pipe.x, bottomY, PIPE_W, bottomH + 8, 10);
      ctx.fill();

      this.roundRect(ctx, pipe.x - 4, bottomY, PIPE_W + 8, 16, 7);
      ctx.fillStyle = theme.accent_color;
      ctx.fill();

      // Subtle highlight stripe on pipes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(pipe.x + 8, 0, 7, Math.max(0, topH - 16));
      ctx.fillRect(pipe.x + 8, bottomY + 16, 7, Math.max(0, bottomH - 16));
    }

    // Ground strip
    ctx.fillStyle = theme.surface_color;
    ctx.fillRect(0, CANVAS_H - GROUND_H, CANVAS_W, GROUND_H);
    ctx.fillStyle = theme.primary_color;
    ctx.fillRect(0, CANVAS_H - GROUND_H, CANVAS_W, 5);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.06)';
    for (let x = -this.scrollX; x < CANVAS_W + 48; x += 24) {
      ctx.fillRect(x, CANVAS_H - GROUND_H + 14, 12, 6);
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Bird (Partner Avatar + animated wing)
    ctx.save();
    ctx.translate(BIRD_X, this.birdY);
    const tilt = Math.max(-0.48, Math.min(0.95, this.birdVy / 520));
    ctx.rotate(tilt);

    // Cute wing behind avatar
    const wingAngle = -0.35 + Math.sin(this.wingPhase * Math.PI) * 0.9;
    ctx.save();
    ctx.translate(-BIRD_R + 4, 2);
    ctx.rotate(wingAngle);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(-6, 0, 10, 6, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.primary_color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Circular partner photo
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, BIRD_R, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (this.birdImg && this.birdImgReady) {
      const ratio = Math.max(
        (BIRD_R * 2) / this.birdImg.width,
        (BIRD_R * 2) / this.birdImg.height,
      );
      const dw = this.birdImg.width * ratio;
      const dh = this.birdImg.height * ratio;
      ctx.drawImage(this.birdImg, -dw / 2, -dh / 2, dw, dh);
    } else {
      ctx.fillStyle = theme.primary_color;
      ctx.fillRect(-BIRD_R, -BIRD_R, BIRD_R * 2, BIRD_R * 2);
    }
    ctx.restore();

    // Crisp double ring around bird
    ctx.beginPath();
    ctx.arc(0, 0, BIRD_R, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, BIRD_R + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = theme.primary_color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Live Score pill
    if (this.state() === 'PLAYING') {
      ctx.save();
      ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.strokeText(String(this.score()), CANVAS_W / 2, 62);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(this.score()), CANVAS_W / 2, 62);
      ctx.restore();
    }

    // Collision flash
    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
  ): void {
    if (this.muted() || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) this.audioCtx = new AudioCtor();
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        this.audioCtx.currentTime + durationSec,
      );
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + durationSec);
    } catch {
      // Ignora si el navegador bloquea audio antes de la interacción.
    }
  }
}
