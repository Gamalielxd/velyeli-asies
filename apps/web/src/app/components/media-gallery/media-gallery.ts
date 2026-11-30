import { Component, effect, inject, input, output, signal } from '@angular/core';
import { MediaItem } from '../../core/models';
import { MediaService } from '../../core/media.service';
import { SettingsService } from '../../core/settings.service';

@Component({
  selector: 'app-media-gallery',
  template: `
    @if (items().length) {
      <div class="gallery">
        @for (item of items(); track item.id) {
          <div class="thumb-wrap">
            <button type="button" class="thumb" (click)="open(item)">
              @if (urls().get(item.id); as url) {
                @if (item.media_type === 'IMAGE') {
                  <img [src]="url" [alt]="'Recuerdo'" loading="lazy" />
                } @else {
                  <video [src]="url" muted playsinline preload="metadata"></video>
                  <span class="play">▶</span>
                }
              } @else {
                <span class="loading">…</span>
              }
            </button>
            @if (removable()) {
              <button
                type="button"
                class="remove-btn"
                aria-label="Eliminar archivo"
                (click)="onRemove(item, $event)"
              >
                ×
              </button>
            }
          </div>
        }
      </div>
    }

    @if (selected(); as item) {
      <div class="viewer" (click)="selected.set(null)">
        @if (urls().get(item.id); as url) {
          @if (item.media_type === 'IMAGE') {
            <img [src]="url" alt="Recuerdo" (click)="$event.stopPropagation()" />
          } @else {
            <video
              [src]="url"
              controls
              autoplay
              playsinline
              (click)="$event.stopPropagation()"
            ></video>
          }
        }
        @if (uploaderOf(item); as uploader) {
          <p class="viewer-meta" (click)="$event.stopPropagation()">
            Subido por {{ uploader }}
          </p>
        }
        <button
          type="button"
          class="close"
          aria-label="Cerrar"
          (click)="selected.set(null)"
        >
          ×
        </button>
      </div>
    }
  `,
  styleUrl: './media-gallery.css',
})
export class MediaGallery {
  private readonly media = inject(MediaService);
  private readonly settings = inject(SettingsService);

  readonly items = input<MediaItem[]>([]);
  readonly removable = input(false);
  readonly removed = output<MediaItem>();
  readonly urls = signal(new Map<string, string>());
  readonly selected = signal<MediaItem | null>(null);

  constructor() {
    effect(() => {
      const items = this.items();
      for (const item of items) {
        if (this.urls().has(item.id)) continue;
        void this.media.urlFor(item.drive_file_id).then((url) => {
          this.urls.update((map) => {
            const next = new Map(map);
            next.set(item.id, url);
            return next;
          });
        });
      }
    });
  }

  open(item: MediaItem): void {
    this.selected.set(item);
  }

  onRemove(item: MediaItem, event: Event): void {
    event.stopPropagation();
    this.removed.emit(item);
  }

  uploaderOf(item: MediaItem): string | null {
    return this.settings.userNameById(item.uploaded_by);
  }
}
