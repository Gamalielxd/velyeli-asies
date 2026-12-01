import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameRecordsService } from './game-records.service';
import { SettingsService } from './settings.service';
import { SupabaseService } from './supabase.service';
import { AllowedUser, GameRecord } from './models';

describe('GameRecordsService', () => {
  const users: AllowedUser[] = [
    {
      id: 'u-gama',
      auth_user_id: null,
      email: 'gama@example.com',
      display_name: 'Gama',
      birth_date: null,
      avatar_url: null,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'u-vely',
      auth_user_id: null,
      email: 'vely@example.com',
      display_name: 'Vely',
      birth_date: null,
      avatar_url: null,
      created_at: '',
      updated_at: '',
    },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        GameRecordsService,
        { provide: SupabaseService, useValue: { client: {} } },
        {
          provide: SettingsService,
          useValue: {
            users: signal(users),
            currentUser: signal(users[0]),
          },
        },
      ],
    });
  });

  it('builds monthly leaderboard sorted by best score', () => {
    const svc = TestBed.inject(GameRecordsService);
    const records: GameRecord[] = [
      { id: '1', user_id: 'u-gama', year: 2026, month: 11, best_score: 14, games_played: 5, updated_at: '' },
      { id: '2', user_id: 'u-vely', year: 2026, month: 11, best_score: 22, games_played: 3, updated_at: '' },
    ];
    const lb = svc.buildMonthlyLeaderboard(records);
    expect(lb[0]).toMatchObject({ name: 'Vely', bestScore: 22, gamesPlayed: 3 });
    expect(lb[1]).toMatchObject({ name: 'Gama', bestScore: 14, gamesPlayed: 5 });
  });

  it('computes yearly best score, best month, and months won without awarding ties', () => {
    const svc = TestBed.inject(GameRecordsService);
    const records: GameRecord[] = [
      { id: '1', user_id: 'u-gama', year: 2026, month: 10, best_score: 30, games_played: 4, updated_at: '' },
      { id: '2', user_id: 'u-vely', year: 2026, month: 10, best_score: 12, games_played: 2, updated_at: '' },
      { id: '3', user_id: 'u-gama', year: 2026, month: 11, best_score: 15, games_played: 1, updated_at: '' },
      { id: '4', user_id: 'u-vely', year: 2026, month: 11, best_score: 15, games_played: 2, updated_at: '' },
    ];
    const lb = svc.buildYearlyLeaderboard(records);
    expect(lb[0]).toMatchObject({
      name: 'Gama',
      bestScore: 30,
      bestMonth: 10,
      monthsWon: 1,
      gamesPlayed: 5,
    });
    expect(lb[1]).toMatchObject({
      name: 'Vely',
      bestScore: 15,
      bestMonth: 11,
      monthsWon: 0,
      gamesPlayed: 4,
    });
  });
});
