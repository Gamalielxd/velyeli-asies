import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageSource } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FadeSlide } from '../../components/Motion';
import { Page } from '../../components/Page';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useApp } from '../../lib/app-context';
import {
  dateKey,
  formatDuration,
  formatHours,
  formatTime,
  monthName,
  parseDateKey,
} from '../../lib/dates';
import {
  dayKeyOf,
  loadFirstLocalImagesForSessions,
  loadMonthLocal,
} from '../../lib/db';
import { resolveCategoryIcon, type IoniconName } from '../../lib/icons';
import { resolveMediaImageSource } from '../../lib/media';
import { getContrastTextColor } from '../../lib/theme';
import type { LocalMediaItem, LocalSession } from '../../lib/types';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

interface CalendarMarker {
  color: string;
  icon: IoniconName;
}

interface CalendarCell {
  day: number;
  key: string | null;
  isToday: boolean;
  markers: CalendarMarker[];
  hasEvent: boolean;
  photoSource: ImageSource | null;
}

export default function CalendarScreen() {
  const router = useRouter();
  const {
    categories,
    importantDates,
    users,
    theme,
    accessToken,
    syncing,
    timerTick,
    syncNow,
  } = useApp();

  const today = useMemo(() => new Date(), []);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [selectedKey, setSelectedKey] = useState(() => dateKey(new Date()));
  const [sessions, setSessions] = useState<LocalSession[]>([]);
  const [sessionPhotos, setSessionPhotos] = useState<
    Record<string, Pick<LocalMediaItem, 'drive_file_id' | 'local_uri'>>
  >({});
  const [refreshing, setRefreshing] = useState(false);

  const loadMonth = useCallback(async () => {
    const rows = await loadMonthLocal(year, month);
    setSessions(rows);
    const covers = await loadFirstLocalImagesForSessions(rows.map((r) => r.id));
    setSessionPhotos(covers);
  }, [year, month]);

  useFocusEffect(
    useCallback(() => {
      void loadMonth();
    }, [loadMonth]),
  );

  useEffect(() => {
    void loadMonth();
  }, [loadMonth, syncing, timerTick]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow({ notify: true });
      await loadMonth();
    } finally {
      setRefreshing(false);
    }
  }, [syncNow, loadMonth]);

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, LocalSession[]>();
    for (const session of sessions) {
      const key = dayKeyOf(session);
      const bucket = map.get(key) ?? [];
      bucket.push(session);
      map.set(key, bucket);
    }
    return map;
  }, [sessions]);

  const monthHours = useMemo(
    () =>
      sessions.reduce((acc, session) => {
        if (!session.ended_at) return acc;
        return (
          acc +
          (new Date(session.ended_at).getTime() -
            new Date(session.started_at).getTime()) /
            3_600_000
        );
      }, 0),
    [sessions],
  );

  const cells = useMemo<CalendarCell[]>(() => {
    const first = new Date(year, month - 1, 1);
    const last = new Date(year, month, 0);
    const eventKeys = new Set<string>();
    for (const item of importantDates) {
      if (item.date_type === 'ONE_TIME') {
        eventKeys.add(item.event_date.slice(0, 10));
      } else if (item.date_type === 'RECURRING_REMINDER') {
        if (item.recurrence_day_of_month) {
          const clamped = Math.min(item.recurrence_day_of_month, last.getDate());
          eventKeys.add(dateKey(new Date(year, month - 1, clamped)));
        } else if (item.recurrence_interval_days) {
          const step = item.recurrence_interval_days;
          const base = item.last_completed_at
            ? new Date(item.last_completed_at)
            : parseDateKey(item.event_date.slice(0, 10));
          const cursor = new Date(
            base.getFullYear(),
            base.getMonth(),
            base.getDate(),
          );
          if (item.last_completed_at) {
            cursor.setDate(cursor.getDate() + step);
          }
          if (cursor < first) {
            const diffDays = Math.floor(
              (Date.UTC(first.getFullYear(), first.getMonth(), first.getDate()) -
                Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())) /
                86_400_000,
            );
            cursor.setDate(cursor.getDate() + Math.ceil(diffDays / step) * step);
          }
          while (cursor <= last) {
            if (cursor >= first) eventKeys.add(dateKey(cursor));
            cursor.setDate(cursor.getDate() + step);
          }
        }
      } else {
        const parsed = parseDateKey(item.event_date.slice(0, 10));
        eventKeys.add(dateKey(new Date(year, parsed.getMonth(), parsed.getDate())));
      }
    }

    const mondayOffset = (first.getDay() + 6) % 7;
    const totalCells = Math.ceil((mondayOffset + last.getDate()) / 7) * 7;
    const todayKey = dateKey(new Date());

    const grid: CalendarCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dayNumber = i - mondayOffset + 1;
      const inMonth = dayNumber >= 1 && dayNumber <= last.getDate();
      if (!inMonth) {
        grid.push({
          day: 0,
          key: null,
          isToday: false,
          markers: [],
          hasEvent: false,
          photoSource: null,
        });
        continue;
      }

      const key = dateKey(new Date(year, month - 1, dayNumber));
      const markers: CalendarMarker[] = [];
      let photoSource: ImageSource | null = null;
      for (const session of sessionsByDay.get(key) ?? []) {
        const color = session.category_color ?? '#94A3B8';
        const icon = resolveCategoryIcon(session.category_icon);
        if (!markers.some((m) => m.color === color && m.icon === icon)) {
          markers.push({ color, icon });
        }
        if (!photoSource) {
          const cover = sessionPhotos[session.id];
          if (cover) {
            photoSource = resolveMediaImageSource(cover, accessToken);
          }
        }
      }

      grid.push({
        day: dayNumber,
        key,
        isToday: key === todayKey,
        markers: markers.slice(0, 3),
        hasEvent: eventKeys.has(key),
        photoSource,
      });
    }
    return grid;
  }, [year, month, sessionsByDay, importantDates, sessionPhotos, accessToken]);

  const selectedSessions = useMemo(
    () => sessionsByDay.get(selectedKey) ?? [],
    [sessionsByDay, selectedKey],
  );

  const selectedHours = useMemo(
    () =>
      selectedSessions.reduce((acc, session) => {
        if (!session.ended_at) return acc;
        return (
          acc +
          (new Date(session.ended_at).getTime() -
            new Date(session.started_at).getTime()) /
            3_600_000
        );
      }, 0),
    [selectedSessions],
  );

  const selectedLabel = useMemo(() => {
    const parsed = parseDateKey(selectedKey);
    return parsed.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }, [selectedKey]);

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  function moveMonth(delta: number) {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
    setSelectedKey(dateKey(next));
  }

  return (
    <Page
      contentStyle={{ gap: 18 }}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View>
          <Text
            style={{
              fontSize: 28,
              fontWeight: '800',
              color: onBackground,
              letterSpacing: -0.5,
            }}
          >
            Calendario
          </Text>
          <Text style={{ color: mutedColor, fontSize: 13 }}>
            {formatHours(monthHours)} · {sessions.length} salida(s) este mes
          </Text>
        </View>
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/session/[id]',
              params: { id: 'new', date: selectedKey },
            })
          }
          style={{
            backgroundColor: theme.primary_color,
            borderRadius: 999,
            paddingHorizontal: 14,
            paddingVertical: 9,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <Ionicons name="add" size={18} color={onPrimary} />
          <Text style={{ color: onPrimary, fontWeight: '700', fontSize: 13 }}>
            Salida
          </Text>
        </Pressable>
      </View>

      <FadeSlide delay={40}>
        <View
          style={{
            backgroundColor: theme.surface_color,
            borderRadius: 22,
            padding: 16,
            gap: 14,
            borderWidth: 1,
            borderColor: 'rgba(15, 23, 42, 0.06)',
            shadowColor: '#0F172A',
            shadowOpacity: 0.06,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 3,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Pressable
              onPress={() => moveMonth(-1)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.background_color,
              }}
            >
              <Ionicons name="chevron-back" size={20} color={theme.primary_color} />
            </Pressable>

            <Text style={{ fontSize: 18, fontWeight: '800', color: onSurface }}>
              {monthName(month)} {year}
            </Text>

            <Pressable
              onPress={() => moveMonth(1)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.background_color,
              }}
            >
              <Ionicons
                name="chevron-forward"
                size={20}
                color={theme.primary_color}
              />
            </Pressable>
          </View>

          <View style={{ flexDirection: 'row' }}>
            {WEEKDAYS.map((label, index) => (
              <Text
                key={`${label}-${index}`}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 12,
                  fontWeight: '700',
                  color: mutedColor,
                }}
              >
                {label}
              </Text>
            ))}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {cells.map((cell, index) => {
              if (!cell.key) {
                return (
                  <View
                    key={`empty-${index}`}
                    style={{ width: '14.2857%', height: 58, padding: 2 }}
                  />
                );
              }

              const isSelected = cell.key === selectedKey;
              const hasPhoto = Boolean(cell.photoSource);
              return (
                <View
                  key={cell.key}
                  style={{ width: '14.2857%', height: 58, padding: 2 }}
                >
                  <Pressable
                    onPress={() => setSelectedKey(cell.key!)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 13,
                      overflow: 'hidden',
                      backgroundColor: hasPhoto
                        ? '#0F172A'
                        : isSelected
                          ? theme.primary_color
                          : cell.isToday
                            ? theme.background_color
                            : 'transparent',
                      borderWidth: isSelected ? 2.5 : cell.isToday ? 1.5 : 0,
                      borderColor: theme.primary_color,
                      gap: 3,
                    }}
                  >
                    {cell.photoSource ? (
                      <>
                        <Image
                          source={cell.photoSource}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                        />
                        <View
                          pointerEvents="none"
                          style={[
                            StyleSheet.absoluteFill,
                            {
                              backgroundColor: isSelected
                                ? 'rgba(15, 23, 42, 0.28)'
                                : 'rgba(15, 23, 42, 0.38)',
                            },
                          ]}
                        />
                      </>
                    ) : null}

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight:
                            hasPhoto || isSelected || cell.isToday ? '800' : '600',
                          color: hasPhoto
                            ? '#FFFFFF'
                            : isSelected
                              ? onPrimary
                              : onSurface,
                          textShadowColor: hasPhoto
                            ? 'rgba(15, 23, 42, 0.75)'
                            : undefined,
                          textShadowOffset: hasPhoto
                            ? { width: 0, height: 1 }
                            : undefined,
                          textShadowRadius: hasPhoto ? 3 : undefined,
                        }}
                      >
                        {cell.day}
                      </Text>
                      {cell.hasEvent ? (
                        <Text
                          style={{
                            fontSize: 9,
                            color: hasPhoto
                              ? '#FDE68A'
                              : isSelected
                                ? onPrimary
                                : theme.primary_color,
                          }}
                        >
                          ★
                        </Text>
                      ) : null}
                    </View>

                    <View
                      style={{
                        flexDirection: 'row',
                        gap: 2,
                        height: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingHorizontal: hasPhoto && cell.markers.length > 0 ? 4 : 0,
                        borderRadius: 999,
                        backgroundColor:
                          hasPhoto && cell.markers.length > 0
                            ? 'rgba(15, 23, 42, 0.54)'
                            : 'transparent',
                      }}
                    >
                      {cell.markers.map((marker, idx) => (
                        <Ionicons
                          key={`${marker.icon}-${idx}`}
                          name={marker.icon}
                          size={10}
                          color={
                            hasPhoto
                              ? marker.color
                              : isSelected
                                ? onPrimary
                                : marker.color
                          }
                        />
                      ))}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </FadeSlide>

      {categories.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {categories.map((category) => (
            <View
              key={category.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: theme.surface_color,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 6,
              }}
            >
              <Ionicons
                name={resolveCategoryIcon(category.icon_name)}
                size={13}
                color={category.color_hex}
              />
              <Text style={{ fontSize: 12, fontWeight: '600', color: onSurface }}>
                {category.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'baseline',
            justifyContent: 'space-between',
          }}
        >
          <Text
            style={{
              fontSize: 17,
              fontWeight: '800',
              color: onBackground,
              textTransform: 'capitalize',
            }}
          >
            {selectedLabel}
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '700', color: theme.primary_color }}>
            {formatHours(selectedHours)}
          </Text>
        </View>

        {selectedSessions.length > 0 ? (
          selectedSessions.map((session) => {
            const durationSeconds = session.ended_at
              ? Math.max(
                  0,
                  Math.floor(
                    (new Date(session.ended_at).getTime() -
                      new Date(session.started_at).getTime()) /
                      1000,
                  ),
                )
              : 0;
            const author = session.created_by
              ? users.find((u) => u.id === session.created_by)?.display_name
              : null;
            const sessionThumb = sessionPhotos[session.id]
              ? resolveMediaImageSource(sessionPhotos[session.id], accessToken)
              : null;

            return (
              <Pressable
                key={session.id}
                onPress={() => router.push(`/session/${session.id}`)}
                style={{
                  backgroundColor: theme.surface_color,
                  borderRadius: 18,
                  padding: 14,
                  flexDirection: 'row',
                  gap: 12,
                  borderWidth: 1,
                  borderColor: 'rgba(15, 23, 42, 0.05)',
                }}
              >
                {sessionThumb ? (
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 12,
                      overflow: 'hidden',
                      marginTop: 2,
                      backgroundColor: theme.background_color,
                    }}
                  >
                    <Image
                      source={sessionThumb}
                      style={{ width: '100%', height: '100%' }}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  </View>
                ) : (
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      backgroundColor: `${session.category_color ?? '#94A3B8'}22`,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 2,
                    }}
                  >
                    <Ionicons
                      name={resolveCategoryIcon(session.category_icon)}
                      size={20}
                      color={session.category_color ?? '#94A3B8'}
                    />
                  </View>
                )}

                <View style={{ flex: 1, gap: 6 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 12, color: mutedColor, fontWeight: '600' }}>
                      {formatTime(session.started_at)}
                      {session.ended_at
                        ? ` – ${formatTime(session.ended_at)}`
                        : ' · En curso'}
                    </Text>
                    {session.ended_at ? (
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: theme.primary_color,
                        }}
                      >
                        {formatDuration(durationSeconds)}
                      </Text>
                    ) : null}
                  </View>

                  <Text
                    style={{ fontSize: 16, fontWeight: '800', color: onSurface }}
                  >
                    {session.title || session.category_name || 'Sin categoría'}
                  </Text>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {author ? (
                      <View
                        style={{
                          backgroundColor: theme.background_color,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: theme.primary_color,
                          }}
                        >
                          Por {author}
                        </Text>
                      </View>
                    ) : null}
                    {session.had_intimacy ? (
                      <View
                        style={{
                          backgroundColor: '#FCE7F3',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: '#BE185D',
                          }}
                        >
                          ♥ Amorcito
                        </Text>
                      </View>
                    ) : null}
                    {session.status === 'PENDING_DETAILS' ? (
                      <View
                        style={{
                          backgroundColor: '#FEF3C7',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: '#92400E',
                          }}
                        >
                          Por completar
                        </Text>
                      </View>
                    ) : null}
                    {session.sync_status !== 'SYNCED' ? (
                      <View
                        style={{
                          backgroundColor: '#E0E7FF',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: '#3730A3',
                          }}
                        >
                          Sin subir
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {session.notes ? (
                    <Text
                      numberOfLines={2}
                      style={{ fontSize: 13, color: mutedColor, lineHeight: 18 }}
                    >
                      {session.notes}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        ) : (
          <View
            style={{
              backgroundColor: theme.surface_color,
              borderRadius: 18,
              padding: 18,
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Text style={{ color: mutedColor, fontSize: 14 }}>
              No hay salidas registradas este día.
            </Text>
            <PrimaryButton
              label="Registrar salida en esta fecha"
              variant="outline"
              onPress={() =>
                router.push({
                  pathname: '/session/[id]',
                  params: { id: 'new', date: selectedKey },
                })
              }
            />
          </View>
        )}
      </View>
    </Page>
  );
}
