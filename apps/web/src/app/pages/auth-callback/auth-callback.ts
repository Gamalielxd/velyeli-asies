import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { SettingsService } from '../../core/settings.service';

@Component({
  selector: 'app-auth-callback',
  template: `
    <main class="callback">
      <div class="spinner"></div>
      <p>{{ message() }}</p>
    </main>
  `,
  styles: [
    `
      .callback {
        min-height: 100dvh;
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 16px;
        background: #fff5f7;
        color: #7a4b5c;
      }
      .spinner {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        border: 3px solid #ffd0dc;
        border-top-color: #ff5c8a;
        animation: spin 0.8s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class AuthCallbackPage {
  private readonly auth = inject(AuthService);
  private readonly settings = inject(SettingsService);
  private readonly router = inject(Router);

  readonly message = signal('Comprobando tu identidad…');

  constructor() {
    void this.complete();
  }

  private async complete(): Promise<void> {
    await this.auth.ready;

    if (!this.auth.session()) {
      const code = new URLSearchParams(window.location.search).get('code');
      if (code) {
        try {
          await this.auth.exchangeCode(code);
        } catch {
          // Si Supabase ya intercambió el código automáticamente, verificamos sesión abajo.
        }
      }
    }

    if (!this.auth.session()) {
      await this.router.navigate(['/login'], { queryParams: { error: 'auth' } });
      return;
    }

    this.message.set('Verificando acceso…');
    const allowed = await this.auth.verifyAccess(true);
    if (!allowed) {
      await this.auth.signOut();
      await this.router.navigate(['/login'], { queryParams: { denied: 1 } });
      return;
    }

    this.message.set('Cargando nuestro espacio…');
    try {
      await this.settings.ensureLoaded(true);
      const completed = this.settings.settings()?.onboarding_completed;
      await this.router.navigate([completed ? '/' : '/onboarding']);
    } catch {
      await this.router.navigate(['/'], { replaceUrl: true });
    }
  }
}
