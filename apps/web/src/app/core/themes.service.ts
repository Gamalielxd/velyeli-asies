import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import {
  MonthlyThemeLink,
  Theme,
  ThemeInput,
  ThemeMode,
  DEFAULT_THEME,
} from './models';
import { getContrastTextColor, resolveActiveTheme } from './theme.utils';

@Injectable({ providedIn: 'root' })
export class ThemesService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);

  readonly themes = signal<Theme[]>(this.cache.get<Theme[]>('themes') ?? []);
  readonly monthly = signal<MonthlyThemeLink[]>(
    this.cache.get<MonthlyThemeLink[]>('monthly_themes') ?? [],
  );
  readonly loaded = signal(false);

  readonly activeTheme = computed(() =>
    resolveActiveTheme(
      this.settings.settings(),
      this.themes(),
      this.monthly(),
      DEFAULT_THEME,
    ),
  );

  constructor() {
    effect(() => {
      this.applyCss(this.activeTheme());
    });
  }

  async load(force = false): Promise<void> {
    if (this.loaded() && !force) return;

    try {
      const [themesRes, monthlyRes] = await Promise.all([
        this.supabase
          .from('themes')
          .select('*')
          .is('deleted_at', null)
          .order('created_at', { ascending: true }),
        this.supabase
          .from('monthly_themes')
          .select('*')
          .order('month_number', { ascending: true }),
      ]);

      if (themesRes.error) throw themesRes.error;
      if (monthlyRes.error) throw monthlyRes.error;

      const themes = (themesRes.data ?? []) as Theme[];
      const monthly = (monthlyRes.data ?? []) as MonthlyThemeLink[];
      this.themes.set(themes);
      this.monthly.set(monthly);
      this.cache.set('themes', themes);
      this.cache.set('monthly_themes', monthly);
      this.loaded.set(true);
    } catch (err) {
      if (this.themes().length > 0 || this.monthly().length > 0) {
        this.loaded.set(true);
        return;
      }
      throw err;
    }
  }

  async createTheme(input: ThemeInput): Promise<Theme> {
    const { data, error } = await this.supabase
      .from('themes')
      .insert({ ...input, is_custom: true })
      .select()
      .single<Theme>();

    if (error) throw error;
    this.themes.update((list) => [...list, data]);
    return data;
  }

  async updateTheme(id: string, patch: Partial<ThemeInput>): Promise<void> {
    const { data, error } = await this.supabase
      .from('themes')
      .update(patch)
      .eq('id', id)
      .select()
      .single<Theme>();

    if (error) throw error;
    this.themes.update((list) => list.map((t) => (t.id === id ? data : t)));
  }

  async softDeleteTheme(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('themes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    this.themes.update((list) => list.filter((t) => t.id !== id));
  }

  async setMode(mode: ThemeMode, activeThemeId: string | null): Promise<void> {
    await this.settings.updateSettings({
      theme_mode: mode,
      active_theme_id: activeThemeId,
    });
  }

  async assignMonth(monthNumber: number, themeId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('monthly_themes')
      .update({ theme_id: themeId })
      .eq('month_number', monthNumber)
      .select()
      .single<MonthlyThemeLink>();

    if (error) throw error;
    this.monthly.update((list) =>
      list.map((m) => (m.month_number === monthNumber ? data : m)),
    );
  }

  themeById(id: string | null | undefined): Theme | null {
    if (!id) return null;
    return this.themes().find((t) => t.id === id) ?? null;
  }

  applyCss(theme: Theme): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    root.style.setProperty('--color-primary', theme.primary_color);
    root.style.setProperty(
      '--color-on-primary',
      getContrastTextColor(theme.primary_color),
    );
    root.style.setProperty('--color-secondary', theme.secondary_color);
    root.style.setProperty('--color-accent', theme.accent_color);
    root.style.setProperty('--color-bg', theme.background_color);
    root.style.setProperty(
      '--color-on-bg',
      getContrastTextColor(theme.background_color),
    );
    root.style.setProperty('--color-surface', theme.surface_color);
    root.style.setProperty(
      '--color-on-surface',
      getContrastTextColor(theme.surface_color),
    );

    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = theme.background_color;
  }
}
