import { Component, effect, inject, input, signal } from '@angular/core';
import { MediaItem } from '../../core/models';
import { MediaService } from '../../core/media.service';

@Component({
  selector: 'app-media-gallery',
  template: `
    @if (items().length) {
      <div class="gallery">
        @for (item of items(); track item.id) {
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
        }
      </div>
    }

    @if (selected(); as item) {
      <div class="viewer" (click)="selected.set(null)">
        @if (urls().get(item.id); as url) {
          @if (item.media_type === 'IMAGE') {
            <img [src]="url" alt="Recuerdo" />
          } @else {
            <video [src]="url" controls autoplay playsinline></video>
          }
        }
        <button type="button" class="close" aria-label="Cerrar">×</button>
      </div>
    }
  `,
  styleUrl: './media-gallery.css',
})
export class MediaGallery {
  private readonly media = inject(MediaService);

  readonly items = input<MediaItem[]>([]);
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
}
