import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { AppProvider, useApp } from '../lib/app-context';
import { getContrastTextColor } from '../lib/theme';

export default function RootLayout() {
  return (
    <AppProvider>
      <RootNavigator />
    </AppProvider>
  );
}

function RootNavigator() {
  const { theme } = useApp();
  const lightStatusBar = getContrastTextColor(theme.background_color) === '#FFFFFF';

  return (
    <View style={{ flex: 1, backgroundColor: theme.background_color }}>
      <StatusBar style={lightStatusBar ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background_color },
          animation: 'fade',
        }}
      />
    </View>
  );
}
