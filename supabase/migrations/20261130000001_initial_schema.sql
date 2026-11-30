-- ============================================================================
-- Velyeli — Esquema inicial consolidado
-- Ejecutar con `npx supabase db push` o pegarlo en el SQL Editor.
-- ============================================================================

-- ============================================================================
-- 1. EXTENSIONES Y FUNCIONES AUXILIARES
-- ============================================================================
create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. LISTA BLANCA DE USUARIOS (LOS DOS CORREOS)
-- ============================================================================
create table public.allowed_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null,
  birth_date date,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_allowed_users_updated_at
before update on public.allowed_users
for each row execute function public.set_updated_at();

-- Impide alterar el correo autorizado desde clientes (solo SQL Editor)
create or replace function public.prevent_allowed_email_change()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' and lower(new.email) <> lower(old.email) then
    raise exception 'No está permitido modificar el correo autorizado desde la app';
  end if;
  return new;
end;
$$;

create trigger trg_prevent_allowed_email_change
before update on public.allowed_users
for each row execute function public.prevent_allowed_email_change();

-- Función usada por todas las políticas RLS
create or replace function public.is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.allowed_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ============================================================================
-- 3. CATEGORÍAS DE SALIDAS
-- ============================================================================
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color_hex text not null check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  icon_name text not null default 'heart',
  sort_order int not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_categories_updated_at
before update on public.categories
for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. SESIONES / ENCUENTROS
-- ============================================================================
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  title text,
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null default 'COMPLETED'
    check (status in ('ACTIVE', 'PENDING_DETAILS', 'COMPLETED')),
  had_intimacy boolean not null default false,
  notes text,
  created_by uuid references public.allowed_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint chk_sessions_time_order
    check (ended_at is null or ended_at >= started_at),
  constraint chk_sessions_active_has_no_end
    check (
      (status = 'ACTIVE' and ended_at is null)
      or (status in ('PENDING_DETAILS', 'COMPLETED') and ended_at is not null)
    )
);

-- Un único cronómetro activo a la vez
create unique index uq_sessions_single_active
on public.sessions ((status))
where status = 'ACTIVE' and deleted_at is null;

create index idx_sessions_started_at
on public.sessions (started_at desc)
where deleted_at is null;

create index idx_sessions_updated_at on public.sessions (updated_at desc);

create trigger trg_sessions_updated_at
before update on public.sessions
for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. MULTIMEDIA (REFERENCIAS A GOOGLE DRIVE)
-- ============================================================================
create table public.media_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  drive_file_id text not null,
  thumbnail_drive_file_id text,
  media_type text not null check (media_type in ('IMAGE', 'VIDEO')),
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  width int,
  height int,
  duration_seconds int,
  uploaded_by uuid references public.allowed_users(id) on delete set null,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index idx_media_items_session_id
on public.media_items (session_id)
where deleted_at is null;

create index idx_media_items_updated_at on public.media_items (updated_at desc);

create trigger trg_media_items_updated_at
before update on public.media_items
for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. FECHAS IMPORTANTES Y RECORDATORIOS
-- ============================================================================
create table public.important_dates (
  id uuid primary key default gen_random_uuid(),
  system_key text unique,
  title text not null,
  description text,
  date_type text not null
    check (date_type in ('ANNUAL_MILESTONE', 'RECURRING_REMINDER', 'ONE_TIME')),
  event_date date not null,
  recurrence_interval_days int
    check (recurrence_interval_days is null or recurrence_interval_days > 0),
  recurrence_day_of_month smallint
    check (recurrence_day_of_month is null or recurrence_day_of_month between 1 and 31),
  notify_days_before int not null default 1 check (notify_days_before >= 0),
  last_completed_at timestamptz,
  icon_name text not null default 'calendar',
  color_hex text not null default '#FF6B8B'
    check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_important_dates_updated_at
before update on public.important_dates
for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. TEMAS (CATÁLOGO LIBRE DE PALETAS)
-- ============================================================================
create table public.themes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_custom boolean not null default true,
  primary_color text not null check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text not null check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_color text not null check (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  surface_color text not null check (surface_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_drive_file_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_themes_updated_at
before update on public.themes
for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. MESES ENLAZADOS A UN TEMA Y CONFIGURACIÓN DE PAREJA
-- ============================================================================
create table public.monthly_themes (
  month_number smallint primary key check (month_number between 1 and 12),
  name text not null,
  theme_id uuid references public.themes(id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger trg_monthly_themes_updated_at
before update on public.monthly_themes
for each row execute function public.set_updated_at();

create table public.app_settings (
  id smallint primary key default 1 check (id = 1),
  first_met_date date,
  relationship_start_date date,
  onboarding_completed boolean not null default false,
  theme_mode text not null default 'AUTO_MONTHLY'
    check (theme_mode in ('AUTO_MONTHLY', 'MANUAL')),
  active_theme_id uuid references public.themes(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint chk_relationship_after_met
    check (
      first_met_date is null
      or relationship_start_date is null
      or relationship_start_date >= first_met_date
    )
);

create trigger trg_app_settings_updated_at
before update on public.app_settings
for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. ROW LEVEL SECURITY — SOLO LOS DOS CORREOS
-- ============================================================================
alter table public.allowed_users enable row level security;
alter table public.categories enable row level security;
alter table public.sessions enable row level security;
alter table public.media_items enable row level security;
alter table public.important_dates enable row level security;
alter table public.themes enable row level security;
alter table public.monthly_themes enable row level security;
alter table public.app_settings enable row level security;

create policy "Solo pareja lee allowed_users"
  on public.allowed_users for select
  using (public.is_allowed_user());

create policy "Solo pareja actualiza perfil y cumpleaños en allowed_users"
  on public.allowed_users for update
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona categories"
  on public.categories for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona sessions"
  on public.sessions for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona media_items"
  on public.media_items for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona important_dates"
  on public.important_dates for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona themes"
  on public.themes for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona monthly_themes"
  on public.monthly_themes for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

create policy "Solo pareja gestiona app_settings"
  on public.app_settings for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

-- ============================================================================
-- 10. VISTAS ANALÍTICAS (SECURITY INVOKER)
-- ============================================================================
create or replace view public.monthly_summary
with (security_invoker = true) as
select
  extract(year from started_at at time zone 'America/Mexico_City')::int as year,
  extract(month from started_at at time zone 'America/Mexico_City')::int as month,
  count(*) as total_sessions,
  count(distinct date(started_at at time zone 'America/Mexico_City')) as total_days_together,
  coalesce(sum(extract(epoch from (ended_at - started_at))) / 3600.0, 0)::numeric(10,2) as total_hours,
  coalesce(avg(extract(epoch from (ended_at - started_at))) / 60.0, 0)::numeric(10,2) as avg_session_minutes,
  count(*) filter (where had_intimacy = true) as special_moments_count
from public.sessions
where deleted_at is null
  and ended_at is not null
group by 1, 2
order by 1 desc, 2 desc;

create or replace view public.yearly_summary
with (security_invoker = true) as
select
  extract(year from started_at at time zone 'America/Mexico_City')::int as year,
  count(*) as total_sessions,
  count(distinct date(started_at at time zone 'America/Mexico_City')) as total_days_together,
  coalesce(sum(extract(epoch from (ended_at - started_at))) / 3600.0, 0)::numeric(10,2) as total_hours,
  coalesce(avg(extract(epoch from (ended_at - started_at))) / 60.0, 0)::numeric(10,2) as avg_session_minutes,
  count(*) filter (where had_intimacy = true) as special_moments_count
from public.sessions
where deleted_at is null
  and ended_at is not null
group by 1
order by 1 desc;

create or replace view public.category_summary_by_month
with (security_invoker = true) as
select
  extract(year from s.started_at at time zone 'America/Mexico_City')::int as year,
  extract(month from s.started_at at time zone 'America/Mexico_City')::int as month,
  s.category_id,
  coalesce(c.name, 'Sin categoría') as category_name,
  coalesce(c.color_hex, '#94A3B8') as color_hex,
  count(*) as sessions_count,
  coalesce(sum(extract(epoch from (s.ended_at - s.started_at))) / 3600.0, 0)::numeric(10,2) as total_hours
from public.sessions s
left join public.categories c on c.id = s.category_id
where s.deleted_at is null
  and s.ended_at is not null
group by 1, 2, 3, 4, 5
order by 1 desc, 2 desc, sessions_count desc;
