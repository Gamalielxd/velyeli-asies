import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageSource } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { loadCompletedDrawingsForMonth } from '../../lib/drawings';
import { resolveCategoryIcon, type IoniconName } from '../../lib/icons';
import { buildDriveImageSource, resolveMediaImageSource } from '../../lib/media';
import { getContrastTextColor } from '../../lib/theme';
import type { Drawing, LocalMediaItem, LocalSession } from '../../lib/types';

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
  const [calendarMode, setCalendarMode] = useState<'sessions' | 'drawings'>('sessions');
  const [selectedKey, setSelectedKey] = useState(() => dateKey(new Date()));
  const [sessions, setSessions] = useState<LocalSession[]>([]);
  const [monthDrawings, setMonthDrawings] = useState<Drawing[]>([]);
  const [viewingDrawing, setViewingDrawing] = useState<Drawing | null>(null);
  const [sessionPhotos, setSessionPhotos] = useState<
    Record<string, Pick<LocalMediaItem, 'drive_file_id' | 'local_uri'>>
  >({});
  const [refreshing, setRefreshing] = useState(false);

  const loadMonth = useCallback(async () => {
    const [rows, drawingsList] = await Promise.all([
      loadMonthLocal(year, month),
      loadCompletedDrawingsForMonth(year, month),
    ]);
    setSessions(rows);
    setMonthDrawings(drawingsList);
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

  const drawingsByDay = useMemo(() => {
    const map = new Map<string, Drawing[]>();
    for (const drawing of monthDrawings) {
      const key = (drawing.drawing_date ?? drawing.completed_at ?? '').slice(0, 10);
      if (!key) continue;
      const bucket = map.get(key) ?? [];
      bucket.push(drawing);
      map.set(key, bucket);
    }
    return map;
  }, [monthDrawings]);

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
      if (calendarMode === 'drawings') {
        const dayDrawings = drawingsByDay.get(key) ?? [];
        if (dayDrawings.length > 0) {
          markers.push({ color: theme.primary_color, icon: 'color-palette' });
          const firstWithDrive = dayDrawings.find((d) => d.drive_file_id);
          if (firstWithDrive?.drive_file_id) {
            photoSource = buildDriveImageSource(firstWithDrive.drive_file_id, accessToken);
          }
        }
      } else {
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
      }

      grid.push({
        day: dayNumber,
        key,
        isToday: key === todayKey,
        markers: markers.slice(0, 3),
        hasEvent: calendarMode === 'sessions' ? eventKeys.has(key) : false,
        photoSource,
      });
    }
    return grid;
  }, [
    year,
    month,
    calendarMode,
    sessionsByDay,
    drawingsByDay,
    importantDates,
    sessionPhotos,
    accessToken,
    theme.primary_color,
  ]);

  const selectedSessions = useMemo(
    () => sessionsByDay.get(selectedKey) ?? [],
    [sessionsByDay, selectedKey],
  );

  const selectedDrawings = useMemo(
    () => drawingsByDay.get(selectedKey) ?? [],
    [drawingsByDay, selectedKey],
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
            {calendarMode === 'drawings'
              ? `${monthDrawings.length} dibujo(s) este mes · no cuentan como salidas`
              : `${formatHours(monthHours)} · ${sessions.length} salida(s) este mes`}
          </Text>
        </View>
        <Pressable
          onPress={() =>
            calendarMode === 'drawings'
              ? router.push('/drawings')
              : router.push({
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
          <Ionicons
            name={calendarMode === 'drawings' ? 'color-palette' : 'add'}
            size={18}
            color={onPrimary}
          />
          <Text style={{ color: onPrimary, fontWeight: '700', fontSize: 13 }}>
            {calendarMode === 'drawings' ? 'Dibujar' : 'Salida'}
          </Text>
        </Pressable>
      </View>

      <View
        style={{
          flexDirection: 'row',
          backgroundColor: theme.surface_color,
          borderRadius: 16,
          padding: 4,
          gap: 6,
          borderWidth: 1,
          borderColor: 'rgba(15, 23, 42, 0.06)',
        }}
      >
        {(
          [
            { id: 'sessions', label: 'Salidas', icon: 'heart' },
            { id: 'drawings', label: 'Dibujos', icon: 'color-palette' },
          ] as const
        ).map((tab) => {
          const activeTab = calendarMode === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => setCalendarMode(tab.id)}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 9,
                borderRadius: 12,
                backgroundColor: activeTab ? theme.primary_color : 'transparent',
              }}
            >
              <Ionicons
                name={tab.icon}
                size={15}
                color={activeTab ? onPrimary : mutedColor}
              />
              <Text
                style={{
                  fontWeight: '800',
                  fontSize: 13,
                  color: activeTab ? onPrimary : onSurface,
                }}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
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

      {calendarMode === 'sessions' && categories.length > 0 ? (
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

      {calendarMode === 'drawings' ? (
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
              {selectedDrawings.length} dibujo(s)
            </Text>
          </View>

          {selectedDrawings.length > 0 ? (
            selectedDrawings.map((item) => {
              const src = item.drive_file_id
                ? buildDriveImageSource(item.drive_file_id, accessToken)
                : null;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setViewingDrawing(item)}
                  style={{
                    backgroundColor: theme.surface_color,
                    borderRadius: 18,
                    padding: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    borderWidth: 1,
                    borderColor: 'rgba(15, 23, 42, 0.06)',
                  }}
                >
                  {src ? (
                    <Image
                      source={src}
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 14,
                        backgroundColor: '#FFFFFF',
                      }}
                      contentFit="cover"
                    />
                  ) : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: onSurface }}>
                      {item.title}
                    </Text>
                    <Text style={{ fontSize: 12, color: mutedColor }}>
                      Guardado en Velyeli/Dibujos · Toca para ver en grande
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.primary_color} />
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
                No hay dibujos terminados en esta fecha.
              </Text>
              <PrimaryButton
                label="Ir al estudio de dibujo 🎨"
                variant="outline"
                onPress={() => router.push('/drawings')}
              />
            </View>
          )}
        </View>
      ) : (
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
      )}

      <Modal
        visible={Boolean(viewingDrawing)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingDrawing(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <View
            style={{
              backgroundColor: theme.surface_color,
              borderRadius: 24,
              padding: 18,
              gap: 12,
            }}
          >
            {viewingDrawing ? (
              <>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text style={{ fontSize: 17, fontWeight: '800', color: onSurface }}>
                    {viewingDrawing.title}
                  </Text>
                  <Pressable onPress={() => setViewingDrawing(null)}>
                    <Ionicons name="close" size={24} color={onSurface} />
                  </Pressable>
                </View>
                {viewingDrawing.drive_file_id ? (
                  <Image
                    source={
                      buildDriveImageSource(viewingDrawing.drive_file_id, accessToken) ??
                      undefined
                    }
                    style={{
                      width: '100%',
                      aspectRatio: 1,
                      borderRadius: 16,
                      backgroundColor: '#FFFFFF',
                    }}
                    contentFit="contain"
                  />
                ) : null}
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </Page>
  );
}
