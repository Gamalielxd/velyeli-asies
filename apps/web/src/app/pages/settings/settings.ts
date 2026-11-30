import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SettingsService } from '../../core/settings.service';
import { AuthService } from '../../core/auth.service';
import { CategoriesService } from '../../core/categories.service';
import { ThemesService } from '../../core/themes.service';
import { SupabaseService } from '../../core/supabase.service';
import { environment } from '../../../environments/environment';

interface PersonForm {
  id: string;
  email: string;
  display_name: string;
  birth_date: string;
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <h1>Ajustes</h1>
        <p>Nuestros datos, apariencia y categorías.</p>
      </div>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    <section class="card">
      <h2>Nuestras fechas</h2>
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
    </section>

    <section class="card">
      <h2>Nosotros</h2>
      <div class="grid-2">
        @for (person of people; track person.id) {
          <div class="person">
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
    </section>

    <section class="card">
      <h2>Apariencia</h2>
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
    </section>

    <section class="card">
      <h2>Categorías</h2>
      <div class="categories">
        @for (category of categories.categories(); track category.id) {
          <div class="category">
            <span class="cat-dot" [style.background]="category.color_hex"></span>
            <span class="cat-name">{{ category.name }}</span>
            @if (!category.is_default) {
              <button
                type="button"
                class="icon-btn"
                aria-label="Eliminar categoría"
                (click)="removeCategory(category.id)"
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
    </section>

    <section class="card">
      <h2>Respaldo y portabilidad</h2>
      <p class="muted">
        Exporta todos los registros de la base de datos en formato JSON o súbelos directo a Google Drive.
      </p>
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
    </section>

    <section class="card">
      <h2>Cuenta</h2>
      <p class="muted">{{ auth.userEmail() }}</p>
      <p class="muted">
        Lista blanca:
        {{
          environment.isSupabaseConfigured
            ? 'Supabase conectado'
            : 'Falta configurar la URL y anon key en environment.ts'
        }}
      </p>
      <button type="button" class="btn btn-ghost" (click)="signOut()">Cerrar sesión</button>
    </section>
  `,
  styleUrl: './settings.css',
})
export class SettingsPage {
  readonly settings = inject(SettingsService);
  readonly auth = inject(AuthService);
  readonly categories = inject(CategoriesService);
  readonly themes = inject(ThemesService);
  readonly environment = environment;
  private readonly supabase = inject(SupabaseService).client;
  private readonly router = inject(Router);

  readonly saving = signal(false);
  readonly backingUp = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  people: PersonForm[] = [];
  firstMet = '';
  relationshipStart = '';
  newCategory = { name: '', color: '#FF5C8A' };

  constructor() {
    void this.load();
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
      }));

      const current = this.settings.settings();
      this.firstMet = current?.first_met_date ?? '';
      this.relationshipStart = current?.relationship_start_date ?? '';
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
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
      });
      this.newCategory = { name: '', color: '#FF5C8A' };
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async removeCategory(id: string): Promise<void> {
    if (!confirm('¿Eliminar esta categoría? Las salidas conservarán sus fechas.')) return;
    try {
      await this.categories.softDelete(id);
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
      ] = await Promise.all([
        this.supabase.from('allowed_users').select('*'),
        this.supabase.from('app_settings').select('*'),
        this.supabase.from('categories').select('*'),
        this.supabase.from('sessions').select('*'),
        this.supabase.from('media_items').select('*'),
        this.supabase.from('important_dates').select('*'),
        this.supabase.from('themes').select('*'),
        this.supabase.from('monthly_themes').select('*'),
      ]);

      const firstError =
        usersRes.error ||
        settingsRes.error ||
        categoriesRes.error ||
        sessionsRes.error ||
        mediaRes.error ||
        datesRes.error ||
        themesRes.error ||
        monthlyRes.error;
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
        },
      };

      const json = JSON.stringify(payload, null, 2);
      const stamp = exportedAt.slice(0, 10);
      const fileName = `velyeli-backup-${stamp}.json`;
      const blob = new Blob([json], { type: 'application/json' });

      if (uploadToDrive) {
        const { data, error } = await this.supabase.functions.invoke(
          'drive-upload-url',
          {
            body: {
              fileName,
              mimeType: 'application/json',
              fileSize: blob.size,
            },
          },
        );
        if (error) throw error;
        const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
        if (!uploadUrl) {
          throw new Error('No se pudo obtener la URL de subida a Google Drive.');
        }
        const uploadRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: blob,
        });
        if (!uploadRes.ok) {
          throw new Error('Falló la subida del respaldo a Google Drive.');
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
