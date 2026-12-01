import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MediaGallery } from '../../components/media-gallery/media-gallery';
import { CategoriesService } from '../../core/categories.service';
import { SessionsService } from '../../core/sessions.service';
import { MediaService } from '../../core/media.service';
import { SettingsService } from '../../core/settings.service';
import { ConfirmService } from '../../core/confirm.service';
import {
  MediaItem,
  Session,
  SessionInput,
  SessionStatus,
} from '../../core/models';
import {
  dateKey,
  parseDateKey,
  toDateTimeLocal,
} from '../../core/date.utils';

@Component({
  selector: 'app-session-editor',
  imports: [FormsModule, RouterLink, MediaGallery],
  template: `
    <header class="page-head">
      <div>
        <a class="back" [routerLink]="backLink()">‹ Volver</a>
        <h1>{{ isNew() ? 'Registrar salida' : 'Editar salida' }}</h1>
        <p>
          {{
            isNew()
              ? 'Agrega una salida pasada o un momento especial.'
              : 'Ajusta los detalles y suma fotos o videos.'
          }}
        </p>
      </div>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    <form class="card" (ngSubmit)="save()">
      <div class="grid-2">
        <label class="field">
          Inicio
          <input type="datetime-local" name="started" [(ngModel)]="form.startedAt" required />
        </label>
        <label class="field">
          Fin
          <input type="datetime-local" name="ended" [(ngModel)]="form.endedAt" />
        </label>
      </div>

      <label class="field">
        Categoría
        <select name="category" [(ngModel)]="form.categoryId">
          <option value="">Sin categoría</option>
          @for (category of categories.categories(); track category.id) {
            <option [value]="category.id">{{ category.name }}</option>
          }
        </select>
      </label>

      <label class="field">
        Título (opcional)
        <input
          type="text"
          name="title"
          [(ngModel)]="form.title"
          maxlength="80"
          placeholder="Si lo dejas vacío usamos la categoría"
        />
      </label>

      <label class="field">
        Notas
        <textarea
          name="notes"
          [(ngModel)]="form.notes"
          placeholder="Un recuerdo, un lugar, algo que no queremos olvidar…"
        ></textarea>
      </label>

      <label class="switch">
        <input type="checkbox" name="intimacy" [(ngModel)]="form.hadIntimacy" />
        Amorcito
      </label>

      <div class="row actions">
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Guardando…' : isNew() ? 'Guardar salida' : 'Guardar cambios' }}
        </button>
        @if (!isNew()) {
          <button
            type="button"
            class="btn btn-ghost danger-text"
            [disabled]="saving()"
            (click)="remove()"
          >
            Eliminar
          </button>
        }
      </div>
    </form>

    <section class="card">
      <h2>Fotos y videos</h2>
      @if (isNew()) {
        <p class="muted">
          Guarda la salida primero para poder subir fotos y videos a Google Drive.
        </p>
      } @else {
        @if (media().length) {
          <app-media-gallery
            [items]="media()"
            [removable]="true"
            (removed)="removeMedia($event)"
          />
        } @else {
          <p class="muted">Todavía no hay fotos ni videos en esta salida.</p>
        }

        <label class="upload">
          <input type="file" accept="image/*,video/*" multiple (change)="upload($event)" />
          <span>{{ uploading() ? 'Subiendo…' : 'Agregar fotos o videos' }}</span>
        </label>
        <p class="muted tiny">
          Se guardan en la carpeta privada de Google Drive de Velyeli.
        </p>
      }
    </section>
  `,
  styleUrl: './session-editor.css',
})
export class SessionEditorPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly categories = inject(CategoriesService);
  private readonly sessions = inject(SessionsService);
  private readonly mediaService = inject(MediaService);
  private readonly settings = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);

  readonly sessionId = signal<string | null>(
    this.route.snapshot.paramMap.get('id'),
  );
  readonly isNew = signal(!this.route.snapshot.paramMap.get('id'));
  readonly media = signal<MediaItem[]>([]);
  readonly saving = signal(false);
  readonly uploading = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly backLink = signal<string>('/calendar');

  form = {
    categoryId: '',
    title: '',
    startedAt: '',
    endedAt: '',
    hadIntimacy: false,
    notes: '',
  };

  constructor() {
    void this.init();
  }

  private async init(): Promise<void> {
    await this.categories.load();
    const id = this.sessionId();

    if (id) {
      try {
        const session = await this.sessions.byId(id);
        if (!session) {
          this.error.set('No encontramos esa salida.');
          return;
        }
        this.fill(session);
        this.media.set(await this.mediaService.loadForSession(id));
      } catch (err) {
        this.error.set(err instanceof Error ? err.message : String(err));
      }
    } else {
      const queryDate = this.route.snapshot.queryParamMap.get('date');
      const base = queryDate ? parseDateKey(queryDate) : new Date();
      if (queryDate) {
        base.setHours(12, 0, 0, 0);
        this.backLink.set(`/day/${queryDate}`);
      }
      const end = new Date(base);
      end.setHours(end.getHours() + 1);
      this.form.startedAt = toDateTimeLocal(base);
      this.form.endedAt = toDateTimeLocal(end);
    }
  }

  private fill(session: Session): void {
    this.form = {
      categoryId: session.category_id ?? '',
      title: session.title ?? '',
      startedAt: toDateTimeLocal(new Date(session.started_at)),
      endedAt: session.ended_at
        ? toDateTimeLocal(new Date(session.ended_at))
        : '',
      hadIntimacy: session.had_intimacy,
      notes: session.notes ?? '',
    };
    const key = dateKey(new Date(session.started_at));
    this.backLink.set(`/day/${key}`);
  }

  async save(): Promise<void> {
    this.error.set(null);
    this.message.set(null);

    if (!this.form.startedAt) {
      this.error.set('Falta la fecha y hora de inicio.');
      return;
    }

    const started = new Date(this.form.startedAt);
    const ended = this.form.endedAt ? new Date(this.form.endedAt) : null;

    if (ended && ended < started) {
      this.error.set('El fin no puede ser anterior al inicio.');
      return;
    }

    if (this.isNew() && !ended) {
      this.error.set('Una salida manual necesita hora de fin.');
      return;
    }

    const status: SessionStatus = ended ? 'COMPLETED' : 'ACTIVE';

    const input: SessionInput = {
      category_id: this.form.categoryId || null,
      title: this.form.title.trim() || null,
      started_at: started.toISOString(),
      ended_at: ended ? ended.toISOString() : null,
      status,
      had_intimacy: this.form.hadIntimacy,
      notes: this.form.notes.trim() || null,
      created_by: this.settings.currentUser()?.id ?? null,
    };

    this.saving.set(true);
    try {
      const id = this.sessionId();
      if (id) {
        await this.sessions.update(id, input);
        this.message.set('Cambios guardados.');
      } else {
        const created = await this.sessions.create(input);
        this.sessionId.set(created.id);
        this.isNew.set(false);
        this.backLink.set(`/day/${dateKey(new Date(created.started_at))}`);
        this.fill(created);
        this.message.set('Salida creada. Ya puedes agregar fotos y videos.');
        await this.router.navigate(['/sessions', created.id, 'edit'], {
          replaceUrl: true,
        });
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    const id = this.sessionId();
    if (!id) return;
    const ok = await this.confirm.ask({
      title: '¿Eliminar esta salida?',
      message: 'Se quitará del calendario y de las estadísticas del mes.',
      warning:
        'Esta acción no se puede deshacer desde la app. Las fotos ya subidas seguirán guardadas en Google Drive.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;

    this.saving.set(true);
    try {
      await this.sessions.softDelete(id);
      await this.router.navigate([this.backLink()]);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async upload(event: Event): Promise<void> {
    const id = this.sessionId();
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    if (!id || !files.length) return;

    this.uploading.set(true);
    this.error.set(null);
    try {
      for (const file of files) {
        await this.mediaService.upload(id, file);
      }
      this.media.set(await this.mediaService.loadForSession(id));
      this.message.set('Archivos subidos a Google Drive.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.uploading.set(false);
      input.value = '';
    }
  }

  async removeMedia(item: MediaItem): Promise<void> {
    const label = item.media_type === 'VIDEO' ? 'este video' : 'esta foto';
    const ok = await this.confirm.ask({
      title: '¿Quitar este recuerdo?',
      message: `Se quitará ${label} de esta salida y del calendario.`,
      warning: 'El archivo original seguirá guardado en tu carpeta privada de Google Drive.',
      confirmLabel: 'Sí, quitar',
      tone: 'warning',
    });
    if (!ok) return;
    this.error.set(null);
    try {
      await this.mediaService.softDelete(item.id);
      this.media.update((list) => list.filter((m) => m.id !== item.id));
      this.message.set('Archivo quitado de la salida.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }
}
