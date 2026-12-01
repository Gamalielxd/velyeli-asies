-- ============================================================================
-- 11. RÉCORDS MENSUALES DEL MINI JUEGO (FLAPPY VELYELI — WEB)
-- ============================================================================
create table if not exists public.game_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.allowed_users(id) on delete cascade,
  year int not null check (year >= 2020 and year <= 2100),
  month int not null check (month between 1 and 12),
  best_score int not null default 0 check (best_score >= 0),
  games_played int not null default 0 check (games_played >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, year, month)
);

create index if not exists idx_game_records_period
  on public.game_records (year desc, month desc, best_score desc);

drop trigger if exists trg_game_records_updated_at on public.game_records;
create trigger trg_game_records_updated_at
before update on public.game_records
for each row execute function public.set_updated_at();

alter table public.game_records enable row level security;

drop policy if exists "Solo pareja gestiona game_records" on public.game_records;
create policy "Solo pareja gestiona game_records"
  on public.game_records for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());
