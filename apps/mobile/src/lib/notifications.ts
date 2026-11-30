import Constants from 'expo-constants';
import { NativeModules } from 'react-native';

const NOTIFICATION_ID = 'velyeli-timer';
const CHANNEL_ID = 'velyeli-timer';

export const isExpoGo =
  Constants.executionEnvironment === 'storeClient' ||
  Constants.appOwnership === 'expo';

function loadNotifee(): typeof import('@notifee/react-native').default | null {
  if (isExpoGo || !NativeModules?.NotifeeApiModule) return null;
  try {
    return require('@notifee/react-native').default;
  } catch {
    return null;
  }
}

export async function ensureTimerChannel(): Promise<void> {
  const notifee = loadNotifee();
  if (!notifee) return;

  await notifee.requestPermission();
  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Cronómetro de pareja',
    importance: 4,
    vibration: false,
  });
}

export async function showTimerNotification(startedAt: string): Promise<void> {
  const notifee = loadNotifee();
  if (!notifee) return;
  await ensureTimerChannel();

  await notifee.displayNotification({
    id: NOTIFICATION_ID,
    title: 'Velyeli · Tiempo juntos',
    body: 'El cronómetro está en curso. Toca Detener cuando terminen.',
    android: {
      channelId: CHANNEL_ID,
      ongoing: true,
      onlyAlertOnce: true,
      showTimestamp: true,
      showChronometer: true,
      timestamp: new Date(startedAt).getTime(),
      pressAction: { id: 'default', launchActivity: 'default' },
      actions: [
        {
          title: 'Detener',
          pressAction: { id: 'stop-timer' },
        },
      ],
    },
  });
}

export async function cancelTimerNotification(): Promise<void> {
  const notifee = loadNotifee();
  if (!notifee) return;
  await notifee.cancelNotification(NOTIFICATION_ID);
}

export async function updateTimerNotification(startedAt: string): Promise<void> {
  const notifee = loadNotifee();
  if (!notifee) return;
  await showTimerNotification(startedAt);
}

export function subscribeForegroundNotificationStop(
  onStop: () => void,
): () => void {
  const notifee = loadNotifee();
  if (!notifee) return () => undefined;

  try {
    const { EventType } =
      require('@notifee/react-native') as typeof import('@notifee/react-native');

    return notifee.onForegroundEvent(({ type, detail }) => {
      if (
        type === EventType.ACTION_PRESS &&
        detail.pressAction?.id === 'stop-timer'
      ) {
        onStop();
      }
    });
  } catch {
    return () => undefined;
  }
}
