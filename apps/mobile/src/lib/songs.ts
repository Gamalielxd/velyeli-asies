import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { isRecentSongDedication } from './song-utils';
import type { SongDedication, SongDedicationInput } from './types';

const CACHE_KEY = 'velyeli_song_dedications_v1';

export async function readCachedSongs(): Promise<SongDedication[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SongDedication[]) : [];
  } catch {
    return [];
  }
}

async function writeCachedSongs(list: SongDedication[]): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list));
  } catch {
    // Ignora si el almacenamiento está restringido.
  }
}

export async function loadSongs(): Promise<SongDedication[]> {
  try {
    const { data, error } = await supabase
      .from('song_dedications')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(60);

    if (error) throw error;
    const list = (data ?? []) as SongDedication[];
    await writeCachedSongs(list);
    return list;
  } catch (err) {
    const cached = await readCachedSongs();
    if (cached.length > 0) return cached;
    throw err;
  }
}

export function pickLatestNoveltySong(
  songs: SongDedication[],
  nowMs = Date.now(),
): SongDedication | null {
  const latest = songs[0] ?? null;
  if (!latest) return null;
  return isRecentSongDedication(latest, nowMs) ? latest : null;
}

export async function createSongDedication(
  input: SongDedicationInput,
  createdBy: string | null,
): Promise<SongDedication> {
  const { data, error } = await supabase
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
    .single<SongDedication>();

  if (error) throw error;
  const cached = await readCachedSongs();
  await writeCachedSongs([data, ...cached.filter((item) => item.id !== data.id)]);
  return data;
}

export async function softDeleteSongDedication(id: string): Promise<void> {
  const { error } = await supabase
    .from('song_dedications')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (error) throw error;
  const cached = await readCachedSongs();
  await writeCachedSongs(cached.filter((item) => item.id !== id));
}
