import { registerWidgetTaskHandler } from 'react-native-android-widget';
import {
  getActiveLocalSession,
  startLocalSession,
  stopActiveLocalSession,
} from './db';
import {
  cancelTimerNotification,
  showTimerNotification,
} from './notifications';
import { syncAll } from './sync';
import { buildTimerWidget } from '../widgets/VelyeliWidget';

registerWidgetTaskHandler(async ({ widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED') return;

  if (widgetAction === 'WIDGET_CLICK') {
    const active = await getActiveLocalSession();
    if (active) {
      await stopActiveLocalSession();
      await cancelTimerNotification();
    } else {
      const started = await startLocalSession(null);
      await showTimerNotification(started.started_at);
    }
    void syncAll().catch(() => undefined);
  }

  const widget = await buildTimerWidget();
  renderWidget(widget);
});
