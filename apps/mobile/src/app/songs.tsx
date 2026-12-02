import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Page } from '../components/Page';
import { PrimaryButton } from '../components/PrimaryButton';
import {
  YouTubeClipPlayer,
  type YouTubeClipPlayerHandle,
} from '../components/YouTubeClipPlayer';
import { useApp } from '../lib/app-context';
import { getErrorMessage } from '../lib/errors';
import {
  extractYouTubeInfo,
  formatClipRange,
  formatTimestamp,
  isRecentSongDedication,
  isValidSpotifyUrl,
  normalizeSpotifyUrl,
  parseTimestamp,
  remainingNoveltyLabel,
  validateSongClip,
  youtubeThumbnailUrl,
} from '../lib/song-utils';
import {
  createSongDedication,
  loadSongs,
  readCachedSongs,
  softDeleteSongDedication,
} from '../lib/songs';
import { getContrastTextColor } from '../lib/theme';
import type { SongDedication } from '../lib/types';

export default function SongsScreen() {
  const router = useRouter();
  const { theme, users, currentUser, confirm, showToast } = useApp();

  const previewRef = useRef<YouTubeClipPlayerHandle | null>(null);
  const lastVideoIdRef = useRef('');

  const [songs, setSongs] = useState<SongDedication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [message, setMessage] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [songTitle, setSongTitle] = useState('');
  const [startText, setStartText] = useState('0:00');
  const [endText, setEndText] = useState('');
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [previewEmbedError, setPreviewEmbedError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedSongId, setExpandedSongId] = useState<string | null>(null);

  const refreshSongs = useCallback(async () => {
    try {
      const cached = await readCachedSongs();
      if (cached.length > 0) setSongs(cached);
      const fresh = await loadSongs();
      setSongs(fresh);
    } catch {
      // Silencioso si no hay conexión y ya había caché.
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshSongs();
    }, [refreshSongs]),
  );

  const parsedYoutube = useMemo(() => extractYouTubeInfo(youtubeUrl), [youtubeUrl]);
  const parsedStart = useMemo(() => parseTimestamp(startText), [startText]);
  const parsedEnd = useMemo(() => {
    const raw = endText.trim();
    if (!raw) return null;
    const parsed = parseTimestamp(raw);
    return parsed === null ? Number.NaN : parsed;
  }, [endText]);

  const clipValidation = useMemo(
    () =>
      validateSongClip({
        startSeconds: parsedStart,
        endSeconds: parsedEnd,
        videoDurationSeconds: videoDuration,
      }),
    [parsedStart, parsedEnd, videoDuration],
  );

  const spotifyValid = useMemo(() => isValidSpotifyUrl(spotifyUrl), [spotifyUrl]);

  const canSubmit = Boolean(
    !saving &&
      message.trim() &&
      parsedYoutube &&
      !previewEmbedError &&
      clipValidation.valid &&
      spotifyValid,
  );

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  function handleYoutubeUrlChange(value: string) {
    setYoutubeUrl(value);
    const parsed = extractYouTubeInfo(value);
    const nextId = parsed?.videoId ?? '';
    if (nextId !== lastVideoIdRef.current) {
      lastVideoIdRef.current = nextId;
      setVideoDuration(null);
      setPreviewEmbedError(null);
      setSongTitle('');
      if (parsed?.initialStartSeconds !== null && parsed?.initialStartSeconds !== undefined) {
        setStartText(formatTimestamp(parsed.initialStartSeconds));
      } else {
        setStartText('0:00');
      }
      setEndText('');
    }
  }

  function nudgeStart(delta: number) {
    const current = parsedStart ?? 0;
    const max = videoDuration ? Math.max(0, videoDuration - 1) : Number.MAX_SAFE_INTEGER;
    setStartText(formatTimestamp(Math.max(0, Math.min(max, current + delta))));
  }

  function nudgeEnd(delta: number) {
    const start = parsedStart ?? 0;
    const base =
      parsedEnd !== null && Number.isFinite(parsedEnd) ? parsedEnd : start + 30;
    const max = videoDuration ?? Number.MAX_SAFE_INTEGER;
    setEndText(formatTimestamp(Math.max(0, Math.min(max, base + delta))));
  }

  function applyClipLength(seconds: number) {
    const start = parsedStart ?? 0;
    const target = start + seconds;
    const clamped = videoDuration !== null ? Math.min(videoDuration, target) : target;
    setEndText(formatTimestamp(clamped));
  }

  function markStartFromPlayer() {
    const sec = Math.max(0, Math.floor(previewRef.current?.getCurrentTime() ?? 0));
    setStartText(formatTimestamp(sec));
  }

  function markEndFromPlayer() {
    const sec = Math.max(1, Math.floor(previewRef.current?.getCurrentTime() ?? 0));
    setEndText(formatTimestamp(sec));
  }

  function testClip() {
    if (!clipValidation.valid) return;
    previewRef.current?.playClip(
      clipValidation.normalizedStart,
      clipValidation.normalizedEnd,
    );
  }

  async function handleSubmit() {
    if (!canSubmit || !parsedYoutube) return;
    setSaving(true);
    try {
      const created = await createSongDedication(
        {
          youtube_video_id: parsedYoutube.videoId,
          youtube_url: youtubeUrl.trim(),
          song_title: songTitle.trim() || null,
          message: message.trim(),
          start_seconds: clipValidation.normalizedStart,
          end_seconds: clipValidation.normalizedEnd,
          video_duration_seconds: videoDuration,
          spotify_url: normalizeSpotifyUrl(spotifyUrl),
        },
        currentUser?.id ?? null,
      );
      setSongs((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setMessage('');
      setYoutubeUrl('');
      setSongTitle('');
      setStartText('0:00');
      setEndText('');
      setSpotifyUrl('');
      setVideoDuration(null);
      setPreviewEmbedError(null);
      lastVideoIdRef.current = '';
      showToast(
        'success',
        'Canción dedicada 💕',
        'Aparecerá en grande en el Inicio durante 24 horas.',
      );
    } catch (err) {
      showToast('error', 'No se pudo guardar', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(song: SongDedication) {
    const ok = await confirm({
      title: '¿Eliminar esta dedicatoria?',
      message: `Se quitará «${song.song_title || song.message}» de su mixtape.`,
      warning: 'Si todavía estaba visible en el Inicio, también dejará de aparecer ahí.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      if (expandedSongId === song.id) setExpandedSongId(null);
      await softDeleteSongDedication(song.id);
      setSongs((prev) => prev.filter((item) => item.id !== song.id));
      showToast('info', 'Dedicatoria eliminada');
    } catch (err) {
      showToast('error', 'No se pudo eliminar', getErrorMessage(err));
    }
  }

  function authorName(userId: string | null): string {
    return users.find((u) => u.id === userId)?.display_name ?? 'Pareja';
  }

  return (
    <Page
      contentStyle={{ gap: 16 }}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void refreshSongs().finally(() => setRefreshing(false));
      }}
    >
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={18} color={theme.primary_color} />
          <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 14 }}>
            Inicio
          </Text>
        </Pressable>
        <Text style={[styles.title, { color: onBackground }]}>
          Canciones dedicadas
        </Text>
        <Text style={{ color: mutedColor, fontSize: 13 }}>
          Dedica un pedacito exacto de YouTube; aparece en grande en el Inicio por 24 horas.
        </Text>
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surface_color,
            borderColor: `${theme.primary_color}22`,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: onSurface }]}>
          Dedicar una canción
        </Text>

        <View style={styles.field}>
          <Text style={[styles.label, { color: onSurface }]}>
            Mensaje arriba de la tarjeta
          </Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            maxLength={240}
            multiline
            placeholder="Ej. Esta parte siempre me recuerda a ti 💕"
            placeholderTextColor={mutedColor}
            style={[
              styles.input,
              styles.textarea,
              {
                color: onSurface,
                borderColor: `${theme.primary_color}30`,
                backgroundColor: theme.background_color,
              },
            ]}
          />
          <Text style={[styles.counter, { color: mutedColor }]}>
            {message.trim().length}/240
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: onSurface }]}>
            Enlace de YouTube
          </Text>
          <TextInput
            value={youtubeUrl}
            onChangeText={handleYoutubeUrlChange}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://youtu.be/... o https://www.youtube.com/watch?v=..."
            placeholderTextColor={mutedColor}
            style={[
              styles.input,
              {
                color: onSurface,
                borderColor: `${theme.primary_color}30`,
                backgroundColor: theme.background_color,
              },
            ]}
          />
          {youtubeUrl.trim() && !parsedYoutube ? (
            <Text style={styles.errorText}>
              No reconocemos ese enlace de YouTube. Usa un link de youtube.com, music.youtube.com o youtu.be.
            </Text>
          ) : null}
        </View>

        {parsedYoutube ? (
          <View style={{ gap: 10 }}>
            <YouTubeClipPlayer
              ref={previewRef}
              videoId={parsedYoutube.videoId}
              mode="preview"
              theme={theme}
              onVideoReady={(meta) => {
                setPreviewEmbedError(null);
                if (meta.duration > 0) setVideoDuration(meta.duration);
                if (meta.title && !songTitle.trim()) setSongTitle(meta.title);
              }}
              onEmbedError={(err) => setPreviewEmbedError(err)}
            />

            {previewEmbedError ? (
              <View style={styles.alertError}>
                <Text style={styles.errorText}>{previewEmbedError}</Text>
              </View>
            ) : (
              <View style={styles.rowWrap}>
                <Pressable
                  onPress={markStartFromPlayer}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: `${theme.primary_color}18`,
                      borderColor: `${theme.primary_color}35`,
                    },
                  ]}
                >
                  <Text style={{ color: onSurface, fontWeight: '700', fontSize: 12 }}>
                    ⏱ Marcar inicio aquí
                  </Text>
                </Pressable>
                <Pressable
                  onPress={markEndFromPlayer}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: `${theme.primary_color}18`,
                      borderColor: `${theme.primary_color}35`,
                    },
                  ]}
                >
                  <Text style={{ color: onSurface, fontWeight: '700', fontSize: 12 }}>
                    ⏱ Marcar fin aquí
                  </Text>
                </Pressable>
                <Pressable
                  disabled={!clipValidation.valid}
                  onPress={testClip}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: theme.primary_color,
                      borderColor: 'transparent',
                      opacity: clipValidation.valid ? 1 : 0.45,
                    },
                  ]}
                >
                  <Text style={{ color: onPrimary, fontWeight: '800', fontSize: 12 }}>
                    ▶ Probar pedacito
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={[styles.label, { color: onSurface }]}>
            Nombre de la canción (opcional)
          </Text>
          <TextInput
            value={songTitle}
            onChangeText={setSongTitle}
            maxLength={140}
            placeholder="Se llena automático si YouTube lo detecta"
            placeholderTextColor={mutedColor}
            style={[
              styles.input,
              {
                color: onSurface,
                borderColor: `${theme.primary_color}30`,
                backgroundColor: theme.background_color,
              },
            ]}
          />
        </View>

        <View style={styles.timeRow}>
          <View style={[styles.field, { flex: 1 }]}>
            <Text style={[styles.label, { color: onSurface }]}>Inicio (mm:ss)</Text>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => nudgeStart(-1)}
                style={[
                  styles.stepBtn,
                  {
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: `${theme.primary_color}14`,
                  },
                ]}
              >
                <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                  −1s
                </Text>
              </Pressable>
              <TextInput
                value={startText}
                onChangeText={setStartText}
                placeholder="0:00"
                placeholderTextColor={mutedColor}
                style={[
                  styles.input,
                  styles.timeInput,
                  {
                    color: onSurface,
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: theme.background_color,
                  },
                ]}
              />
              <Pressable
                onPress={() => nudgeStart(1)}
                style={[
                  styles.stepBtn,
                  {
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: `${theme.primary_color}14`,
                  },
                ]}
              >
                <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                  +1s
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.field, { flex: 1 }]}>
            <Text style={[styles.label, { color: onSurface }]}>Fin (opcional)</Text>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => nudgeEnd(-1)}
                style={[
                  styles.stepBtn,
                  {
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: `${theme.primary_color}14`,
                  },
                ]}
              >
                <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                  −1s
                </Text>
              </Pressable>
              <TextInput
                value={endText}
                onChangeText={setEndText}
                placeholder="1:42"
                placeholderTextColor={mutedColor}
                style={[
                  styles.input,
                  styles.timeInput,
                  {
                    color: onSurface,
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: theme.background_color,
                  },
                ]}
              />
              <Pressable
                onPress={() => nudgeEnd(1)}
                style={[
                  styles.stepBtn,
                  {
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: `${theme.primary_color}14`,
                  },
                ]}
              >
                <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                  +1s
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.rowWrap}>
          {[15, 30, 45].map((sec) => (
            <Pressable
              key={sec}
              onPress={() => applyClipLength(sec)}
              style={[
                styles.miniChip,
                {
                  backgroundColor: `${theme.primary_color}16`,
                  borderColor: `${theme.primary_color}30`,
                },
              ]}
            >
              <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                +{sec}s
              </Text>
            </Pressable>
          ))}
          {endText.trim() ? (
            <Pressable
              onPress={() => setEndText('')}
              style={[
                styles.miniChip,
                { borderColor: `${theme.primary_color}25` },
              ]}
            >
              <Text style={{ color: mutedColor, fontWeight: '700', fontSize: 12 }}>
                Hasta el final
              </Text>
            </Pressable>
          ) : null}
        </View>

        {clipValidation.error ? (
          <View style={styles.alertError}>
            <Text style={styles.errorText}>{clipValidation.error}</Text>
          </View>
        ) : parsedYoutube ? (
          <View
            style={[
              styles.alertOk,
              {
                backgroundColor: `${theme.primary_color}14`,
                borderColor: `${theme.primary_color}30`,
              },
            ]}
          >
            <Text style={{ color: onSurface, fontSize: 12, fontWeight: '700' }}>
              Fragmento listo:{' '}
              {formatClipRange(
                clipValidation.normalizedStart,
                clipValidation.normalizedEnd,
              )}
              {videoDuration ? ` · Video: ${formatTimestamp(videoDuration)}` : ''}
            </Text>
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={[styles.label, { color: onSurface }]}>
            Enlace de Spotify (opcional)
          </Text>
          <TextInput
            value={spotifyUrl}
            onChangeText={setSpotifyUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://open.spotify.com/track/..."
            placeholderTextColor={mutedColor}
            style={[
              styles.input,
              {
                color: onSurface,
                borderColor: `${theme.primary_color}30`,
                backgroundColor: theme.background_color,
              },
            ]}
          />
          {!spotifyValid ? (
            <Text style={styles.errorText}>
              Pega un enlace válido de open.spotify.com o déjalo vacío.
            </Text>
          ) : null}
        </View>

        <PrimaryButton
          label={saving ? 'Guardando dedicatoria…' : 'Dedicar canción 💕'}
          disabled={!canSubmit}
          onPress={() => void handleSubmit()}
        />
      </View>

      <View style={styles.historyHead}>
        <Text style={[styles.sectionTitle, { color: onBackground }]}>
          Nuestro mixtape
        </Text>
        <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>
          {songs.length} canción(es)
        </Text>
      </View>

      {loading && songs.length === 0 ? (
        <Text style={{ color: mutedColor, textAlign: 'center', padding: 14 }}>
          Cargando canciones…
        </Text>
      ) : songs.length === 0 ? (
        <Text style={{ color: mutedColor, textAlign: 'center', padding: 14 }}>
          Aún no han dedicado canciones. Estrena la primera arriba.
        </Text>
      ) : (
        <View style={{ gap: 14 }}>
          {songs.map((song) => {
            const recent = isRecentSongDedication(song);
            const expanded = expandedSongId === song.id;
            return (
              <View
                key={song.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.surface_color,
                    borderColor: recent
                      ? `${theme.primary_color}65`
                      : `${theme.primary_color}18`,
                  },
                ]}
              >
                <View style={styles.songTop}>
                  <Text
                    style={{
                      color: theme.primary_color,
                      fontWeight: '800',
                      fontSize: 12,
                    }}
                  >
                    De {authorName(song.created_by)}
                  </Text>
                  <Text style={{ color: mutedColor, fontSize: 12 }}>
                    {new Date(song.created_at).toLocaleDateString('es-MX', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </Text>
                  {recent ? (
                    <View
                      style={[
                        styles.freshBadge,
                        { backgroundColor: `${theme.primary_color}20` },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.primary_color,
                          fontWeight: '800',
                          fontSize: 11,
                        }}
                      >
                        ✨ {remainingNoveltyLabel(song)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={[styles.songMsg, { color: onSurface }]}>
                  “{song.message}”
                </Text>

                <View style={styles.songInfo}>
                  <Text
                    style={{ color: onSurface, fontWeight: '700', fontSize: 13, flex: 1 }}
                  >
                    {song.song_title || 'Canción de YouTube'}
                  </Text>
                  <View
                    style={[
                      styles.rangeBadge,
                      { backgroundColor: `${theme.primary_color}16` },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.primary_color,
                        fontWeight: '800',
                        fontSize: 11,
                      }}
                    >
                      {formatClipRange(song.start_seconds, song.end_seconds)}
                    </Text>
                  </View>
                </View>

                {expanded ? (
                  <YouTubeClipPlayer
                    videoId={song.youtube_video_id}
                    startSeconds={song.start_seconds}
                    endSeconds={song.end_seconds}
                    mode="dedication"
                    theme={theme}
                  />
                ) : (
                  <Pressable
                    onPress={() => setExpandedSongId(song.id)}
                    style={styles.thumbLaunch}
                  >
                    <Image
                      source={{ uri: youtubeThumbnailUrl(song.youtube_video_id) }}
                      style={styles.thumbImg}
                      contentFit="cover"
                    />
                    <View style={styles.thumbShade} />
                    <View
                      style={[
                        styles.playPill,
                        { backgroundColor: theme.primary_color },
                      ]}
                    >
                      <Ionicons name="play" size={14} color={onPrimary} />
                      <Text
                        style={{ color: onPrimary, fontWeight: '800', fontSize: 13 }}
                      >
                        Escuchar pedacito
                      </Text>
                    </View>
                  </Pressable>
                )}

                <View style={styles.songFoot}>
                  {song.spotify_url ? (
                    <Pressable
                      onPress={() => void Linking.openURL(song.spotify_url!)}
                    >
                      <Text style={{ color: '#1DB954', fontWeight: '800', fontSize: 12 }}>
                        Abrir en Spotify ↗
                      </Text>
                    </Pressable>
                  ) : null}
                  {expanded ? (
                    <Pressable onPress={() => setExpandedSongId(null)}>
                      <Text style={{ color: mutedColor, fontWeight: '700', fontSize: 12 }}>
                        Cerrar
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void handleDelete(song)}
                    style={{ marginLeft: 'auto' }}
                  >
                    <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 12 }}>
                      Eliminar
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  card: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
    borderWidth: 1,
  },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700', opacity: 0.85 },
  input: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textarea: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  counter: { fontSize: 11, textAlign: 'right' },
  errorText: { color: '#DC2626', fontSize: 12, fontWeight: '600' },
  alertError: {
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
    borderColor: 'rgba(220, 38, 38, 0.25)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  alertOk: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  miniChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  timeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stepBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  timeInput: {
    flex: 1,
    textAlign: 'center',
    paddingHorizontal: 4,
    fontVariant: ['tabular-nums'],
  },
  historyHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  songTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  freshBadge: {
    marginLeft: 'auto',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  songMsg: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  songInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rangeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  thumbLaunch: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#141218',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    ...StyleSheet.absoluteFill,
  },
  thumbShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  songFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
});
