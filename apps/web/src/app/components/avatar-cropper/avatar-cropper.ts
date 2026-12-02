import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  input,
  output,
  signal,
} from '@angular/core';

const PREVIEW_CSS = 260;
const EXPORT_SIZE = 512;

@Component({
  selector: 'app-avatar-cropper',
  template: `
    @if (file()) {
      <div
        class="backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Recortar y rotar foto de perfil"
        (click)="cancel.emit()"
      >
        <div class="modal" (click)="$event.stopPropagation()">
          <header class="head">
            <h2>Ajustar foto de perfil</h2>
            <p>Arrastra para encuadrar, haz zoom o rota tu foto.</p>
          </header>

          <div
            class="stage"
            (pointerdown)="onPointerDown($event)"
            (pointermove)="onPointerMove($event)"
            (pointerup)="onPointerUp($event)"
            (pointercancel)="onPointerUp($event)"
            (wheel)="onWheel($event)"
          >
            <canvas #previewCanvas width="520" height="520"></canvas>
            <div class="circle-guide" aria-hidden="true"></div>
          </div>

          @if (loadError()) {
            <p class="err">{{ loadError() }}</p>
          }

          <div class="controls">
            <div class="zoom-row">
              <button
                type="button"
                class="tool-btn"
                aria-label="Alejar"
                (click)="stepZoom(-0.2)"
              >
                −
              </button>
              <input
                type="range"
                min="1"
                max="3"
                step="0.02"
                [value]="zoom()"
                (input)="onZoomInput($event)"
                aria-label="Nivel de zoom"
              />
              <button
                type="button"
                class="tool-btn"
                aria-label="Acercar"
                (click)="stepZoom(0.2)"
              >
                +
              </button>
            </div>

            <div class="rotate-row">
              <button type="button" class="pill-btn" (click)="rotate(-90)">
                ↺ Rotar izq.
              </button>
              <button type="button" class="pill-btn" (click)="rotate(90)">
                ↻ Rotar der.
              </button>
              <button type="button" class="pill-btn ghost" (click)="resetView()">
                Centrar
              </button>
            </div>
          </div>

          <div class="actions">
            <button
              type="button"
              class="btn-cancel"
              [disabled]="exporting()"
              (click)="cancel.emit()"
            >
              Cancelar
            </button>
            <button
              type="button"
              class="btn-save"
              [disabled]="exporting() || !ready()"
              (click)="confirmCrop()"
            >
              {{ exporting() ? 'Procesando…' : 'Usar esta foto' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './avatar-cropper.css',
})
export class AvatarCropper implements OnDestroy {
  @ViewChild('previewCanvas') previewRef?: ElementRef<HTMLCanvasElement>;

  readonly file = input<File | null>(null);
  readonly cancel = output<void>();
  readonly cropped = output<File>();

  readonly zoom = signal(1);
  readonly rotation = signal(0);
  readonly ready = signal(false);
  readonly exporting = signal(false);
  readonly loadError = signal<string | null>(null);

  private source: CanvasImageSource | null = null;
  private srcW = 0;
  private srcH = 0;
  private bitmap: ImageBitmap | null = null;
  private objectUrl: string | null = null;

  private panX = 0;
  private panY = 0;
  private dragging = false;
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  constructor() {
    effect(() => {
      const next = this.file();
      this.cleanupSource();
      this.ready.set(false);
      this.loadError.set(null);
      this.zoom.set(1);
      this.rotation.set(0);
      this.panX = 0;
      this.panY = 0;

      if (next) {
        void this.loadFile(next);
      }
    });
  }

  ngOnDestroy(): void {
    this.cleanupSource();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.file() && !this.exporting()) {
      this.cancel.emit();
    }
  }

  onPointerDown(event: PointerEvent): void {
    if (!this.ready()) return;
    event.preventDefault();
    this.dragging = true;
    this.activePointerId = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(
      event.pointerId,
    );
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging || event.pointerId !== this.activePointerId) return;
    event.preventDefault();
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.panX += dx;
    this.panY += dy;
    this.clampPan();
    this.drawPreview();
  }

  onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) return;
    this.dragging = false;
    this.activePointerId = null;
  }

  onWheel(event: WheelEvent): void {
    if (!this.ready()) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.12 : -0.12;
    this.stepZoom(delta);
  }

  onZoomInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.setZoom(val);
  }

  stepZoom(delta: number): void {
    this.setZoom(this.zoom() + delta);
  }

  private setZoom(next: number): void {
    const clamped = Math.max(1, Math.min(3, Math.round(next * 100) / 100));
    this.zoom.set(clamped);
    this.clampPan();
    this.drawPreview();
  }

  rotate(deltaDeg: number): void {
    const next = ((this.rotation() + deltaDeg) % 360 + 360) % 360;
    this.rotation.set(next);
    this.clampPan();
    this.drawPreview();
  }

  resetView(): void {
    this.zoom.set(1);
    this.rotation.set(0);
    this.panX = 0;
    this.panY = 0;
    this.drawPreview();
  }

  async confirmCrop(): Promise<void> {
    if (!this.source || !this.ready()) return;
    this.exporting.set(true);
    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = EXPORT_SIZE;
      outCanvas.height = EXPORT_SIZE;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo preparar el recorte');

      this.renderToContext(ctx, EXPORT_SIZE);

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, 'image/jpeg', 0.88),
      );
      if (!blob) throw new Error('No se pudo exportar la imagen recortada');

      const originalName = this.file()?.name ?? 'avatar.jpg';
      const baseName = originalName.replace(/\.[^.]+$/, '');
      const resultFile = new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
      });
      this.cropped.emit(resultFile);
    } catch (err) {
      this.loadError.set(
        err instanceof Error ? err.message : 'No se pudo recortar la foto.',
      );
    } finally {
      this.exporting.set(false);
    }
  }

  private async loadFile(file: File): Promise<void> {
    try {
      if (typeof createImageBitmap === 'function') {
        const bm = await createImageBitmap(file);
        this.bitmap = bm;
        this.source = bm;
        this.srcW = bm.width;
        this.srcH = bm.height;
      } else {
        const url = URL.createObjectURL(file);
        this.objectUrl = url;
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('No se pudo leer esta imagen.'));
          el.src = url;
        });
        this.source = img;
        this.srcW = img.naturalWidth || img.width;
        this.srcH = img.naturalHeight || img.height;
      }

      if (!this.srcW || !this.srcH) {
        throw new Error('Imagen vacía o no compatible.');
      }

      this.ready.set(true);
      this.clampPan();
      queueMicrotask(() => this.drawPreview());
    } catch (err) {
      this.loadError.set(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen.',
      );
    }
  }

  private rotatedDimensions(): { rotW: number; rotH: number } {
    const swapped = this.rotation() % 180 !== 0;
    return swapped
      ? { rotW: this.srcH, rotH: this.srcW }
      : { rotW: this.srcW, rotH: this.srcH };
  }

  private clampPan(): void {
    if (!this.srcW || !this.srcH) return;
    const { rotW, rotH } = this.rotatedDimensions();
    const baseScale = Math.max(PREVIEW_CSS / rotW, PREVIEW_CSS / rotH);
    const totalScale = baseScale * this.zoom();
    const maxPanX = Math.max(0, (rotW * totalScale - PREVIEW_CSS) / 2);
    const maxPanY = Math.max(0, (rotH * totalScale - PREVIEW_CSS) / 2);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
  }

  private drawPreview(): void {
    const canvas = this.previewRef?.nativeElement;
    if (!canvas || !this.source) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    this.renderToContext(ctx, canvas.width);
  }

  private renderToContext(
    ctx: CanvasRenderingContext2D,
    canvasSize: number,
  ): void {
    if (!this.source || !this.srcW || !this.srcH) return;
    const { rotW, rotH } = this.rotatedDimensions();
    const baseScale = Math.max(canvasSize / rotW, canvasSize / rotH);
    const totalScale = baseScale * this.zoom();
    const panRatio = canvasSize / PREVIEW_CSS;

    ctx.clearRect(0, 0, canvasSize, canvasSize);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    ctx.save();
    ctx.translate(
      canvasSize / 2 + this.panX * panRatio,
      canvasSize / 2 + this.panY * panRatio,
    );
    ctx.rotate((this.rotation() * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(this.source, -this.srcW / 2, -this.srcH / 2, this.srcW, this.srcH);
    ctx.restore();
  }

  private cleanupSource(): void {
    if (this.bitmap) {
      this.bitmap.close();
      this.bitmap = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.source = null;
    this.srcW = 0;
    this.srcH = 0;
  }
}
