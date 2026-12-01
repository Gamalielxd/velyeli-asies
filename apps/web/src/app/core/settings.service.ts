import { Injectable, computed, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { OfflineCacheService } from './offline-cache.service';
import { AllowedUser, AppSettings } from './models';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly cache = inject(OfflineCacheService);

  readonly settings = signal<AppSettings | null>(
    this.cache.get<AppSettings>('settings'),
  );
  readonly users = signal<AllowedUser[]>(
    this.cache.get<AllowedUser[]>('users') ?? [],
  );
  readonly loaded = signal(false);
  readonly currentUser = computed(() => {
    const email = this.auth.userEmail().toLowerCase();
    return this.users().find((u) => u.email.toLowerCase() === email) ?? null;
  });
  readonly partner = computed(() => {
    const current = this.currentUser();
    return this.users().find((u) => u.id !== current?.id) ?? null;
  });

  userNameById(id: string | null | undefined): string | null {
    if (!id) return null;
    return this.users().find((u) => u.id === id)?.display_name ?? null;
  }

  welcomeTitle(): string {
    const me = this.currentUser();
    if (!me) return 'Bienvenidos';
    const lower = me.display_name.trim().toLowerCase();
    if (lower.includes('vely') || lower.includes('eli')) {
      return `Bienvenida, ${me.display_name}`;
    }
    if (lower.includes('gama')) {
      return `Bienvenido, ${me.display_name}`;
    }
    return `Hola, ${me.display_name}`;
  }

  private loading: Promise<void> | null = null;

  async ensureLoaded(force = false): Promise<void> {
    if (this.loaded() && !force) return;
    if (this.loading && !force) return this.loading;

    this.loading = this.fetchAll();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
  }

  private async fetchAll(): Promise<void> {
    try {
      const [settingsRes, usersRes] = await Promise.all([
        this.supabase
          .from('app_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle<AppSettings>(),
        this.supabase
          .from('allowed_users')
          .select('*')
          .order('created_at', { ascending: true }),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (usersRes.error) throw usersRes.error;

      const nextSettings = settingsRes.data ?? null;
      const nextUsers = (usersRes.data ?? []) as AllowedUser[];
      this.settings.set(nextSettings);
      this.users.set(nextUsers);
      if (nextSettings) this.cache.set('settings', nextSettings);
      this.cache.set('users', nextUsers);
      this.loaded.set(true);
    } catch (err) {
      if (this.settings() || this.users().length > 0) {
        this.loaded.set(true);
        return;
      }
      throw err;
    }
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<void> {
    const { data, error } = await this.supabase
      .from('app_settings')
      .update(patch)
      .eq('id', 1)
      .select()
      .single<AppSettings>();

    if (error) throw error;
    this.settings.set(data);
    this.cache.set('settings', data);
  }

  async updateUser(id: string, patch: Partial<AllowedUser>): Promise<void> {
    const { data, error } = await this.supabase
      .from('allowed_users')
      .update(patch)
      .eq('id', id)
      .select()
      .single<AllowedUser>();

    if (error) throw error;
    this.users.update((users) => {
      const next = users.map((u) => (u.id === id ? data : u));
      this.cache.set('users', next);
      return next;
    });
  }

  async completeOnboarding(payload: {
    users: Array<{ id: string; display_name: string; birth_date: string | null }>;
    first_met_date: string;
    relationship_start_date: string;
  }): Promise<void> {
    for (const user of payload.users) {
      await this.updateUser(user.id, {
        display_name: user.display_name,
        birth_date: user.birth_date,
      });
    }

    await this.updateSettings({
      first_met_date: payload.first_met_date,
      relationship_start_date: payload.relationship_start_date,
      onboarding_completed: true,
    });

    await this.syncSystemDates();
  }

  async syncSystemDates(): Promise<void> {
    const users = this.users();
    const settings = this.settings();
    if (!settings) return;

    const rows: Array<Record<string, unknown>> = [];

    users.slice(0, 2).forEach((user, index) => {
      if (!user.birth_date) return;
      rows.push({
        system_key: `PARTNER_${index + 1}_BIRTHDAY`,
        title: `Cumpleaños de ${user.display_name}`,
        description: 'Cumpleaños registrado en el onboarding',
        date_type: 'ANNUAL_MILESTONE',
        event_date: user.birth_date,
        icon_name: 'cake',
        color_hex: '#FF8FA3',
      });
    });

    if (settings.first_met_date) {
      rows.push({
        system_key: 'FIRST_MET',
        title: 'El día que nos conocimos',
        description: 'Aniversario de cuando nos conocimos',
        date_type: 'ANNUAL_MILESTONE',
        event_date: settings.first_met_date,
        icon_name: 'sparkles',
        color_hex: '#4D96FF',
      });
    }

    if (settings.relationship_start_date) {
      rows.push({
        system_key: 'ANNIVERSARY',
        title: 'Nuestro aniversario de novios',
        description: 'Aniversario de cuando nos hicimos novios',
        date_type: 'ANNUAL_MILESTONE',
        event_date: settings.relationship_start_date,
        icon_name: 'heart',
        color_hex: '#FF5C8A',
      });
    }

    if (!rows.length) return;

    const { error } = await this.supabase
      .from('important_dates')
      .upsert(rows, { onConflict: 'system_key' });

    if (error) throw error;
  }
}
