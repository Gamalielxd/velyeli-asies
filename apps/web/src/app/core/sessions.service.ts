import { Injectable, inject, signal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import { Session, SessionInput } from './models';
import { dateKey, parseDateKey } from './date.utils';

@Injectable({ providedIn: 'root' })
export class SessionsService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);
  private channel: RealtimeChannel | null = null;

  readonly active = signal<Session | null>(
    this.cache.get<Session>('active_session'),
  );
  readonly revision = signal(0);
  readonly realtimeConnected = signal(false);

  ensureRealtime(): void {
    if (this.channel) return;
    this.channel = this.supabase
      .channel('velyeli-sessions-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions' },
        () => {
          this.revision.update((v) => v + 1);
          void this.refreshActive();
        },
      )
      .subscribe((status) => {
        this.realtimeConnected.set(status === 'SUBSCRIBED');
      });
  }

  async refreshActive(): Promise<Session | null> {
    try {
      const { data, error } = await this.supabase
        .from('sessions')
        .select('*, categories(*)')
        .eq('status', 'ACTIVE')
        .is('deleted_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle<Session>();

      if (error) throw error;
      this.active.set(data ?? null);
      if (data) {
        this.cache.set('active_session', data);
      } else {
        this.cache.remove('active_session');
      }
      return data ?? null;
    } catch {
      return this.active();
    }
  }

  async start(categoryId: string | null = null): Promise<Session> {
    const existing = await this.refreshActive();
    if (existing) return existing;

    const allowed = this.settings.currentUser();
    const { data, error } = await this.supabase
      .from('sessions')
      .insert({
        started_at: new Date().toISOString(),
        ended_at: null,
        status: 'ACTIVE',
        category_id: categoryId,
        created_by: allowed?.id ?? null,
      })
      .select('*, categories(*)')
      .single<Session>();

    if (error) throw error;
    this.active.set(data);
    this.revision.update((v) => v + 1);
    return data;
  }

  async stop(id?: string): Promise<Session | null> {
    const current = this.active();
    const targetId = id ?? current?.id;
    if (!targetId) return null;

    const { data, error } = await this.supabase
      .from('sessions')
      .update({
        ended_at: new Date().toISOString(),
        status: 'PENDING_DETAILS',
      })
      .eq('id', targetId)
      .select('*, categories(*)')
      .single<Session>();

    if (error) throw error;
    this.active.set(null);
    this.revision.update((v) => v + 1);
    return data;
  }

  async loadMonth(year: number, month: number): Promise<Session[]> {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 1);
    const cacheKey = `sessions_month_${year}_${String(month).padStart(2, '0')}`;

    try {
      const { data, error } = await this.supabase
        .from('sessions')
        .select('*, categories(*)')
        .is('deleted_at', null)
        .gte('started_at', start.toISOString())
        .lt('started_at', end.toISOString())
        .order('started_at', { ascending: true });

      if (error) throw error;
      const list = (data ?? []) as Session[];
      this.cache.set(cacheKey, list);
      return list;
    } catch (err) {
      const cached = this.cache.get<Session[]>(cacheKey);
      if (cached) return cached;
      throw err;
    }
  }

  async loadDay(key: string): Promise<Session[]> {
    const date = parseDateKey(key);
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const cacheKey = `sessions_day_${key}`;

    try {
      const { data, error } = await this.supabase
        .from('sessions')
        .select('*, categories(*)')
        .is('deleted_at', null)
        .gte('started_at', start.toISOString())
        .lt('started_at', end.toISOString())
        .order('started_at', { ascending: true });

      if (error) throw error;
      const list = (data ?? []) as Session[];
      this.cache.set(cacheKey, list);
      return list;
    } catch (err) {
      const cached = this.cache.get<Session[]>(cacheKey);
      if (cached) return cached;
      const monthKey = `sessions_month_${date.getFullYear()}_${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monthCached = this.cache.get<Session[]>(monthKey);
      if (monthCached) {
        return monthCached.filter((s) => this.dayKeyOf(s) === key);
      }
      throw err;
    }
  }

  async pendingDetails(): Promise<Session[]> {
    try {
      const { data, error } = await this.supabase
        .from('sessions')
        .select('*, categories(*)')
        .eq('status', 'PENDING_DETAILS')
        .is('deleted_at', null)
        .order('started_at', { ascending: false });

      if (error) throw error;
      const list = (data ?? []) as Session[];
      this.cache.set('sessions_pending', list);
      return list;
    } catch {
      return this.cache.get<Session[]>('sessions_pending') ?? [];
    }
  }

  async byId(id: string): Promise<Session | null> {
    try {
      const { data, error } = await this.supabase
        .from('sessions')
        .select('*, categories(*)')
        .eq('id', id)
        .maybeSingle<Session>();

      if (error) throw error;
      if (data) this.cache.set(`session_${id}`, data);
      return data ?? null;
    } catch {
      return this.cache.get<Session>(`session_${id}`);
    }
  }

  async create(input: SessionInput): Promise<Session> {
    const { data, error } = await this.supabase
      .from('sessions')
      .insert(input)
      .select('*, categories(*)')
      .single<Session>();

    if (error) throw error;
    this.revision.update((v) => v + 1);
    return data;
  }

  async update(id: string, patch: Partial<SessionInput>): Promise<Session> {
    const { data, error } = await this.supabase
      .from('sessions')
      .update(patch)
      .eq('id', id)
      .select('*, categories(*)')
      .single<Session>();

    if (error) throw error;
    this.revision.update((v) => v + 1);
    await this.refreshActive();
    return data;
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('sessions')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    this.revision.update((v) => v + 1);
    await this.refreshActive();
  }

  dayKeyOf(session: Session): string {
    return dateKey(new Date(session.started_at));
  }
}
