import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Field } from '../../components/Field';
import { FadeSlide } from '../../components/Motion';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import {
  biometricsAvailable,
  isBiometricEnabled,
  setBiometricEnabled,
} from '../../lib/biometrics';
import { pendingLocalSessions } from '../../lib/db';
import { getErrorMessage } from '../../lib/errors';
import { getContrastTextColor } from '../../lib/theme';
import { updateTimerWidget } from '../../widgets/VelyeliWidget';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const COLOR_PRESETS = [
  '#FF5C8A',
  '#4D96FF',
  '#6BCB77',
  '#9B5DE5',
  '#F4A261',
  '#2A9D8F',
  '#FB8500',
];

function validDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime());
}

export default function SettingsScreen() {
  const {
    settings,
    users,
    categories,
    themes,
    theme,
    currentUser,
    syncing,
    syncError,
    syncNow,
    updateSettings,
    updateUser,
    saveCategory,
    deleteCategory,
    signOut,
  } = useApp();

  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [canUseBiometrics, setCanUseBiometrics] = useState(false);
  const [biometricOn, setBiometricOn] = useState(false);

  const [firstMet, setFirstMet] = useState('');
  const [relationshipStart, setRelationshipStart] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [birthDates, setBirthDates] = useState<string[]>([]);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(COLOR_PRESETS[0]);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshLocalMeta = useCallback(async () => {
    const [pendingList, bioAvailable, bioEnabled] = await Promise.all([
      pendingLocalSessions(),
      biometricsAvailable(),
      isBiometricEnabled(),
    ]);
    setPendingSyncCount(pendingList.length);
    setCanUseBiometrics(bioAvailable);
    setBiometricOn(bioEnabled);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLocalMeta();
    }, [refreshLocalMeta]),
  );

  useEffect(() => {
    setFirstMet(settings?.first_met_date ?? '');
    setRelationshipStart(settings?.relationship_start_date ?? '');
  }, [settings]);

  useEffect(() => {
    setNames(users.map((u) => u.display_name));
    setBirthDates(users.map((u) => u.birth_date ?? ''));
  }, [users]);

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  async function handleToggleBiometric(next: boolean) {
    await setBiometricEnabled(next);
    setBiometricOn(next);
    setMessage(
      next
        ? 'Bloqueo biométrico activado.'
        : 'Bloqueo biométrico desactivado.',
    );
  }

  async function handleThemeMode(mode: 'AUTO_MONTHLY' | 'MANUAL') {
    setError(null);
    setMessage(null);
    try {
      const activeId =
        mode === 'MANUAL'
          ? settings?.active_theme_id ??
            (theme.id === 'default' ? null : theme.id)
          : settings?.active_theme_id ?? null;
      await updateSettings({ theme_mode: mode, active_theme_id: activeId });
      await updateTimerWidget();
      setMessage(
        mode === 'MANUAL'
          ? 'Tema fijo activado.'
          : 'Tema automático por mes activado.',
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSelectTheme(themeId: string, themeName: string) {
    setError(null);
    setMessage(null);
    try {
      await updateSettings({ theme_mode: 'MANUAL', active_theme_id: themeId });
      await updateTimerWidget();
      setMessage(`Tema «${themeName}» aplicado.`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSaveDates() {
    setError(null);
    setMessage(null);
    if (firstMet && !validDate(firstMet)) {
      setError('Usa el formato AAAA-MM-DD para cuando se conocieron.');
      return;
    }
    if (relationshipStart && !validDate(relationshipStart)) {
      setError('Usa el formato AAAA-MM-DD para inicio de relación.');
      return;
    }
    if (firstMet && relationshipStart && relationshipStart < firstMet) {
      setError('La relación no puede iniciar antes de conocerse.');
      return;
    }

    setSaving(true);
    try {
      await updateSettings({
        first_met_date: firstMet || null,
        relationship_start_date: relationshipStart || null,
      });
      setMessage('Fechas de pareja actualizadas.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProfiles() {
    setError(null);
    setMessage(null);
    for (let i = 0; i < users.length; i++) {
      if (!(names[i] ?? '').trim()) {
        setError('Los nombres no pueden quedar vacíos.');
        return;
      }
      if (birthDates[i]?.trim() && !validDate(birthDates[i].trim())) {
        setError('Usa el formato AAAA-MM-DD para cumpleaños.');
        return;
      }
    }

    setSaving(true);
    try {
      for (let i = 0; i < users.length; i++) {
        await updateUser(users[i].id, {
          display_name: names[i].trim(),
          birth_date: birthDates[i]?.trim() || null,
        });
      }
      setMessage('Perfiles actualizados.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAddCategory() {
    setError(null);
    setMessage(null);
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;

    setSaving(true);
    try {
      await saveCategory({
        name: trimmed,
        color_hex: newCategoryColor,
        icon_name: 'heart',
        sort_order: categories.length + 1,
      });
      setNewCategoryName('');
      setMessage(`Categoría «${trimmed}» agregada.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function confirmDeleteCategory(id: string, name: string) {
    Alert.alert(
      'Eliminar categoría',
      `¿Eliminar «${name}»? Las salidas existentes conservarán sus fechas.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await deleteCategory(id);
                setMessage(`Categoría «${name}» eliminada.`);
              } catch (err) {
                setError(getErrorMessage(err));
              }
            })();
          },
        },
      ],
    );
  }

  async function handleSyncNow() {
    setError(null);
    setMessage(null);
    await syncNow();
    await refreshLocalMeta();
  }

  return (
    <Page contentStyle={{ gap: 18 }}>
      <View>
        <Text
          style={{
            fontSize: 28,
            fontWeight: '800',
            color: onBackground,
            letterSpacing: -0.5,
          }}
        >
          Ajustes
        </Text>
        <Text style={{ color: mutedColor, fontSize: 13 }}>
          Sincronización, seguridad, apariencia y datos de pareja.
        </Text>
      </View>

      {error ? (
        <View style={{ backgroundColor: '#FEE2E2', borderRadius: 14, padding: 12 }}>
          <Text style={{ color: '#991B1B', fontSize: 13 }}>{error}</Text>
        </View>
      ) : null}

      {message ? (
        <View style={{ backgroundColor: '#DCFCE7', borderRadius: 14, padding: 12 }}>
          <Text style={{ color: '#166534', fontSize: 13 }}>{message}</Text>
        </View>
      ) : null}

      <SectionCard title="Sincronización offline" surface={theme.surface_color} titleColor={onSurface}>
        <Text style={{ color: mutedColor, fontSize: 13, lineHeight: 19 }}>
          {pendingSyncCount === 0
            ? 'Todo está sincronizado con Supabase.'
            : `${pendingSyncCount} sesión(es) guardadas localmente esperando conexión.`}
        </Text>
        {syncError ? (
          <Text style={{ color: '#B45309', fontSize: 12 }}>{syncError}</Text>
        ) : null}
        <PrimaryButton
          label={syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
          onPress={() => void handleSyncNow()}
          loading={syncing}
        />
      </SectionCard>

      {canUseBiometrics ? (
        <SectionCard title="Privacidad" surface={theme.surface_color} titleColor={onSurface}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: onSurface }}>
                Bloqueo biométrico
              </Text>
              <Text style={{ color: mutedColor, fontSize: 12 }}>
                Pedir huella, rostro o PIN al abrir Velyeli.
              </Text>
            </View>
            <Switch
              value={biometricOn}
              onValueChange={(value) => void handleToggleBiometric(value)}
              trackColor={{ false: '#D1D5DB', true: theme.primary_color }}
            />
          </View>
        </SectionCard>
      ) : null}

      <SectionCard title="Apariencia" surface={theme.surface_color} titleColor={onSurface}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={() => void handleThemeMode('AUTO_MONTHLY')}
            style={{
              flex: 1,
              paddingVertical: 10,
              borderRadius: 12,
              alignItems: 'center',
              backgroundColor:
                settings?.theme_mode !== 'MANUAL'
                  ? theme.primary_color
                  : theme.background_color,
            }}
          >
            <Text
              style={{
                fontWeight: '700',
                fontSize: 13,
                color:
                  settings?.theme_mode !== 'MANUAL' ? onPrimary : onBackground,
              }}
            >
              Automático por mes
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void handleThemeMode('MANUAL')}
            style={{
              flex: 1,
              paddingVertical: 10,
              borderRadius: 12,
              alignItems: 'center',
              backgroundColor:
                settings?.theme_mode === 'MANUAL'
                  ? theme.primary_color
                  : theme.background_color,
            }}
          >
            <Text
              style={{
                fontWeight: '700',
                fontSize: 13,
                color:
                  settings?.theme_mode === 'MANUAL' ? onPrimary : onBackground,
              }}
            >
              Tema fijo
            </Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {themes.map((item) => {
            const selected =
              settings?.theme_mode === 'MANUAL' &&
              settings?.active_theme_id === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => void handleSelectTheme(item.id, item.name)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? theme.primary_color : '#E5E7EB',
                  backgroundColor: item.background_color,
                }}
              >
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: item.primary_color,
                  }}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: getContrastTextColor(item.background_color),
                  }}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SectionCard>

      <SectionCard title="Nuestras fechas" surface={theme.surface_color} titleColor={onSurface}>
        <Field
          label="El día que nos conocimos"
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
        />
        <PrimaryButton
          label="Guardar fechas"
          onPress={() => void handleSaveDates()}
          loading={saving}
        />
      </SectionCard>

      <SectionCard title="Nosotros" surface={theme.surface_color} titleColor={onSurface}>
        {users.slice(0, 2).map((user, index) => (
          <View key={user.id} style={{ gap: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: mutedColor }}>
              {user.email}
            </Text>
            <Field
              label="Nombre"
              value={names[index] ?? ''}
              onChangeText={(value) =>
                setNames((prev) => {
                  const next = [...prev];
                  next[index] = value;
                  return next;
                })
              }
            />
            <Field
              label="Cumpleaños"
              value={birthDates[index] ?? ''}
              onChangeText={(value) =>
                setBirthDates((prev) => {
                  const next = [...prev];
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
        <PrimaryButton
          label="Guardar perfiles"
          onPress={() => void handleSaveProfiles()}
          loading={saving}
        />
      </SectionCard>

      <SectionCard title="Categorías" surface={theme.surface_color} titleColor={onSurface}>
        <View style={{ gap: 8 }}>
          {categories.map((cat) => (
            <View
              key={cat.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 6,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: cat.color_hex,
                  }}
                />
                <Text style={{ fontWeight: '600', color: onSurface }}>
                  {cat.name}
                </Text>
              </View>
              {cat.is_default ? (
                <Text style={{ fontSize: 11, color: mutedColor, fontWeight: '600' }}>
                  Base
                </Text>
              ) : (
                <Pressable
                  onPress={() => confirmDeleteCategory(cat.id, cat.name)}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color="#B91C1C" />
                </Pressable>
              )}
            </View>
          ))}
        </View>

        <Field
          label="Nueva categoría"
          value={newCategoryName}
          onChangeText={setNewCategoryName}
          placeholder="Ej. Cine, Viaje, Café..."
        />

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {COLOR_PRESETS.map((hex) => (
            <Pressable
              key={hex}
              onPress={() => setNewCategoryColor(hex)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: hex,
                borderWidth: newCategoryColor === hex ? 3 : 0,
                borderColor: '#111827',
              }}
            />
          ))}
        </View>

        <PrimaryButton
          label="Agregar categoría"
          variant="outline"
          onPress={() => void handleAddCategory()}
          disabled={!newCategoryName.trim() || saving}
        />
      </SectionCard>

      <SectionCard title="Cuenta" surface={theme.surface_color} titleColor={onSurface}>
        <Text style={{ color: mutedColor, fontSize: 13 }}>
          Sesión iniciada como {currentUser?.email ?? 'usuario autorizado'}
        </Text>
        <PrimaryButton
          label="Cerrar sesión"
          variant="danger"
          onPress={() => void signOut()}
        />
      </SectionCard>
    </Page>
  );
}

function SectionCard({
  title,
  surface,
  titleColor,
  children,
}: {
  title: string;
  surface: string;
  titleColor: string;
  children: React.ReactNode;
}) {
  return (
    <FadeSlide
      delay={70}
      style={{
        backgroundColor: surface,
        borderRadius: 20,
        padding: 16,
        gap: 12,
        borderWidth: 1,
        borderColor: 'rgba(15, 23, 42, 0.06)',
        shadowColor: '#0F172A',
        shadowOpacity: 0.05,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '800', color: titleColor }}>
        {title}
      </Text>
      {children}
    </FadeSlide>
  );
}
