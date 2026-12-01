import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeSlide } from '../components/Motion';
import { PrimaryButton } from '../components/PrimaryButton';
import { useApp } from '../lib/app-context';
import { getErrorMessage } from '../lib/errors';

export default function LoginScreen() {
  const router = useRouter();
  const {
    ready,
    loading,
    isAuthenticated,
    allowed,
    configured,
    settings,
    theme,
    signIn,
    signOut,
    syncError,
  } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      ready &&
      !loading &&
      isAuthenticated &&
      allowed === true
    ) {
      router.replace(
        settings?.onboarding_completed ? '/dashboard' : '/onboarding',
      );
    }
  }, [ready, loading, isAuthenticated, allowed, settings, router]);

  async function handleSignIn() {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (signInError) {
      setError(getErrorMessage(signInError));
    } finally {
      setBusy(false);
    }
  }

  const checkingAccess = isAuthenticated && (loading || allowed === null);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.background_color }}
      edges={['top', 'bottom']}
    >
      <View style={{ flex: 1, padding: 28, justifyContent: 'center', gap: 24 }}>
        <FadeSlide delay={60} style={{ gap: 10 }}>
          <Image
            source={require('../../assets/images/logo.png')}
            style={{ width: 108, height: 108 }}
            contentFit="contain"
          />
          <Text
            style={{
              fontSize: 40,
              fontWeight: '800',
              color: theme.primary_color,
              letterSpacing: -1,
            }}
          >
            Velyeli
          </Text>
          <Text style={{ fontSize: 17, color: '#4B5563', lineHeight: 24 }}>
            Un diario privado para los dos: tiempo juntos, fotos, fechas y
            recuerdos.
          </Text>
        </FadeSlide>

        {!configured ? (
          <View
            style={{
              backgroundColor: '#FEF3C7',
              borderRadius: 14,
              padding: 14,
              gap: 4,
            }}
          >
            <Text style={{ fontWeight: '700', color: '#92400E' }}>
              Falta conectar Supabase
            </Text>
            <Text style={{ color: '#92400E', fontSize: 13, lineHeight: 19 }}>
              Configura EXPO_PUBLIC_SUPABASE_URL y
              EXPO_PUBLIC_SUPABASE_ANON_KEY en apps/mobile/.env y reinicia la
              app.
            </Text>
          </View>
        ) : null}

        {allowed === false ? (
          <View
            style={{
              backgroundColor: '#FEE2E2',
              borderRadius: 14,
              padding: 14,
              gap: 6,
            }}
          >
            <Text style={{ fontWeight: '700', color: '#991B1B' }}>
              Cuenta no autorizada
            </Text>
            <Text style={{ color: '#991B1B', fontSize: 13, lineHeight: 19 }}>
              Este espacio pertenece a dos correos específicos. Entra con una
              de las cuentas autorizadas.
            </Text>
          </View>
        ) : null}

        {error ? (
          <Text style={{ color: '#B91C1C', fontSize: 14 }}>{error}</Text>
        ) : null}

        {syncError && !error ? (
          <Text style={{ color: '#B45309', fontSize: 13 }}>{syncError}</Text>
        ) : null}

        {checkingAccess ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <ActivityIndicator color={theme.primary_color} />
            <Text style={{ color: '#6B7280' }}>Verificando acceso...</Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <PrimaryButton
              label="Continuar con Google"
              onPress={() => void handleSignIn()}
              loading={busy}
              disabled={!configured}
            />
            {isAuthenticated && allowed === false ? (
              <PrimaryButton
                label="Cambiar de cuenta"
                onPress={() => void signOut()}
                variant="outline"
              />
            ) : null}
          </View>
        )}

        <Text
          style={{
            color: '#9CA3AF',
            fontSize: 12,
            textAlign: 'center',
            lineHeight: 18,
          }}
        >
          Solo los dos correos autorizados pueden entrar. Sus fotos viven en su
          propio Google Drive.
        </Text>
      </View>
    </SafeAreaView>
  );
}
