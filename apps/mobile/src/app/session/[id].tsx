import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, Switch, Text, View } from 'react-native';
import { Field } from '../../components/Field';
import { FullScreenLoader } from '../../components/FullScreenLoader';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import { dateKey, formatDuration } from '../../lib/dates';
import {
  getLocalSession,
  loadLocalMediaForSession,
  markLocalMediaDeleteSynced,
  queueLocalMediaUpload,
  softDeleteLocalMedia,
  upsertServerMediaItems,
} from '../../lib/db';
import { getErrorMessage } from '../../lib/errors';
import { resolveCategoryIcon } from '../../lib/icons';
import {
  driveMediaUrl,
  loadMediaForSession,
  persistAssetLocally,
  resolveMediaImageSource,
  safeDeleteLocalFile,
  softDeleteMediaItem,
  uploadSessionMedia,
  type PickedMediaAsset,
} from '../../lib/media';
import { hasInternetConnection } from '../../lib/sync';
import { getContrastTextColor } from '../../lib/theme';
import type { LocalMediaItem, LocalSession } from '../../lib/types';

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
  const initialId = typeof params.id === 'string' ? params.id : '';
  const initialDateParam = typeof params.date === 'string' ? params.date : '';

  const {
    categories,
    users,
    theme,
    currentUser,
    accessToken,
    createManualSession,
    saveSessionDetails,
    deleteSession,
    showToast,
    confirm,
  } = useApp();

  const [sessionId, setSessionId] = useState(initialId);
  const isNew = sessionId === 'new';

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

  const [media, setMedia] = useState<LocalMediaItem[]>([]);
  const [queuedAssets, setQueuedAssets] = useState<PickedMediaAsset[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [viewerItem, setViewerItem] = useState<LocalMediaItem | null>(null);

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

        const cachedMedia = await loadLocalMediaForSession(sessionId);
        if (active) setMedia(cachedMedia);

        if (await hasInternetConnection()) {
          try {
            const remoteItems = await loadMediaForSession(sessionId);
            await upsertServerMediaItems(remoteItems);
            const refreshed = await loadLocalMediaForSession(sessionId);
            if (active) setMedia(refreshed);
          } catch {
            // Sin conexión: mostramos los recuerdos guardados en caché local.
          }
        }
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

  async function handlePickMedia() {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast(
        'warning',
        'Permiso necesario',
        'Activa el acceso a tu galería para subir fotos o videos.',
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      quality: 0.85,
    });
    if (result.canceled || !result.assets.length) return;

    const picked: PickedMediaAsset[] = result.assets.map((asset) => ({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      fileSize: asset.fileSize,
      type: asset.type,
    }));

    if (isNew) {
      setQueuedAssets((prev) => [...prev, ...picked]);
      showToast(
        'info',
        `${picked.length} archivo(s) listos`,
        'Se subirán a Google Drive al guardar la salida.',
      );
      return;
    }

    setUploadingMedia(true);
    let uploadedCount = 0;
    let queuedCount = 0;
    try {
      const online = await hasInternetConnection();
      for (const asset of picked) {
        if (online) {
          try {
            const uploaded = await uploadSessionMedia(
              sessionId,
              asset,
              currentUser?.id ?? null,
            );
            await upsertServerMediaItems([uploaded]);
            uploadedCount++;
            continue;
          } catch {
            // Si falla la red, guardamos localmente para subirlo al reconectar.
          }
        }

        const saved = await persistAssetLocally(asset);
        await queueLocalMediaUpload({
          session_id: sessionId,
          local_uri: saved.localUri,
          media_type: saved.mediaType,
          mime_type: saved.mimeType,
          file_size_bytes: saved.fileSize,
          uploaded_by: currentUser?.id ?? null,
        });
        queuedCount++;
      }

      setMedia(await loadLocalMediaForSession(sessionId));
      if (uploadedCount > 0 && queuedCount === 0) {
        showToast('success', 'Recuerdos subidos', 'Guardados en tu Google Drive.');
      } else if (queuedCount > 0) {
        showToast(
          'info',
          'Guardado en el teléfono',
          'Se subirá a Google Drive automáticamente cuando tengas conexión.',
        );
      }
    } catch (err) {
      showToast('error', 'No se pudo guardar', getErrorMessage(err));
    } finally {
      setUploadingMedia(false);
    }
  }

  async function confirmRemoveMedia(item: LocalMediaItem) {
    const label = item.media_type === 'VIDEO' ? 'este video' : 'esta foto';
    const isLocalOnly = item.upload_status === 'PENDING_UPLOAD';
    const ok = await confirm({
      title: '¿Quitar este recuerdo?',
      message: `Se quitará ${label} de esta salida y del calendario.`,
      warning: isLocalOnly
        ? 'Todavía no se ha subido a Google Drive; si lo quitas se descartará de la cola.'
        : 'El archivo original seguirá guardado en tu carpeta privada de Google Drive.',
      confirmLabel: 'Sí, quitar',
      tone: 'warning',
    });
    if (!ok) return;

    try {
      const { wasPendingUpload, localUri } = await softDeleteLocalMedia(item.id);
      if (localUri) safeDeleteLocalFile(localUri);
      setMedia((prev) => prev.filter((m) => m.id !== item.id));
      if (viewerItem?.id === item.id) setViewerItem(null);

      if (!wasPendingUpload && (await hasInternetConnection())) {
        try {
          await softDeleteMediaItem(item.id);
          await markLocalMediaDeleteSynced(item.id);
        } catch {
          // Quedó marcado como PENDING_DELETE para sincronizar al reconectar.
        }
      }
      showToast('success', 'Recuerdo quitado');
    } catch (err) {
      showToast('error', 'Error al quitar', getErrorMessage(err));
    }
  }

  async function confirmRemoveQueuedAsset(index: number) {
    const ok = await confirm({
      title: '¿Quitar archivo de la cola?',
      message: 'Este archivo aún no se ha subido a esta salida.',
      warning: 'Si lo quitas tendrás que volver a elegirlo de tu galería.',
      confirmLabel: 'Sí, quitar',
      tone: 'warning',
    });
    if (!ok) return;
    setQueuedAssets((prev) => prev.filter((_, i) => i !== index));
  }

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

      let targetId = sessionId;
      if (isNew) {
        targetId = await createManualSession(payload);
        setSessionId(targetId);
      } else {
        await saveSessionDetails(sessionId, payload);
      }

      if (queuedAssets.length > 0) {
        setUploadingMedia(true);
        let offlineSaved = 0;
        try {
          const online = await hasInternetConnection();
          for (const asset of queuedAssets) {
            if (online) {
              try {
                const uploaded = await uploadSessionMedia(
                  targetId,
                  asset,
                  currentUser?.id ?? null,
                );
                await upsertServerMediaItems([uploaded]);
                continue;
              } catch {
                // Guarda localmente si la red falla durante la subida.
              }
            }
            const saved = await persistAssetLocally(asset);
            await queueLocalMediaUpload({
              session_id: targetId,
              local_uri: saved.localUri,
              media_type: saved.mediaType,
              mime_type: saved.mimeType,
              file_size_bytes: saved.fileSize,
              uploaded_by: currentUser?.id ?? null,
            });
            offlineSaved++;
          }
          setQueuedAssets([]);
          if (offlineSaved > 0) {
            showToast(
              'info',
              'Salida y fotos guardadas',
              'Las fotos se subirán automáticamente al volver la conexión.',
            );
            router.back();
            return;
          }
        } catch (uploadErr) {
          showToast(
            'warning',
            'Salida guardada, fotos pendientes',
            getErrorMessage(uploadErr),
          );
        } finally {
          setUploadingMedia(false);
        }
      }

      showToast('success', isNew ? 'Salida registrada' : 'Cambios guardados');
      router.back();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (isNew || !session) return;
    const ok = await confirm({
      title: '¿Eliminar esta salida?',
      message: 'Se quitará del calendario y de las estadísticas del mes.',
      warning:
        'Esta acción no se puede deshacer desde la app. Las fotos ya subidas seguirán guardadas en Google Drive.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;

    setSaving(true);
    try {
      await deleteSession(session.id);
      showToast('success', 'Salida eliminada');
      router.back();
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  }

  const viewerUploader = viewerItem?.uploaded_by
    ? users.find((u) => u.id === viewerItem.uploaded_by)?.display_name
    : null;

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
          borderRadius: 20,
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
          <Text style={{ fontWeight: '600', color: mutedColor, fontSize: 13 }}>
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
                  <Ionicons
                    name={resolveCategoryIcon(cat.icon_name)}
                    size={14}
                    color={
                      selected ? getContrastTextColor(cat.color_hex) : cat.color_hex
                    }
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="heart" size={18} color={theme.primary_color} />
            <Text style={{ fontWeight: '700', fontSize: 15, color: onSurface }}>
              Amorcito
            </Text>
          </View>
          <Switch
            value={hadIntimacy}
            onValueChange={setHadIntimacy}
            trackColor={{ false: '#D1D5DB', true: theme.primary_color }}
          />
        </View>
      </View>

      <View
        style={{
          backgroundColor: theme.surface_color,
          borderRadius: 20,
          padding: 16,
          gap: 12,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: '800', color: onSurface }}>
          Fotos y videos
        </Text>

        {media.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {media.map((item) => {
              const source = resolveMediaImageSource(item, accessToken);
              return (
                <View
                  key={item.id}
                  style={{ width: 92, height: 92, borderRadius: 14, overflow: 'hidden' }}
                >
                  <Pressable
                    onPress={() => setViewerItem(item)}
                    style={{ flex: 1, backgroundColor: theme.background_color }}
                  >
                    {source ? (
                      <Image
                        source={source}
                        style={{ width: '100%', height: '100%' }}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    ) : null}
                    {item.media_type === 'VIDEO' ? (
                      <View
                        style={{
                          position: 'absolute',
                          inset: 0,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: 'rgba(0,0,0,0.28)',
                        }}
                      >
                        <Ionicons name="play-circle" size={28} color="#FFFFFF" />
                      </View>
                    ) : null}
                    {item.upload_status === 'PENDING_UPLOAD' ? (
                      <View
                        style={{
                          position: 'absolute',
                          left: 4,
                          bottom: 4,
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 6,
                          backgroundColor: 'rgba(15,23,42,0.78)',
                        }}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '700' }}>
                          Local
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                  <Pressable
                    onPress={() => void confirmRemoveMedia(item)}
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: 'rgba(15,23,42,0.72)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}

        {queuedAssets.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {queuedAssets.map((asset, index) => (
              <View
                key={`${asset.uri}-${index}`}
                style={{ width: 82, height: 82, borderRadius: 12, overflow: 'hidden' }}
              >
                <Image
                  source={{ uri: asset.uri }}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                />
                <Pressable
                  onPress={() => void confirmRemoveQueuedAsset(index)}
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    backgroundColor: 'rgba(15,23,42,0.72)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="close" size={12} color="#FFFFFF" />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <PrimaryButton
          label={
            uploadingMedia
              ? 'Subiendo a Google Drive…'
              : 'Agregar fotos o videos'
          }
          variant="outline"
          loading={uploadingMedia}
          onPress={() => void handlePickMedia()}
        />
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
          onPress={() => void handleDelete()}
          disabled={saving}
        />
      ) : null}

      <Modal
        visible={Boolean(viewerItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerItem(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(2, 6, 23, 0.94)',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          {viewerItem ? (
            viewerItem.media_type === 'VIDEO' ? (
              <MediaVideoPlayer
                uri={
                  viewerItem.local_uri ??
                  driveMediaUrl(viewerItem.drive_file_id, accessToken)
                }
              />
            ) : (
              <Image
                source={resolveMediaImageSource(viewerItem, accessToken)}
                style={{ width: '100%', height: '78%' }}
                contentFit="contain"
                cachePolicy="memory-disk"
              />
            )
          ) : null}
          {viewerUploader ? (
            <View
              style={{
                marginTop: 12,
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.14)',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
                Subido por {viewerUploader}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => setViewerItem(null)}
            style={{
              position: 'absolute',
              top: 48,
              right: 20,
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255,255,255,0.18)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
    </Page>
  );
}
