import {
  AppSettings,
  MonthlyThemeLink,
  Theme,
  DEFAULT_THEME,
} from './types';

export function resolveActiveTheme(
  settings: AppSettings | null,
  themes: Theme[],
  monthlyLinks: MonthlyThemeLink[],
  fallbackTheme: Theme = DEFAULT_THEME,
): Theme {
  const byId = new Map(themes.map((theme) => [theme.id, theme]));

  if (settings?.theme_mode === 'MANUAL' && settings.active_theme_id) {
    const manual = byId.get(settings.active_theme_id);
    if (manual) return manual;
  }

  const currentMonth = new Date().getMonth() + 1;
  const link = monthlyLinks.find((m) => m.month_number === currentMonth);
  if (link?.theme_id) {
    const monthly = byId.get(link.theme_id);
    if (monthly) return monthly;
  }

  return fallbackTheme;
}

export function getContrastTextColor(hexColor: string): '#111827' | '#FFFFFF' {
  const clean = hexColor.replace('#', '');
  if (clean.length !== 6) return '#111827';

  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? '#111827' : '#FFFFFF';
}
