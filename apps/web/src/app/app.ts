import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  template: '<router-outlet />',
})
export class App {
  private readonly swUpdate = inject(SwUpdate, { optional: true });

  constructor() {
    if (this.swUpdate?.isEnabled) {
      this.swUpdate.versionUpdates.subscribe((event) => {
        if (event.type === 'VERSION_READY') {
          void this.swUpdate?.activateUpdate().then(() => {
            window.location.reload();
          });
        }
      });
      void this.swUpdate.checkForUpdate().catch(() => undefined);
    }
  }
}
