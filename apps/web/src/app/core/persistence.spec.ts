import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from './auth.service';
import { CategoriesService } from './categories.service';
import { ImportantDatesService } from './important-dates.service';
import { MediaService } from './media.service';
import { SessionsService } from './sessions.service';
import { SettingsService } from './settings.service';
import { SupabaseService } from './supabase.service';
import { ThemesService } from './themes.service';

interface RecordedOp {
  table: string;
  action: 'select' | 'insert' | 'update' | 'upsert';
  payload?: unknown;
  filters: Array<[string, string, unknown]>;
}

function createFakeSupabase() {
  const ops: RecordedOp[] = [];
  let idCounter = 1;
  const db: Record<string, Array<Record<string, unknown>>> = {
    allowed_users: [
      {
        id: 'user-1',
        auth_user_id: 'auth-1',
        email: 'gama@ejemplo.com',
        display_name: 'Gama',
        birth_date: null,
        avatar_url: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'user-2',
        auth_user_id: 'auth-2',
        email: 'vely@ejemplo.com',
        display_name: 'Vely',
        birth_date: null,
        avatar_url: null,
        created_at: '2026-01-01T00:00:01Z',
        updated_at: '2026-01-01T00:00:01Z',
      },
    ],
    app_settings: [
      {
        id: 1,
        first_met_date: null,
        relationship_start_date: null,
        onboarding_completed: false,
        theme_mode: 'AUTO_MONTHLY',
        active_theme_id: null,
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
    categories: [
      {
        id: 'cat-1',
        name: 'Cita',
        color_hex: '#FF5C8A',
        icon_name: 'heart',
        sort_order: 1,
        is_default: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        deleted_at: null,
      },
    ],
    sessions: [],
    media_items: [],
    important_dates: [],
    themes: [
      {
        id: 'theme-feb',
        name: 'Febrero',
        is_custom: false,
        primary_color: '#E63946',
        secondary_color: '#FFB3C1',
        accent_color: '#FF758F',
        background_color: '#FFF5F7',
        surface_color: '#FFFFFF',
        background_drive_file_id: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        deleted_at: null,
      },
    ],
    monthly_themes: [
      {
        month_number: 2,
        name: 'Febrero',
        theme_id: 'theme-feb',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
  };

  function makeBuilder(table: string) {
    let action: RecordedOp['action'] = 'select';
    let payload: unknown;
    let upsertConflict: string | undefined;
    const filters: Array<[string, string, unknown]> = [];

    const execute = (mode: 'many' | 'single' | 'maybeSingle') => {
      ops.push({ table, action, payload, filters: [...filters] });
      const rows = db[table] ?? [];

      const matchRow = (row: Record<string, unknown>) =>
        filters.every(([kind, col, val]) => {
          if (kind === 'eq') return row[col] === val;
          if (kind === 'is') return row[col] === val;
          return true;
        });

      let result: unknown;
      if (action === 'select') {
        const matched = rows.filter(matchRow);
        result = mode === 'many' ? matched : (matched[0] ?? null);
      } else if (action === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const inserted = list.map((item) => {
          const record = {
            id: `gen-${idCounter++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
            ...(item as Record<string, unknown>),
          };
          rows.push(record);
          return record;
        });
        result = mode === 'many' ? inserted : inserted[0];
      } else if (action === 'update') {
        const updated: Array<Record<string, unknown>> = [];
        for (const row of rows) {
          if (matchRow(row)) {
            Object.assign(row, payload, { updated_at: new Date().toISOString() });
            updated.push(row);
          }
        }
        result = mode === 'many' ? updated : (updated[0] ?? null);
      } else if (action === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const upserted: Array<Record<string, unknown>> = [];
        for (const item of list) {
          const rec = item as Record<string, unknown>;
          const existing = upsertConflict
            ? rows.find((r) => r[upsertConflict!] === rec[upsertConflict!])
            : undefined;
          if (existing) {
            Object.assign(existing, rec, { updated_at: new Date().toISOString() });
            upserted.push(existing);
          } else {
            const created = {
              id: `gen-${idCounter++}`,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              deleted_at: null,
              ...rec,
            };
            rows.push(created);
            upserted.push(created);
          }
        }
        result = mode === 'many' ? upserted : upserted[0];
      }

      return Promise.resolve({ data: result, error: null });
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (data: unknown) => {
        action = 'insert';
        payload = data;
        return builder;
      },
      update: (data: unknown) => {
        action = 'update';
        payload = data;
        return builder;
      },
      upsert: (data: unknown, opts?: { onConflict?: string }) => {
        action = 'upsert';
        payload = data;
        upsertConflict = opts?.onConflict;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push(['eq', col, val]);
        return builder;
      },
      is: (col: string, val: unknown) => {
        filters.push(['is', col, val]);
        return builder;
      },
      gte: () => builder,
      lt: () => builder,
      order: () => builder,
      limit: () => builder,
      single: () => execute('single'),
      maybeSingle: () => execute('maybeSingle'),
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
        execute('many').then(resolve, reject),
    };

    return builder;
  }

  const client = {
    from: (table: string) => makeBuilder(table),
    functions: {
      invoke: vi.fn(async () => ({
        data: { uploadUrl: 'https://www.googleapis.com/upload/drive/v3/fake-session' },
        error: null,
      })),
    },
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jwt-test-token',
            user: { email: 'gama@ejemplo.com' },
          },
        },
      }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({
      on: function () {
        return this;
      },
      subscribe: () => ({}),
    }),
  };

  return { client, db, ops };
}

describe('DB persistence flows (tiempos, fechas, personalización y Drive)', () => {
  let fake: ReturnType<typeof createFakeSupabase>;

  beforeEach(() => {
    fake = createFakeSupabase();
    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: { client: fake.client } },
        AuthService,
        SettingsService,
        SessionsService,
        ImportantDatesService,
        ThemesService,
        CategoriesService,
        MediaService,
      ],
    });
  });

  it('persists timer sessions: start, single-active guard, stop -> PENDING_DETAILS, update -> COMPLETED, softDelete', async () => {
    const settings = TestBed.inject(SettingsService);
    const sessions = TestBed.inject(SessionsService);
    await settings.ensureLoaded(true);

    const started = await sessions.start('cat-1');
    expect(started.status).toBe('ACTIVE');
    expect(started.ended_at).toBeNull();
    expect(fake.db['sessions']).toHaveLength(1);

    // Calling start() while active returns the same session without duplicating
    const secondStart = await sessions.start('cat-1');
    expect(secondStart.id).toBe(started.id);
    expect(fake.db['sessions']).toHaveLength(1);

    const stopped = await sessions.stop(started.id);
    expect(stopped?.status).toBe('PENDING_DETAILS');
    expect(stopped?.ended_at).toBeTruthy();

    const completed = await sessions.update(started.id, {
      title: 'Cita especial',
      had_intimacy: true,
      notes: 'Muy bonito día',
      status: 'COMPLETED',
    });
    expect(completed.status).toBe('COMPLETED');
    expect(completed.had_intimacy).toBe(true);
    expect(completed.title).toBe('Cita especial');

    await sessions.softDelete(started.id);
    expect(fake.db['sessions'][0]['deleted_at']).toBeTruthy();
  });

  it('persists onboarding dates and syncs all 4 system milestones into important_dates', async () => {
    const settings = TestBed.inject(SettingsService);
    await settings.ensureLoaded(true);

    await settings.completeOnboarding({
      users: [
        { id: 'user-1', display_name: 'Gama', birth_date: '2001-05-10' },
        { id: 'user-2', display_name: 'Vely', birth_date: '2002-08-20' },
      ],
      first_met_date: '2023-03-15',
      relationship_start_date: '2023-06-01',
    });

    expect(fake.db['app_settings'][0]['onboarding_completed']).toBe(true);
    expect(fake.db['app_settings'][0]['first_met_date']).toBe('2023-03-15');
    expect(fake.db['app_settings'][0]['relationship_start_date']).toBe('2023-06-01');
    expect(fake.db['allowed_users'][0]['birth_date']).toBe('2001-05-10');
    expect(fake.db['allowed_users'][1]['birth_date']).toBe('2002-08-20');

    const keys = fake.db['important_dates'].map((d) => d['system_key']);
    expect(keys).toEqual([
      'PARTNER_1_BIRTHDAY',
      'PARTNER_2_BIRTHDAY',
      'FIRST_MET',
      'ANNIVERSARY',
    ]);
  });

  it('persists recurring reminders, completion reset, and soft delete in important_dates', async () => {
    const dates = TestBed.inject(ImportantDatesService);
    const created = await dates.create({
      title: 'Los ramitos',
      event_date: '2026-01-15',
      date_type: 'RECURRING_REMINDER',
      recurrence_interval_days: 15,
      notify_days_before: 1,
    });

    expect(created.title).toBe('Los ramitos');
    expect(fake.db['important_dates']).toHaveLength(1);

    await dates.markCompleted(created.id);
    expect(fake.db['important_dates'][0]['last_completed_at']).toBeTruthy();

    await dates.softDelete(created.id);
    expect(fake.db['important_dates'][0]['deleted_at']).toBeTruthy();
    expect(dates.dates()).toHaveLength(0);
  });

  it('persists custom themes, MANUAL/AUTO_MONTHLY mode, month assignment, CSS variables, and categories', async () => {
    const settings = TestBed.inject(SettingsService);
    const themes = TestBed.inject(ThemesService);
    const categories = TestBed.inject(CategoriesService);

    await settings.ensureLoaded(true);
    await themes.load(true);
    await categories.load(true);

    const custom = await themes.createTheme({
      name: 'Noche morada',
      primary_color: '#9B5DE5',
      secondary_color: '#F15BB5',
      accent_color: '#00BBF9',
      background_color: '#111827',
      surface_color: '#1F2937',
    });
    expect(custom.is_custom).toBe(true);

    await themes.setMode('MANUAL', custom.id);
    expect(fake.db['app_settings'][0]['theme_mode']).toBe('MANUAL');
    expect(fake.db['app_settings'][0]['active_theme_id']).toBe(custom.id);
    expect(themes.activeTheme().id).toBe(custom.id);

    themes.applyCss(custom);
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#9B5DE5');
    expect(document.documentElement.style.getPropertyValue('--color-on-bg')).toBe('#FFFFFF');

    await themes.assignMonth(2, custom.id);
    expect(fake.db['monthly_themes'][0]['theme_id']).toBe(custom.id);

    const newCat = await categories.create({ name: 'Cine', color_hex: '#4D96FF' });
    expect(newCat.name).toBe('Cine');
    await categories.softDelete(newCat.id);
    expect(fake.db['categories'].find((c) => c['id'] === newCat.id)?.['deleted_at']).toBeTruthy();
  });

  it('uploads media through drive-upload-url and persists drive_file_id in media_items', async () => {
    const settings = TestBed.inject(SettingsService);
    const media = TestBed.inject(MediaService);
    await settings.ensureLoaded(true);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'drive-file-123456' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const file = new File(['hello'], 'recuerdo.jpg', { type: 'image/jpeg' });
    const item = await media.upload('session-1', file);

    expect(fake.client.functions.invoke).toHaveBeenCalledWith(
      'drive-upload-url',
      expect.objectContaining({
        body: expect.objectContaining({ mimeType: 'image/jpeg' }),
      }),
    );
    expect(item.drive_file_id).toBe('drive-file-123456');
    expect(item.media_type).toBe('IMAGE');
    expect(fake.db['media_items']).toHaveLength(1);

    const streamUrl = await media.urlFor(item.drive_file_id);
    expect(streamUrl).toContain('/functions/v1/drive-media?fileId=drive-file-123456&token=jwt-test-token');

    await media.softDelete(item.id);
    expect(fake.db['media_items'][0]['deleted_at']).toBeTruthy();

    fetchSpy.mockRestore();
  });

  it('resolves personalized welcome greeting and session author names dynamically', async () => {
    const settings = TestBed.inject(SettingsService);
    await settings.ensureLoaded(true);

    expect(settings.welcomeTitle()).toBe('Bienvenido, Gama');
    expect(settings.userNameById('user-1')).toBe('Gama');
    expect(settings.userNameById('user-2')).toBe('Vely');
    expect(settings.userNameById(null)).toBeNull();
  });
});
