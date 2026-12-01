import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import { GameRecord } from './models';

export interface PlayerRecordSummary {
  userId: string;
  name: string;
  bestScore: number;
  gamesPlayed: number;
  monthsWon?: number;
  bestMonth?: number | null;
}

@Injectable({ providedIn: 'root' })
export class GameRecordsService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);

  async loadMonth(year: number, month: number): Promise<GameRecord[]> {
    const cacheKey = `game_records_${year}_${String(month).padStart(2, '0')}`;
    try {
      const { data, error } = await this.supabase
        .from('game_records')
        .select('*')
        .eq('year', year)
        .eq('month', month)
        .order('best_score', { ascending: false });

      if (error) throw error;
      const rows = (data ?? []) as GameRecord[];
      this.cache.set(cacheKey, rows);
      return rows;
    } catch {
      return this.cache.get<GameRecord[]>(cacheKey) ?? [];
    }
  }

  async loadYear(year: number): Promise<GameRecord[]> {
    const cacheKey = `game_records_year_${year}`;
    try {
      const { data, error } = await this.supabase
        .from('game_records')
        .select('*')
        .eq('year', year)
        .order('month', { ascending: true });

      if (error) throw error;
      const rows = (data ?? []) as GameRecord[];
      this.cache.set(cacheKey, rows);
      return rows;
    } catch {
      return this.cache.get<GameRecord[]>(cacheKey) ?? [];
    }
  }

  async submitScore(
    score: number,
    date: Date = new Date(),
  ): Promise<{ record: GameRecord | null; isNewBest: boolean }> {
    const me = this.settings.currentUser();
    if (!me) return { record: null, isNewBest: false };

    const year = date.getFullYear();
    const month = date.getMonth() + 1;

    const { data: existing, error: fetchError } = await this.supabase
      .from('game_records')
      .select('*')
      .eq('user_id', me.id)
      .eq('year', year)
      .eq('month', month)
      .maybeSingle<GameRecord>();

    if (fetchError) throw fetchError;

    const prevBest = existing?.best_score ?? 0;
    const isNewBest = score > prevBest;
    const nextBest = Math.max(prevBest, score);
    const nextPlayed = (existing?.games_played ?? 0) + 1;

    const { data: saved, error: upsertError } = await this.supabase
      .from('game_records')
      .upsert(
        {
          user_id: me.id,
          year,
          month,
          best_score: nextBest,
          games_played: nextPlayed,
        },
        { onConflict: 'user_id,year,month' },
      )
      .select()
      .single<GameRecord>();

    if (upsertError) throw upsertError;
    return { record: saved, isNewBest };
  }

  buildMonthlyLeaderboard(records: GameRecord[]): PlayerRecordSummary[] {
    const users = this.settings.users();
    return users
      .map((user) => {
        const rec = records.find((r) => r.user_id === user.id);
        return {
          userId: user.id,
          name: user.display_name,
          bestScore: rec?.best_score ?? 0,
          gamesPlayed: rec?.games_played ?? 0,
        };
      })
      .sort((a, b) => b.bestScore - a.bestScore || b.gamesPlayed - a.gamesPlayed);
  }

  buildYearlyLeaderboard(records: GameRecord[]): PlayerRecordSummary[] {
    const users = this.settings.users();
    const months = Array.from(new Set(records.map((r) => r.month)));

    const winsByUser = new Map<string, number>();
    for (const m of months) {
      const monthRows = records.filter((r) => r.month === m && r.best_score > 0);
      if (!monthRows.length) continue;
      const top = Math.max(...monthRows.map((r) => r.best_score));
      const winners = monthRows.filter((r) => r.best_score === top);
      if (winners.length === 1) {
        const uid = winners[0].user_id;
        winsByUser.set(uid, (winsByUser.get(uid) ?? 0) + 1);
      }
    }

    return users
      .map((user) => {
        const mine = records.filter((r) => r.user_id === user.id);
        let bestScore = 0;
        let bestMonth: number | null = null;
        let gamesPlayed = 0;
        for (const row of mine) {
          gamesPlayed += row.games_played;
          if (row.best_score > bestScore) {
            bestScore = row.best_score;
            bestMonth = row.month;
          }
        }
        return {
          userId: user.id,
          name: user.display_name,
          bestScore,
          gamesPlayed,
          monthsWon: winsByUser.get(user.id) ?? 0,
          bestMonth,
        };
      })
      .sort((a, b) => b.bestScore - a.bestScore || (b.monthsWon ?? 0) - (a.monthsWon ?? 0));
  }
}
