import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { ConfirmModal } from '../components/ConfirmModal';
import { TopToast } from '../components/TopToast';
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
  const { theme, toast, dismissToast, confirmRequest, respondConfirm } = useApp();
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
      <TopToast toast={toast} onDismiss={dismissToast} />
      <ConfirmModal request={confirmRequest} onRespond={respondConfirm} />
    </View>
  );
}
