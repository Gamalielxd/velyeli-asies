import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { OfflineCacheService } from './offline-cache.service';
import { Category } from './models';

@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly cache = inject(OfflineCacheService);

  readonly categories = signal<Category[]>(
    this.cache.get<Category[]>('categories') ?? [],
  );
  readonly loaded = signal(false);

  async load(force = false): Promise<void> {
    if (this.loaded() && !force) return;
    try {
      const { data, error } = await this.supabase
        .from('categories')
        .select('*')
        .is('deleted_at', null)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      const list = (data ?? []) as Category[];
      this.categories.set(list);
      this.cache.set('categories', list);
      this.loaded.set(true);
    } catch (err) {
      if (this.categories().length > 0) {
        this.loaded.set(true);
        return;
      }
      throw err;
    }
  }

  async create(payload: {
    name: string;
    color_hex: string;
    icon_name?: string;
  }): Promise<Category> {
    const sortOrder = this.categories().length + 1;
    const { data, error } = await this.supabase
      .from('categories')
      .insert({
        name: payload.name,
        color_hex: payload.color_hex,
        icon_name: payload.icon_name ?? 'heart',
        sort_order: sortOrder,
      })
      .select()
      .single<Category>();

    if (error) throw error;
    this.categories.update((list) => [...list, data]);
    return data;
  }

  async update(id: string, patch: Partial<Category>): Promise<void> {
    const { data, error } = await this.supabase
      .from('categories')
      .update(patch)
      .eq('id', id)
      .select()
      .single<Category>();

    if (error) throw error;
    this.categories.update((list) => list.map((c) => (c.id === id ? data : c)));
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('categories')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    this.categories.update((list) => list.filter((c) => c.id !== id));
  }

  colorFor(categoryId: string | null | undefined): string {
    if (!categoryId) return '#94A3B8';
    return (
      this.categories().find((c) => c.id === categoryId)?.color_hex ?? '#94A3B8'
    );
  }

  nameFor(categoryId: string | null | undefined): string {
    if (!categoryId) return 'Sin categoría';
    return this.categories().find((c) => c.id === categoryId)?.name ?? 'Sin categoría';
  }
}
