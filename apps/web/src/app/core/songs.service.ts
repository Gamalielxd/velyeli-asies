import { Injectable, inject, signal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import { SongDedication, SongDedicationInput } from './models';
import { isRecentSongDedication } from './song.utils';

const CACHE_KEY = 'song_dedications';

@Injectable({ providedIn: 'root' })
export class SongsService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);

  readonly songs = signal<SongDedication[]>(
    this.cache.get<SongDedication[]>(CACHE_KEY) ?? [],
  );
  readonly loading = signal(false);

  private channel: RealtimeChannel | null = null;

  latestNovelty(nowMs = Date.now()): SongDedication | null {
    const latest = this.songs()[0] ?? null;
    if (!latest) return null;
    return isRecentSongDedication(latest, nowMs) ? latest : null;
  }

  ensureRealtime(): void {
    if (this.channel) return;
    this.channel = this.supabase
      .channel('song-dedications-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'song_dedications' },
        () => {
          void this.load();
        },
      )
      .subscribe();
  }

  async load(): Promise<SongDedication[]> {
    this.loading.set(true);
    try {
      const { data, error } = await this.supabase
        .from('song_dedications')
        .select('*')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(60);

      if (error) {
        const cached = this.cache.get<SongDedication[]>(CACHE_KEY);
        if (cached) {
          this.songs.set(cached);
          return cached;
        }
        throw error;
      }

      const list = (data ?? []) as SongDedication[];
      this.songs.set(list);
      this.cache.set(CACHE_KEY, list);
      return list;
    } catch (err) {
      const cached = this.cache.get<SongDedication[]>(CACHE_KEY);
      if (cached) {
        this.songs.set(cached);
        return cached;
      }
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async create(input: SongDedicationInput): Promise<SongDedication> {
    await this.settings.ensureLoaded();
    const createdBy = this.settings.currentUser()?.id ?? null;

    const { data, error } = await this.supabase
      .from('song_dedications')
      .insert({
        youtube_video_id: input.youtube_video_id,
        youtube_url: input.youtube_url,
        song_title: input.song_title?.trim() || null,
        message: input.message.trim(),
        start_seconds: input.start_seconds,
        end_seconds: input.end_seconds,
        video_duration_seconds: input.video_duration_seconds,
        spotify_url: input.spotify_url?.trim() || null,
        created_by: createdBy,
      })
      .select('*')
      .single();

    if (error) throw error;
    const created = data as SongDedication;
    const next = [created, ...this.songs().filter((s) => s.id !== created.id)];
    this.songs.set(next);
    this.cache.set(CACHE_KEY, next);
    return created;
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('song_dedications')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
    const next = this.songs().filter((s) => s.id !== id);
    this.songs.set(next);
    this.cache.set(CACHE_KEY, next);
  }
}
