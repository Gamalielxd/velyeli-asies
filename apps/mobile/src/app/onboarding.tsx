import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Field } from '../components/Field';
import { FullScreenLoader } from '../components/FullScreenLoader';
import { Page } from '../components/Page';
import { PrimaryButton } from '../components/PrimaryButton';
import { useApp } from '../lib/app-context';
import { getErrorMessage } from '../lib/errors';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime());
}

export default function OnboardingScreen() {
  const router = useRouter();
  const {
    ready,
    loading,
    isAuthenticated,
    allowed,
    settings,
    users,
    theme,
    completeOnboarding,
    syncNow,
    syncError,
  } = useApp();

  const [names, setNames] = useState<string[]>([]);
  const [birthDates, setBirthDates] = useState<string[]>([]);
  const [firstMet, setFirstMet] = useState('');
  const [relationshipStart, setRelationshipStart] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNames(users.map((user) => user.display_name));
    setBirthDates(users.map((user) => user.birth_date ?? ''));
    if (settings?.first_met_date) setFirstMet(settings.first_met_date);
    if (settings?.relationship_start_date) {
      setRelationshipStart(settings.relationship_start_date);
    }
  }, [users, settings]);

  if (!ready) return <FullScreenLoader />;
  if (!isAuthenticated || allowed === false) return <Redirect href="/login" />;
  if (loading || allowed === null) return <FullScreenLoader />;
  if (settings?.onboarding_completed) return <Redirect href="/dashboard" />;

  const canSubmit =
    users.length > 0 &&
    users.every((_, index) => (names[index] ?? '').trim().length > 0) &&
    validDate(firstMet) &&
    validDate(relationshipStart) &&
    relationshipStart >= firstMet;

  async function handleSubmit() {
    setError(null);
    if (!canSubmit) {
      setError('Completa los nombres y usa fechas válidas (AAAA-MM-DD).');
      return;
    }

    setBusy(true);
    try {
      await completeOnboarding({
        users: users.slice(0, 2).map((user, index) => ({
          id: user.id,
          display_name: names[index] ?? user.display_name,
          birth_date: birthDates[index]?.trim() || null,
        })),
        first_met_date: firstMet,
        relationship_start_date: relationshipStart,
      });
      router.replace('/dashboard');
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  if (!users.length) {
    return (
      <Page>
        <View style={{ gap: 16, marginTop: 40 }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#111827' }}>
            Aún no hay perfiles
          </Text>
          <Text style={{ color: '#6B7280', lineHeight: 22 }}>
            Sincroniza para descargar los dos perfiles autorizados de Supabase.
          </Text>
          {syncError ? (
            <Text style={{ color: '#B45309' }}>{syncError}</Text>
          ) : null}
          <PrimaryButton
            label="Sincronizar datos"
            onPress={() => void syncNow()}
          />
        </View>
      </Page>
    );
  }

  return (
    <Page>
      <View style={{ gap: 8, marginBottom: 24 }}>
        <Text
          style={{
            fontSize: 30,
            fontWeight: '800',
            color: theme.primary_color,
            letterSpacing: -0.5,
          }}
        >
          Configuremos su espacio
        </Text>
        <Text style={{ color: '#6B7280', lineHeight: 21 }}>
          Estos datos alimentan el contador de días juntos y los recordatorios.
        </Text>
      </View>

      <View style={{ gap: 18 }}>
        {users.slice(0, 2).map((user, index) => (
          <View
            key={user.id}
            style={{
              backgroundColor: theme.surface_color,
              borderRadius: 18,
              padding: 16,
              gap: 12,
            }}
          >
            <Text style={{ fontWeight: '700', color: '#111827' }}>
              Persona {index + 1} · {user.email}
            </Text>
            <Field
              label="Nombre"
              value={names[index] ?? ''}
              onChangeText={(value) =>
                setNames((current) => {
                  const next = [...current];
                  next[index] = value;
                  return next;
                })
              }
              placeholder="¿Cómo le llamas?"
            />
            <Field
              label="Cumpleaños (opcional)"
              value={birthDates[index] ?? ''}
              onChangeText={(value) =>
                setBirthDates((current) => {
                  const next = [...current];
                  next[index] = value;
                  return next;
                })
              }
              placeholder="AAAA-MM-DD"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
          </View>
        ))}

        <View
          style={{
            backgroundColor: theme.surface_color,
            borderRadius: 18,
            padding: 16,
            gap: 12,
          }}
        >
          <Field
            label="El día que se conocieron"
            value={firstMet}
            onChangeText={setFirstMet}
            placeholder="AAAA-MM-DD"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
          />
          <Field
            label="Inicio de la relación"
            value={relationshipStart}
            onChangeText={setRelationshipStart}
            placeholder="AAAA-MM-DD"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            hint={
              firstMet && relationshipStart && relationshipStart < firstMet
                ? 'La relación no puede iniciar antes de conocerse.'
                : 'Usaremos esta fecha para el aniversario.'
            }
          />
        </View>

        {error ? (
          <Text style={{ color: '#B91C1C' }}>{error}</Text>
        ) : null}

        <PrimaryButton
          label="Guardar y comenzar"
          onPress={() => void handleSubmit()}
          loading={busy}
          disabled={!canSubmit}
        />
      </View>
    </Page>
  );
}
