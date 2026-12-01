import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ThemesService } from '../../core/themes.service';
import { SettingsService } from '../../core/settings.service';
import { ConfirmService } from '../../core/confirm.service';
import { Theme } from '../../core/models';
import { getContrastTextColor } from '../../core/theme.utils';
import { monthName } from '../../core/date.utils';

@Component({
  selector: 'app-themes',
  imports: [FormsModule, RouterLink],
  template: `
    <header class="page-head">
      <div>
        <a class="back" routerLink="/settings">‹ Ajustes</a>
        <h1>Temas</h1>
        <p>Paletas libres, un tema fijo o uno distinto para cada mes.</p>
      </div>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    <section class="preview-card" [style.background]="active().background_color">
      <div
        class="preview-surface"
        [style.background]="active().surface_color"
        [style.color]="contrast(active().surface_color)"
      >
        <p class="preview-label">Tema activo</p>
        <h2>{{ active().name }}</h2>
        <p class="preview-text">Así se ve nuestro espacio hoy.</p>
        <button
          type="button"
          class="preview-btn"
          [style.background]="active().primary_color"
          [style.color]="contrast(active().primary_color)"
        >
          Nuestro botón
        </button>
        <div class="preview-dots">
          <span [style.background]="active().primary_color"></span>
          <span [style.background]="active().secondary_color"></span>
          <span [style.background]="active().accent_color"></span>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Modo de apariencia</h2>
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
      <p class="muted">
        {{
          settings.settings()?.theme_mode === 'MANUAL'
            ? 'Ahora mismo usamos un tema fijo. Toca «Usar ahora» en cualquier paleta.'
            : 'La paleta cambia sola según el mes usando las asignaciones de abajo.'
        }}
      </p>
    </section>

    <h2 class="section-title">Paletas disponibles</h2>
    <div class="theme-grid">
      @for (theme of themes.themes(); track theme.id) {
        <article
          class="theme-card"
          [class.selected]="settings.settings()?.active_theme_id === theme.id"
        >
          <div class="theme-swatches">
            <span [style.background]="theme.primary_color"></span>
            <span [style.background]="theme.secondary_color"></span>
            <span [style.background]="theme.accent_color"></span>
            <span [style.background]="theme.background_color"></span>
            <span [style.background]="theme.surface_color"></span>
          </div>
          <strong>{{ theme.name }}</strong>
          <div class="theme-actions">
            <button type="button" class="btn btn-secondary small" (click)="useTheme(theme)">
              Usar ahora
            </button>
            @if (theme.is_custom) {
              <button
                type="button"
                class="icon-btn"
                aria-label="Eliminar tema"
                (click)="removeTheme(theme)"
              >
                ×
              </button>
            }
          </div>
        </article>
      }
    </div>

    <section class="card">
      <h2>Crear mi propio tema</h2>
      <label class="field">
        Nombre
        <input
          type="text"
          [(ngModel)]="draft.name"
          maxlength="40"
          placeholder="Noche de café, Rosa pastel…"
        />
      </label>
      <div class="color-grid">
        <label class="field">
          Principal
          <input type="color" [(ngModel)]="draft.primary_color" />
        </label>
        <label class="field">
          Secundario
          <input type="color" [(ngModel)]="draft.secondary_color" />
        </label>
        <label class="field">
          Acento
          <input type="color" [(ngModel)]="draft.accent_color" />
        </label>
        <label class="field">
          Fondo
          <input type="color" [(ngModel)]="draft.background_color" />
        </label>
        <label class="field">
          Tarjetas
          <input type="color" [(ngModel)]="draft.surface_color" />
        </label>
      </div>
      <div
        class="mini-preview"
        [style.background]="draft.background_color"
        [style.color]="contrast(draft.background_color)"
      >
        <span
          [style.background]="draft.primary_color"
          [style.color]="contrast(draft.primary_color)"
        >
          Botón
        </span>
        <span
          [style.background]="draft.surface_color"
          [style.color]="contrast(draft.surface_color)"
        >
          Tarjeta
        </span>
      </div>
      <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="createTheme()">
        {{ saving() ? 'Guardando…' : 'Guardar tema' }}
      </button>
    </section>

    <section class="card">
      <h2>Asignación automática por mes</h2>
      <div class="month-list">
        @for (month of themes.monthly(); track month.month_number) {
          <div class="month-row">
            <span>{{ monthName(month.month_number) }}</span>
            <select
              [value]="month.theme_id ?? ''"
              (change)="assignMonth(month.month_number, $event)"
            >
              <option value="">Sin tema</option>
              @for (theme of themes.themes(); track theme.id) {
                <option [value]="theme.id">{{ theme.name }}</option>
              }
            </select>
          </div>
        }
      </div>
    </section>
  `,
  styleUrl: './themes.css',
})
export class ThemesPage {
  readonly themes = inject(ThemesService);
  readonly settings = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  draft = {
    name: '',
    primary_color: '#FF5C8A',
    secondary_color: '#FFB3C1',
    accent_color: '#FF758F',
    background_color: '#FFF5F7',
    surface_color: '#FFFFFF',
  };

  readonly active = this.themes.activeTheme;
  readonly monthName = monthName;
  readonly contrast = getContrastTextColor;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      await this.settings.ensureLoaded();
      await this.themes.load(true);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async setMode(mode: 'AUTO_MONTHLY' | 'MANUAL'): Promise<void> {
    try {
      const current = this.settings.settings();
      const activeId =
        current?.active_theme_id ??
        (this.active().id === 'default' ? null : this.active().id);
      await this.themes.setMode(mode, activeId);
      this.message.set(
        mode === 'MANUAL'
          ? 'Tema fijo activado.'
          : 'Tema automático por mes activado.',
      );
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async useTheme(theme: Theme): Promise<void> {
    try {
      await this.themes.setMode('MANUAL', theme.id);
      this.message.set(`Ahora usamos «${theme.name}».`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async createTheme(): Promise<void> {
    this.error.set(null);
    this.message.set(null);
    if (!this.draft.name.trim()) {
      this.error.set('Ponle un nombre a tu tema.');
      return;
    }
    this.saving.set(true);
    try {
      const created = await this.themes.createTheme({
        ...this.draft,
        name: this.draft.name.trim(),
      });
      await this.themes.setMode('MANUAL', created.id);
      this.message.set(`Tema «${created.name}» creado y activado.`);
      this.draft = {
        name: '',
        primary_color: '#FF5C8A',
        secondary_color: '#FFB3C1',
        accent_color: '#FF758F',
        background_color: '#FFF5F7',
        surface_color: '#FFFFFF',
      };
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async assignMonth(monthNumber: number, event: Event): Promise<void> {
    const themeId = (event.target as HTMLSelectElement).value;
    if (!themeId) return;
    try {
      await this.themes.assignMonth(monthNumber, themeId);
      this.message.set(`Tema de ${monthName(monthNumber)} actualizado.`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async removeTheme(theme: Theme): Promise<void> {
    const ok = await this.confirm.ask({
      title: `¿Eliminar el tema «${theme.name}»?`,
      message: 'Este tema personalizado se quitará de tu lista de temas.',
      warning:
        'No se puede deshacer. Si este tema está activo ahora, volverás al tema automático del mes.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await this.themes.softDeleteTheme(theme.id);
      if (this.settings.settings()?.active_theme_id === theme.id) {
        await this.themes.setMode('AUTO_MONTHLY', null);
      }
      this.message.set(`Tema «${theme.name}» eliminado.`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }
}
