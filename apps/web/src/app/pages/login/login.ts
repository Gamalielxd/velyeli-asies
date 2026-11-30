import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  template: `
    <main class="login">
      <div class="orb orb-a"></div>
      <div class="orb orb-b"></div>

      <section class="card">
        <div class="brand">
          <img class="brand-logo" src="logo.png" alt="Velyeli" />
          <h1>Velyeli</h1>
          <p>Nuestro diario y cronómetro de pareja</p>
        </div>

        @if (denied()) {
          <p class="alert">
            Esa cuenta no está en la lista blanca. Entra con uno de los dos
            correos autorizados.
          </p>
        }
        @if (error()) {
          <p class="alert">{{ error() }}</p>
        }
        @if (!auth.configured) {
          <p class="alert warn">
            Falta configurar Supabase en
            <code>src/environments/environment.ts</code>. El botón se activará
            cuando pongas tu URL y anon key.
          </p>
        }

        <button
          type="button"
          class="btn btn-google"
          [disabled]="loading() || !auth.configured"
          (click)="signIn()"
        >
          <span class="g">G</span>
          {{ loading() ? 'Abriendo Google…' : 'Continuar con Google' }}
        </button>

        <p class="legal">Solo para nosotros dos · Datos privados</p>
      </section>
    </main>
  `,
  styleUrl: './login.css',
})
export class LoginPage {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  readonly loading = signal(false);
  readonly denied = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    this.denied.set(params.has('denied'));
    if (params.get('error')) {
      this.error.set('No se pudo completar el inicio de sesión. Intenta de nuevo.');
    }
  }

  async signIn(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.auth.signInWithGoogle();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
      this.loading.set(false);
    }
  }
}
