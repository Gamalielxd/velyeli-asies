import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DrawingsService } from '../../core/drawings.service';
import { SettingsService } from '../../core/settings.service';
import { ConfirmService } from '../../core/confirm.service';
import {
  DRAWING_CANVAS_SIZE,
  MAX_DRAWING_LAYERS,
  compositeLayersToCanvas,
  roundCoord,
  simplifyFlatPoints,
} from '../../core/drawing.utils';
import { Drawing, DrawingLayer, DrawingStroke } from '../../core/models';

type DrawTool = 'pen' | 'eraser' | 'pan';

const PALETTE = [
  '#111827',
  '#FFFFFF',
  '#FF5C8A',
  '#E63946',
  '#FB8500',
  '#F4A261',
  '#E9C46A',
  '#52B788',
  '#2A9D8F',
  '#4D96FF',
  '#6366F1',
  '#9B5DE5',
  '#7F5539',
];

const BG_PRESETS = ['#FFFFFF', '#FFF8F0', '#FFF0F5', '#EFF6FF', '#111827'];

@Component({
  selector: 'app-drawings',
  imports: [FormsModule, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <a class="back" routerLink="/">‹ Inicio</a>
        <h1>Estudio de dibujo</h1>
        <p>Lienzo cuadrado 1080×1080 por capas · 1 dibujo colaborativo a la vez.</p>
      </div>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    @if (loading()) {
      <div class="card empty">Cargando estudio…</div>
    } @else if (!activeDrawing()) {
      <section class="card start-card">
        <h2>Empezar un dibujo juntos</h2>
        <p class="muted">
          Uno dibuja su parte en una capa, guarda su turno y el otro continúa
          agregando capas arriba o abajo. Al finalizar, el PNG 1080×1080 se guarda
          en <strong>Google Drive / Velyeli / Dibujos</strong> y limpiamos los
          vectores temporales.
        </p>

        <label class="field">
          Título del dibujo
          <input
            type="text"
            [(ngModel)]="newTitle"
            maxlength="60"
            placeholder="Ej. Gatitos en la lluvia"
          />
        </label>

        <div class="bg-picker">
          <span>Fondo del lienzo:</span>
          <div class="swatches">
            @for (bg of bgPresets; track bg) {
              <button
                type="button"
                class="swatch"
                [class.selected]="newBg === bg"
                [style.background]="bg"
                [attr.aria-label]="'Fondo ' + bg"
                (click)="newBg = bg"
              ></button>
            }
          </div>
        </div>

        <button
          type="button"
          class="btn btn-primary"
          [disabled]="busy()"
          (click)="startNewDrawing()"
        >
          {{ busy() ? 'Creando lienzo…' : '+ Crear nuevo dibujo' }}
        </button>
      </section>
    } @else {
      <section class="card studio-header">
        <div class="title-row">
          <input
            type="text"
            class="title-input"
            [(ngModel)]="activeTitle"
            maxlength="60"
            aria-label="Título del dibujo"
            placeholder="Título del dibujo"
          />
          @if (starterName(); as who) {
            <span class="chip">Iniciado por {{ who }}</span>
          }
        </div>

        <div class="studio-actions">
          <button
            type="button"
            class="btn btn-secondary"
            [disabled]="busy()"
            (click)="saveTurn()"
          >
            {{ busy() ? 'Guardando…' : 'Guardar turno' }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="busy()"
            (click)="finalizeDrawing()"
          >
            ✓ Finalizar y subir a Drive
          </button>
          <button
            type="button"
            class="btn btn-ghost danger-text"
            [disabled]="busy()"
            (click)="discardDrawing()"
          >
            Descartar
          </button>
        </div>
      </section>

      <!-- Zoom & Canvas Stage -->
      <section class="card stage-card">
        <div class="zoom-bar">
          <div class="zoom-group" role="group" aria-label="Zoom del lienzo">
            @for (z of [1, 2, 3]; track z) {
              <button
                type="button"
                class="z-btn"
                [class.on]="zoom() === z"
                (click)="setZoom(z)"
              >
                {{ z }}×
              </button>
            }
            @if (zoom() > 1) {
              <button type="button" class="z-btn ghost" (click)="resetPan()">
                Centrar
              </button>
            }
          </div>

          <div class="history-group">
            <button
              type="button"
              class="z-btn"
              [disabled]="!canUndo()"
              aria-label="Deshacer trazo"
              (click)="undo()"
            >
              ↶
            </button>
            <button
              type="button"
              class="z-btn"
              [disabled]="!canRedo()"
              aria-label="Rehacer trazo"
              (click)="redo()"
            >
              ↷
            </button>
          </div>
        </div>

        <div
          #viewport
          class="canvas-viewport"
          [class.pan-cursor]="tool() === 'pan'"
          (pointerdown)="onPointerDown($event)"
          (pointermove)="onPointerMove($event)"
          (pointerup)="onPointerUp($event)"
          (pointercancel)="onPointerUp($event)"
        >
          <div
            class="canvas-transform"
            [style.transform]="canvasTransform()"
          >
            <canvas
              #stageCanvas
              [width]="canvasSize"
              [height]="canvasSize"
            ></canvas>
          </div>
        </div>

        <!-- Drawing Tools -->
        <div class="toolbar">
          <div class="tool-buttons">
            <button
              type="button"
              class="tool-pill"
              [class.on]="tool() === 'pen'"
              (click)="tool.set('pen')"
            >
              ✏️ Pincel
            </button>
            <button
              type="button"
              class="tool-pill"
              [class.on]="tool() === 'eraser'"
              (click)="tool.set('eraser')"
            >
              🧽 Borrador
            </button>
            <button
              type="button"
              class="tool-pill"
              [class.on]="tool() === 'pan'"
              (click)="tool.set('pan')"
            >
              ✋ Mover
            </button>
          </div>

          <div class="sliders">
            <label class="slider-field">
              <span>Grosor: <b>{{ brushSize() }}</b>px</span>
              <input
                type="range"
                min="2"
                max="64"
                step="1"
                [value]="brushSize()"
                (input)="brushSize.set(+$any($event.target).value)"
              />
            </label>
            @if (tool() === 'pen') {
              <label class="slider-field">
                <span>Opacidad: <b>{{ Math.round(brushOpacity() * 100) }}%</b></span>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  [value]="brushOpacity()"
                  (input)="brushOpacity.set(+$any($event.target).value)"
                />
              </label>
            }
          </div>

          @if (tool() === 'pen') {
            <div class="color-bar">
              @for (c of palette; track c) {
                <button
                  type="button"
                  class="swatch"
                  [class.selected]="brushColor() === c"
                  [style.background]="c"
                  [attr.aria-label]="'Color ' + c"
                  (click)="brushColor.set(c)"
                ></button>
              }
              <label class="color-custom" title="Otro color">
                <input
                  type="color"
                  [value]="brushColor()"
                  (input)="brushColor.set($any($event.target).value)"
                />
                <span>+</span>
              </label>
            </div>
          }
        </div>
      </section>

      <!-- Collaborative Layers Panel (Max 5) -->
      <section class="card layers-card">
        <header class="layers-head">
          <div>
            <h2>Capas ({{ layers().length }}/{{ maxLayers }})</h2>
            <p class="muted tiny">
              Las de arriba cubren a las de abajo. Bloquea 🔒 una capa para no rayarla.
            </p>
          </div>
          <div class="layer-add-btns">
            <button
              type="button"
              class="mini-btn"
              [disabled]="busy() || layers().length >= maxLayers"
              (click)="addLayer('top')"
            >
              + Arriba
            </button>
            <button
              type="button"
              class="mini-btn"
              [disabled]="busy() || layers().length >= maxLayers"
              (click)="addLayer('bottom')"
            >
              + Abajo
            </button>
          </div>
        </header>

        <div class="layers-list">
          @for (layer of layersTopDown(); track layer.id; let idx = $index) {
            <div
              class="layer-item"
              [class.active]="selectedLayerId() === layer.id"
              (click)="selectLayer(layer.id)"
            >
              <div class="layer-main">
                <strong>{{ layer.name }}</strong>
                <span class="layer-meta">
                  @if (authorOf(layer.created_by); as author) {
                    Por {{ author }} ·
                  }
                  {{ layer.strokes.length }} trazo(s)
                </span>
              </div>

              <div class="layer-ctrls" (click)="$event.stopPropagation()">
                <button
                  type="button"
                  class="icon-ctl"
                  [disabled]="idx === 0 || busy()"
                  title="Subir capa"
                  (click)="moveLayer(layer.id, 'up')"
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="icon-ctl"
                  [disabled]="idx === layersTopDown().length - 1 || busy()"
                  title="Bajar capa"
                  (click)="moveLayer(layer.id, 'down')"
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="icon-ctl"
                  [class.dim]="!layer.visible"
                  title="Mostrar u ocultar capa"
                  (click)="toggleVisibility(layer.id)"
                >
                  {{ layer.visible ? '👁️' : '🙈' }}
                </button>
                <button
                  type="button"
                  class="icon-ctl"
                  [class.locked]="layer.locked"
                  title="Bloquear o desbloquear capa"
                  (click)="toggleLock(layer.id)"
                >
                  {{ layer.locked ? '🔒' : '🔓' }}
                </button>
                <button
                  type="button"
                  class="icon-ctl danger"
                  [disabled]="layers().length <= 1 || busy()"
                  title="Eliminar capa"
                  (click)="removeLayer(layer)"
                >
                  ×
                </button>
              </div>
            </div>
          }
        </div>

        @if (selectedLayer(); as active) {
          <label class="slider-field layer-opacity">
            <span>
              Opacidad de «{{ active.name }}»:
              <b>{{ Math.round(active.opacity * 100) }}%</b>
            </span>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              [value]="active.opacity"
              (input)="setLayerOpacity(active.id, +$any($event.target).value)"
            />
          </label>
        }

        <div class="bg-inline">
          <span>Color de fondo:</span>
          <div class="swatches">
            @for (bg of bgPresets; track bg) {
              <button
                type="button"
                class="swatch small"
                [class.selected]="activeBgColor() === bg"
                [style.background]="bg"
                (click)="setActiveBg(bg)"
              ></button>
            }
          </div>
        </div>
      </section>
    }

    <!-- Completed Drawings Gallery -->
    <section class="card gallery-card">
      <header class="gallery-head">
        <h2>Nuestros dibujos ({{ completed().length }})</h2>
        <a routerLink="/calendar" [queryParams]="{ view: 'drawings' }">
          Ver en calendario ›
        </a>
      </header>

      @if (completed().length) {
        <div class="drawings-grid">
          @for (item of completed(); track item.id) {
            <article class="drawing-tile">
              <button
                type="button"
                class="tile-img-btn"
                (click)="openLightbox(item)"
              >
                @if (completedUrls().get(item.id); as url) {
                  <img [src]="url" [alt]="item.title" loading="lazy" />
                } @else {
                  <span class="tile-loading">…</span>
                }
              </button>
              <div class="tile-meta">
                <strong>{{ item.title }}</strong>
                <span>{{ item.drawing_date }}</span>
              </div>
              <button
                type="button"
                class="tile-del"
                aria-label="Eliminar dibujo"
                (click)="removeCompleted(item)"
              >
                ×
              </button>
            </article>
          }
        </div>
      } @else {
        <p class="muted">
          Todavía no hay dibujos terminados. ¡Crea el primero arriba!
        </p>
      }
    </section>

    @if (lightbox(); as viewing) {
      <div class="lightbox" (click)="lightbox.set(null)">
        <div class="lightbox-card" (click)="$event.stopPropagation()">
          @if (completedUrls().get(viewing.id); as url) {
            <img [src]="url" [alt]="viewing.title" />
          }
          <div class="lightbox-info">
            <div>
              <strong>{{ viewing.title }}</strong>
              <p>{{ completedAuthorsLabel(viewing) }} · {{ viewing.drawing_date }}</p>
            </div>
            <div class="lightbox-btns">
              <button
                type="button"
                class="btn btn-primary"
                (click)="downloadCompleted(viewing)"
              >
                Descargar PNG
              </button>
              <button
                type="button"
                class="btn btn-secondary"
                (click)="lightbox.set(null)"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './drawings.css',
})
export class DrawingsPage implements AfterViewInit, OnDestroy {
  @ViewChild('stageCanvas') stageCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('viewport') viewportRef?: ElementRef<HTMLDivElement>;

  private readonly service = inject(DrawingsService);
  private readonly settings = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);

  readonly canvasSize = DRAWING_CANVAS_SIZE;
  readonly maxLayers = MAX_DRAWING_LAYERS;
  readonly palette = PALETTE;
  readonly bgPresets = BG_PRESETS;
  readonly Math = Math;

  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  readonly activeDrawing = signal<Drawing | null>(null);
  readonly layers = signal<DrawingLayer[]>([]);
  readonly selectedLayerId = signal<string | null>(null);
  readonly completed = signal<Drawing[]>([]);
  readonly completedUrls = signal(new Map<string, string>());
  readonly lightbox = signal<Drawing | null>(null);

  // Studio controls
  readonly tool = signal<DrawTool>('pen');
  readonly brushColor = signal('#111827');
  readonly brushSize = signal(10);
  readonly brushOpacity = signal(1);
  readonly zoom = signal(1);
  readonly panX = signal(0);
  readonly panY = signal(0);
  readonly activeBgColor = signal('#FFFFFF');

  // Redo stacks per layer (in-session)
  private readonly redoStacks = signal(new Map<string, DrawingStroke[]>());

  newTitle = '';
  newBg = '#FFFFFF';
  activeTitle = '';

  readonly layersTopDown = computed(() =>
    [...this.layers()].sort((a, b) => b.z_index - a.z_index),
  );

  readonly selectedLayer = computed(
    () => this.layers().find((l) => l.id === this.selectedLayerId()) ?? null,
  );

  readonly starterName = computed(() =>
    this.settings.userNameById(this.activeDrawing()?.created_by),
  );

  readonly canUndo = computed(() => {
    const layer = this.selectedLayer();
    return Boolean(layer && !layer.locked && layer.strokes.length > 0);
  });

  readonly canRedo = computed(() => {
    const layer = this.selectedLayer();
    if (!layer || layer.locked) return false;
    return (this.redoStacks().get(layer.id)?.length ?? 0) > 0;
  });

  readonly canvasTransform = computed(
    () =>
      `translate(${this.panX()}px, ${this.panY()}px) scale(${this.zoom()})`,
  );

  // Offscreen buffer for true per-layer erasing
  private layerBuffer: HTMLCanvasElement | null = null;
  private dirtyLayerIds = new Set<string>();
  private isDrawing = false;
  private isPanning = false;
  private activePointerId: number | null = null;
  private currentStroke: DrawingStroke | null = null;
  private panStartX = 0;
  private panStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;
  private detachTouchGuards: (() => void) | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.layerBuffer = document.createElement('canvas');
      this.layerBuffer.width = DRAWING_CANVAS_SIZE;
      this.layerBuffer.height = DRAWING_CANVAS_SIZE;
    }
    void this.loadAll();
  }

  ngAfterViewInit(): void {
    this.attachViewportGuards();
    this.redraw();
  }

  ngOnDestroy(): void {
    this.detachTouchGuards?.();
  }

  authorOf(userId: string | null): string | null {
    return this.settings.userNameById(userId);
  }

  completedAuthorsLabel(item: Drawing): string {
    const a = this.settings.userNameById(item.created_by);
    const b = this.settings.userNameById(item.completed_by);
    if (a && b && a !== b) return `${a} y ${b}`;
    return a || b || 'Velyeli';
  }

  private async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.settings.ensureLoaded();
      const [active, done] = await Promise.all([
        this.service.loadActive(),
        this.service.loadCompletedAll(),
      ]);

      this.completed.set(done);
      void this.resolveCompletedUrls(done);

      if (active) {
        this.hydrateActive(active.drawing, active.layers);
      } else {
        this.activeDrawing.set(null);
        this.layers.set([]);
        this.selectedLayerId.set(null);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.loading.set(false);
      setTimeout(() => {
        this.attachViewportGuards();
        this.redraw();
      }, 0);
    }
  }

  private hydrateActive(drawing: Drawing, layers: DrawingLayer[]): void {
    const me = this.settings.currentUser();
    // Bloquea suavemente en UI las capas con trazos creadas por tu pareja para evitar rayones accidentales.
    const safeLayers = layers.map((l) => ({
      ...l,
      locked:
        l.locked ||
        Boolean(me && l.created_by && l.created_by !== me.id && l.strokes.length > 0),
    }));

    this.activeDrawing.set(drawing);
    this.activeTitle = drawing.title;
    this.activeBgColor.set(drawing.background_color || '#FFFFFF');
    this.layers.set(safeLayers);

    // Selecciona la última capa propia desbloqueada, o la capa superior disponible.
    const ownLayer = [...safeLayers]
      .sort((a, b) => b.z_index - a.z_index)
      .find((l) => !l.locked);
    this.selectedLayerId.set(
      ownLayer?.id ?? safeLayers[safeLayers.length - 1]?.id ?? null,
    );
    this.redoStacks.set(new Map());
    this.dirtyLayerIds.clear();
  }

  private async resolveCompletedUrls(items: Drawing[]): Promise<void> {
    const map = new Map<string, string>();
    for (const item of items) {
      if (!item.drive_file_id) continue;
      map.set(item.id, await this.service.imageUrlFor(item.drive_file_id));
    }
    this.completedUrls.set(map);
  }

  async startNewDrawing(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      const bundle = await this.service.createActive(
        this.newTitle || 'Dibujo juntos',
        this.newBg,
      );
      this.newTitle = '';
      this.hydrateActive(bundle.drawing, bundle.layers);
      this.message.set('Lienzo listo. ¡Empieza tu capa y guarda tu turno!');
      setTimeout(() => {
        this.attachViewportGuards();
        this.redraw();
      }, 0);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  async saveTurn(): Promise<void> {
    const drawing = this.activeDrawing();
    if (!drawing) return;
    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      await this.service.saveTurn(
        {
          id: drawing.id,
          title: this.activeTitle,
          background_color: this.activeBgColor(),
        },
        this.layers(),
        this.dirtyLayerIds.size > 0 ? this.dirtyLayerIds : undefined,
      );
      this.dirtyLayerIds.clear();
      const fresh = await this.service.loadActive();
      if (fresh) {
        this.hydrateActive(fresh.drawing, fresh.layers);
        this.redraw();
      }
      this.message.set('Turno guardado. Tu pareja ya puede abrirlo y agregar su capa.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  async finalizeDrawing(): Promise<void> {
    const drawing = this.activeDrawing();
    if (!drawing) return;

    const ok = await this.confirm.ask({
      title: '¿Finalizar y guardar este dibujo?',
      message:
        'Se combinarán todas las capas visibles en un PNG 1080×1080 dentro de Google Drive / Velyeli / Dibujos y aparecerá en el calendario (modo Dibujos).',
      warning:
        'Al finalizar, los vectores editables de las capas se borrarán de Supabase para ahorrar espacio y ya no se podrán editar capas por separado.',
      confirmLabel: 'Sí, finalizar',
      tone: 'warning',
    });
    if (!ok) return;

    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      const blob = await this.exportCompositePng();
      const updatedDrawing: Drawing = {
        ...drawing,
        title: this.activeTitle.trim() || 'Dibujo juntos',
        background_color: this.activeBgColor(),
      };
      const archived = await this.service.finalizeAndArchive(
        updatedDrawing,
        blob,
      );

      // Ofrece descarga local inmediata del PNG final.
      this.triggerDownload(blob, `${archived.title}.png`);

      this.activeDrawing.set(null);
      this.layers.set([]);
      this.selectedLayerId.set(null);
      this.zoom.set(1);
      this.panX.set(0);
      this.panY.set(0);

      const allDone = await this.service.loadCompletedAll();
      this.completed.set(allDone);
      await this.resolveCompletedUrls(allDone);
      this.message.set(
        '¡Dibujo terminado! Guardado en Google Drive / Dibujos y vectores limpiados.',
      );
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  async discardDrawing(): Promise<void> {
    const drawing = this.activeDrawing();
    if (!drawing) return;

    const ok = await this.confirm.ask({
      title: '¿Descartar este dibujo en progreso?',
      message: 'Se eliminará el borrador actual y todas sus capas.',
      warning:
        'Esta acción no se puede deshacer y el dibujo no se guardará en Google Drive.',
      confirmLabel: 'Sí, descartar',
    });
    if (!ok) return;

    this.busy.set(true);
    this.error.set(null);
    try {
      await this.service.discardActive(drawing.id);
      this.activeDrawing.set(null);
      this.layers.set([]);
      this.selectedLayerId.set(null);
      this.message.set('Borrador descartado.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  async addLayer(position: 'top' | 'bottom'): Promise<void> {
    const drawing = this.activeDrawing();
    if (!drawing) return;
    if (this.layers().length >= MAX_DRAWING_LAYERS) {
      this.error.set(`Máximo ${MAX_DRAWING_LAYERS} capas por dibujo.`);
      return;
    }

    this.busy.set(true);
    this.error.set(null);
    try {
      // Guarda solo capas modificadas antes de insertar nueva capa para no pisar a tu pareja.
      await this.service.saveTurn(
        {
          id: drawing.id,
          title: this.activeTitle,
          background_color: this.activeBgColor(),
        },
        this.layers(),
        this.dirtyLayerIds,
      );
      this.dirtyLayerIds.clear();
      const next = await this.service.addLayer(
        drawing.id,
        this.layers(),
        position,
      );
      this.layers.set(next);
      const newest =
        position === 'top' ? next[next.length - 1] : next[0];
      if (newest) this.selectedLayerId.set(newest.id);
      this.redraw();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  selectLayer(id: string): void {
    this.selectedLayerId.set(id);
  }

  async moveLayer(layerId: string, direction: 'up' | 'down'): Promise<void> {
    const ordered = [...this.layers()].sort((a, b) => a.z_index - b.z_index);
    const idx = ordered.findIndex((l) => l.id === layerId);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= ordered.length) return;

    const swapped = [...ordered];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];
    const normalized = swapped.map((l, i) => ({ ...l, z_index: i }));
    this.layers.set(normalized);
    this.redraw();

    this.busy.set(true);
    try {
      await this.service.reorderLayers(normalized);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  toggleVisibility(layerId: string): void {
    this.dirtyLayerIds.add(layerId);
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
    );
    this.redraw();
  }

  toggleLock(layerId: string): void {
    this.dirtyLayerIds.add(layerId);
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, locked: !l.locked } : l)),
    );
  }

  setLayerOpacity(layerId: string, opacity: number): void {
    this.dirtyLayerIds.add(layerId);
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, opacity } : l)),
    );
    this.redraw();
  }

  setActiveBg(color: string): void {
    this.activeBgColor.set(color);
    this.redraw();
  }

  async removeLayer(layer: DrawingLayer): Promise<void> {
    if (this.layers().length <= 1) return;
    const ok = await this.confirm.ask({
      title: `¿Eliminar «${layer.name}»?`,
      message: `Esta capa tiene ${layer.strokes.length} trazo(s).`,
      warning: 'Se borrarán los trazos de esta capa de forma permanente.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;

    this.busy.set(true);
    this.error.set(null);
    try {
      await this.service.deleteLayer(layer.id);
      const remaining = this.layers()
        .filter((l) => l.id !== layer.id)
        .sort((a, b) => a.z_index - b.z_index)
        .map((l, i) => ({ ...l, z_index: i }));
      await this.service.reorderLayers(remaining);
      this.layers.set(remaining);
      if (this.selectedLayerId() === layer.id) {
        this.selectedLayerId.set(remaining[remaining.length - 1]?.id ?? null);
      }
      this.redraw();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  undo(): void {
    const layer = this.selectedLayer();
    if (!layer || layer.locked || !layer.strokes.length) return;
    this.dirtyLayerIds.add(layer.id);
    const removed = layer.strokes[layer.strokes.length - 1];
    const nextStrokes = layer.strokes.slice(0, -1);

    this.layers.update((list) =>
      list.map((l) => (l.id === layer.id ? { ...l, strokes: nextStrokes } : l)),
    );
    this.redoStacks.update((map) => {
      const next = new Map(map);
      const stack = [...(next.get(layer.id) ?? []), removed].slice(-25);
      next.set(layer.id, stack);
      return next;
    });
    this.redraw();
  }

  redo(): void {
    const layer = this.selectedLayer();
    if (!layer || layer.locked) return;
    const stack = this.redoStacks().get(layer.id) ?? [];
    if (!stack.length) return;
    this.dirtyLayerIds.add(layer.id);
    const restored = stack[stack.length - 1];

    this.redoStacks.update((map) => {
      const next = new Map(map);
      next.set(layer.id, stack.slice(0, -1));
      return next;
    });
    this.layers.update((list) =>
      list.map((l) =>
        l.id === layer.id ? { ...l, strokes: [...l.strokes, restored] } : l,
      ),
    );
    this.redraw();
  }

  setZoom(nextZoom: number): void {
    this.zoom.set(nextZoom);
    if (nextZoom === 1) {
      this.panX.set(0);
      this.panY.set(0);
    } else {
      this.clampPan();
    }
  }

  resetPan(): void {
    this.panX.set(0);
    this.panY.set(0);
  }

  // Pointer drawing & panning
  onPointerDown(event: PointerEvent): void {
    if (!this.activeDrawing()) return;
    event.preventDefault();
    this.activePointerId = event.pointerId;
    (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(
      event.pointerId,
    );

    if (this.tool() === 'pan') {
      this.isPanning = true;
      this.panStartX = event.clientX;
      this.panStartY = event.clientY;
      this.panOriginX = this.panX();
      this.panOriginY = this.panY();
      return;
    }

    const layer = this.selectedLayer();
    if (!layer) return;
    if (layer.locked) {
      this.error.set(
        `«${layer.name}» está bloqueada (🔒). Desbloquéala o agrega una capa nueva arriba o abajo.`,
      );
      return;
    }
    if (!layer.visible) {
      this.error.set(`«${layer.name}» está oculta. Activa el ojo 👁️ para dibujar en ella.`);
      return;
    }

    this.error.set(null);
    const pt = this.clientToCanvas(event.clientX, event.clientY);
    if (!pt) return;

    this.isDrawing = true;
    this.currentStroke = {
      t: this.tool() === 'eraser' ? 'eraser' : 'pen',
      c: this.brushColor(),
      s: this.brushSize(),
      o: this.brushOpacity(),
      p: [roundCoord(pt.x), roundCoord(pt.y)],
    };
    this.redraw();
  }

  onPointerMove(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) return;
    event.preventDefault();

    if (this.isPanning) {
      this.panX.set(this.panOriginX + (event.clientX - this.panStartX));
      this.panY.set(this.panOriginY + (event.clientY - this.panStartY));
      this.clampPan();
      return;
    }

    if (!this.isDrawing || !this.currentStroke) return;
    const pt = this.clientToCanvas(event.clientX, event.clientY);
    if (!pt) return;

    const pts = this.currentStroke.p;
    const lastX = pts[pts.length - 2];
    const lastY = pts[pts.length - 1];
    const dx = pt.x - lastX;
    const dy = pt.y - lastY;
    if (dx * dx + dy * dy < 3) return;

    pts.push(roundCoord(pt.x), roundCoord(pt.y));
    this.redraw();
  }

  onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) return;
    this.activePointerId = null;

    if (this.isPanning) {
      this.isPanning = false;
      return;
    }

    if (!this.isDrawing || !this.currentStroke) return;
    this.isDrawing = false;

    const layer = this.selectedLayer();
    const committed: DrawingStroke = {
      ...this.currentStroke,
      p: simplifyFlatPoints(this.currentStroke.p, 2.4),
    };
    this.currentStroke = null;

    if (layer) {
      this.dirtyLayerIds.add(layer.id);
      this.layers.update((list) =>
        list.map((l) =>
          l.id === layer.id ? { ...l, strokes: [...l.strokes, committed] } : l,
        ),
      );
      this.redoStacks.update((map) => {
        const next = new Map(map);
        next.set(layer.id, []);
        return next;
      });
    }
    this.redraw();
  }

  openLightbox(item: Drawing): void {
    this.lightbox.set(item);
  }

  async downloadCompleted(item: Drawing): Promise<void> {
    this.error.set(null);
    try {
      await this.service.downloadPng(item);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async removeCompleted(item: Drawing): Promise<void> {
    const ok = await this.confirm.ask({
      title: `¿Eliminar «${item.title}»?`,
      message: 'Se quitará de la galería y del calendario de dibujos.',
      warning: 'El PNG original seguirá guardado en Google Drive / Velyeli / Dibujos.',
      confirmLabel: 'Sí, eliminar',
      tone: 'warning',
    });
    if (!ok) return;

    try {
      await this.service.softDeleteCompleted(item.id);
      this.completed.update((list) => list.filter((d) => d.id !== item.id));
      if (this.lightbox()?.id === item.id) this.lightbox.set(null);
      this.message.set('Dibujo quitado de la galería.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private clientToCanvas(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } | null {
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = ((clientX - rect.left) / rect.width) * DRAWING_CANVAS_SIZE;
    const y = ((clientY - rect.top) / rect.height) * DRAWING_CANVAS_SIZE;
    return {
      x: Math.max(0, Math.min(DRAWING_CANVAS_SIZE, x)),
      y: Math.max(0, Math.min(DRAWING_CANVAS_SIZE, y)),
    };
  }

  private clampPan(): void {
    const vp = this.viewportRef?.nativeElement;
    if (!vp) return;
    const z = this.zoom();
    const maxOffset = Math.max(0, (vp.clientWidth * (z - 1)) / 2);
    this.panX.set(Math.max(-maxOffset, Math.min(maxOffset, this.panX())));
    this.panY.set(Math.max(-maxOffset, Math.min(maxOffset, this.panY())));
  }

  private redraw(): void {
    const canvas = this.stageCanvasRef?.nativeElement;
    if (!canvas || !this.layerBuffer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const activeOverride =
      this.currentStroke && this.selectedLayerId()
        ? { layerId: this.selectedLayerId()!, stroke: this.currentStroke }
        : null;

    compositeLayersToCanvas(
      ctx,
      this.activeBgColor(),
      this.layers(),
      this.layerBuffer,
      activeOverride,
      DRAWING_CANVAS_SIZE,
    );
  }

  private async exportCompositePng(): Promise<Blob> {
    if (!this.layerBuffer) throw new Error('Canvas no disponible');
    const out = document.createElement('canvas');
    out.width = DRAWING_CANVAS_SIZE;
    out.height = DRAWING_CANVAS_SIZE;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('No se pudo exportar el dibujo');

    compositeLayersToCanvas(
      ctx,
      this.activeBgColor(),
      this.layers(),
      this.layerBuffer,
      null,
      DRAWING_CANVAS_SIZE,
    );

    const blob = await new Promise<Blob | null>((resolve) =>
      out.toBlob(resolve, 'image/png'),
    );
    if (!blob) throw new Error('No se pudo generar el archivo PNG');
    return blob;
  }

  private triggerDownload(blob: Blob, filename: string): void {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      // Ignora si el navegador bloquea descarga automática.
    }
  }

  private attachViewportGuards(): void {
    this.detachTouchGuards?.();
    const vp = this.viewportRef?.nativeElement;
    if (!vp) return;
    const block = (e: Event) => e.preventDefault();
    vp.addEventListener('gesturestart', block, { passive: false });
    vp.addEventListener('touchmove', block, { passive: false });
    this.detachTouchGuards = () => {
      vp.removeEventListener('gesturestart', block);
      vp.removeEventListener('touchmove', block);
    };
  }
}
