import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SettingsService } from '../../core/settings.service';

interface PersonForm {
  id: string;
  display_name: string;
  birth_date: string;
}

@Component({
  selector: 'app-onboarding',
  imports: [FormsModule],
  template: `
    <main class="onboarding">
      <section class="card">
        <header>
          <p class="eyebrow">Paso {{ step() }} de 2</p>
          <h1>
            {{ step() === 1 ? 'Primero, nosotros' : 'Nuestra historia' }}
          </h1>
          <p class="sub">
            {{
              step() === 1
                ? 'Sus nombres y cumpleaños para tenerlos siempre presentes.'
                : 'Las fechas que se convertirán en nuestros hitos automáticos.'
            }}
          </p>
        </header>

        @if (error()) {
          <p class="alert">{{ error() }}</p>
        }

        @if (step() === 1) {
          @for (person of people; track person.id; let i = $index) {
            <div class="person">
              <span class="avatar">{{ i === 0 ? '1' : '2' }}</span>
              <div class="fields">
                <label>
                  Nombre
                  <input type="text" [(ngModel)]="person.display_name" maxlength="40" />
                </label>
                <label>
                  Fecha de nacimiento
                  <input type="date" [(ngModel)]="person.birth_date" />
                </label>
              </div>
            </div>
          }
        } @else {
          <label class="field">
            ¿Cuándo nos conocimos?
            <input type="date" [(ngModel)]="firstMet" />
          </label>
          <label class="field">
            ¿Cuándo nos hicimos novios?
            <input type="date" [(ngModel)]="relationshipStart" />
          </label>
        }

        <footer>
          @if (step() === 2) {
            <button type="button" class="btn btn-ghost" (click)="step.set(1)">
              Volver
            </button>
          }
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="saving()"
            (click)="next()"
          >
            {{
              saving()
                ? 'Guardando…'
                : step() === 1
                  ? 'Continuar'
                  : 'Empezar nuestra historia'
            }}
          </button>
        </footer>
      </section>
    </main>
  `,
  styleUrl: './onboarding.css',
})
export class OnboardingPage {
  private readonly settings = inject(SettingsService);
  private readonly router = inject(Router);

  readonly step = signal(1);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  people: PersonForm[] = [];
  firstMet = '';
  relationshipStart = '';

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      await this.settings.ensureLoaded(true);
      this.people = this.settings.users().slice(0, 2).map((user) => ({
        id: user.id,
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

  next(): void {
    this.error.set(null);

    if (this.step() === 1) {
      if (!this.people.length) {
        this.error.set('No se encontraron los dos perfiles autorizados.');
        return;
      }
      if (this.people.some((p) => !p.display_name.trim())) {
        this.error.set('Escriban los dos nombres.');
        return;
      }
      if (this.people.some((p) => !p.birth_date)) {
        this.error.set('Agreguen las dos fechas de nacimiento.');
        return;
      }
      this.step.set(2);
      return;
    }

    if (!this.firstMet || !this.relationshipStart) {
      this.error.set('Necesitamos las dos fechas para empezar.');
      return;
    }
    if (this.relationshipStart < this.firstMet) {
      this.error.set('La fecha de novios no puede ser anterior a cuando se conocieron.');
      return;
    }

    void this.save();
  }

  private async save(): Promise<void> {
    this.saving.set(true);
    try {
      await this.settings.completeOnboarding({
        users: this.people.map((p) => ({
          id: p.id,
          display_name: p.display_name.trim(),
          birth_date: p.birth_date || null,
        })),
        first_met_date: this.firstMet,
        relationship_start_date: this.relationshipStart,
      });
      await this.router.navigate(['/']);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }
}
