import React from 'react';
import type { ColorProp } from 'react-native-android-widget';
import { getActiveLocalSession, loadCache } from '../lib/db';
import { formatDuration } from '../lib/dates';
import { resolveActiveTheme } from '../lib/theme';

function loadWidgetComponents() {
  return require('react-native-android-widget') as typeof import('react-native-android-widget');
}

export async function buildTimerWidget(): Promise<React.JSX.Element> {
  const { FlexWidget, TextWidget } = loadWidgetComponents();
  const [active, cache] = await Promise.all([getActiveLocalSession(), loadCache()]);
  const theme = resolveActiveTheme(cache.settings, cache.themes, cache.monthly);

  const elapsedSeconds = active
    ? Math.max(
        0,
        Math.floor(
          (Date.now() - new Date(active.started_at).getTime()) / 1000,
        ),
      )
    : 0;

  return (
    <FlexWidget
      clickAction="TOGGLE"
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: theme.primary_color as ColorProp,
        borderRadius: 20,
        padding: 14,
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <TextWidget
        text={active ? 'Tiempo juntos' : 'Velyeli'}
        style={{
          fontSize: 12,
          color: '#FFFFFF',
          fontWeight: '600',
        }}
      />
      <TextWidget
        text={active ? formatDuration(elapsedSeconds) : 'Toca para iniciar'}
        style={{
          fontSize: active ? 28 : 18,
          color: '#FFFFFF',
          fontWeight: 'bold',
          marginTop: 2,
        }}
      />
      <TextWidget
        text={active ? 'Toca para detener' : 'Cronómetro de pareja'}
        style={{
          fontSize: 11,
          color: '#FFFFFF',
          marginTop: 2,
        }}
      />
    </FlexWidget>
  );
}

export async function updateTimerWidget(): Promise<void> {
  try {
    const { requestWidgetUpdate } = loadWidgetComponents();
    await requestWidgetUpdate({
      widgetName: 'VelyeliTimer',
      renderWidget: async () => buildTimerWidget(),
    });
  } catch {
    // El widget solo existe en builds nativos de Android.
  }
}
