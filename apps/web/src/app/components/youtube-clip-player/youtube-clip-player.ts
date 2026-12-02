import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  YouTubeApiService,
  YouTubeNamespace,
  YouTubePlayer,
} from '../../core/youtube-api.service';
import { formatClipRange, formatTimestamp } from '../../core/song.utils';

@Component({
  selector: 'app-youtube-clip-player',
  template: `
    <div class="yt-wrap" [class.preview]="mode() === 'preview'">
      <div class="yt-frame">
        <div class="yt-host" #playerHost></div>
        @if (loading()) {
          <div class="yt-overlay">
            <span>Cargando reproductor...</span>
          </div>
        }
        @if (errorMessage(); as err) {
          <div class="yt-overlay error">
            <strong>No se pudo reproducir aquí</strong>
            <p>{{ err }}</p>
            <a
              class="yt-ext-link"
              [href]="watchUrl()"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir en YouTube ↗
            </a>
          </div>
        }
      </div>

      @if (mode() === 'dedication') {
        <div class="clip-controls">
          <div class="clip-meta">
            <span class="clip-pill">
              {{ fullMode() ? 'Canción completa' : 'Pedacito ' + clipLabel() }}
            </span>
            <span class="clip-time">
              {{ formatTimestamp(currentTime()) }}
              @if (effectiveEnd(); as end) {
                / {{ formatTimestamp(end) }}
              }
            </span>
          </div>

          <div class="clip-progress" aria-hidden="true">
            <div class="clip-progress-fill" [style.width.%]="progressPercent()"></div>
          </div>

          <div class="clip-actions">
            <button
              type="button"
              class="clip-btn primary"
              [disabled]="!ready() || !!errorMessage()"
              (click)="toggleClipPlayback()"
            >
              @if (playing() && !fullMode()) {
                ⏸ Pausar
              } @else if (clipEnded()) {
                ↺ Repetir pedacito
              } @else {
                ▶ Reproducir pedacito
              }
            </button>

            @if (endSeconds() !== null) {
              <button
                type="button"
                class="clip-btn"
                [class.active]="loopEnabled()"
                [disabled]="!ready() || !!errorMessage()"
                (click)="toggleLoop()"
                title="Repetir el fragmento automáticamente"
              >
                🔁 Bucle
              </button>

              <button
                type="button"
                class="clip-btn"
                [class.active]="fullMode()"
                [disabled]="!ready() || !!errorMessage()"
                (click)="playFullSong()"
              >
                {{ fullMode() ? 'Escuchando completa' : 'Escuchar completa' }}
              </button>
            }
          </div>
        </div>
      } @else {
        <div class="preview-bar">
          <span>
            Tiempo actual: <strong>{{ formatTimestamp(currentTime()) }}</strong>
          </span>
          @if (duration() > 0) {
            <span>Duración: <strong>{{ formatTimestamp(duration()) }}</strong></span>
          } @else if (ready() && !errorMessage()) {
            <span class="muted">Dale Play si aún no aparece la duración</span>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './youtube-clip-player.css',
})
export class YouTubeClipPlayer implements AfterViewInit, OnDestroy {
  private readonly ytApi = inject(YouTubeApiService);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('playerHost');

  readonly videoId = input.required<string>();
  readonly startSeconds = input<number>(0);
  readonly endSeconds = input<number | null>(null);
  readonly mode = input<'dedication' | 'preview'>('dedication');

  readonly videoReady = output<{ duration: number; title: string }>();
  readonly embedError = output<string>();
  readonly timeUpdate = output<number>();

  readonly loading = signal(true);
  readonly ready = signal(false);
  readonly playing = signal(false);
  readonly fullMode = signal(false);
  readonly loopEnabled = signal(false);
  readonly clipEnded = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly errorMessage = signal<string | null>(null);

  readonly formatTimestamp = formatTimestamp;

  readonly clipLabel = computed(() =>
    formatClipRange(this.startSeconds(), this.endSeconds()),
  );

  readonly watchUrl = computed(() => {
    const start = Math.max(0, Math.floor(this.startSeconds()));
    return `https://www.youtube.com/watch?v=${this.videoId()}${start > 0 ? `&t=${start}s` : ''}`;
  });

  readonly effectiveEnd = computed<number | null>(() => {
    if (!this.fullMode() && this.endSeconds() !== null) {
      return this.endSeconds();
    }
    return this.duration() > 0 ? Math.floor(this.duration()) : null;
  });

  readonly progressPercent = computed(() => {
    const now = this.currentTime();
    if (!this.fullMode() && this.endSeconds() !== null) {
      const start = this.startSeconds();
      const span = Math.max(1, this.endSeconds()! - start);
      const pct = ((now - start) / span) * 100;
      return Math.max(0, Math.min(100, pct));
    }
    const dur = this.duration();
    if (dur <= 0) return 0;
    return Math.max(0, Math.min(100, (now / dur) * 100));
  });

  private yt: YouTubeNamespace | null = null;
  private player: YouTubePlayer | null = null;
  private loadedVideoId: string | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private metaRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private previewClampEnd: number | null = null;
  private destroyed = false;
  private viewReady = false;
  private emittedMetaKey = '';

  constructor() {
    effect(() => {
      const id = this.videoId();
      if (!this.viewReady || !id) return;
      if (this.player && this.ready() && this.loadedVideoId !== id) {
        this.loadNewVideo(id);
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    void this.initPlayer();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopPolling();
    if (this.metaRetryTimer) {
      clearTimeout(this.metaRetryTimer);
      this.metaRetryTimer = null;
    }
    try {
      this.player?.destroy();
    } catch {
      // Ignora errores al destruir el iframe.
    }
    this.player = null;
  }

  getCurrentTime(): number {
    if (this.player && this.ready()) {
      try {
        const sec = this.player.getCurrentTime();
        if (Number.isFinite(sec) && sec >= 0) {
          this.currentTime.set(sec);
          return sec;
        }
      } catch {
        // Fallback al último valor conocido.
      }
    }
    return this.currentTime();
  }

  playClip(start: number, end: number | null): void {
    if (!this.player || !this.ready() || this.errorMessage()) return;
    const safeStart = Math.max(0, Math.floor(start));
    this.fullMode.set(false);
    this.clipEnded.set(false);
    this.previewClampEnd = end !== null ? Math.floor(end) : null;
    this.player.seekTo(safeStart, true);
    this.player.playVideo();
  }

  seekTo(seconds: number): void {
    if (!this.player || !this.ready() || this.errorMessage()) return;
    const safe = Math.max(0, Math.floor(seconds));
    this.previewClampEnd = null;
    this.player.seekTo(safe, true);
    this.currentTime.set(safe);
  }

  toggleClipPlayback(): void {
    if (!this.player || !this.ready() || this.errorMessage()) return;
    if (this.playing() && !this.fullMode()) {
      this.player.pauseVideo();
      return;
    }
    this.fullMode.set(false);
    this.clipEnded.set(false);
    const start = this.startSeconds();
    const end = this.endSeconds();
    const now = this.getCurrentTime();
    const outsideClip =
      now < start - 0.5 || (end !== null && now >= end - 0.4);
    if (outsideClip) {
      this.player.seekTo(start, true);
    }
    this.player.playVideo();
  }

  toggleLoop(): void {
    this.loopEnabled.update((v) => !v);
  }

  playFullSong(): void {
    if (!this.player || !this.ready() || this.errorMessage()) return;
    this.fullMode.set(true);
    this.clipEnded.set(false);
    this.player.playVideo();
  }

  private async initPlayer(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const yt = await this.ytApi.load();
      if (this.destroyed) return;
      this.yt = yt;

      const mount = document.createElement('div');
      this.host().nativeElement.replaceChildren(mount);

      const initialId = this.videoId();
      this.loadedVideoId = initialId;
      const start =
        this.mode() === 'dedication' ? Math.max(0, Math.floor(this.startSeconds())) : 0;

      const playerVars: Record<string, string | number> = {
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        enablejsapi: 1,
        start,
      };
      if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
        playerVars['origin'] = window.location.origin;
      }

      this.player = new yt.Player(mount, {
        videoId: initialId,
        width: '100%',
        height: '100%',
        playerVars,
        events: {
          onReady: (event) => {
            if (this.destroyed) return;
            this.ready.set(true);
            this.loading.set(false);
            this.currentTime.set(start);
            this.syncMetadata(event.target);
            this.metaRetryTimer = setTimeout(() => {
              if (!this.destroyed && this.player) {
                this.syncMetadata(this.player);
              }
            }, 700);
          },
          onStateChange: (event) => {
            if (this.destroyed) return;
            this.syncMetadata(event.target);
            const state = event.data;
            const states = yt.PlayerState;
            if (state === states.PLAYING) {
              this.playing.set(true);
              this.clipEnded.set(false);
              this.startPolling();
            } else if (state === states.PAUSED || state === states.ENDED || state === states.CUED) {
              this.playing.set(false);
              this.stopPolling();
              if (state === states.ENDED && !this.fullMode() && this.mode() === 'dedication') {
                this.clipEnded.set(true);
              }
            }
          },
          onError: (event) => {
            if (this.destroyed) return;
            this.loading.set(false);
            this.playing.set(false);
            this.stopPolling();
            const msg = this.describeError(event.data);
            this.errorMessage.set(msg);
            this.embedError.emit(msg);
          },
        },
      });
    } catch (err) {
      if (this.destroyed) return;
      this.loading.set(false);
      const msg =
        err instanceof Error ? err.message : 'No se pudo inicializar el reproductor.';
      this.errorMessage.set(msg);
      this.embedError.emit(msg);
    }
  }

  private loadNewVideo(videoId: string): void {
    this.loadedVideoId = videoId;
    this.errorMessage.set(null);
    this.playing.set(false);
    this.clipEnded.set(false);
    this.fullMode.set(false);
    this.duration.set(0);
    this.currentTime.set(0);
    this.previewClampEnd = null;
    this.emittedMetaKey = '';
    this.stopPolling();

    const start =
      this.mode() === 'dedication' ? Math.max(0, Math.floor(this.startSeconds())) : 0;

    try {
      this.player?.cueVideoById({ videoId, startSeconds: start });
      this.metaRetryTimer = setTimeout(() => {
        if (!this.destroyed && this.player) {
          this.syncMetadata(this.player);
        }
      }, 700);
    } catch {
      // Si falla cue, el usuario podrá recargar.
    }
  }

  private syncMetadata(player: YouTubePlayer): void {
    try {
      const dur = Math.floor(player.getDuration() || 0);
      const title = (player.getVideoData?.()?.title ?? '').trim();
      if (dur > 0) {
        this.duration.set(dur);
      }
      if (dur > 0 || title) {
        const key = `${this.loadedVideoId}:${dur}:${title}`;
        if (key !== this.emittedMetaKey) {
          this.emittedMetaKey = key;
          this.videoReady.emit({ duration: dur, title });
        }
      }
    } catch {
      // Silencioso si YouTube aún no expone metadata.
    }
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      if (!this.player || !this.ready()) return;
      let sec = 0;
      try {
        sec = this.player.getCurrentTime();
      } catch {
        return;
      }
      if (!Number.isFinite(sec)) return;
      this.currentTime.set(sec);
      this.timeUpdate.emit(sec);

      if (this.mode() === 'dedication' && !this.fullMode()) {
        const end = this.endSeconds();
        if (end !== null && sec >= end) {
          if (this.loopEnabled()) {
            this.player.seekTo(this.startSeconds(), true);
          } else {
            this.player.pauseVideo();
            this.currentTime.set(end);
            this.clipEnded.set(true);
          }
        }
      } else if (this.mode() === 'preview' && this.previewClampEnd !== null) {
        if (sec >= this.previewClampEnd) {
          this.player.pauseVideo();
          this.currentTime.set(this.previewClampEnd);
          this.previewClampEnd = null;
        }
      }
    }, 200);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private describeError(code: number): string {
    switch (code) {
      case 101:
      case 150:
        return 'YouTube bloqueó la reproducción externa de este video. Prueba con la versión «Audio», «Topic» o «Lyrics».';
      case 100:
        return 'Este video no existe o es privado en YouTube.';
      case 2:
        return 'El enlace de YouTube no es válido.';
      default:
        return 'No se pudo reproducir este video en el navegador.';
    }
  }
}
