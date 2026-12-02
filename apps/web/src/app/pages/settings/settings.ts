import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SettingsService } from '../../core/settings.service';
import { AuthService } from '../../core/auth.service';
import { CategoriesService } from '../../core/categories.service';
import { ThemesService } from '../../core/themes.service';
import { MediaService } from '../../core/media.service';
import { SupabaseService } from '../../core/supabase.service';
import { ConfirmService } from '../../core/confirm.service';
import { AvatarCropper } from '../../components/avatar-cropper/avatar-cropper';
import { CATEGORY_ICONS, categoryIconPath } from '../../core/category-icons';
import { environment } from '../../../environments/environment';

interface PersonForm {
  id: string;
  email: string;
  display_name: string;
  birth_date: string;
  avatar_url: string | null;
}

type SectionKey = 'people' | 'appearance' | 'categories' | 'dates' | 'backup' | 'account';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink, AvatarCropper],
  template: `
    <header class="page-head">
      <div>
        <h1>Ajustes</h1>
        <p>Toca cualquier sección para editarla.</p>
      </div>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    <!-- 1. NOSOTROS Y AVATARES -->
    <section class="card accordion" [class.open]="openSection() === 'people'">
      <button type="button" class="acc-head" (click)="toggle('people')">
        <span class="acc-text">
          <strong>Nosotros y avatares</strong>
          <span class="muted">Fotos de perfil, nombres y cumpleaños</span>
        </span>
        <span class="chev">{{ openSection() === 'people' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'people') {
        <div class="acc-body">
          <div class="grid-2">
            @for (person of people; track person.id) {
              <div class="person">
                <div class="avatar-row">
                  @if (avatarUrls().get(person.id); as src) {
                    <img class="avatar-img" [src]="src" [alt]="person.display_name" />
                  } @else {
                    <span class="avatar-fallback">{{ person.display_name.slice(0, 1) }}</span>
                  }
                  <label class="btn btn-secondary small upload-label">
                    <input
                      type="file"
                      accept="image/*"
                      (change)="uploadAvatar(person, $event)"
                    />
                    {{ uploadingAvatar() === person.id ? 'Subiendo…' : 'Cambiar foto' }}
                  </label>
                </div>
                <p class="email">{{ person.email }}</p>
                <label class="field">
                  Nombre
                  <input type="text" [(ngModel)]="person.display_name" [name]="'name' + person.id" />
                </label>
                <label class="field">
                  Cumpleaños
                  <input type="date" [(ngModel)]="person.birth_date" [name]="'birth' + person.id" />
                </label>
              </div>
            }
          </div>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="savePeople()">
            {{ saving() ? 'Guardando…' : 'Guardar perfiles' }}
          </button>
        </div>
      }
    </section>

    <!-- 2. APARIENCIA -->
    <section class="card accordion" [class.open]="openSection() === 'appearance'">
      <button type="button" class="acc-head" (click)="toggle('appearance')">
        <span class="acc-text">
          <strong>Apariencia y temas</strong>
          <span class="muted">
            {{ themes.activeTheme().name }} ·
            {{
              settings.settings()?.theme_mode === 'MANUAL'
                ? 'Tema fijo'
                : 'Automático por mes'
            }}
          </span>
        </span>
        <span class="chev">{{ openSection() === 'appearance' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'appearance') {
        <div class="acc-body">
          <div class="theme-preview">
            <div class="swatches">
              <span [style.background]="themes.activeTheme().primary_color"></span>
              <span [style.background]="themes.activeTheme().secondary_color"></span>
              <span [style.background]="themes.activeTheme().accent_color"></span>
              <span [style.background]="themes.activeTheme().background_color"></span>
              <span [style.background]="themes.activeTheme().surface_color"></span>
            </div>
            <div>
              <strong>{{ themes.activeTheme().name }}</strong>
              <p class="muted">
                {{
                  settings.settings()?.theme_mode === 'MANUAL'
                    ? 'Tema fijo personalizado'
                    : 'Automático según el mes'
                }}
              </p>
            </div>
            <a class="btn btn-secondary" routerLink="/themes">Editar temas</a>
          </div>
          <div class="mode-row">
            <button
              type="button"
              class="btn"
              [class.btn-primary]="settings.settings()?.theme_mode === 'AUTO_MONTHLY'"
              (click)="setMode('AUTO_MONTHLY')"
            >
              Automático por mes
            </button>
            <button
              type="button"
              class="btn"
              [class.btn-primary]="settings.settings()?.theme_mode === 'MANUAL'"
              (click)="setMode('MANUAL')"
            >
              Tema fijo
            </button>
          </div>
        </div>
      }
    </section>

    <!-- 3. CATEGORÍAS E ÍCONOS -->
    <section class="card accordion" [class.open]="openSection() === 'categories'">
      <button type="button" class="acc-head" (click)="toggle('categories')">
        <span class="acc-text">
          <strong>Categorías e íconos</strong>
          <span class="muted">{{ categories.categories().length }} categorías para el calendario</span>
        </span>
        <span class="chev">{{ openSection() === 'categories' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'categories') {
        <div class="acc-body">
          <div class="categories">
            @for (category of categories.categories(); track category.id) {
              <div class="category">
                <span
                  class="cat-badge"
                  [style.color]="category.color_hex"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                    <path [attr.d]="iconPath(category.icon_name)" />
                  </svg>
                </span>
                <span class="cat-name">{{ category.name }}</span>
                @if (!category.is_default) {
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Eliminar categoría"
                    (click)="removeCategory(category.id, category.name)"
                  >
                    ×
                  </button>
                } @else {
                  <span class="chip">Base</span>
                }
              </div>
            }
          </div>

          <div class="new-category">
            <input type="text" [(ngModel)]="newCategory.name" placeholder="Nueva categoría" />
            <input type="color" [(ngModel)]="newCategory.color" aria-label="Color" />
            <button type="button" class="btn btn-secondary" (click)="addCategory()">Agregar</button>
          </div>

          <p class="muted" style="margin: 10px 0 6px;">Ícono en el calendario:</p>
          <div class="icon-picker">
            @for (opt of iconOptions; track opt.key) {
              <button
                type="button"
                class="icon-pick"
                [class.on]="newCategory.icon === opt.key"
                [style.--pick-color]="newCategory.color"
                [title]="opt.label"
                (click)="newCategory.icon = opt.key"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path [attr.d]="opt.path" />
                </svg>
              </button>
            }
          </div>
        </div>
      }
    </section>

    <!-- 4. NUESTRAS FECHAS -->
    <section class="card accordion" [class.open]="openSection() === 'dates'">
      <button type="button" class="acc-head" (click)="toggle('dates')">
        <span class="acc-text">
          <strong>Nuestras fechas</strong>
          <span class="muted">Cuándo nos conocimos y aniversario</span>
        </span>
        <span class="chev">{{ openSection() === 'dates' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'dates') {
        <div class="acc-body">
          <div class="grid-2">
            <label class="field">
              Nos conocimos
              <input type="date" [(ngModel)]="firstMet" name="firstMet" />
            </label>
            <label class="field">
              Nos hicimos novios
              <input type="date" [(ngModel)]="relationshipStart" name="relationshipStart" />
            </label>
          </div>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="saveDates()">
            {{ saving() ? 'Guardando…' : 'Guardar fechas' }}
          </button>
        </div>
      }
    </section>

    <!-- 5. RESPALDO -->
    <section class="card accordion" [class.open]="openSection() === 'backup'">
      <button type="button" class="acc-head" (click)="toggle('backup')">
        <span class="acc-text">
          <strong>Respaldo y portabilidad</strong>
          <span class="muted">Exportar JSON o guardar copia en Google Drive</span>
        </span>
        <span class="chev">{{ openSection() === 'backup' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'backup') {
        <div class="acc-body">
          <div class="mode-row">
            <button
              type="button"
              class="btn btn-secondary"
              [disabled]="backingUp()"
              (click)="exportBackup(false)"
            >
              {{ backingUp() ? 'Exportando…' : 'Descargar JSON' }}
            </button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="backingUp()"
              (click)="exportBackup(true)"
            >
              {{ backingUp() ? 'Subiendo…' : 'Respaldar en Drive' }}
            </button>
          </div>
        </div>
      }
    </section>

    <!-- 6. CUENTA -->
    <section class="card accordion" [class.open]="openSection() === 'account'">
      <button type="button" class="acc-head" (click)="toggle('account')">
        <span class="acc-text">
          <strong>Cuenta</strong>
          <span class="muted">{{ auth.userEmail() }}</span>
        </span>
        <span class="chev">{{ openSection() === 'account' ? '−' : '+' }}</span>
      </button>
      @if (openSection() === 'account') {
        <div class="acc-body">
          <p class="muted">
            Estado:
            {{
              environment.isSupabaseConfigured
                ? 'Supabase conectado'
                : 'Falta configurar environment.ts'
            }}
          </p>
          <button type="button" class="btn btn-ghost" (click)="signOut()">Cerrar sesión</button>
        </div>
      }
    </section>
    <app-avatar-cropper
      [file]="pendingAvatar()?.file ?? null"
      (cancel)="cancelAvatarCrop()"
      (cropped)="confirmAvatarCrop($event)"
    />
  `,
  styleUrl: './settings.css',
})
export class SettingsPage {
  readonly settings = inject(SettingsService);
  readonly auth = inject(AuthService);
  readonly categories = inject(CategoriesService);
  readonly themes = inject(ThemesService);
  private readonly media = inject(MediaService);
  readonly environment = environment;
  private readonly supabase = inject(SupabaseService).client;
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  readonly openSection = signal<SectionKey | null>(null);
  readonly saving = signal(false);
  readonly backingUp = signal(false);
  readonly uploadingAvatar = signal<string | null>(null);
  readonly pendingAvatar = signal<{ person: PersonForm; file: File } | null>(null);
  readonly avatarUrls = signal(new Map<string, string>());
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  readonly iconOptions = CATEGORY_ICONS;
  readonly iconPath = categoryIconPath;

  people: PersonForm[] = [];
  firstMet = '';
  relationshipStart = '';
  newCategory = { name: '', color: '#FF5C8A', icon: 'heart' };

  constructor() {
    void this.load();
  }

  toggle(key: SectionKey): void {
    this.openSection.update((curr) => (curr === key ? null : key));
  }

  private async load(): Promise<void> {
    try {
      await this.settings.ensureLoaded(true);
      await Promise.all([this.categories.load(true), this.themes.load(true)]);

      this.people = this.settings.users().map((user) => ({
        id: user.id,
        email: user.email,
        display_name: user.display_name,
        birth_date: user.birth_date ?? '',
        avatar_url: user.avatar_url,
      }));

      await this.resolveAvatars();

      const current = this.settings.settings();
      this.firstMet = current?.first_met_date ?? '';
      this.relationshipStart = current?.relationship_start_date ?? '';
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private async resolveAvatars(): Promise<void> {
    const next = new Map<string, string>();
    for (const person of this.people) {
      const url = await this.media.resolveAvatarUrl(person.avatar_url);
      if (url) next.set(person.id, url);
    }
    this.avatarUrls.set(next);
  }

  uploadAvatar(person: PersonForm, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set(null);
    this.message.set(null);
    this.pendingAvatar.set({ person, file });
  }

  cancelAvatarCrop(): void {
    this.pendingAvatar.set(null);
  }

  async confirmAvatarCrop(croppedFile: File): Promise<void> {
    const target = this.pendingAvatar();
    this.pendingAvatar.set(null);
    if (!target) return;

    const { person } = target;
    this.error.set(null);
    this.message.set(null);
    this.uploadingAvatar.set(person.id);
    try {
      const driveRef = await this.media.uploadAvatar(person.id, croppedFile);
      await this.settings.updateUser(person.id, { avatar_url: driveRef });
      person.avatar_url = driveRef;
      await this.resolveAvatars();
      this.message.set('Foto de perfil actualizada.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.uploadingAvatar.set(null);
    }
  }

  async saveDates(): Promise<void> {
    this.error.set(null);
    this.message.set(null);
    if (this.firstMet && this.relationshipStart && this.relationshipStart < this.firstMet) {
      this.error.set('La fecha de novios no puede ser anterior a cuando se conocieron.');
      return;
    }

    this.saving.set(true);
    try {
      await this.settings.updateSettings({
        first_met_date: this.firstMet || null,
        relationship_start_date: this.relationshipStart || null,
      });
      await this.settings.syncSystemDates();
      this.message.set('Fechas actualizadas.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async savePeople(): Promise<void> {
    this.error.set(null);
    this.message.set(null);
    this.saving.set(true);
    try {
      for (const person of this.people) {
        await this.settings.updateUser(person.id, {
          display_name: person.display_name.trim(),
          birth_date: person.birth_date || null,
        });
      }
      await this.settings.syncSystemDates();
      this.message.set('Perfiles actualizados.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async setMode(mode: 'AUTO_MONTHLY' | 'MANUAL'): Promise<void> {
    try {
      const activeId =
        mode === 'MANUAL'
          ? this.settings.settings()?.active_theme_id ??
            this.themes.activeTheme().id
          : this.settings.settings()?.active_theme_id ?? null;
      await this.themes.setMode(mode, activeId === 'default' ? null : activeId);
      this.message.set(
        mode === 'MANUAL'
          ? 'Tema fijo activado. Elige el tema en Editar temas.'
          : 'Tema automático por mes activado.',
      );
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async addCategory(): Promise<void> {
    if (!this.newCategory.name.trim()) return;
    try {
      await this.categories.create({
        name: this.newCategory.name.trim(),
        color_hex: this.newCategory.color,
        icon_name: this.newCategory.icon,
      });
      this.newCategory = { name: '', color: '#FF5C8A', icon: 'heart' };
      this.message.set('Categoría agregada.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async removeCategory(id: string, name: string): Promise<void> {
    const ok = await this.confirm.ask({
      title: `¿Eliminar la categoría «${name}»?`,
      message: 'Ya no aparecerá disponible al registrar nuevas salidas.',
      warning:
        'Las salidas que ya tienen esta categoría conservarán sus fechas y notas, pero perderán el ícono y color de categoría.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await this.categories.softDelete(id);
      this.message.set(`Categoría «${name}» eliminada.`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async exportBackup(uploadToDrive: boolean): Promise<void> {
    this.error.set(null);
    this.message.set(null);
    this.backingUp.set(true);
    try {
      const [
        usersRes,
        settingsRes,
        categoriesRes,
        sessionsRes,
        mediaRes,
        datesRes,
        themesRes,
        monthlyRes,
        gamesRes,
        drawingsRes,
        songsRes,
      ] = await Promise.all([
        this.supabase.from('allowed_users').select('*'),
        this.supabase.from('app_settings').select('*'),
        this.supabase.from('categories').select('*'),
        this.supabase.from('sessions').select('*'),
        this.supabase.from('media_items').select('*'),
        this.supabase.from('important_dates').select('*'),
        this.supabase.from('themes').select('*'),
        this.supabase.from('monthly_themes').select('*'),
        this.supabase.from('game_records').select('*'),
        this.supabase.from('drawings').select('*'),
        this.supabase.from('song_dedications').select('*'),
      ]);

      const firstError =
        usersRes.error ||
        settingsRes.error ||
        categoriesRes.error ||
        sessionsRes.error ||
        mediaRes.error ||
        datesRes.error ||
        themesRes.error ||
        monthlyRes.error ||
        gamesRes.error ||
        drawingsRes.error ||
        songsRes.error;
      if (firstError) throw firstError;

      const exportedAt = new Date().toISOString();
      const payload = {
        app: 'velyeli',
        exported_at: exportedAt,
        data: {
          allowed_users: usersRes.data ?? [],
          app_settings: settingsRes.data ?? [],
          categories: categoriesRes.data ?? [],
          sessions: sessionsRes.data ?? [],
          media_items: mediaRes.data ?? [],
          important_dates: datesRes.data ?? [],
          themes: themesRes.data ?? [],
          monthly_themes: monthlyRes.data ?? [],
          game_records: gamesRes.data ?? [],
          drawings: drawingsRes.data ?? [],
          song_dedications: songsRes.data ?? [],
        },
      };

      const json = JSON.stringify(payload, null, 2);
      const stamp = exportedAt.slice(0, 10);
      const fileName = `velyeli-backup-${stamp}.json`;
      const blob = new Blob([json], { type: 'application/json' });

      if (uploadToDrive) {
        const file = new File([blob], fileName, { type: 'application/json' });
        const form = new FormData();
        form.append('file', file, fileName);
        form.append('fileName', fileName);
        form.append('mimeType', 'application/json');

        const { data, error } = await this.supabase.functions.invoke(
          'drive-upload-url',
          { body: form },
        );
        if (error) throw error;
        const result = data as { id?: string; uploadUrl?: string } | null;
        if (!result?.id) {
          if (!result?.uploadUrl) {
            throw new Error('No se pudo subir el respaldo a Google Drive.');
          }
          const uploadRes = await fetch(result.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: await blob.arrayBuffer(),
          });
          if (!uploadRes.ok) {
            throw new Error('Falló la subida del respaldo a Google Drive.');
          }
        }
        this.message.set(`Respaldo «${fileName}» guardado en Google Drive.`);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        this.message.set(`Respaldo «${fileName}» descargado.`);
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.backingUp.set(false);
    }
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigate(['/login']);
  }
}
