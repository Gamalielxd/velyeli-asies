import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import {
  AllowedUser,
  AppSettings,
  CacheSnapshot,
  Category,
  GameRecord,
  ImportantDate,
  LocalMediaItem,
  LocalSession,
  MediaItem,
  MonthlyThemeLink,
  OfflineAuth,
  Session,
  Theme,
} from './types';
import { dateKey, parseDateKey } from './dates';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const SCHEMA = `
create table if not exists sessions (
  id text primary key,
  category_id text,
  title text,
  started_at text not null,
  ended_at text,
  status text not null default 'COMPLETED',
  had_intimacy integer not null default 0,
  notes text,
  created_by text,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  sync_status text not null default 'SYNCED'
);
create index if not exists idx_sessions_started on sessions (started_at desc);
create table if not exists categories (
  id text primary key,
  name text not null,
  color_hex text not null,
  icon_name text not null,
  sort_order integer not null default 0,
  is_default integer not null default 0,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  sync_status text not null default 'SYNCED'
);
create table if not exists allowed_users (
  id text primary key,
  auth_user_id text,
  email text not null,
  display_name text not null,
  birth_date text,
  avatar_url text,
  created_at text not null,
  updated_at text not null,
  sync_status text not null default 'SYNCED'
);
create table if not exists app_settings (
  id integer primary key,
  first_met_date text,
  relationship_start_date text,
  onboarding_completed integer not null default 0,
  theme_mode text not null default 'AUTO_MONTHLY',
  active_theme_id text,
  updated_at text not null,
  sync_status text not null default 'SYNCED'
);
create table if not exists themes (
  id text primary key,
  name text not null,
  is_custom integer not null default 0,
  primary_color text not null,
  secondary_color text not null,
  accent_color text not null,
  background_color text not null,
  surface_color text not null,
  background_drive_file_id text,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  sync_status text not null default 'SYNCED'
);
create table if not exists monthly_themes (
  month_number integer primary key,
  name text not null,
  theme_id text,
  updated_at text not null,
  sync_status text not null default 'SYNCED'
);
create table if not exists important_dates (
  id text primary key,
  system_key text,
  title text not null,
  description text,
  date_type text not null,
  event_date text not null,
  recurrence_interval_days integer,
  recurrence_day_of_month integer,
  notify_days_before integer not null default 1,
  last_completed_at text,
  icon_name text not null default 'calendar',
  color_hex text not null default '#FF6B8B',
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  sync_status text not null default 'SYNCED'
);
create table if not exists media_items (
  id text primary key,
  session_id text not null,
  drive_file_id text not null,
  thumbnail_drive_file_id text,
  media_type text not null,
  mime_type text not null,
  file_size_bytes integer not null,
  uploaded_by text,
  captured_at text,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  local_uri text,
  upload_status text not null default 'SYNCED',
  sync_status text not null default 'SYNCED'
);
create table if not exists sync_state (
  table_name text primary key,
  last_pulled_at text
);
create table if not exists game_records (
  id text primary key,
  user_id text not null,
  year integer not null,
  month integer not null,
  best_score integer not null default 0,
  games_played integer not null default 0,
  updated_at text not null,
  sync_status text not null default 'SYNCED',
  unique (user_id, year, month)
);
`;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('velyeli.db');
      await db.execAsync(`PRAGMA journal_mode = WAL;${SCHEMA}`);
      return db;
    })();
  }
  return dbPromise;
}

export async function initDb(): Promise<void> {
  await getDb();
}

interface SessionRow {
  id: string;
  category_id: string | null;
  title: string | null;
  started_at: string;
  ended_at: string | null;
  status: LocalSession['status'];
  had_intimacy: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: LocalSession['sync_status'];
  category_name?: string | null;
  category_color?: string | null;
  category_icon?: string | null;
}

function mapSession(row: SessionRow): LocalSession {
  return {
    ...row,
    had_intimacy: !!row.had_intimacy,
  };
}

const SESSION_SELECT = `
  select s.*, c.name as category_name, c.color_hex as category_color, c.icon_name as category_icon
  from sessions s
  left join categories c on c.id = s.category_id
`;

export async function getActiveLocalSession(): Promise<LocalSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<SessionRow>(
    `${SESSION_SELECT} where s.status = 'ACTIVE' and s.deleted_at is null order by s.started_at desc limit 1`,
  );
  return row ? mapSession(row) : null;
}

export async function getLocalSession(id: string): Promise<LocalSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<SessionRow>(
    `${SESSION_SELECT} where s.id = ?`,
    id,
  );
  return row ? mapSession(row) : null;
}

export async function startLocalSession(
  createdBy: string | null,
  categoryId: string | null = null,
): Promise<LocalSession> {
  const existing = await getActiveLocalSession();
  if (existing) return existing;

  const db = await getDb();
  const now = new Date().toISOString();
  const id = Crypto.randomUUID();

  await db.runAsync(
    `insert into sessions (
      id, category_id, title, started_at, ended_at, status, had_intimacy,
      notes, created_by, created_at, updated_at, deleted_at, sync_status
    ) values (?, ?, ?, ?, ?, 'ACTIVE', 0, null, ?, ?, ?, null, 'PENDING_SYNC')`,
    id,
    categoryId,
    null,
    now,
    null,
    createdBy,
    now,
    now,
  );

  const created = await getLocalSession(id);
  if (!created) throw new Error('No se pudo crear la sesión local');
  return created;
}

export async function stopLocalSession(id: string): Promise<LocalSession | null> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `update sessions
     set ended_at = ?, status = 'PENDING_DETAILS', updated_at = ?,
         sync_status = 'PENDING_SYNC'
     where id = ?`,
    now,
    now,
    id,
  );
  return getLocalSession(id);
}

export async function stopActiveLocalSession(): Promise<LocalSession | null> {
  const active = await getActiveLocalSession();
  if (!active) return null;
  return stopLocalSession(active.id);
}

export async function createManualLocalSession(input: {
  created_by: string | null;
  category_id: string | null;
  title: string | null;
  notes: string | null;
  had_intimacy: boolean;
  started_at: string;
  ended_at: string;
}): Promise<LocalSession> {
  const db = await getDb();
  const now = new Date().toISOString();
  const id = Crypto.randomUUID();

  await db.runAsync(
    `insert into sessions (
      id, category_id, title, started_at, ended_at, status, had_intimacy,
      notes, created_by, created_at, updated_at, deleted_at, sync_status
    ) values (?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?, null, 'PENDING_SYNC')`,
    id,
    input.category_id,
    input.title,
    input.started_at,
    input.ended_at,
    input.had_intimacy ? 1 : 0,
    input.notes,
    input.created_by,
    now,
    now,
  );

  const created = await getLocalSession(id);
  if (!created) throw new Error('No se pudo guardar la salida local');
  return created;
}

export async function completeLocalSessionDetails(
  id: string,
  patch: {
    category_id: string | null;
    title: string | null;
    notes: string | null;
    had_intimacy: boolean;
    started_at?: string;
    ended_at: string;
  },
): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  if (patch.started_at) {
    await db.runAsync(
      `update sessions
       set category_id = ?, title = ?, notes = ?, had_intimacy = ?,
           started_at = ?, ended_at = ?, status = 'COMPLETED', updated_at = ?,
           sync_status = 'PENDING_SYNC'
       where id = ?`,
      patch.category_id,
      patch.title,
      patch.notes,
      patch.had_intimacy ? 1 : 0,
      patch.started_at,
      patch.ended_at,
      now,
      id,
    );
    return;
  }

  await db.runAsync(
    `update sessions
     set category_id = ?, title = ?, notes = ?, had_intimacy = ?,
         ended_at = ?, status = 'COMPLETED', updated_at = ?,
         sync_status = 'PENDING_SYNC'
     where id = ?`,
    patch.category_id,
    patch.title,
    patch.notes,
    patch.had_intimacy ? 1 : 0,
    patch.ended_at,
    now,
    id,
  );
}

export async function softDeleteLocalSession(id: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `update sessions
     set deleted_at = ?, updated_at = ?, sync_status = 'PENDING_SYNC'
     where id = ?`,
    now,
    now,
    id,
  );
}

export async function loadMonthLocal(
  year: number,
  month: number,
): Promise<LocalSession[]> {
  const db = await getDb();
  const start = new Date(year, month - 1, 1).toISOString();
  const end = new Date(year, month, 1).toISOString();
  const rows = await db.getAllAsync<SessionRow>(
    `${SESSION_SELECT}
     where s.started_at >= ? and s.started_at < ? and s.deleted_at is null
     order by s.started_at asc`,
    start,
    end,
  );
  return rows.map(mapSession);
}

export async function loadDayLocal(key: string): Promise<LocalSession[]> {
  const db = await getDb();
  const date = parseDateKey(key);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const rows = await db.getAllAsync<SessionRow>(
    `${SESSION_SELECT}
     where s.started_at >= ? and s.started_at < ? and s.deleted_at is null
     order by s.started_at asc`,
    start.toISOString(),
    end.toISOString(),
  );
  return rows.map(mapSession);
}

export async function countPendingDetails(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>(
    `select count(*) as count from sessions where status = 'PENDING_DETAILS' and deleted_at is null`,
  );
  return row?.count ?? 0;
}

export async function loadPendingDetails(): Promise<LocalSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>(
    `${SESSION_SELECT}
     where s.status = 'PENDING_DETAILS' and s.deleted_at is null
     order by s.started_at desc`,
  );
  return rows.map(mapSession);
}

export async function pendingLocalSessions(): Promise<Session[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SessionRow>(
    `select * from sessions where sync_status = 'PENDING_SYNC'`,
  );
  return rows.map(mapSession);
}

export async function upsertServerSessions(sessions: Session[]): Promise<void> {
  if (!sessions.length) return;
  const db = await getDb();

  await db.withExclusiveTransactionAsync(async () => {
    for (const session of sessions) {
      const local = await db.getFirstAsync<{ sync_status: string }>(
        'select sync_status from sessions where id = ?',
        session.id,
      );
      if (local?.sync_status === 'PENDING_SYNC') continue;

      await db.runAsync(
        `insert into sessions (
          id, category_id, title, started_at, ended_at, status, had_intimacy,
          notes, created_by, created_at, updated_at, deleted_at, sync_status
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')
        on conflict(id) do update set
          category_id = excluded.category_id,
          title = excluded.title,
          started_at = excluded.started_at,
          ended_at = excluded.ended_at,
          status = excluded.status,
          had_intimacy = excluded.had_intimacy,
          notes = excluded.notes,
          created_by = excluded.created_by,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          sync_status = 'SYNCED'`,
        session.id,
        session.category_id,
        session.title,
        session.started_at,
        session.ended_at,
        session.status,
        session.had_intimacy ? 1 : 0,
        session.notes,
        session.created_by,
        session.created_at,
        session.updated_at,
        session.deleted_at,
      );
    }
  });
}

export async function markSessionsSynced(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  for (const id of ids) {
    await db.runAsync(
      `update sessions set sync_status = 'SYNCED' where id = ?`,
      id,
    );
  }
}

export async function getSyncState(tableName: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ last_pulled_at: string | null }>(
    'select last_pulled_at from sync_state where table_name = ?',
    tableName,
  );
  return row?.last_pulled_at ?? null;
}

export async function setSyncState(
  tableName: string,
  value: string,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `insert into sync_state (table_name, last_pulled_at) values (?, ?)
     on conflict(table_name) do update set last_pulled_at = excluded.last_pulled_at`,
    tableName,
    value,
  );
}

export async function deleteSyncState(tableName: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('delete from sync_state where table_name = ?', tableName);
}

export async function saveOfflineAuth(userId: string, email: string): Promise<void> {
  const payload: OfflineAuth = {
    userId,
    email: email.toLowerCase(),
    savedAt: new Date().toISOString(),
  };
  await setSyncState('offline_auth', JSON.stringify(payload));
}

export async function loadOfflineAuth(): Promise<OfflineAuth | null> {
  const raw = await getSyncState('offline_auth');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OfflineAuth>;
    if (!parsed.userId || !parsed.email) return null;
    return {
      userId: parsed.userId,
      email: parsed.email.toLowerCase(),
      savedAt: parsed.savedAt ?? '',
    };
  } catch {
    return null;
  }
}

export async function clearOfflineAuth(): Promise<void> {
  await deleteSyncState('offline_auth');
}

export async function getLastSyncedAt(): Promise<string | null> {
  return getSyncState('last_synced_at');
}

export async function setLastSyncedAt(at: string): Promise<void> {
  await setSyncState('last_synced_at', at);
}

export async function countLocalSessions(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>(
    'select count(*) as count from sessions',
  );
  return row?.count ?? 0;
}

export async function loadLocalMediaForSession(
  sessionId: string,
): Promise<LocalMediaItem[]> {
  const db = await getDb();
  return db.getAllAsync<LocalMediaItem>(
    `select * from media_items
     where session_id = ? and deleted_at is null and sync_status != 'PENDING_DELETE'
     order by created_at asc`,
    sessionId,
  );
}

export async function loadFirstLocalImagesForSessions(
  sessionIds: string[],
): Promise<Record<string, Pick<LocalMediaItem, 'drive_file_id' | 'local_uri'>>> {
  if (!sessionIds.length) return {};
  const db = await getDb();
  const placeholders = sessionIds.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{
    session_id: string;
    drive_file_id: string;
    local_uri: string | null;
  }>(
    `select session_id, drive_file_id, local_uri from media_items
     where session_id in (${placeholders})
       and media_type = 'IMAGE'
       and deleted_at is null
       and sync_status != 'PENDING_DELETE'
     order by created_at asc`,
    ...sessionIds,
  );

  const map: Record<string, Pick<LocalMediaItem, 'drive_file_id' | 'local_uri'>> = {};
  for (const row of rows) {
    if (!map[row.session_id] && (row.local_uri || row.drive_file_id)) {
      map[row.session_id] = {
        drive_file_id: row.drive_file_id,
        local_uri: row.local_uri,
      };
    }
  }
  return map;
}

export async function upsertServerMediaItems(items: MediaItem[]): Promise<void> {
  if (!items.length) return;
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async () => {
    for (const item of items) {
      const existing = await db.getFirstAsync<{
        sync_status: string;
        upload_status: string;
        local_uri: string | null;
      }>(
        'select sync_status, upload_status, local_uri from media_items where id = ?',
        item.id,
      );
      if (
        existing?.sync_status === 'PENDING_DELETE' ||
        existing?.upload_status === 'PENDING_UPLOAD'
      ) {
        continue;
      }

      await db.runAsync(
        `insert into media_items (
          id, session_id, drive_file_id, thumbnail_drive_file_id, media_type,
          mime_type, file_size_bytes, uploaded_by, captured_at, created_at,
          updated_at, deleted_at, local_uri, upload_status, sync_status
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', 'SYNCED')
        on conflict(id) do update set
          session_id = excluded.session_id,
          drive_file_id = excluded.drive_file_id,
          thumbnail_drive_file_id = excluded.thumbnail_drive_file_id,
          media_type = excluded.media_type,
          mime_type = excluded.mime_type,
          file_size_bytes = excluded.file_size_bytes,
          uploaded_by = excluded.uploaded_by,
          captured_at = excluded.captured_at,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          upload_status = 'SYNCED',
          sync_status = 'SYNCED'`,
        item.id,
        item.session_id,
        item.drive_file_id,
        item.thumbnail_drive_file_id,
        item.media_type,
        item.mime_type,
        item.file_size_bytes,
        item.uploaded_by,
        item.captured_at,
        item.created_at,
        item.updated_at,
        item.deleted_at,
        existing?.local_uri ?? null,
      );
    }
  });
}

export async function queueLocalMediaUpload(input: {
  session_id: string;
  local_uri: string;
  media_type: 'IMAGE' | 'VIDEO';
  mime_type: string;
  file_size_bytes: number;
  uploaded_by: string | null;
}): Promise<LocalMediaItem> {
  const db = await getDb();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();

  await db.runAsync(
    `insert into media_items (
      id, session_id, drive_file_id, thumbnail_drive_file_id, media_type,
      mime_type, file_size_bytes, uploaded_by, captured_at, created_at,
      updated_at, deleted_at, local_uri, upload_status, sync_status
    ) values (?, ?, '', null, ?, ?, ?, ?, ?, ?, ?, null, ?, 'PENDING_UPLOAD', 'PENDING_SYNC')`,
    id,
    input.session_id,
    input.media_type,
    input.mime_type,
    input.file_size_bytes,
    input.uploaded_by,
    now,
    now,
    now,
    input.local_uri,
  );

  return {
    id,
    session_id: input.session_id,
    drive_file_id: '',
    thumbnail_drive_file_id: null,
    media_type: input.media_type,
    mime_type: input.mime_type,
    file_size_bytes: input.file_size_bytes,
    uploaded_by: input.uploaded_by,
    captured_at: now,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    local_uri: input.local_uri,
    upload_status: 'PENDING_UPLOAD',
    sync_status: 'PENDING_SYNC',
  };
}

export async function pendingLocalMediaUploads(): Promise<LocalMediaItem[]> {
  const db = await getDb();
  return db.getAllAsync<LocalMediaItem>(
    `select * from media_items
     where upload_status = 'PENDING_UPLOAD' and deleted_at is null
     order by created_at asc`,
  );
}

export async function replaceQueuedMediaWithSynced(
  localId: string,
  synced: MediaItem,
): Promise<void> {
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async () => {
    await db.runAsync('delete from media_items where id = ?', localId);
    await db.runAsync(
      `insert or replace into media_items (
        id, session_id, drive_file_id, thumbnail_drive_file_id, media_type,
        mime_type, file_size_bytes, uploaded_by, captured_at, created_at,
        updated_at, deleted_at, local_uri, upload_status, sync_status
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null, 'SYNCED', 'SYNCED')`,
      synced.id,
      synced.session_id,
      synced.drive_file_id,
      synced.thumbnail_drive_file_id,
      synced.media_type,
      synced.mime_type,
      synced.file_size_bytes,
      synced.uploaded_by,
      synced.captured_at,
      synced.created_at,
      synced.updated_at,
      synced.deleted_at,
    );
  });
}

export async function softDeleteLocalMedia(id: string): Promise<{ wasPendingUpload: boolean; localUri: string | null }> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{
    upload_status: string;
    local_uri: string | null;
  }>('select upload_status, local_uri from media_items where id = ?', id);

  if (existing?.upload_status === 'PENDING_UPLOAD') {
    await db.runAsync('delete from media_items where id = ?', id);
    return { wasPendingUpload: true, localUri: existing.local_uri };
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `update media_items
     set deleted_at = ?, updated_at = ?, sync_status = 'PENDING_DELETE'
     where id = ?`,
    now,
    now,
    id,
  );
  return { wasPendingUpload: false, localUri: existing?.local_uri ?? null };
}

export async function pendingLocalMediaDeletes(): Promise<Array<{ id: string; deleted_at: string }>> {
  const db = await getDb();
  return db.getAllAsync<{ id: string; deleted_at: string }>(
    `select id, deleted_at from media_items where sync_status = 'PENDING_DELETE'`,
  );
}

export async function markLocalMediaDeleteSynced(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `update media_items set sync_status = 'SYNCED' where id = ?`,
    id,
  );
}

export async function loadMonthGameRecords(
  year: number,
  month: number,
): Promise<GameRecord[]> {
  const db = await getDb();
  return db.getAllAsync<GameRecord>(
    `select * from game_records
     where year = ? and month = ?
     order by best_score desc, games_played desc`,
    year,
    month,
  );
}

export async function recordLocalGameScore(
  userId: string,
  year: number,
  month: number,
  score: number,
): Promise<{ record: GameRecord; isNewBest: boolean }> {
  const db = await getDb();
  const existing = await db.getFirstAsync<GameRecord>(
    `select * from game_records where user_id = ? and year = ? and month = ?`,
    userId,
    year,
    month,
  );

  const now = new Date().toISOString();
  const prevBest = existing?.best_score ?? 0;
  const isNewBest = score > prevBest;
  const nextBest = Math.max(prevBest, score);
  const nextPlayed = (existing?.games_played ?? 0) + 1;
  const id = existing?.id ?? Crypto.randomUUID();

  await db.runAsync(
    `insert into game_records (
      id, user_id, year, month, best_score, games_played, updated_at, sync_status
    ) values (?, ?, ?, ?, ?, ?, ?, 'PENDING_SYNC')
    on conflict(user_id, year, month) do update set
      best_score = excluded.best_score,
      games_played = excluded.games_played,
      updated_at = excluded.updated_at,
      sync_status = 'PENDING_SYNC'`,
    id,
    userId,
    year,
    month,
    nextBest,
    nextPlayed,
    now,
  );

  return {
    record: {
      id,
      user_id: userId,
      year,
      month,
      best_score: nextBest,
      games_played: nextPlayed,
      updated_at: now,
      sync_status: 'PENDING_SYNC',
    },
    isNewBest,
  };
}

export async function pendingLocalGameRecords(): Promise<GameRecord[]> {
  const db = await getDb();
  return db.getAllAsync<GameRecord>(
    `select * from game_records where sync_status = 'PENDING_SYNC'`,
  );
}

export async function upsertServerGameRecords(
  records: GameRecord[],
): Promise<void> {
  if (!records.length) return;
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async () => {
    for (const rec of records) {
      const existing = await db.getFirstAsync<GameRecord>(
        `select * from game_records where user_id = ? and year = ? and month = ?`,
        rec.user_id,
        rec.year,
        rec.month,
      );
      if (existing?.sync_status === 'PENDING_SYNC') {
        const mergedBest = Math.max(existing.best_score, rec.best_score);
        const mergedPlayed = Math.max(existing.games_played, rec.games_played);
        await db.runAsync(
          `update game_records set best_score = ?, games_played = ? where id = ?`,
          mergedBest,
          mergedPlayed,
          existing.id,
        );
        continue;
      }

      await db.runAsync(
        `insert into game_records (
          id, user_id, year, month, best_score, games_played, updated_at, sync_status
        ) values (?, ?, ?, ?, ?, ?, ?, 'SYNCED')
        on conflict(user_id, year, month) do update set
          id = excluded.id,
          best_score = excluded.best_score,
          games_played = excluded.games_played,
          updated_at = excluded.updated_at,
          sync_status = 'SYNCED'`,
        rec.id,
        rec.user_id,
        rec.year,
        rec.month,
        rec.best_score,
        rec.games_played,
        rec.updated_at,
      );
    }
  });
}

export async function markGameRecordSynced(
  userId: string,
  year: number,
  month: number,
  synced: GameRecord,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `update game_records
     set id = ?, best_score = ?, games_played = ?, updated_at = ?, sync_status = 'SYNCED'
     where user_id = ? and year = ? and month = ?`,
    synced.id,
    synced.best_score,
    synced.games_played,
    synced.updated_at,
    userId,
    year,
    month,
  );
}

export async function saveCache(snapshot: CacheSnapshot): Promise<void> {
  const db = await getDb();

  await db.withExclusiveTransactionAsync(async () => {
    if (snapshot.settings) {
      const settings = snapshot.settings;
      await db.runAsync(
        `insert or replace into app_settings (
          id, first_met_date, relationship_start_date, onboarding_completed,
          theme_mode, active_theme_id, updated_at, sync_status
        ) values (1, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
        settings.first_met_date,
        settings.relationship_start_date,
        settings.onboarding_completed ? 1 : 0,
        settings.theme_mode,
        settings.active_theme_id,
        settings.updated_at,
      );
    }

    await replaceUsers(db, snapshot.users);
    await replaceCategories(db, snapshot.categories);
    await replaceThemes(db, snapshot.themes);
    await replaceMonthly(db, snapshot.monthly);
    await replaceImportantDates(db, snapshot.importantDates);
  });
}

async function replaceUsers(db: SQLite.SQLiteDatabase, users: AllowedUser[]) {
  await db.runAsync('delete from allowed_users');
  for (const user of users) {
    await db.runAsync(
      `insert into allowed_users (
        id, auth_user_id, email, display_name, birth_date, avatar_url,
        created_at, updated_at, sync_status
      ) values (?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
      user.id,
      user.auth_user_id,
      user.email,
      user.display_name,
      user.birth_date,
      user.avatar_url,
      user.created_at,
      user.updated_at,
    );
  }
}

async function replaceCategories(
  db: SQLite.SQLiteDatabase,
  categories: Category[],
) {
  await db.runAsync('delete from categories');
  for (const category of categories) {
    await db.runAsync(
      `insert into categories (
        id, name, color_hex, icon_name, sort_order, is_default,
        created_at, updated_at, deleted_at, sync_status
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
      category.id,
      category.name,
      category.color_hex,
      category.icon_name,
      category.sort_order,
      category.is_default ? 1 : 0,
      category.created_at,
      category.updated_at,
      category.deleted_at,
    );
  }
}

async function replaceThemes(db: SQLite.SQLiteDatabase, themes: Theme[]) {
  await db.runAsync('delete from themes');
  for (const theme of themes) {
    await db.runAsync(
      `insert into themes (
        id, name, is_custom, primary_color, secondary_color, accent_color,
        background_color, surface_color, background_drive_file_id,
        created_at, updated_at, deleted_at, sync_status
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
      theme.id,
      theme.name,
      theme.is_custom ? 1 : 0,
      theme.primary_color,
      theme.secondary_color,
      theme.accent_color,
      theme.background_color,
      theme.surface_color,
      theme.background_drive_file_id,
      theme.created_at,
      theme.updated_at,
      theme.deleted_at,
    );
  }
}

async function replaceMonthly(
  db: SQLite.SQLiteDatabase,
  monthly: MonthlyThemeLink[],
) {
  await db.runAsync('delete from monthly_themes');
  for (const link of monthly) {
    await db.runAsync(
      `insert into monthly_themes (
        month_number, name, theme_id, updated_at, sync_status
      ) values (?, ?, ?, ?, 'SYNCED')`,
      link.month_number,
      link.name,
      link.theme_id,
      link.updated_at,
    );
  }
}

async function replaceImportantDates(
  db: SQLite.SQLiteDatabase,
  dates: ImportantDate[],
) {
  await db.runAsync('delete from important_dates');
  for (const date of dates) {
    await db.runAsync(
      `insert into important_dates (
        id, system_key, title, description, date_type, event_date,
        recurrence_interval_days, recurrence_day_of_month, notify_days_before,
        last_completed_at, icon_name, color_hex, created_at, updated_at,
        deleted_at, sync_status
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
      date.id,
      date.system_key,
      date.title,
      date.description,
      date.date_type,
      date.event_date,
      date.recurrence_interval_days,
      date.recurrence_day_of_month,
      date.notify_days_before,
      date.last_completed_at,
      date.icon_name,
      date.color_hex,
      date.created_at,
      date.updated_at,
      date.deleted_at,
    );
  }
}

interface SettingsRow {
  id: number;
  first_met_date: string | null;
  relationship_start_date: string | null;
  onboarding_completed: number;
  theme_mode: AppSettings['theme_mode'];
  active_theme_id: string | null;
  updated_at: string;
}

interface UserRow {
  id: string;
  auth_user_id: string | null;
  email: string;
  display_name: string;
  birth_date: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

interface CategoryRow {
  id: string;
  name: string;
  color_hex: string;
  icon_name: string;
  sort_order: number;
  is_default: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface ThemeRow {
  id: string;
  name: string;
  is_custom: number;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  background_drive_file_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface MonthlyRow {
  month_number: number;
  name: string;
  theme_id: string | null;
  updated_at: string;
}

interface ImportantDateRow {
  id: string;
  system_key: string | null;
  title: string;
  description: string | null;
  date_type: ImportantDate['date_type'];
  event_date: string;
  recurrence_interval_days: number | null;
  recurrence_day_of_month: number | null;
  notify_days_before: number;
  last_completed_at: string | null;
  icon_name: string;
  color_hex: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export async function loadCache(): Promise<CacheSnapshot> {
  const db = await getDb();

  const settingsRow = await db.getFirstAsync<SettingsRow>(
    'select * from app_settings where id = 1',
  );
  const users = await db.getAllAsync<UserRow>(
    'select * from allowed_users order by created_at asc',
  );
  const categories = await db.getAllAsync<CategoryRow>(
    'select * from categories order by sort_order asc',
  );
  const themes = await db.getAllAsync<ThemeRow>(
    'select * from themes order by created_at asc',
  );
  const monthly = await db.getAllAsync<MonthlyRow>(
    'select * from monthly_themes order by month_number asc',
  );
  const importantDates = await db.getAllAsync<ImportantDateRow>(
    'select * from important_dates order by event_date asc',
  );

  return {
    settings: settingsRow
      ? {
          ...settingsRow,
          onboarding_completed: !!settingsRow.onboarding_completed,
        }
      : null,
    users,
    categories: categories.map((c) => ({ ...c, is_default: !!c.is_default })),
    themes: themes.map((t) => ({ ...t, is_custom: !!t.is_custom })),
    monthly,
    importantDates,
  };
}

export async function localStatsForDay(key: string): Promise<{
  sessions: number;
  hours: number;
}> {
  const sessions = await loadDayLocal(key);
  const hours = sessions.reduce((acc, session) => {
    if (!session.ended_at) return acc;
    return (
      acc +
      (new Date(session.ended_at).getTime() -
        new Date(session.started_at).getTime()) /
        3_600_000
    );
  }, 0);
  return { sessions: sessions.length, hours };
}

export function dayKeyOf(session: Session): string {
  return dateKey(new Date(session.started_at));
}
