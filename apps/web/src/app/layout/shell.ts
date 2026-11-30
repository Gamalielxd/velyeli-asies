import { Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SettingsService } from '../core/settings.service';
import { AuthService } from '../core/auth.service';
import { CategoriesService } from '../core/categories.service';
import { ThemesService } from '../core/themes.service';
import { SessionsService } from '../core/sessions.service';
import { ImportantDatesService } from '../core/important-dates.service';
import { MediaService } from '../core/media.service';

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
            <a class="who-pill" routerLink="/settings">
              @if (avatarUrl(); as src) {
                <img class="mini-avatar" [src]="src" [alt]="me.display_name" />
              } @else {
                <span class="mini-avatar-fallback">{{ me.display_name.slice(0, 1) }}</span>
              }
              <span class="name-text">{{ me.display_name }}</span>
            </a>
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

      <nav class="bottom-nav" aria-label="Navegación principal">
        <a routerLink="/" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.7-4.35-9.33-8.28C.6 9.63 2.24 5.5 6.05 5.1c2.04-.22 3.84.83 4.95 2.4 1.11-1.57 2.91-2.62 4.95-2.4 3.81.4 5.45 4.53 3.38 7.62C18.7 16.65 12 21 12 21z"/></svg>
          <span>Inicio</span>
        </a>
        <a routerLink="/calendar" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
          <span>Calendario</span>
        </a>
        <a routerLink="/summaries" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3z"/></svg>
          <span>Resumen</span>
        </a>
        <a routerLink="/dates" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v13M4 12h16v9H4zM2 8h20v4H2zM12 8c-1.5-3-5-3-5-1s3.5 1 5 1zm0 0c1.5-3 5-3 5-1s-3.5 1-5 1z"/></svg>
          <span>Fechas</span>
        </a>
        <a routerLink="/settings" routerLinkActive="on">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.82-.33 1.7 1.7 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.51 1.7 1.7 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .33-1.82 1.7 1.7 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.51-1 1.7 1.7 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.82.33h.08a1.7 1.7 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.33 1.82v.08a1.7 1.7 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
          <span>Ajustes</span>
        </a>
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
  private readonly media = inject(MediaService);
  private readonly router = inject(Router);

  readonly error = signal<string | null>(null);
  readonly avatarUrl = signal<string | null>(null);

  constructor() {
    void this.bootstrap();
    effect(() => {
      const raw = this.settings.currentUser()?.avatar_url;
      if (!raw) {
        this.avatarUrl.set(null);
        return;
      }
      void this.media.resolveAvatarUrl(raw).then((url) => this.avatarUrl.set(url));
    });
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
