const Constants = require('expo-constants').default;

if (Constants.executionEnvironment !== 'storeClient') {
  require('./src/lib/widget-task-handler');
  require('./src/lib/notifee-background');
}

require('expo-router/entry');
