import {
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SongsService } from '../../core/songs.service';
import { SettingsService } from '../../core/settings.service';
import { ConfirmService } from '../../core/confirm.service';
import { SongDedication } from '../../core/models';
import {
  extractYouTubeInfo,
  formatClipRange,
  formatTimestamp,
  isRecentSongDedication,
  isValidSpotifyUrl,
  normalizeSpotifyUrl,
  parseTimestamp,
  remainingNoveltyLabel,
  validateSongClip,
  youtubeThumbnailUrl,
} from '../../core/song.utils';
import { YouTubeClipPlayer } from '../../components/youtube-clip-player/youtube-clip-player';

@Component({
  selector: 'app-songs',
  imports: [FormsModule, RouterLink, YouTubeClipPlayer],
  template: `
    <header class="page-head">
      <a class="back" routerLink="/">← Inicio</a>
      <div>
        <h1>Canciones dedicadas</h1>
        <p>Dedica un pedacito exacto de YouTube; aparece en grande en el Inicio por 24 horas.</p>
      </div>
    </header>

    <section class="card composer">
      <h2>Dedicar una canción</h2>

      <form (ngSubmit)="submit()" novalidate>
        <label class="field">
          <span>Mensaje arriba de la tarjeta</span>
          <textarea
            name="message"
            rows="2"
            maxlength="240"
            placeholder="Ej. Esta parte siempre me recuerda a ti 💕"
            [ngModel]="message()"
            (ngModelChange)="message.set($event)"
            required
          ></textarea>
          <small class="hint">{{ message().trim().length }}/240 caracteres</small>
        </label>

        <label class="field">
          <span>Enlace de YouTube</span>
          <input
            type="url"
            name="youtubeUrl"
            placeholder="https://youtu.be/... o https://www.youtube.com/watch?v=..."
            [ngModel]="youtubeUrl()"
            (ngModelChange)="onYoutubeUrlChange($event)"
            required
          />
          @if (youtubeUrl().trim() && !parsedYoutube()) {
            <small class="field-error">
              No reconocemos ese enlace de YouTube. Pega un link de youtube.com, music.youtube.com o youtu.be.
            </small>
          }
        </label>

        @if (parsedYoutube(); as yt) {
          <div class="preview-block">
            <app-youtube-clip-player
              #previewPlayer
              [videoId]="yt.videoId"
              mode="preview"
              (videoReady)="onPreviewReady($event)"
              (embedError)="onPreviewError($event)"
            />

            @if (previewEmbedError(); as err) {
              <p class="alert error">{{ err }}</p>
            } @else {
              <div class="capture-row">
                <button
                  type="button"
                  class="chip-btn"
                  (click)="markStartFromPlayer()"
                >
                  ⏱ Marcar inicio aquí
                </button>
                <button
                  type="button"
                  class="chip-btn"
                  (click)="markEndFromPlayer()"
                >
                  ⏱ Marcar fin aquí
                </button>
                <button
                  type="button"
                  class="chip-btn accent"
                  [disabled]="!clipValidation().valid"
                  (click)="testClip()"
                >
                  ▶ Probar pedacito
                </button>
              </div>
            }
          </div>
        }

        <label class="field">
          <span>Nombre de la canción (opcional)</span>
          <input
            type="text"
            name="songTitle"
            maxlength="140"
            placeholder="Se llena automático si YouTube lo detecta"
            [ngModel]="songTitle()"
            (ngModelChange)="songTitle.set($event)"
          />
        </label>

        <div class="time-grid">
          <div class="field">
            <span>Inicio (mm:ss)</span>
            <div class="stepper">
              <button type="button" (click)="nudgeStart(-1)" aria-label="Restar 1 segundo al inicio">−1s</button>
              <input
                type="text"
                name="startText"
                inputmode="text"
                placeholder="0:00"
                [ngModel]="startText()"
                (ngModelChange)="startText.set($event)"
              />
              <button type="button" (click)="nudgeStart(1)" aria-label="Sumar 1 segundo al inicio">+1s</button>
            </div>
          </div>

          <div class="field">
            <span>Fin (mm:ss, opcional)</span>
            <div class="stepper">
              <button type="button" (click)="nudgeEnd(-1)" aria-label="Restar 1 segundo al fin">−1s</button>
              <input
                type="text"
                name="endText"
                inputmode="text"
                placeholder="Ej. 1:42"
                [ngModel]="endText()"
                (ngModelChange)="endText.set($event)"
              />
              <button type="button" (click)="nudgeEnd(1)" aria-label="Sumar 1 segundo al fin">+1s</button>
            </div>
          </div>
        </div>

        <div class="preset-row">
          <span class="preset-label">Duración rápida desde el inicio:</span>
          <button type="button" class="mini-chip" (click)="applyClipLength(15)">+15s</button>
          <button type="button" class="mini-chip" (click)="applyClipLength(30)">+30s</button>
          <button type="button" class="mini-chip" (click)="applyClipLength(45)">+45s</button>
          @if (endText().trim()) {
            <button type="button" class="mini-chip ghost" (click)="endText.set('')">Hasta el final</button>
          }
        </div>

        @if (clipValidation().error; as clipErr) {
          <p class="alert error">{{ clipErr }}</p>
        } @else if (parsedYoutube()) {
          <p class="alert ok">
            Fragmento listo:
            <strong>{{ formatClipRange(clipValidation().normalizedStart, clipValidation().normalizedEnd) }}</strong>
            @if (videoDuration(); as dur) {
              <span> · Duración total del video: {{ formatTimestamp(dur) }}</span>
            }
          </p>
        }

        <label class="field">
          <span>Enlace de Spotify (opcional)</span>
          <input
            type="url"
            name="spotifyUrl"
            placeholder="https://open.spotify.com/track/..."
            [ngModel]="spotifyUrl()"
            (ngModelChange)="spotifyUrl.set($event)"
          />
          @if (!spotifyValid()) {
            <small class="field-error">
              Pega un enlace válido de open.spotify.com o déjalo vacío.
            </small>
          }
        </label>

        @if (submitError(); as err) {
          <p class="alert error">{{ err }}</p>
        }
        @if (submitSuccess(); as ok) {
          <p class="alert ok">{{ ok }}</p>
        }

        <button
          type="submit"
          class="primary-btn"
          [disabled]="!canSubmit()"
        >
          {{ saving() ? 'Guardando dedicatoria...' : 'Dedicar canción 💕' }}
        </button>
      </form>
    </section>

    <section class="history">
      <div class="history-head">
        <h2>Nuestro mixtape</h2>
        <span>{{ songs.songs().length }} canción(es)</span>
      </div>

      @if (songs.loading() && !songs.songs().length) {
        <p class="empty">Cargando canciones...</p>
      } @else if (!songs.songs().length) {
        <p class="empty">Aún no han dedicado canciones. Estrena la primera arriba.</p>
      } @else {
        <div class="song-list">
          @for (song of songs.songs(); track song.id) {
            <article class="card song-card" [class.fresh]="isRecent(song)">
              <div class="song-top">
                <span class="author">De {{ authorName(song.created_by) }}</span>
                <span class="date">{{ formatDate(song.created_at) }}</span>
                @if (isRecent(song)) {
                  <span class="fresh-badge">✨ {{ noveltyLabel(song) }}</span>
                }
              </div>

              <blockquote class="song-message">“{{ song.message }}”</blockquote>

              <div class="song-info">
                <strong>{{ song.song_title || 'Canción de YouTube' }}</strong>
                <span class="range-tag">{{ formatClipRange(song.start_seconds, song.end_seconds) }}</span>
              </div>

              @if (expandedSongId() === song.id) {
                <div class="expanded-player">
                  <app-youtube-clip-player
                    [videoId]="song.youtube_video_id"
                    [startSeconds]="song.start_seconds"
                    [endSeconds]="song.end_seconds"
                    mode="dedication"
                  />
                </div>
              } @else {
                <button
                  type="button"
                  class="thumb-launch"
                  (click)="expandedSongId.set(song.id)"
                >
                  <img
                    [src]="thumbnailUrl(song.youtube_video_id)"
                    [alt]="song.song_title || 'Miniatura de YouTube'"
                    loading="lazy"
                  />
                  <span class="play-badge">▶ Escuchar pedacito</span>
                </button>
              }

              <div class="song-footer">
                @if (song.spotify_url) {
                  <a
                    class="spotify-link"
                    [href]="song.spotify_url"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir en Spotify ↗
                  </a>
                }
                @if (expandedSongId() === song.id) {
                  <button
                    type="button"
                    class="text-btn"
                    (click)="expandedSongId.set(null)"
                  >
                    Cerrar reproductor
                  </button>
                }
                <button
                  type="button"
                  class="text-btn danger"
                  (click)="removeSong(song)"
                >
                  Eliminar
                </button>
              </div>
            </article>
          }
        </div>
      }
    </section>
  `,
  styleUrl: './songs.css',
})
export class SongsPage {
  readonly songs = inject(SongsService);
  private readonly settings = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);

  private readonly previewPlayer = viewChild<YouTubeClipPlayer>('previewPlayer');

  readonly message = signal('');
  readonly youtubeUrl = signal('');
  readonly songTitle = signal('');
  readonly startText = signal('0:00');
  readonly endText = signal('');
  readonly spotifyUrl = signal('');
  readonly videoDuration = signal<number | null>(null);
  readonly previewEmbedError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly submitSuccess = signal<string | null>(null);
  readonly expandedSongId = signal<string | null>(null);

  private lastVideoId = '';

  readonly parsedYoutube = computed(() => extractYouTubeInfo(this.youtubeUrl()));

  readonly parsedStart = computed(() => parseTimestamp(this.startText()));
  readonly parsedEnd = computed(() => {
    const raw = this.endText().trim();
    if (!raw) return null;
    const parsed = parseTimestamp(raw);
    return parsed === null ? Number.NaN : parsed;
  });

  readonly clipValidation = computed(() =>
    validateSongClip({
      startSeconds: this.parsedStart(),
      endSeconds: this.parsedEnd(),
      videoDurationSeconds: this.videoDuration(),
    }),
  );

  readonly spotifyValid = computed(() => isValidSpotifyUrl(this.spotifyUrl()));

  readonly canSubmit = computed(() => {
    if (this.saving()) return false;
    if (!this.message().trim()) return false;
    if (!this.parsedYoutube()) return false;
    if (this.previewEmbedError()) return false;
    if (!this.clipValidation().valid) return false;
    if (!this.spotifyValid()) return false;
    return true;
  });

  readonly formatClipRange = formatClipRange;
  readonly formatTimestamp = formatTimestamp;
  readonly thumbnailUrl = youtubeThumbnailUrl;

  constructor() {
    this.songs.ensureRealtime();
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      await this.settings.ensureLoaded();
      await this.songs.load();
    } catch {
      // Silencioso si está sin conexión y hay caché.
    }
  }

  onYoutubeUrlChange(value: string): void {
    this.youtubeUrl.set(value);
    this.submitError.set(null);
    this.submitSuccess.set(null);

    const parsed = extractYouTubeInfo(value);
    const nextId = parsed?.videoId ?? '';
    if (nextId !== this.lastVideoId) {
      this.lastVideoId = nextId;
      this.videoDuration.set(null);
      this.previewEmbedError.set(null);
      this.songTitle.set('');
      if (parsed?.initialStartSeconds !== null && parsed?.initialStartSeconds !== undefined) {
        this.startText.set(formatTimestamp(parsed.initialStartSeconds));
      } else {
        this.startText.set('0:00');
      }
      this.endText.set('');
    }
  }

  onPreviewReady(meta: { duration: number; title: string }): void {
    this.previewEmbedError.set(null);
    if (meta.duration > 0) {
      this.videoDuration.set(meta.duration);
    }
    if (meta.title && !this.songTitle().trim()) {
      this.songTitle.set(meta.title);
    }
  }

  onPreviewError(msg: string): void {
    this.previewEmbedError.set(msg);
  }

  markStartFromPlayer(): void {
    const player = this.previewPlayer();
    if (!player) return;
    const sec = Math.max(0, Math.floor(player.getCurrentTime()));
    this.startText.set(formatTimestamp(sec));
  }

  markEndFromPlayer(): void {
    const player = this.previewPlayer();
    if (!player) return;
    const sec = Math.max(1, Math.floor(player.getCurrentTime()));
    this.endText.set(formatTimestamp(sec));
  }

  nudgeStart(delta: number): void {
    const current = this.parsedStart() ?? 0;
    const max = this.videoDuration() ? Math.max(0, this.videoDuration()! - 1) : Number.MAX_SAFE_INTEGER;
    const next = Math.max(0, Math.min(max, current + delta));
    this.startText.set(formatTimestamp(next));
  }

  nudgeEnd(delta: number): void {
    const start = this.parsedStart() ?? 0;
    const rawEnd = this.parsedEnd();
    const base =
      rawEnd !== null && Number.isFinite(rawEnd) ? rawEnd : start + 30;
    const max = this.videoDuration() ?? Number.MAX_SAFE_INTEGER;
    const next = Math.max(0, Math.min(max, base + delta));
    this.endText.set(formatTimestamp(next));
  }

  applyClipLength(seconds: number): void {
    const start = this.parsedStart() ?? 0;
    const dur = this.videoDuration();
    const rawTarget = start + seconds;
    const clamped = dur !== null ? Math.min(dur, rawTarget) : rawTarget;
    this.endText.set(formatTimestamp(clamped));
  }

  testClip(): void {
    const check = this.clipValidation();
    if (!check.valid) return;
    this.previewPlayer()?.playClip(check.normalizedStart, check.normalizedEnd);
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    const yt = this.parsedYoutube();
    if (!yt) return;
    const check = this.clipValidation();
    if (!check.valid) return;

    this.saving.set(true);
    this.submitError.set(null);
    this.submitSuccess.set(null);

    try {
      await this.songs.create({
        youtube_video_id: yt.videoId,
        youtube_url: this.youtubeUrl().trim(),
        song_title: this.songTitle().trim() || null,
        message: this.message().trim(),
        start_seconds: check.normalizedStart,
        end_seconds: check.normalizedEnd,
        video_duration_seconds: this.videoDuration(),
        spotify_url: normalizeSpotifyUrl(this.spotifyUrl()),
      });

      this.message.set('');
      this.youtubeUrl.set('');
      this.songTitle.set('');
      this.startText.set('0:00');
      this.endText.set('');
      this.spotifyUrl.set('');
      this.videoDuration.set(null);
      this.previewEmbedError.set(null);
      this.lastVideoId = '';
      this.submitSuccess.set(
        '¡Canción dedicada! Aparecerá en grande en el Inicio durante las próximas 24 horas.',
      );
    } catch (err) {
      this.submitError.set(
        err instanceof Error ? err.message : 'No se pudo guardar la canción dedicada.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  async removeSong(song: SongDedication): Promise<void> {
    const ok = await this.confirm.ask({
      title: '¿Eliminar esta dedicatoria?',
      message: `Se quitará «${song.song_title || song.message}» de su mixtape.`,
      warning: 'Si todavía estaba visible en el Inicio, también dejará de aparecer ahí.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;

    try {
      if (this.expandedSongId() === song.id) {
        this.expandedSongId.set(null);
      }
      await this.songs.softDelete(song.id);
    } catch (err) {
      this.submitError.set(
        err instanceof Error ? err.message : 'No se pudo eliminar la dedicatoria.',
      );
    }
  }

  authorName(userId: string | null): string {
    return this.settings.userNameById(userId) ?? 'Pareja';
  }

  isRecent(song: SongDedication): boolean {
    return isRecentSongDedication(song);
  }

  noveltyLabel(song: SongDedication): string {
    return remainingNoveltyLabel(song);
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
