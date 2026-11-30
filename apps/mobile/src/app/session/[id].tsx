import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Field } from '../../components/Field';
import { FullScreenLoader } from '../../components/FullScreenLoader';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import { dateKey, formatDuration } from '../../lib/dates';
import { getLocalSession } from '../../lib/db';
import { getErrorMessage } from '../../lib/errors';
import { getContrastTextColor } from '../../lib/theme';
import type { LocalSession } from '../../lib/types';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

function formatTimeInput(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function buildLocalDate(dateStr: string, timeStr: string): Date | null {
  if (!DATE_PATTERN.test(dateStr) || !TIME_PATTERN.test(timeStr)) return null;
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  const parsed = new Date(y, mo - 1, d, h, mi, 0, 0);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export default function SessionDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const sessionId = typeof params.id === 'string' ? params.id : '';
  const initialDateParam = typeof params.date === 'string' ? params.date : '';
  const isNew = sessionId === 'new';

  const {
    categories,
    theme,
    createManualSession,
    saveSessionDetails,
    deleteSession,
  } = useApp();

  const [loading, setLoading] = useState(!isNew);
  const [session, setSession] = useState<LocalSession | null>(null);
  const [dateStr, setDateStr] = useState(() =>
    DATE_PATTERN.test(initialDateParam) ? initialDateParam : dateKey(new Date()),
  );
  const [startTime, setStartTime] = useState('12:00');
  const [endTime, setEndTime] = useState('13:00');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [hadIntimacy, setHadIntimacy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) {
      const now = new Date();
      if (!DATE_PATTERN.test(initialDateParam)) {
        const oneHourAgo = new Date(now.getTime() - 3_600_000);
        setDateStr(dateKey(oneHourAgo));
        setStartTime(formatTimeInput(oneHourAgo));
        setEndTime(formatTimeInput(now));
      }
      const defaultCategory =
        categories.find((c) => c.is_default) ?? categories[0] ?? null;
      setCategoryId((prev) => prev ?? defaultCategory?.id ?? null);
      return;
    }

    let active = true;
    void (async () => {
      setLoading(true);
      try {
        const found = await getLocalSession(sessionId);
        if (!active) return;
        if (!found) {
          setError('No encontramos esta salida en el dispositivo.');
          setLoading(false);
          return;
        }
        setSession(found);
        const started = new Date(found.started_at);
        const ended = found.ended_at ? new Date(found.ended_at) : new Date();
        setDateStr(dateKey(started));
        setStartTime(formatTimeInput(started));
        setEndTime(formatTimeInput(ended));
        setCategoryId(found.category_id);
        setTitle(found.title ?? '');
        setNotes(found.notes ?? '');
        setHadIntimacy(found.had_intimacy);
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [isNew, sessionId, initialDateParam, categories]);

  const computedRange = useMemo(() => {
    const start = buildLocalDate(dateStr.trim(), startTime.trim());
    const end = buildLocalDate(dateStr.trim(), endTime.trim());
    if (!start || !end) return null;
    const adjustedEnd =
      end < start ? new Date(end.getTime() + 86_400_000) : end;
    const seconds = Math.floor((adjustedEnd.getTime() - start.getTime()) / 1000);
    return { start, end: adjustedEnd, seconds };
  }, [dateStr, startTime, endTime]);

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  if (loading) return <FullScreenLoader message="Cargando salida..." />;

  async function handleSave() {
    setError(null);
    if (!computedRange) {
      setError('Usa fecha AAAA-MM-DD y horas en formato HH:MM (24h).');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        category_id: categoryId,
        title: title.trim() || null,
        notes: notes.trim() || null,
        had_intimacy: hadIntimacy,
        started_at: computedRange.start.toISOString(),
        ended_at: computedRange.end.toISOString(),
      };

      if (isNew) {
        await createManualSession(payload);
      } else {
        await saveSessionDetails(sessionId, payload);
      }
      router.back();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (isNew || !session) return;
    Alert.alert(
      'Eliminar salida',
      '¿Seguro que quieres eliminar esta salida? Se quitará del calendario.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSaving(true);
              try {
                await deleteSession(session.id);
                router.back();
              } catch (err) {
                setError(getErrorMessage(err));
                setSaving(false);
              }
            })();
          },
        },
      ],
    );
  }

  return (
    <Page contentStyle={{ gap: 18 }}>
      <View style={{ gap: 6 }}>
        <Pressable
          onPress={() => router.back()}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          hitSlop={10}
        >
          <Ionicons name="chevron-back" size={20} color={theme.primary_color} />
          <Text style={{ color: theme.primary_color, fontWeight: '700' }}>
            Volver
          </Text>
        </Pressable>

        <Text
          style={{
            fontSize: 28,
            fontWeight: '800',
            color: onBackground,
            letterSpacing: -0.5,
          }}
        >
          {isNew ? 'Registrar salida' : 'Detalles de la salida'}
        </Text>
        {computedRange ? (
          <Text style={{ color: mutedColor, fontSize: 13 }}>
            Duración estimada: {formatDuration(computedRange.seconds)}
          </Text>
        ) : null}
      </View>

      {error ? (
        <View style={{ backgroundColor: '#FEE2E2', borderRadius: 14, padding: 12 }}>
          <Text style={{ color: '#991B1B', fontSize: 13 }}>{error}</Text>
        </View>
      ) : null}

      <View
        style={{
          backgroundColor: theme.surface_color,
          borderRadius: 18,
          padding: 16,
          gap: 14,
        }}
      >
        <Field
          label="Fecha"
          value={dateStr}
          onChangeText={setDateStr}
          placeholder="AAAA-MM-DD"
          keyboardType="numbers-and-punctuation"
          autoCapitalize="none"
        />

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Hora inicio (24h)"
              value={startTime}
              onChangeText={setStartTime}
              placeholder="HH:MM"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Hora fin (24h)"
              value={endTime}
              onChangeText={setEndTime}
              placeholder="HH:MM"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={{ fontWeight: '600', color: '#374151', fontSize: 13 }}>
            Categoría
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pressable
              onPress={() => setCategoryId(null)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: categoryId === null ? theme.primary_color : '#E5E7EB',
                backgroundColor:
                  categoryId === null ? theme.primary_color : theme.surface_color,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color: categoryId === null ? onPrimary : onSurface,
                }}
              >
                Sin categoría
              </Text>
            </Pressable>

            {categories.map((cat) => {
              const selected = categoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    borderWidth: 1.5,
                    borderColor: selected ? cat.color_hex : '#E5E7EB',
                    backgroundColor: selected ? cat.color_hex : theme.surface_color,
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: selected
                        ? getContrastTextColor(cat.color_hex)
                        : cat.color_hex,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: selected
                        ? getContrastTextColor(cat.color_hex)
                        : onSurface,
                    }}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Field
          label="Título (opcional)"
          value={title}
          onChangeText={setTitle}
          placeholder="Si lo dejas vacío usamos la categoría"
          maxLength={80}
        />

        <Field
          label="Notas"
          value={notes}
          onChangeText={setNotes}
          placeholder="Un recuerdo, un lugar, algo que no queremos olvidar..."
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 4,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '700', color: onSurface }}>
              Momento especial
            </Text>
            <Text style={{ fontSize: 12, color: mutedColor }}>
              Indicador discreto de Amorcito para el resumen.
            </Text>
          </View>
          <Switch
            value={hadIntimacy}
            onValueChange={setHadIntimacy}
            trackColor={{ false: '#D1D5DB', true: theme.primary_color }}
          />
        </View>
      </View>

      <PrimaryButton
        label={isNew ? 'Guardar salida' : 'Guardar cambios'}
        onPress={() => void handleSave()}
        loading={saving}
      />

      {!isNew && session ? (
        <PrimaryButton
          label="Eliminar salida"
          variant="danger"
          onPress={handleDelete}
          disabled={saving}
        />
      ) : null}
    </Page>
  );
}
