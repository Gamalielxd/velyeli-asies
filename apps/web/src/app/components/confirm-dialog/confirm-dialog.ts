import { Component, HostListener, inject } from '@angular/core';
import { ConfirmService } from '../../core/confirm.service';

@Component({
  selector: 'app-confirm-dialog',
  template: `
    @if (confirm.current(); as req) {
      <div
        class="backdrop"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="req.title"
        (click)="confirm.respond(false)"
      >
        <div
          class="dialog"
          [class.warning]="req.tone === 'warning'"
          (click)="$event.stopPropagation()"
        >
          <div class="icon-ring" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          </div>

          <h2>{{ req.title }}</h2>
          <p class="msg">{{ req.message }}</p>

          @if (req.warning) {
            <div class="warn-box">
              <strong>Advertencia:</strong> {{ req.warning }}
            </div>
          }

          <div class="actions">
            <button
              type="button"
              class="btn-cancel"
              (click)="confirm.respond(false)"
            >
              {{ req.cancelLabel }}
            </button>
            <button
              type="button"
              class="btn-confirm"
              (click)="confirm.respond(true)"
            >
              {{ req.confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './confirm-dialog.css',
})
export class ConfirmDialog {
  readonly confirm = inject(ConfirmService);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.current()) {
      this.confirm.respond(false);
    }
  }
}
