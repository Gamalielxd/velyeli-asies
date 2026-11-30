import { Image } from 'expo-image';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../lib/app-context';

export function FullScreenLoader({ message }: { message?: string }) {
  const { theme } = useApp();

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.background_color }}
      edges={['top', 'bottom']}
    >
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
        }}
      >
        <Image
          source={require('../../assets/images/logo.png')}
          style={{ width: 96, height: 96 }}
          contentFit="contain"
        />
        <Text style={{ fontSize: 32, fontWeight: 'bold', color: theme.primary_color }}>
          Velyeli
        </Text>
        <ActivityIndicator color={theme.primary_color} />
        {message ? (
          <Text style={{ color: '#6B7280', textAlign: 'center' }}>{message}</Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
