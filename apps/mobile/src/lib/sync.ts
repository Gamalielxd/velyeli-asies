import * as Network from 'expo-network';
import {
  countLocalSessions,
  getSyncState,
  markGameRecordSynced,
  markLocalMediaDeleteSynced,
  markSessionsSynced,
  pendingLocalGameRecords,
  pendingLocalMediaDeletes,
  pendingLocalMediaUploads,
  pendingLocalSessions,
  replaceQueuedMediaWithSynced,
  saveCache,
  setLastSyncedAt,
  setSyncState,
  upsertServerGameRecords,
  upsertServerMediaItems,
  upsertServerSessions,
} from './db';
import { safeDeleteLocalFile, uploadSessionMedia } from './media';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  AllowedUser,
  AppSettings,
  Category,
  GameRecord,
  ImportantDate,
  MediaItem,
  MonthlyThemeLink,
  Session,
  Theme,
} from './types';

export interface SyncResult {
  pushed: number;
  pulled: number;
  at: string;
}

const SYNC_TIMEOUT_MS = 12_000;
let inFlightSync: Promise<SyncResult> | null = null;

export function withTimeout<T>(
  promise: PromiseLike<T>,
  ms = SYNC_TIMEOUT_MS,
  message = 'Sin conexión a internet (tiempo agotado)',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function hasInternetConnection(): Promise<boolean> {
  try {
    const network = await Network.getNetworkStateAsync();
    if (network.isConnected === false) return false;
    if (network.isInternetReachable === false) return false;
    return true;
  } catch {
    return true;
  }
}

export function syncAll(): Promise<SyncResult> {
  if (inFlightSync) return inFlightSync;
  inFlightSync = runSyncAll().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

async function runSyncAll(): Promise<SyncResult> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no está configurado en apps/mobile/.env');
  }

  const online = await hasInternetConnection();
  if (!online) {
    throw new Error('Sin conexión a internet');
  }

  // Asegura una sesión fresca si el token expiró mientras el teléfono estuvo offline.
  const { data: sessionData } = await withTimeout(
    supabase.auth.getSession(),
    8_000,
    'Sin conexión a internet',
  );
  if (!sessionData.session) {
    throw new Error('Sin conexión a internet');
  }

  const pushedSessions = await withTimeout(pushPendingSessions());
  const pushedMedia = await flushPendingMedia();
  const pulledAt = new Date().toISOString();

  const [
    settingsRes,
    usersRes,
    categoriesRes,
    themesRes,
    monthlyRes,
    datesRes,
  ] = await withTimeout(
    Promise.all([
      supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<AppSettings>(),
      supabase.from('allowed_users').select('*').order('created_at'),
      supabase
        .from('categories')
        .select('*')
        .is('deleted_at', null)
        .order('sort_order'),
      supabase
        .from('themes')
        .select('*')
        .is('deleted_at', null)
        .order('created_at'),
      supabase.from('monthly_themes').select('*').order('month_number'),
      supabase
        .from('important_dates')
        .select('*')
        .is('deleted_at', null)
        .order('event_date'),
    ]),
  );

  const firstError =
    settingsRes.error ||
    usersRes.error ||
    categoriesRes.error ||
    themesRes.error ||
    monthlyRes.error ||
    datesRes.error;
  if (firstError) throw firstError;

  await saveCache({
    settings: settingsRes.data ?? null,
    users: (usersRes.data ?? []) as AllowedUser[],
    categories: (categoriesRes.data ?? []) as Category[],
    themes: (themesRes.data ?? []) as Theme[],
    monthly: (monthlyRes.data ?? []) as MonthlyThemeLink[],
    importantDates: (datesRes.data ?? []) as ImportantDate[],
  });

  // Si SQLite no tiene sesiones locales, ignora el cursor y descarga el historial completo.
  const localCount = await countLocalSessions();
  const lastPulled = localCount > 0 ? await getSyncState('sessions') : null;
  const cursorWithMargin = lastPulled
    ? new Date(new Date(lastPulled).getTime() - 60_000).toISOString()
    : null;

  let sessionsQuery = supabase
    .from('sessions')
    .select('*')
    .order('updated_at', { ascending: true })
    .limit(1000);
  if (cursorWithMargin) {
    sessionsQuery = sessionsQuery.gte('updated_at', cursorWithMargin);
  }

  const sessionsRes = await withTimeout(sessionsQuery);
  if (sessionsRes.error) throw sessionsRes.error;

  const sessions = (sessionsRes.data ?? []) as Session[];
  await upsertServerSessions(sessions);
  const newestSessionUpdate =
    sessions.length > 0
      ? sessions[sessions.length - 1].updated_at
      : pulledAt;
  await setSyncState('sessions', newestSessionUpdate);

  // Cachea también los metadatos de fotos/videos para consulta offline.
  try {
    const lastMediaPulled = await getSyncState('media_items');
    const mediaCursor = lastMediaPulled
      ? new Date(new Date(lastMediaPulled).getTime() - 60_000).toISOString()
      : null;

    let mediaQuery = supabase
      .from('media_items')
      .select('*')
      .order('updated_at', { ascending: true })
      .limit(1000);
    if (mediaCursor) {
      mediaQuery = mediaQuery.gte('updated_at', mediaCursor);
    }
    const mediaRes = await withTimeout(mediaQuery);
    if (!mediaRes.error && mediaRes.data) {
      const items = mediaRes.data as MediaItem[];
      await upsertServerMediaItems(items);
      const newestMediaUpdate =
        items.length > 0 ? items[items.length - 1].updated_at : pulledAt;
      await setSyncState('media_items', newestMediaUpdate);
    }
  } catch {
    // No bloquea la sincronización principal si falla el pull de metadatos de media.
  }

  // Sincroniza récords mensuales del mini juego Flappy Velyeli (sin bloquear si falla).
  try {
    await syncGameRecords();
  } catch {
    // Se reintentará en la próxima sincronización.
  }

  await setLastSyncedAt(pulledAt);
  return {
    pushed: pushedSessions + pushedMedia,
    pulled: sessions.length,
    at: pulledAt,
  };
}

async function pushPendingSessions(): Promise<number> {
  const pending = await pendingLocalSessions();
  if (!pending.length) return 0;

  const payload = pending.map((session) => ({
    id: session.id,
    category_id: session.category_id,
    title: session.title,
    started_at: session.started_at,
    ended_at: session.ended_at,
    status: session.status,
    had_intimacy: session.had_intimacy,
    notes: session.notes,
    created_by: session.created_by,
    created_at: session.created_at,
    updated_at: session.updated_at,
    deleted_at: session.deleted_at,
  }));

  const { error } = await supabase
    .from('sessions')
    .upsert(payload, { onConflict: 'id' });

  if (error) throw error;

  await markSessionsSynced(pending.map((session) => session.id));
  return pending.length;
}

async function flushPendingMedia(): Promise<number> {
  let count = 0;

  const deletes = await pendingLocalMediaDeletes();
  for (const item of deletes) {
    try {
      const { error } = await withTimeout(
        supabase
          .from('media_items')
          .update({ deleted_at: item.deleted_at })
          .eq('id', item.id),
      );
      if (!error) {
        await markLocalMediaDeleteSynced(item.id);
        count++;
      }
    } catch {
      // Se reintentará en la siguiente sincronización.
    }
  }

  const uploads = await pendingLocalMediaUploads();
  for (const item of uploads) {
    if (!item.local_uri) continue;
    try {
      const uploaded = await uploadSessionMedia(
        item.session_id,
        {
          uri: item.local_uri,
          mimeType: item.mime_type,
          fileSize: item.file_size_bytes,
          type: item.media_type === 'VIDEO' ? 'video' : 'image',
        },
        item.uploaded_by,
      );
      await replaceQueuedMediaWithSynced(item.id, uploaded);
      safeDeleteLocalFile(item.local_uri);
      count++;
    } catch {
      // Se reintentará en la siguiente sincronización.
    }
  }

  return count;
}

async function syncGameRecords(): Promise<void> {
  const pending = await pendingLocalGameRecords();
  for (const local of pending) {
    const { data: remote } = await withTimeout(
      supabase
        .from('game_records')
        .select('*')
        .eq('user_id', local.user_id)
        .eq('year', local.year)
        .eq('month', local.month)
        .maybeSingle<GameRecord>(),
    );

    const bestScore = Math.max(local.best_score, remote?.best_score ?? 0);
    const gamesPlayed = Math.max(local.games_played, remote?.games_played ?? 0);

    const { data: saved, error } = await withTimeout(
      supabase
        .from('game_records')
        .upsert(
          {
            user_id: local.user_id,
            year: local.year,
            month: local.month,
            best_score: bestScore,
            games_played: gamesPlayed,
          },
          { onConflict: 'user_id,year,month' },
        )
        .select()
        .single<GameRecord>(),
    );

    if (!error && saved) {
      await markGameRecordSynced(local.user_id, local.year, local.month, saved);
    }
  }

  const currentYear = new Date().getFullYear();
  const { data: allRows, error: pullError } = await withTimeout(
    supabase
      .from('game_records')
      .select('*')
      .gte('year', currentYear - 1)
      .order('year', { ascending: false })
      .order('month', { ascending: false }),
  );
  if (!pullError && allRows) {
    await upsertServerGameRecords(allRows as GameRecord[]);
  }
}
