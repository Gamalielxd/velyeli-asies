import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { FullScreenLoader } from '../../components/FullScreenLoader';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import {
  authenticateIfEnabled,
  isBiometricEnabled,
} from '../../lib/biometrics';

export default function TabsLayout() {
  const {
    ready,
    loading,
    isAuthenticated,
    allowed,
    settings,
    theme,
    signOut,
  } = useApp();
  const [locked, setLocked] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const enabled = await isBiometricEnabled();
      if (!active) return;
      if (!enabled) {
        setLocked(false);
        return;
      }
      const unlocked = await authenticateIfEnabled();
      if (active) setLocked(!unlocked);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!ready || loading) return <FullScreenLoader />;
  if (!isAuthenticated || allowed !== true) return <Redirect href="/login" />;
  if (!settings?.onboarding_completed) return <Redirect href="/onboarding" />;
  if (locked === null) return <FullScreenLoader />;

  if (locked) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.background_color,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 28,
          gap: 18,
        }}
      >
        <Ionicons name="lock-closed" size={52} color={theme.primary_color} />
        <Text
          style={{
            fontSize: 24,
            fontWeight: '800',
            color: theme.primary_color,
            textAlign: 'center',
          }}
        >
          Velyeli está bloqueado
        </Text>
        <Text style={{ color: '#6B7280', textAlign: 'center', lineHeight: 21 }}>
          Usa tu huella o rostro para abrir el diario de la pareja.
        </Text>
        <PrimaryButton
          label="Desbloquear"
          onPress={() =>
            void (async () => {
              const unlocked = await authenticateIfEnabled();
              setLocked(!unlocked);
            })()
          }
        />
        <PrimaryButton
          label="Cerrar sesión"
          variant="outline"
          onPress={() => void signOut()}
        />
      </View>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary_color,
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarStyle: {
          backgroundColor: theme.surface_color,
          borderTopColor: 'rgba(15, 23, 42, 0.06)',
          height: 68,
          paddingTop: 8,
          paddingBottom: 10,
          shadowColor: '#0F172A',
          shadowOpacity: 0.08,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -4 },
          elevation: 10,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="heart"
              color={focused ? theme.primary_color : '#9CA3AF'}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Calendario',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="calendar"
              color={focused ? theme.primary_color : '#9CA3AF'}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="settings"
              color={focused ? theme.primary_color : '#9CA3AF'}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
