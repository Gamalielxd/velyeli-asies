import * as Network from 'expo-network';
import { supabase, isSupabaseConfigured } from './supabase';
import {
  getSyncState,
  markSessionsSynced,
  pendingLocalSessions,
  saveCache,
  setSyncState,
  upsertServerSessions,
} from './db';
import {
  AllowedUser,
  AppSettings,
  Category,
  ImportantDate,
  MonthlyThemeLink,
  Session,
  Theme,
} from './types';

export interface SyncResult {
  pushed: number;
  pulled: number;
  at: string;
}

export async function syncAll(): Promise<SyncResult> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no está configurado en apps/mobile/.env');
  }

  const network = await Network.getNetworkStateAsync();
  if (!network.isConnected) {
    throw new Error('Sin conexión a internet');
  }

  const pushed = await pushPendingSessions();
  const pulledAt = new Date().toISOString();

  const [settingsRes, usersRes, categoriesRes, themesRes, monthlyRes, datesRes] =
    await Promise.all([
      supabase.from('app_settings').select('*').eq('id', 1).maybeSingle<AppSettings>(),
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
    ]);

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

  const lastPulled = await getSyncState('sessions');
  let query = supabase
    .from('sessions')
    .select('*')
    .order('updated_at', { ascending: true })
    .limit(1000);
  if (lastPulled) {
    query = query.gt('updated_at', lastPulled);
  }

  const sessionsRes = await query;
  if (sessionsRes.error) throw sessionsRes.error;

  const sessions = (sessionsRes.data ?? []) as Session[];
  await upsertServerSessions(sessions);
  await setSyncState('sessions', pulledAt);

  return { pushed, pulled: sessions.length, at: pulledAt };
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
