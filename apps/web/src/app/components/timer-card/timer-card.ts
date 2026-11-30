import { Component, input, output } from '@angular/core';
import { Session } from '../../core/models';
import { formatDuration, formatTime } from '../../core/date.utils';

@Component({
  selector: 'app-timer-card',
  template: `
    <section class="timer-card" [class.active]="!!active()">
      <div class="timer-top">
        @if (active()) {
          <span class="live-badge">
            <span class="live-dot"></span>
            En vivo
          </span>
        }
        <p class="timer-label">
          {{ active() ? 'Tiempo juntos ahora' : '¿Empezamos un momento?' }}
        </p>
      </div>
      <p class="timer-value">{{ formatDuration(elapsed()) }}</p>
      @if (active(); as session) {
        <p class="timer-meta">
          Inició a las {{ formatTime(session.started_at) }}
          @if (startedBy()) {
            · por {{ startedBy() }}
          }
          · cualquiera puede detenerlo
        </p>
      }
      <button
        type="button"
        class="btn timer-btn"
        [class.btn-primary]="!active()"
        [class.btn-danger]="!!active()"
        [disabled]="busy()"
        (click)="toggle.emit()"
      >
        {{ busy() ? 'Un momento…' : active() ? 'Detener cronómetro' : 'Iniciar cronómetro' }}
      </button>
      @if (error()) {
        <p class="error">{{ error() }}</p>
      }
    </section>
  `,
  styleUrl: './timer-card.css',
})
export class TimerCard {
  readonly active = input<Session | null>(null);
  readonly startedBy = input<string | null>(null);
  readonly elapsed = input(0);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly toggle = output<void>();

  readonly formatDuration = formatDuration;
  readonly formatTime = formatTime;
}
