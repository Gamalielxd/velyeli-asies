import notifee, { EventType } from '@notifee/react-native';
import { stopActiveLocalSession } from './db';
import { syncAll } from './sync';

notifee.onBackgroundEvent(async ({ type, detail }) => {
  if (
    type === EventType.ACTION_PRESS &&
    detail.pressAction?.id === 'stop-timer'
  ) {
    await stopActiveLocalSession();
    await notifee.cancelNotification('velyeli-timer');
    void syncAll().catch(() => undefined);
  }
});
