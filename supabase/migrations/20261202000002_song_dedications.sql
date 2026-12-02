-- ============================================================================
-- 13. CANCIONES DEDICADAS (FRAGMENTOS EXACTOS DE YOUTUBE + MENSAJE PERSONAL)
-- ============================================================================
create table if not exists public.song_dedications (
  id uuid primary key default gen_random_uuid(),
  youtube_video_id text not null check (char_length(youtube_video_id) = 11),
  youtube_url text not null,
  song_title text,
  message text not null check (char_length(trim(message)) > 0),
  start_seconds int not null default 0 check (start_seconds >= 0),
  end_seconds int check (end_seconds is null or end_seconds > start_seconds),
  video_duration_seconds int check (video_duration_seconds is null or video_duration_seconds > 0),
  spotify_url text,
  created_by uuid references public.allowed_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint chk_song_start_within_duration
    check (video_duration_seconds is null or start_seconds < video_duration_seconds),
  constraint chk_song_end_within_duration
    check (end_seconds is null or video_duration_seconds is null or end_seconds <= video_duration_seconds)
);

create index if not exists idx_song_dedications_recent
  on public.song_dedications (created_at desc)
  where deleted_at is null;

drop trigger if exists trg_song_dedications_updated_at on public.song_dedications;
create trigger trg_song_dedications_updated_at
before update on public.song_dedications
for each row execute function public.set_updated_at();

alter table public.song_dedications enable row level security;

drop policy if exists "Solo pareja gestiona song_dedications" on public.song_dedications;
create policy "Solo pareja gestiona song_dedications"
  on public.song_dedications for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'song_dedications'
  ) then
    alter publication supabase_realtime add table public.song_dedications;
  end if;
end $$;
