import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { ImportantDate } from './models';

@Injectable({ providedIn: 'root' })
export class ImportantDatesService {
  private readonly supabase = inject(SupabaseService).client;

  readonly dates = signal<ImportantDate[]>([]);
  readonly loaded = signal(false);

  async load(force = false): Promise<void> {
    if (this.loaded() && !force) return;
    const { data, error } = await this.supabase
      .from('important_dates')
      .select('*')
      .is('deleted_at', null)
      .order('event_date', { ascending: true });

    if (error) throw error;
    this.dates.set((data ?? []) as ImportantDate[]);
    this.loaded.set(true);
  }

  async create(payload: {
    title: string;
    description?: string | null;
    event_date: string;
    date_type: ImportantDate['date_type'];
    recurrence_interval_days?: number | null;
    recurrence_day_of_month?: number | null;
    notify_days_before?: number;
    icon_name?: string;
    color_hex?: string;
  }): Promise<ImportantDate> {
    const { data, error } = await this.supabase
      .from('important_dates')
      .insert({
        ...payload,
        system_key: null,
        notify_days_before: payload.notify_days_before ?? 1,
        icon_name: payload.icon_name ?? 'calendar',
        color_hex: payload.color_hex ?? '#FF6B8B',
      })
      .select()
      .single<ImportantDate>();

    if (error) throw error;
    this.dates.update((list) =>
      [...list, data].sort((a, b) => a.event_date.localeCompare(b.event_date)),
    );
    return data;
  }

  async update(id: string, patch: Partial<ImportantDate>): Promise<void> {
    const { data, error } = await this.supabase
      .from('important_dates')
      .update(patch)
      .eq('id', id)
      .select()
      .single<ImportantDate>();

    if (error) throw error;
    this.dates.update((list) => list.map((d) => (d.id === id ? data : d)));
  }

  async markCompleted(id: string): Promise<void> {
    await this.update(id, { last_completed_at: new Date().toISOString() });
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('important_dates')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    this.dates.update((list) => list.filter((d) => d.id !== id));
  }
}
