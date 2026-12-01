import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ImportantDatesService } from '../../core/important-dates.service';
import { ConfirmService } from '../../core/confirm.service';
import { ImportantDate } from '../../core/models';
import { nextAnniversary, parseDateKey } from '../../core/date.utils';

interface DateCard {
  date: ImportantDate;
  nextLabel: string;
  days: number;
  isToday: boolean;
  isReminder: boolean;
}

@Component({
  selector: 'app-important-dates',
  imports: [FormsModule],
  template: `
    <header class="page-head">
      <div>
        <h1>Fechas importantes</h1>
        <p>Cumpleaños, aniversarios y recordatorios nuestros.</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="showForm.set(!showForm())">
        {{ showForm() ? 'Cerrar' : '+ Nueva fecha' }}
      </button>
    </header>

    @if (error()) {
      <p class="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="success">{{ message() }}</p>
    }

    @if (showForm()) {
      <form class="card" (ngSubmit)="create()">
        <h2>Agregar fecha o recordatorio</h2>
        <label class="field">
          Título
          <input type="text" name="title" [(ngModel)]="form.title" maxlength="80" required />
        </label>
        <div class="grid-2">
          <label class="field">
            Fecha
            <input type="date" name="eventDate" [(ngModel)]="form.eventDate" required />
          </label>
          <label class="field">
            Tipo
            <select name="dateType" [(ngModel)]="form.dateType">
              <option value="ANNUAL_MILESTONE">Se repite cada año</option>
              <option value="ONE_TIME">Fecha única</option>
              <option value="RECURRING_REMINDER">Recordatorio recurrente</option>
            </select>
          </label>
        </div>
        @if (form.dateType === 'RECURRING_REMINDER') {
          <div class="grid-2">
            <label class="field">
              Cada N días (opcional)
              <input type="number" name="interval" min="1" [(ngModel)]="form.intervalDays" />
            </label>
            <label class="field">
              Día del mes (opcional)
              <input type="number" name="dayOfMonth" min="1" max="31" [(ngModel)]="form.dayOfMonth" />
            </label>
          </div>
        }
        <label class="field">
          Avisar con días de anticipación
          <input type="number" name="notify" min="0" [(ngModel)]="form.notifyDaysBefore" />
        </label>
        <button type="submit" class="btn btn-primary" [disabled]="saving()">
          {{ saving() ? 'Guardando…' : 'Guardar fecha' }}
        </button>
      </form>
    }

    <h2 class="section-title">Nuestros hitos</h2>
    @if (milestones().length) {
      <div class="dates">
        @for (card of milestones(); track card.date.id) {
          <article class="date-card">
            <span class="marker" [style.background]="card.date.color_hex"></span>
            <div class="info">
              <strong>{{ card.date.title }}</strong>
              <p>{{ card.nextLabel }}</p>
            </div>
            <span class="countdown" [class.today]="card.isToday">
              {{ card.isToday ? 'Hoy' : card.days + ' días' }}
            </span>
          </article>
        }
      </div>
    } @else {
      <p class="muted">Completa el onboarding para generar los hitos automáticos.</p>
    }

    @if (reminders().length) {
      <h2 class="section-title">Recordatorios</h2>
      <div class="dates">
        @for (card of reminders(); track card.date.id) {
          <article class="date-card">
            <span class="marker" [style.background]="card.date.color_hex"></span>
            <div class="info">
              <strong>{{ card.date.title }}</strong>
              <p>{{ card.nextLabel }}</p>
            </div>
            @if (card.days !== Infinity) {
              <span class="countdown" [class.today]="card.isToday">
                {{ card.isToday ? 'Hoy' : card.days + 'd' }}
              </span>
            }
            <button
              type="button"
              class="btn btn-secondary small"
              (click)="markDone(card.date)"
            >
              Listo
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Eliminar"
              (click)="remove(card.date)"
            >
              ×
            </button>
          </article>
        }
      </div>
    }

    @if (customs().length) {
      <h2 class="section-title">Fechas propias</h2>
      <div class="dates">
        @for (card of customs(); track card.date.id) {
          <article class="date-card">
            <span class="marker" [style.background]="card.date.color_hex"></span>
            <div class="info">
              <strong>{{ card.date.title }}</strong>
              <p>{{ card.nextLabel }}</p>
            </div>
            <button
              type="button"
              class="icon-btn"
              aria-label="Eliminar"
              (click)="remove(card.date)"
            >
              ×
            </button>
          </article>
        }
      </div>
    }
  `,
  styleUrl: './important-dates.css',
})
export class ImportantDatesPage {
  private readonly service = inject(ImportantDatesService);
  private readonly confirm = inject(ConfirmService);

  readonly showForm = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  form = {
    title: '',
    eventDate: '',
    dateType: 'ANNUAL_MILESTONE' as ImportantDate['date_type'],
    intervalDays: null as number | null,
    dayOfMonth: null as number | null,
    notifyDaysBefore: 1,
  };

  readonly Infinity = Number.POSITIVE_INFINITY;

  readonly cards = computed<DateCard[]>(() =>
    this.service.dates().map((date) => this.toCard(date)),
  );
  readonly milestones = computed(() =>
    this.cards().filter(
      (c) => c.date.date_type === 'ANNUAL_MILESTONE' && !!c.date.system_key,
    ),
  );
  readonly reminders = computed(() =>
    this.cards().filter((c) => c.date.date_type === 'RECURRING_REMINDER'),
  );
  readonly customs = computed(() =>
    this.cards().filter(
      (c) =>
        !c.date.system_key &&
        c.date.date_type !== 'RECURRING_REMINDER',
    ),
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      await this.service.load(true);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  private toCard(date: ImportantDate): DateCard {
    const next = nextAnniversary(date.event_date, true);
    if (date.date_type === 'RECURRING_REMINDER') {
      const reminder = this.nextReminder(date);
      return {
        date,
        nextLabel: reminder
          ? reminder.date.toLocaleDateString('es-MX', {
              day: 'numeric',
              month: 'long',
            })
          : 'Sin próxima fecha',
        days: reminder?.days ?? Number.POSITIVE_INFINITY,
        isToday: reminder?.days === 0,
        isReminder: true,
      };
    }

    if (date.date_type === 'ONE_TIME') {
      const target = parseDateKey(date.event_date.slice(0, 10));
      const today = new Date();
      const days = Math.round(
        (Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) -
          Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
          86_400_000,
      );
      return {
        date,
        nextLabel: target.toLocaleDateString('es-MX', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        days: Math.max(0, days),
        isToday: days === 0,
        isReminder: false,
      };
    }

    return {
      date,
      nextLabel: next?.label ?? 'Sin fecha',
      days: next?.days ?? Number.POSITIVE_INFINITY,
      isToday: next?.isToday ?? false,
      isReminder: false,
    };
  }

  private nextReminder(
    date: ImportantDate,
  ): { date: Date; days: number } | null {
    const today = new Date();
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

    if (date.recurrence_day_of_month) {
      for (let offset = 0; offset < 3; offset++) {
        const candidate = new Date(
          today.getFullYear(),
          today.getMonth() + offset,
          date.recurrence_day_of_month,
        );
        const candidateUtc = Date.UTC(
          candidate.getFullYear(),
          candidate.getMonth(),
          candidate.getDate(),
        );
        if (candidateUtc >= todayUtc) {
          return {
            date: candidate,
            days: Math.round((candidateUtc - todayUtc) / 86_400_000),
          };
        }
      }
      return null;
    }

    if (date.recurrence_interval_days) {
      const base = date.last_completed_at
        ? new Date(date.last_completed_at)
        : parseDateKey(date.event_date.slice(0, 10));
      const candidate = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
      );
      if (date.last_completed_at) {
        candidate.setDate(candidate.getDate() + date.recurrence_interval_days);
      }
      while (
        Date.UTC(candidate.getFullYear(), candidate.getMonth(), candidate.getDate()) <
        todayUtc
      ) {
        candidate.setDate(candidate.getDate() + date.recurrence_interval_days);
      }
      return {
        date: candidate,
        days: Math.max(
          0,
          Math.round(
            (Date.UTC(candidate.getFullYear(), candidate.getMonth(), candidate.getDate()) -
              todayUtc) /
              86_400_000,
          ),
        ),
      };
    }

    return null;
  }

  async create(): Promise<void> {
    this.error.set(null);
    this.message.set(null);

    if (!this.form.title.trim() || !this.form.eventDate) {
      this.error.set('Falta el título o la fecha.');
      return;
    }
    if (
      this.form.dateType === 'RECURRING_REMINDER' &&
      !this.form.intervalDays &&
      !this.form.dayOfMonth
    ) {
      this.error.set('Elige cada cuántos días o qué día del mes se repite.');
      return;
    }

    this.saving.set(true);
    try {
      await this.service.create({
        title: this.form.title.trim(),
        event_date: this.form.eventDate,
        date_type: this.form.dateType,
        recurrence_interval_days:
          this.form.dateType === 'RECURRING_REMINDER'
            ? this.form.intervalDays
            : null,
        recurrence_day_of_month:
          this.form.dateType === 'RECURRING_REMINDER'
            ? this.form.dayOfMonth
            : null,
        notify_days_before: this.form.notifyDaysBefore,
      });
      this.form = {
        title: '',
        eventDate: '',
        dateType: 'ANNUAL_MILESTONE',
        intervalDays: null,
        dayOfMonth: null,
        notifyDaysBefore: 1,
      };
      this.showForm.set(false);
      this.message.set('Fecha guardada.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.saving.set(false);
    }
  }

  async markDone(date: ImportantDate): Promise<void> {
    try {
      await this.service.markCompleted(date.id);
      this.message.set('Recordatorio reiniciado.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  async remove(date: ImportantDate): Promise<void> {
    const ok = await this.confirm.ask({
      title: `¿Eliminar «${date.title}»?`,
      message: 'Se quitará esta fecha y su cuenta regresiva del inicio y del calendario.',
      warning: 'Esta acción no se puede deshacer desde la app.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await this.service.softDelete(date.id);
      this.message.set(`«${date.title}» eliminada.`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    }
  }
}
