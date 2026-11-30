import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import {
  CategorySummary,
  MediaItem,
  MonthlySummary,
  YearlySummary,
} from './models';

@Injectable({ providedIn: 'root' })
export class SummariesService {
  private readonly supabase = inject(SupabaseService).client;

  async monthly(): Promise<MonthlySummary[]> {
    const { data, error } = await this.supabase
      .from('monthly_summary')
      .select('*')
      .order('year', { ascending: false })
      .order('month', { ascending: false });

    if (error) throw error;
    return (data ?? []) as MonthlySummary[];
  }

  async yearly(): Promise<YearlySummary[]> {
    const { data, error } = await this.supabase
      .from('yearly_summary')
      .select('*')
      .order('year', { ascending: false });

    if (error) throw error;
    return (data ?? []) as YearlySummary[];
  }

  async categoriesByMonth(
    year: number,
    month: number,
  ): Promise<CategorySummary[]> {
    const { data, error } = await this.supabase
      .from('category_summary_by_month')
      .select('*')
      .eq('year', year)
      .eq('month', month)
      .order('sessions_count', { ascending: false });

    if (error) throw error;
    return (data ?? []) as CategorySummary[];
  }

  async categoriesByYear(year: number): Promise<CategorySummary[]> {
    const { data, error } = await this.supabase
      .from('category_summary_by_month')
      .select('*')
      .eq('year', year)
      .order('sessions_count', { ascending: false });

    if (error) throw error;
    return (data ?? []) as CategorySummary[];
  }

  async mediaForRange(start: Date, end: Date): Promise<MediaItem[]> {
    const { data, error } = await this.supabase
      .from('media_items')
      .select('*, sessions!inner(started_at, deleted_at)')
      .is('deleted_at', null)
      .is('sessions.deleted_at', null)
      .gte('sessions.started_at', start.toISOString())
      .lt('sessions.started_at', end.toISOString())
      .order('created_at', { ascending: false })
      .limit(24);

    if (error) throw error;
    return (data ?? []) as MediaItem[];
  }
}
