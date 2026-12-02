import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { FadeSlide, LivePulseDot, ScalePressable } from '../../components/Motion';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { YouTubeClipPlayer } from '../../components/YouTubeClipPlayer';
import { useApp } from '../../lib/app-context';
import {
  daysSince,
  formatDuration,
  formatHours,
  formatTime,
  nextImportantOccurrence,
} from '../../lib/dates';
import {
  dayKeyOf,
  getActiveLocalSession,
  loadMonthLocal,
  loadPendingDetails,
  startLocalSession,
  stopActiveLocalSession,
} from '../../lib/db';
import { getErrorMessage } from '../../lib/errors';
import {
  cancelTimerNotification,
  showTimerNotification,
} from '../../lib/notifications';
import { remainingNoveltyLabel } from '../../lib/song-utils';
import {
  loadSongs,
  pickLatestNoveltySong,
  readCachedSongs,
} from '../../lib/songs';
import { supabase } from '../../lib/supabase';
import { getContrastTextColor } from '../../lib/theme';
import type { LocalSession, SongDedication } from '../../lib/types';
import { updateTimerWidget } from '../../widgets/VelyeliWidget';

export default function DashboardScreen() {
  const router = useRouter();
  const {
    settings,
    users,
    importantDates,
    theme,
    currentUser,
    offlineMode,
    syncing,
    syncError,
    lastSyncedAt,
    timerTick,
    syncNow,
    showToast,
  } = useApp();

  const [active, setActive] = useState<LocalSession | null>(null);
  const [pending, setPending] = useState<LocalSession[]>([]);
  const [monthSessions, setMonthSessions] = useState<LocalSession[]>([]);
  const [songs, setSongs] = useState<SongDedication[]>([]);
  const [justStoppedId, setJustStoppedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const loadLocal = useCallback(async () => {
    const today = new Date();
    const [activeSession, pendingList, monthList, cachedSongs] = await Promise.all([
      getActiveLocalSession(),
      loadPendingDetails(),
      loadMonthLocal(today.getFullYear(), today.getMonth() + 1),
      readCachedSongs(),
    ]);
    setActive(activeSession);
    setPending(pendingList);
    setMonthSessions(monthList);
    if (cachedSongs.length > 0) setSongs(cachedSongs);
  }, []);

  const refreshSongs = useCallback(async () => {
    try {
      const fresh = await loadSongs();
      setSongs(fresh);
    } catch {
      // Silencioso sin conexión; se usa el caché local.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadLocal();
      void refreshSongs();
    }, [loadLocal, refreshSongs]),
  );

  useEffect(() => {
    void loadLocal();
  }, [loadLocal, timerTick, syncing]);

  useEffect(() => {
    const channel = supabase
      .channel('mobile-song-dedications-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'song_dedications' },
        () => {
          void refreshSongs();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refreshSongs]);

  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(
      () => setNow(Date.now()),
      active ? 1000 : 60_000,
    );
    return () => clearInterval(interval);
  }, [active]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow({ notify: true });
      await Promise.all([loadLocal(), refreshSongs()]);
    } finally {
      setRefreshing(false);
    }
  }, [syncNow, loadLocal, refreshSongs]);

  const featuredSong = useMemo(
    () => pickLatestNoveltySong(songs, now),
    [songs, now],
  );

  const elapsedSeconds = useMemo(() => {
    if (!active) return 0;
    return Math.max(
      0,
      Math.floor((now - new Date(active.started_at).getTime()) / 1000),
    );
  }, [active, now]);

  const greetingLabel = useMemo(() => {
    if (!currentUser) return 'Bienvenidos';
    const lower = currentUser.display_name.trim().toLowerCase();
    if (lower.includes('vely') || lower.includes('eli')) {
      return `Bienvenida, ${currentUser.display_name}`;
    }
    if (lower.includes('gama')) {
      return `Bienvenido, ${currentUser.display_name}`;
    }
    return `Hola, ${currentUser.display_name}`;
  }, [currentUser]);

  const activeStartedBy = useMemo(() => {
    if (!active?.created_by) return null;
    return (
      users.find((u) => u.id === active.created_by)?.display_name ?? null
    );
  }, [active, users]);

  const monthStats = useMemo(() => {
    let hours = 0;
    const days = new Set<string>();
    for (const session of monthSessions) {
      days.add(dayKeyOf(session));
      if (session.ended_at) {
        hours +=
          (new Date(session.ended_at).getTime() -
            new Date(session.started_at).getTime()) /
          3_600_000;
      }
    }
    return {
      hours,
      days: days.size,
      sessions: monthSessions.length,
    };
  }, [monthSessions]);

  const upcoming = useMemo(() => {
    const list = importantDates
      .map((item) => nextImportantOccurrence(item))
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.days - b.days);
    return list[0] ?? null;
  }, [importantDates]);

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  const isSynced = Boolean(lastSyncedAt) && !syncError && !offlineMode;

  async function handleToggleTimer() {
    setBusy(true);
    setJustStoppedId(null);
    try {
      if (active) {
        const stopped = await stopActiveLocalSession();
        await cancelTimerNotification();
        await updateTimerWidget();
        setJustStoppedId(stopped?.id ?? null);
      } else {
        const started = await startLocalSession(currentUser?.id ?? null);
        await showTimerNotification(started.started_at);
        await updateTimerWidget();
      }
      await loadLocal();
      void syncNow({ silent: true });
    } catch (toggleError) {
      showToast('error', 'No se pudo actualizar', getErrorMessage(toggleError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page
      contentStyle={{ gap: 18 }}
      refreshing={refreshing}
      onRefresh={() => void handlePullRefresh()}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
          <Pressable onPress={() => router.push('/settings')}>
            <Avatar
              avatarUrl={currentUser?.avatar_url}
              name={currentUser?.display_name}
              size={48}
            />
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 25,
                fontWeight: '800',
                color: onBackground,
                letterSpacing: -0.5,
              }}
            >
              {greetingLabel}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 3.5,
                  backgroundColor: syncing
                    ? theme.primary_color
                    : isSynced
                      ? '#10B981'
                      : '#F59E0B',
                }}
              />
              <Text style={{ fontSize: 12, fontWeight: '600', color: mutedColor }}>
                {syncing
                  ? 'Sincronizando…'
                  : isSynced
                    ? 'Sincronizado'
                    : 'Sin conexión · caché local'}
              </Text>
            </View>
          </View>
        </View>

        <ScalePressable
          onPress={() => router.push('/game')}
          scaleTo={0.94}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 999,
            backgroundColor: theme.surface_color,
            borderWidth: 1.5,
            borderColor: `${theme.primary_color}45`,
            shadowColor: theme.primary_color,
            shadowOpacity: 0.16,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
            elevation: 3,
          }}
        >
          <Ionicons name="game-controller" size={16} color={theme.primary_color} />
          <Text
            style={{
              fontSize: 13,
              fontWeight: '800',
              color: theme.primary_color,
            }}
          >
            Jugar
          </Text>
        </ScalePressable>
      </View>

      {featuredSong ? (
        <FadeSlide delay={30}>
          <View
            style={{
              backgroundColor: theme.surface_color,
              borderRadius: 24,
              padding: 18,
              gap: 12,
              borderWidth: 1.5,
              borderColor: `${theme.primary_color}45`,
              shadowColor: theme.primary_color,
              shadowOpacity: 0.16,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 5,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <View
                style={{
                  backgroundColor: theme.primary_color,
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: 999,
                }}
              >
                <Text style={{ color: onPrimary, fontWeight: '800', fontSize: 12 }}>
                  🎵{' '}
                  {(() => {
                    const author = users.find((u) => u.id === featuredSong.created_by)?.display_name;
                    if (author && featuredSong.created_by && currentUser?.id && featuredSong.created_by !== currentUser.id) {
                      return `${author} te dedicó una canción`;
                    }
                    return author ? `Canción dedicada por ${author}` : 'Nueva canción dedicada';
                  })()}
                </Text>
              </View>
              <Text style={{ color: mutedColor, fontSize: 11, fontWeight: '700' }}>
                {remainingNoveltyLabel(featuredSong, now)}
              </Text>
            </View>

            <Text
              style={{
                fontSize: 19,
                fontWeight: '800',
                color: onSurface,
                lineHeight: 25,
              }}
            >
              “{featuredSong.message}”
            </Text>

            {featuredSong.song_title ? (
              <Text style={{ color: mutedColor, fontSize: 13, fontWeight: '600', marginTop: -6 }}>
                {featuredSong.song_title}
              </Text>
            ) : null}

            <YouTubeClipPlayer
              videoId={featuredSong.youtube_video_id}
              startSeconds={featuredSong.start_seconds}
              endSeconds={featuredSong.end_seconds}
              mode="dedication"
              theme={theme}
            />

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              {featuredSong.spotify_url ? (
                <Pressable onPress={() => void Linking.openURL(featuredSong.spotify_url!)}>
                  <Text style={{ color: '#1DB954', fontWeight: '800', fontSize: 12 }}>
                    Abrir en Spotify ↗
                  </Text>
                </Pressable>
              ) : <View />}
              <Pressable onPress={() => router.push('/songs')}>
                <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 12 }}>
                  Ver mixtape o dedicar otra →
                </Text>
              </Pressable>
            </View>
          </View>
        </FadeSlide>
      ) : null}

      <FadeSlide delay={50}>
        <View
          style={{
            backgroundColor: theme.primary_color,
            borderRadius: 26,
            padding: 22,
            gap: 14,
            shadowColor: theme.primary_color,
            shadowOpacity: 0.32,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 10 },
            elevation: 8,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {active ? <LivePulseDot color={onPrimary} /> : null}
              <Text
                style={{
                  color: onPrimary,
                  opacity: 0.92,
                  fontSize: 13,
                  fontWeight: '700',
                }}
              >
                {active ? 'Tiempo juntos en vivo' : 'Cronómetro de pareja'}
              </Text>
            </View>
            {active ? (
              <View
                style={{
                  backgroundColor: 'rgba(255,255,255,0.22)',
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{
                    color: onPrimary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {activeStartedBy
                    ? `Por ${activeStartedBy} · ${formatTime(active.started_at)}`
                    : `Inicio ${formatTime(active.started_at)}`}
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            style={{
              fontSize: 44,
              fontWeight: '800',
              color: onPrimary,
              fontVariant: ['tabular-nums'],
              letterSpacing: -1,
            }}
          >
            {active ? formatDuration(elapsedSeconds) : '00:00:00'}
          </Text>

          <Text style={{ color: onPrimary, opacity: 0.9, fontSize: 14 }}>
            {active
              ? 'También puedes detenerlo desde la notificación o el widget.'
              : 'Un toque inicia el contador incluso sin conexión a internet.'}
          </Text>

          <ScalePressable
            onPress={() => void handleToggleTimer()}
            disabled={busy}
            scaleTo={0.96}
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              paddingVertical: 15,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 8,
              opacity: busy ? 0.65 : 1,
              shadowColor: '#0F172A',
              shadowOpacity: 0.14,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 3,
            }}
          >
            <Ionicons
              name={active ? 'stop-circle' : 'play-circle'}
              size={22}
              color={theme.primary_color}
            />
            <Text
              style={{
                color: theme.primary_color,
                fontSize: 16,
                fontWeight: '800',
              }}
            >
              {busy
                ? 'Actualizando…'
                : active
                  ? 'Detener cronómetro'
                  : 'Iniciar tiempo juntos'}
            </Text>
          </ScalePressable>
        </View>
      </FadeSlide>

      {justStoppedId ? (
        <Pressable
          onPress={() => router.push(`/session/${justStoppedId}`)}
          style={{
            backgroundColor: theme.surface_color,
            borderRadius: 16,
            padding: 16,
            borderWidth: 1.5,
            borderColor: theme.primary_color,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '800', color: onSurface, fontSize: 15 }}>
              Sesión guardada
            </Text>
            <Text style={{ color: mutedColor, fontSize: 13 }}>
              Toca aquí para elegir categoría, notas y fotos.
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.primary_color}
          />
        </Pressable>
      ) : null}

      {pending.length > 0 ? (
        <View
          style={{
            backgroundColor: theme.surface_color,
            borderRadius: 18,
            padding: 16,
            gap: 10,
            borderWidth: 1,
            borderColor: '#FDE68A',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text style={{ fontWeight: '800', color: onSurface, fontSize: 15 }}>
              Por completar ({pending.length})
            </Text>
            <Ionicons name="sparkles" size={16} color={theme.primary_color} />
          </View>
          {pending.slice(0, 3).map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push(`/session/${item.id}`)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 8,
                borderTopWidth: 1,
                borderTopColor: '#F3F4F6',
              }}
            >
              <View style={{ gap: 2 }}>
                <Text style={{ fontWeight: '700', color: onSurface }}>
                  {item.title || item.category_name || 'Salida sin detalles'}
                </Text>
                <Text style={{ fontSize: 12, color: mutedColor }}>
                  {dayKeyOf(item)} · {formatTime(item.started_at)}
                  {item.ended_at ? ` – ${formatTime(item.ended_at)}` : ''}
                </Text>
              </View>
              <Text
                style={{
                  color: theme.primary_color,
                  fontWeight: '700',
                  fontSize: 13,
                }}
              >
                Completar ›
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <StatCard
          label="Desde que nos conocimos"
          value={String(daysSince(settings?.first_met_date ?? null))}
          unit="días"
          surface={theme.surface_color}
          textColor={onSurface}
          mutedColor={mutedColor}
          accent={theme.primary_color}
        />
        <StatCard
          label="Siendo novios"
          value={String(daysSince(settings?.relationship_start_date ?? null))}
          unit="días"
          surface={theme.surface_color}
          textColor={onSurface}
          mutedColor={mutedColor}
          accent={theme.primary_color}
        />
        <StatCard
          label="Horas este mes"
          value={formatHours(monthStats.hours)}
          unit={`${monthStats.sessions} salidas`}
          surface={theme.surface_color}
          textColor={onSurface}
          mutedColor={mutedColor}
          accent={theme.primary_color}
        />
        <StatCard
          label="Días juntos este mes"
          value={String(monthStats.days)}
          unit="días"
          surface={theme.surface_color}
          textColor={onSurface}
          mutedColor={mutedColor}
          accent={theme.primary_color}
        />
      </View>

      <View
        style={{
          backgroundColor: theme.surface_color,
          borderRadius: 20,
          padding: 16,
          gap: 10,
          borderWidth: 1,
          borderColor: 'rgba(15, 23, 42, 0.06)',
        }}
      >
        <Text style={{ fontWeight: '800', color: onSurface, fontSize: 16 }}>
          Próximo momento
        </Text>
        {upcoming ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: upcoming.color_hex,
              }}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: onSurface, fontSize: 15 }}>
                {upcoming.title}
              </Text>
              <Text style={{ color: mutedColor, fontSize: 13 }}>
                {upcoming.isToday ? '¡Es hoy!' : upcoming.label}
              </Text>
            </View>
            <View
              style={{
                backgroundColor: upcoming.isToday
                  ? theme.primary_color
                  : theme.background_color,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
              }}
            >
              <Text
                style={{
                  fontWeight: '800',
                  fontSize: 13,
                  color: upcoming.isToday ? onPrimary : theme.primary_color,
                }}
              >
                {upcoming.isToday ? 'Hoy' : `${upcoming.days}d`}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={{ color: mutedColor, fontSize: 13 }}>
            Aún no hay fechas importantes registradas.
          </Text>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <ScalePressable
          onPress={() => router.push('/drawings')}
          scaleTo={0.96}
          style={{
            flex: 1,
            backgroundColor: theme.surface_color,
            borderRadius: 18,
            paddingVertical: 14,
            paddingHorizontal: 12,
            borderWidth: 1.5,
            borderColor: `${theme.primary_color}30`,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="color-palette" size={18} color={theme.primary_color} />
          <Text style={{ color: onSurface, fontWeight: '800', fontSize: 14 }}>
            Dibujar juntos
          </Text>
        </ScalePressable>

        <ScalePressable
          onPress={() => router.push('/songs')}
          scaleTo={0.96}
          style={{
            flex: 1,
            backgroundColor: theme.surface_color,
            borderRadius: 18,
            paddingVertical: 14,
            paddingHorizontal: 12,
            borderWidth: 1.5,
            borderColor: `${theme.primary_color}30`,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="musical-notes" size={18} color={theme.primary_color} />
          <Text style={{ color: onSurface, fontWeight: '800', fontSize: 14 }}>
            Canciones
          </Text>
        </ScalePressable>
      </View>

      <PrimaryButton
        label="Registrar salida manual"
        variant="outline"
        onPress={() => router.push('/session/new')}
      />
    </Page>
  );
}

function StatCard({
  label,
  value,
  unit,
  surface,
  textColor,
  mutedColor,
  accent,
}: {
  label: string;
  value: string;
  unit: string;
  surface: string;
  textColor: string;
  mutedColor: string;
  accent: string;
}) {
  return (
    <FadeSlide
      delay={120}
      style={{
        width: '48%',
        flexGrow: 1,
        backgroundColor: surface,
        borderRadius: 20,
        padding: 16,
        gap: 4,
        borderWidth: 1,
        borderColor: 'rgba(15, 23, 42, 0.06)',
        shadowColor: '#0F172A',
        shadowOpacity: 0.06,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '600' }}>
        {label}
      </Text>
      <Text style={{ color: accent, fontSize: 26, fontWeight: '800' }}>
        {value}
      </Text>
      <Text style={{ color: textColor, opacity: 0.7, fontSize: 12 }}>
        {unit}
      </Text>
    </FadeSlide>
  );
}
