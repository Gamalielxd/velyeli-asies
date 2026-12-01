import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  warning?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
}

export interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly current = signal<PendingConfirm | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    const previous = this.current();
    if (previous) {
      previous.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      this.current.set({
        confirmLabel: 'Sí, eliminar',
        cancelLabel: 'Cancelar',
        tone: 'danger',
        ...options,
        resolve,
      });
    });
  }

  respond(accepted: boolean): void {
    const active = this.current();
    if (!active) return;
    this.current.set(null);
    active.resolve(accepted);
  }
}
