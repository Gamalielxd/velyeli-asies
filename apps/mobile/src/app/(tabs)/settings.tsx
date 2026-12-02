import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar } from '../../components/Avatar';
import {
  AvatarCropModal,
  type PendingAvatarCrop,
} from '../../components/AvatarCropModal';
import { Field } from '../../components/Field';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import {
  biometricsAvailable,
  isBiometricEnabled,
  setBiometricEnabled,
} from '../../lib/biometrics';
import { monthName } from '../../lib/dates';
import { pendingLocalMediaUploads, pendingLocalSessions } from '../../lib/db';
import { getErrorMessage } from '../../lib/errors';
import { CATEGORY_ICONS, resolveCategoryIcon } from '../../lib/icons';
import { getContrastTextColor } from '../../lib/theme';
import type { PickedMediaAsset } from '../../lib/media';
import { updateTimerWidget } from '../../widgets/VelyeliWidget';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const COLOR_SWATCHES = [
  '#FF5C8A',
  '#E63946',
  '#F43F5E',
  '#EC4899',
  '#9B5DE5',
  '#6366F1',
  '#4D96FF',
  '#0096C7',
  '#2A9D8F',
  '#52B788',
  '#6BCB77',
  '#F4A261',
  '#FB8500',
  '#E9C46A',
  '#7F5539',
  '#1D3557',
  '#111827',
  '#1F2937',
  '#FFF5F7',
  '#F8FAFC',
  '#FAF7FF',
  '#FFFFFF',
];

type SectionId =
  | 'profile'
  | 'appearance'
  | 'categories'
  | 'dates'
  | 'privacy'
  | 'account';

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
    monthly,
    theme,
    currentUser,
    syncNow,
    updateSettings,
    updateUser,
    uploadUserAvatar,
    createTheme,
    deleteTheme,
    assignMonthlyTheme,
    saveCategory,
    deleteCategory,
    signOut,
    showToast,
    confirm,
  } = useApp();

  const [openSection, setOpenSection] = useState<SectionId | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [canUseBiometrics, setCanUseBiometrics] = useState(false);
  const [biometricOn, setBiometricOn] = useState(false);

  const [firstMet, setFirstMet] = useState('');
  const [relationshipStart, setRelationshipStart] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [birthDates, setBirthDates] = useState<string[]>([]);
  const [uploadingAvatarId, setUploadingAvatarId] = useState<string | null>(null);
  const [pendingAvatarCrop, setPendingAvatarCrop] =
    useState<PendingAvatarCrop | null>(null);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState('#FF5C8A');
  const [newCategoryIcon, setNewCategoryIcon] = useState('heart');

  const [showThemeCreator, setShowThemeCreator] = useState(false);
  const [showMonthlyAssign, setShowMonthlyAssign] = useState(false);
  const [draftTheme, setDraftTheme] = useState({
    name: '',
    primary_color: '#FF5C8A',
    secondary_color: '#FFB3C1',
    accent_color: '#FF758F',
    background_color: '#FFF5F7',
    surface_color: '#FFFFFF',
  });
  const [activeColorField, setActiveColorField] = useState<
    'primary_color' | 'secondary_color' | 'accent_color' | 'background_color' | 'surface_color'
  >('primary_color');

  const [saving, setSaving] = useState(false);

  const refreshLocalMeta = useCallback(async () => {
    const [pendingList, pendingMedia, bioAvailable, bioEnabled] =
      await Promise.all([
        pendingLocalSessions(),
        pendingLocalMediaUploads(),
        biometricsAvailable(),
        isBiometricEnabled(),
      ]);
    setPendingSyncCount(pendingList.length + pendingMedia.length);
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

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow({ notify: true });
      await refreshLocalMeta();
    } finally {
      setRefreshing(false);
    }
  }, [syncNow, refreshLocalMeta]);

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  function toggle(section: SectionId) {
    setOpenSection((prev) => (prev === section ? null : section));
  }

  async function handlePickAvatar(userId: string) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast(
        'warning',
        'Permiso necesario',
        'Permite acceso a tu galería para elegir tu foto de perfil.',
      );
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
    });
    if (res.canceled || !res.assets[0]) return;

    const asset = res.assets[0];
    setPendingAvatarCrop({
      userId,
      uri: asset.uri,
      width: asset.width ?? 1000,
      height: asset.height ?? 1000,
      fileName: asset.fileName,
    });
  }

  async function handleConfirmAvatarCrop(
    userId: string,
    croppedAsset: PickedMediaAsset,
  ) {
    setPendingAvatarCrop(null);
    setUploadingAvatarId(userId);
    try {
      await uploadUserAvatar(userId, croppedAsset);
      showToast('success', 'Foto actualizada', 'Tu avatar ya está sincronizado.');
    } catch (err) {
      showToast('error', 'No se pudo subir', getErrorMessage(err));
    } finally {
      setUploadingAvatarId(null);
    }
  }

  async function handleToggleBiometric(next: boolean) {
    await setBiometricEnabled(next);
    setBiometricOn(next);
    showToast(
      'success',
      next ? 'Bloqueo activado' : 'Bloqueo desactivado',
    );
  }

  async function handleThemeMode(mode: 'AUTO_MONTHLY' | 'MANUAL') {
    try {
      const activeId =
        mode === 'MANUAL'
          ? settings?.active_theme_id ??
            (theme.id === 'default' ? null : theme.id)
          : settings?.active_theme_id ?? null;
      await updateSettings({ theme_mode: mode, active_theme_id: activeId });
      await updateTimerWidget();
      showToast(
        'success',
        mode === 'MANUAL' ? 'Tema fijo activado' : 'Tema automático por mes',
      );
    } catch (err) {
      showToast('error', 'Error de tema', getErrorMessage(err));
    }
  }

  async function handleSelectTheme(themeId: string, themeName: string) {
    try {
      await updateSettings({ theme_mode: 'MANUAL', active_theme_id: themeId });
      await updateTimerWidget();
      showToast('success', `Tema «${themeName}» aplicado`);
    } catch (err) {
      showToast('error', 'No se pudo aplicar', getErrorMessage(err));
    }
  }

  async function handleCreateTheme() {
    if (!draftTheme.name.trim()) {
      showToast('warning', 'Falta el nombre', 'Ponle un nombre a tu tema.');
      return;
    }
    const colors = [
      draftTheme.primary_color,
      draftTheme.secondary_color,
      draftTheme.accent_color,
      draftTheme.background_color,
      draftTheme.surface_color,
    ];
    if (colors.some((c) => !HEX_PATTERN.test(c))) {
      showToast('warning', 'Color inválido', 'Usa códigos HEX como #FF5C8A.');
      return;
    }

    setSaving(true);
    try {
      const created = await createTheme({
        ...draftTheme,
        name: draftTheme.name.trim(),
      });
      setDraftTheme({
        name: '',
        primary_color: '#FF5C8A',
        secondary_color: '#FFB3C1',
        accent_color: '#FF758F',
        background_color: '#FFF5F7',
        surface_color: '#FFFFFF',
      });
      setShowThemeCreator(false);
      showToast('success', `Tema «${created.name}» creado y activado`);
    } catch (err) {
      showToast('error', 'No se pudo crear', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteTheme(id: string, name: string) {
    const ok = await confirm({
      title: `¿Eliminar el tema «${name}»?`,
      message: 'Este tema personalizado se quitará de tu lista de temas.',
      warning:
        'No se puede deshacer. Si este tema está activo ahora, volverás al tema automático del mes.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await deleteTheme(id);
      showToast('success', `Tema «${name}» eliminado`);
    } catch (err) {
      showToast('error', 'No se pudo eliminar', getErrorMessage(err));
    }
  }

  async function handleCycleMonthTheme(monthNumber: number, currentId: string | null) {
    if (!themes.length) return;
    const idx = themes.findIndex((t) => t.id === currentId);
    const nextTheme = themes[(idx + 1) % themes.length];
    try {
      await assignMonthlyTheme(monthNumber, nextTheme.id);
      showToast(
        'success',
        `${monthName(monthNumber)} → ${nextTheme.name}`,
      );
    } catch (err) {
      showToast('error', 'Error al asignar', getErrorMessage(err));
    }
  }

  async function handleSaveDates() {
    if (firstMet && !validDate(firstMet)) {
      showToast('warning', 'Formato inválido', 'Usa AAAA-MM-DD para cuando se conocieron.');
      return;
    }
    if (relationshipStart && !validDate(relationshipStart)) {
      showToast('warning', 'Formato inválido', 'Usa AAAA-MM-DD para inicio de relación.');
      return;
    }
    if (firstMet && relationshipStart && relationshipStart < firstMet) {
      showToast('warning', 'Revisa las fechas', 'La relación no puede iniciar antes de conocerse.');
      return;
    }

    setSaving(true);
    try {
      await updateSettings({
        first_met_date: firstMet || null,
        relationship_start_date: relationshipStart || null,
      });
      showToast('success', 'Fechas guardadas');
    } catch (err) {
      showToast('error', 'Error al guardar', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProfiles() {
    for (let i = 0; i < users.length; i++) {
      if (!(names[i] ?? '').trim()) {
        showToast('warning', 'Falta un nombre', 'Los nombres no pueden quedar vacíos.');
        return;
      }
      if (birthDates[i]?.trim() && !validDate(birthDates[i].trim())) {
        showToast('warning', 'Formato inválido', 'Usa AAAA-MM-DD para cumpleaños.');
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
      showToast('success', 'Perfiles actualizados');
    } catch (err) {
      showToast('error', 'Error al guardar', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAddCategory() {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (!HEX_PATTERN.test(newCategoryColor)) {
      showToast('warning', 'Color inválido', 'Usa un código HEX como #FF5C8A.');
      return;
    }

    setSaving(true);
    try {
      await saveCategory({
        name: trimmed,
        color_hex: newCategoryColor,
        icon_name: newCategoryIcon,
        sort_order: categories.length + 1,
      });
      setNewCategoryName('');
      showToast('success', `Categoría «${trimmed}» agregada`);
    } catch (err) {
      showToast('error', 'Error al crear', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteCategory(id: string, name: string) {
    const ok = await confirm({
      title: `¿Eliminar la categoría «${name}»?`,
      message: 'Ya no aparecerá disponible al registrar nuevas salidas.',
      warning:
        'Las salidas existentes conservarán sus fechas y notas, pero perderán el ícono y color de esta categoría.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await deleteCategory(id);
      showToast('success', `Categoría «${name}» eliminada`);
    } catch (err) {
      showToast('error', 'Error al eliminar', getErrorMessage(err));
    }
  }

  const COLOR_FIELD_LABELS: Array<{
    key: 'primary_color' | 'secondary_color' | 'accent_color' | 'background_color' | 'surface_color';
    label: string;
  }> = [
    { key: 'primary_color', label: 'Principal' },
    { key: 'secondary_color', label: 'Secundario' },
    { key: 'accent_color', label: 'Acento' },
    { key: 'background_color', label: 'Fondo' },
    { key: 'surface_color', label: 'Tarjetas' },
  ];

  return (
    <Page
      contentStyle={{ gap: 12 }}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
    >
      <View style={{ marginBottom: 4 }}>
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
          Toca cualquier sección para personalizar tu espacio.
        </Text>
      </View>

      {/* 1. PERFIL Y AVATARES */}
      <AccordionItem
        icon="person-circle-outline"
        title="Nosotros y avatares"
        subtitle={users.map((u) => u.display_name).join(' & ') || 'Perfiles y fotos'}
        open={openSection === 'profile'}
        onPress={() => toggle('profile')}
        surface={theme.surface_color}
        primary={theme.primary_color}
        textColor={onSurface}
        mutedColor={mutedColor}
      >
        {users.slice(0, 2).map((user, index) => (
          <View
            key={user.id}
            style={{
              gap: 10,
              padding: 12,
              borderRadius: 16,
              backgroundColor: theme.background_color,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar
                avatarUrl={user.avatar_url}
                name={names[index] || user.display_name}
                size={56}
              />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontWeight: '800', color: onBackground }}>
                  {names[index] || user.display_name}
                </Text>
                <Pressable
                  onPress={() => void handlePickAvatar(user.id)}
                  disabled={uploadingAvatarId === user.id}
                  style={{
                    alignSelf: 'flex-start',
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: theme.primary_color,
                    opacity: uploadingAvatarId === user.id ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: onPrimary, fontSize: 12, fontWeight: '700' }}>
                    {uploadingAvatarId === user.id ? 'Subiendo…' : 'Cambiar foto'}
                  </Text>
                </Pressable>
              </View>
            </View>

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
      </AccordionItem>

      {/* 2. APARIENCIA Y TEMAS */}
      <AccordionItem
        icon="color-palette-outline"
        title="Apariencia y temas"
        subtitle={`${theme.name} · ${
          settings?.theme_mode === 'MANUAL' ? 'Tema fijo' : 'Automático por mes'
        }`}
        open={openSection === 'appearance'}
        onPress={() => toggle('appearance')}
        surface={theme.surface_color}
        primary={theme.primary_color}
        textColor={onSurface}
        mutedColor={mutedColor}
      >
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
                {item.is_custom ? (
                  <Pressable
                    onPress={() => confirmDeleteTheme(item.id, item.name)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="close-circle"
                      size={15}
                      color={getContrastTextColor(item.background_color)}
                    />
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => setShowThemeCreator((v) => !v)}
            style={{
              flex: 1,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: theme.primary_color,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: theme.primary_color, fontWeight: '700', fontSize: 13 }}>
              {showThemeCreator ? 'Cerrar creador' : '+ Crear tema'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setShowMonthlyAssign((v) => !v)}
            style={{
              flex: 1,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: theme.background_color,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: onBackground, fontWeight: '700', fontSize: 13 }}>
              {showMonthlyAssign ? 'Ocultar meses' : 'Asignar por mes'}
            </Text>
          </Pressable>
        </View>

        {showThemeCreator ? (
          <View
            style={{
              gap: 12,
              padding: 14,
              borderRadius: 16,
              backgroundColor: theme.background_color,
            }}
          >
            <Field
              label="Nombre del tema"
              value={draftTheme.name}
              onChangeText={(name) => setDraftTheme((d) => ({ ...d, name }))}
              placeholder="Noche de café, Rosa pastel..."
              maxLength={40}
            />

            <View
              style={{
                backgroundColor: draftTheme.background_color,
                borderRadius: 14,
                padding: 14,
                gap: 8,
                borderWidth: 1,
                borderColor: 'rgba(15,23,42,0.08)',
              }}
            >
              <View
                style={{
                  backgroundColor: draftTheme.surface_color,
                  borderRadius: 12,
                  padding: 12,
                  gap: 6,
                }}
              >
                <Text
                  style={{
                    fontWeight: '800',
                    color: getContrastTextColor(draftTheme.surface_color),
                  }}
                >
                  {draftTheme.name || 'Vista previa'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View
                    style={{
                      backgroundColor: draftTheme.primary_color,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 8,
                    }}
                  >
                    <Text
                      style={{
                        color: getContrastTextColor(draftTheme.primary_color),
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      Botón
                    </Text>
                  </View>
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: draftTheme.secondary_color,
                    }}
                  />
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: draftTheme.accent_color,
                    }}
                  />
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {COLOR_FIELD_LABELS.map((field) => {
                const isActive = activeColorField === field.key;
                return (
                  <Pressable
                    key={field.key}
                    onPress={() => setActiveColorField(field.key)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 999,
                      borderWidth: isActive ? 2 : 1,
                      borderColor: isActive ? theme.primary_color : '#D1D5DB',
                      backgroundColor: theme.surface_color,
                    }}
                  >
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: draftTheme[field.key],
                        borderWidth: 1,
                        borderColor: '#CBD5E1',
                      }}
                    />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: onSurface }}>
                      {field.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {COLOR_SWATCHES.map((hex) => (
                <Pressable
                  key={hex}
                  onPress={() =>
                    setDraftTheme((d) => ({ ...d, [activeColorField]: hex }))
                  }
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: hex,
                    borderWidth: draftTheme[activeColorField].toUpperCase() === hex ? 3 : 1,
                    borderColor:
                      draftTheme[activeColorField].toUpperCase() === hex
                        ? theme.primary_color
                        : '#CBD5E1',
                  }}
                />
              ))}
            </View>

            <TextInput
              value={draftTheme[activeColorField]}
              onChangeText={(value) =>
                setDraftTheme((d) => ({ ...d, [activeColorField]: value }))
              }
              placeholder="#FF5C8A"
              autoCapitalize="characters"
              style={{
                backgroundColor: theme.surface_color,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                color: onSurface,
                fontSize: 14,
                fontWeight: '600',
              }}
            />

            <PrimaryButton
              label="Guardar y activar tema"
              onPress={() => void handleCreateTheme()}
              loading={saving}
            />
          </View>
        ) : null}

        {showMonthlyAssign ? (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, color: mutedColor }}>
              Toca un mes para rotar su paleta automática:
            </Text>
            {monthly.map((link) => {
              const assigned = themes.find((t) => t.id === link.theme_id);
              return (
                <Pressable
                  key={link.month_number}
                  onPress={() =>
                    void handleCycleMonthTheme(link.month_number, link.theme_id)
                  }
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 9,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: theme.background_color,
                  }}
                >
                  <Text style={{ fontWeight: '700', color: onBackground }}>
                    {monthName(link.month_number)}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: assigned?.primary_color ?? '#94A3B8',
                      }}
                    />
                    <Text style={{ fontSize: 13, fontWeight: '600', color: mutedColor }}>
                      {assigned?.name ?? 'Sin tema'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </AccordionItem>

      {/* 3. CATEGORÍAS E ÍCONOS */}
      <AccordionItem
        icon="pricetags-outline"
        title="Categorías e íconos"
        subtitle={`${categories.length} categoría(s) disponibles`}
        open={openSection === 'categories'}
        onPress={() => toggle('categories')}
        surface={theme.surface_color}
        primary={theme.primary_color}
        textColor={onSurface}
        mutedColor={mutedColor}
      >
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
                    width: 30,
                    height: 30,
                    borderRadius: 10,
                    backgroundColor: `${cat.color_hex}22`,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons
                    name={resolveCategoryIcon(cat.icon_name)}
                    size={16}
                    color={cat.color_hex}
                  />
                </View>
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
          placeholder="Ej. Cine, Café, Viaje..."
        />

        <Text style={{ fontSize: 12, fontWeight: '700', color: mutedColor }}>
          Elige un ícono (aparecerá en el calendario)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORY_ICONS.map((opt) => {
            const selected = newCategoryIcon === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setNewCategoryIcon(opt.key)}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: selected
                    ? newCategoryColor
                    : theme.background_color,
                  borderWidth: selected ? 0 : 1,
                  borderColor: 'rgba(15,23,42,0.08)',
                }}
              >
                <Ionicons
                  name={opt.ionicon}
                  size={20}
                  color={
                    selected
                      ? getContrastTextColor(newCategoryColor)
                      : newCategoryColor
                  }
                />
              </Pressable>
            );
          })}
        </View>

        <Text style={{ fontSize: 12, fontWeight: '700', color: mutedColor }}>
          Color
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {COLOR_SWATCHES.slice(0, 14).map((hex) => (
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
      </AccordionItem>

      {/* 4. NUESTRAS FECHAS */}
      <AccordionItem
        icon="calendar-outline"
        title="Nuestras fechas"
        subtitle={
          relationshipStart
            ? `Novios desde ${relationshipStart}`
            : 'Cuándo se conocieron y aniversario'
        }
        open={openSection === 'dates'}
        onPress={() => toggle('dates')}
        surface={theme.surface_color}
        primary={theme.primary_color}
        textColor={onSurface}
        mutedColor={mutedColor}
      >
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
      </AccordionItem>

      {/* 5. PRIVACIDAD */}
      {canUseBiometrics ? (
        <AccordionItem
          icon="finger-print-outline"
          title="Privacidad"
          subtitle={biometricOn ? 'Bloqueo biométrico activo' : 'Desactivado'}
          open={openSection === 'privacy'}
          onPress={() => toggle('privacy')}
          surface={theme.surface_color}
          primary={theme.primary_color}
          textColor={onSurface}
          mutedColor={mutedColor}
        >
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
        </AccordionItem>
      ) : null}

      {/* 6. CUENTA Y SINCRONIZACIÓN */}
      <AccordionItem
        icon="shield-checkmark-outline"
        title="Cuenta y sincronización"
        subtitle={
          pendingSyncCount === 0
            ? currentUser?.email ?? 'Sincronizado'
            : `${pendingSyncCount} pendiente(s) por subir`
        }
        open={openSection === 'account'}
        onPress={() => toggle('account')}
        surface={theme.surface_color}
        primary={theme.primary_color}
        textColor={onSurface}
        mutedColor={mutedColor}
      >
        <Text style={{ color: mutedColor, fontSize: 13 }}>
          {pendingSyncCount === 0
            ? 'Todo está sincronizado. Desliza hacia abajo en cualquier pantalla para actualizar.'
            : `${pendingSyncCount} sesión(es) guardadas localmente esperando conexión.`}
        </Text>
        <Text style={{ color: mutedColor, fontSize: 12 }}>
          Cuenta: {currentUser?.email ?? 'usuario autorizado'}
        </Text>
        <PrimaryButton
          label="Cerrar sesión"
          variant="danger"
          onPress={() => void signOut()}
        />
      </AccordionItem>

      <AvatarCropModal
        pending={pendingAvatarCrop}
        onCancel={() => setPendingAvatarCrop(null)}
        onConfirm={(uid, asset) => void handleConfirmAvatarCrop(uid, asset)}
      />
    </Page>
  );
}

function AccordionItem({
  icon,
  title,
  subtitle,
  open,
  onPress,
  surface,
  primary,
  textColor,
  mutedColor,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  open: boolean;
  onPress: () => void;
  surface: string;
  primary: string;
  textColor: string;
  mutedColor: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: open ? `${primary}55` : 'rgba(15, 23, 42, 0.06)',
        shadowColor: '#0F172A',
        shadowOpacity: 0.05,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
        overflow: 'hidden',
      }}
    >
      <Pressable
        onPress={onPress}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 16,
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            backgroundColor: `${primary}18`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={20} color={primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: textColor }}>
            {title}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: mutedColor }}>
            {subtitle}
          </Text>
        </View>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={mutedColor}
        />
      </Pressable>

      {open ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          style={{
            paddingHorizontal: 16,
            paddingBottom: 16,
            gap: 12,
            borderTopWidth: 1,
            borderTopColor: 'rgba(15, 23, 42, 0.06)',
            paddingTop: 14,
          }}
        >
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}
