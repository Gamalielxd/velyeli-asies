const Constants = require('expo-constants').default;
const { NativeModules } = require('react-native');

const isExpoGo =
  Constants.executionEnvironment === 'storeClient' ||
  Constants.appOwnership === 'expo';

if (!isExpoGo) {
  try {
    require('./src/lib/widget-task-handler');
  } catch {
    // El widget nativo solo existe en builds nativos de Android.
  }

  if (NativeModules && NativeModules.NotifeeApiModule) {
    try {
      require('./src/lib/notifee-background');
    } catch {
      // Notifee solo existe en builds nativos.
    }
  }
}

require('expo-router/entry');
