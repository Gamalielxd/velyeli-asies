import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SettingsService } from '../core/settings.service';
import { AuthService } from '../core/auth.service';
import { CategoriesService } from '../core/categories.service';
import { ThemesService } from '../core/themes.service';
import { SessionsService } from '../core/sessions.service';
import { ImportantDatesService } from '../core/important-dates.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <header class="topbar">
        <a class="brand" routerLink="/">
          <img class="logo-img" src="logo.png" alt="Velyeli" />
          <span>Velyeli</span>
        </a>
        <div class="who">
          @if (settings.currentUser(); as me) {
            <span class="name">{{ me.display_name }}</span>
          }
          <button type="button" class="link" (click)="signOut()">Salir</button>
        </div>
      </header>

      @if (error()) {
        <p class="global-error">{{ error() }}</p>
      }

      <main class="content">
        <router-outlet />
      </main>

      <nav class="bottom-nav">
        <a routerLink="/" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="on">
          Inicio
        </a>
        <a routerLink="/calendar" routerLinkActive="on">Calendario</a>
        <a routerLink="/summaries" routerLinkActive="on">Resumen</a>
        <a routerLink="/dates" routerLinkActive="on">Fechas</a>
        <a routerLink="/settings" routerLinkActive="on">Ajustes</a>
      </nav>
    </div>
  `,
  styleUrl: './shell.css',
})
export class Shell {
  readonly settings = inject(SettingsService);
  private readonly auth = inject(AuthService);
  private readonly categories = inject(CategoriesService);
  private readonly themes = inject(ThemesService);
  private readonly sessions = inject(SessionsService);
  private readonly importantDates = inject(ImportantDatesService);
  private readonly router = inject(Router);

  readonly error = signal<string | null>(null);

  constructor() {
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    try {
      await this.settings.ensureLoaded();
      await Promise.all([
        this.categories.load(),
        this.themes.load(),
        this.importantDates.load(),
      ]);
      this.sessions.ensureRealtime();
      await this.sessions.refreshActive();
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'No se pudieron cargar los datos.',
      );
    }
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigate(['/login']);
  }
}
