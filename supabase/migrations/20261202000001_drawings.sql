-- ============================================================================
-- 12. DIBUJOS COLABORATIVOS POR CAPAS (VECTORES TEMPORALES + PNG EN DRIVE)
-- ============================================================================
create table if not exists public.drawings (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Dibujo juntos',
  status text not null default 'IN_PROGRESS'
    check (status in ('IN_PROGRESS', 'COMPLETED')),
  background_color text not null default '#FFFFFF',
  canvas_size int not null default 1080 check (canvas_size between 512 and 2048),
  created_by uuid references public.allowed_users(id) on delete set null,
  completed_by uuid references public.allowed_users(id) on delete set null,
  drive_file_id text,
  drawing_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  deleted_at timestamptz
);

-- Solo 1 dibujo activo (IN_PROGRESS) a la vez para mantener ligera la BD.
create unique index if not exists idx_drawings_single_active
  on public.drawings ((true))
  where status = 'IN_PROGRESS' and deleted_at is null;

create index if not exists idx_drawings_completed_date
  on public.drawings (drawing_date desc, completed_at desc)
  where status = 'COMPLETED' and deleted_at is null;

drop trigger if exists trg_drawings_updated_at on public.drawings;
create trigger trg_drawings_updated_at
before update on public.drawings
for each row execute function public.set_updated_at();

create table if not exists public.drawing_layers (
  id uuid primary key default gen_random_uuid(),
  drawing_id uuid not null references public.drawings(id) on delete cascade,
  name text not null,
  z_index int not null default 0,
  created_by uuid references public.allowed_users(id) on delete set null,
  visible boolean not null default true,
  opacity numeric(3,2) not null default 1.0 check (opacity >= 0 and opacity <= 1),
  locked boolean not null default false,
  strokes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_drawing_layers_order
  on public.drawing_layers (drawing_id, z_index asc);

drop trigger if exists trg_drawing_layers_updated_at on public.drawing_layers;
create trigger trg_drawing_layers_updated_at
before update on public.drawing_layers
for each row execute function public.set_updated_at();

alter table public.drawings enable row level security;
alter table public.drawing_layers enable row level security;

drop policy if exists "Solo pareja gestiona drawings" on public.drawings;
create policy "Solo pareja gestiona drawings"
  on public.drawings for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

drop policy if exists "Solo pareja gestiona drawing_layers" on public.drawing_layers;
create policy "Solo pareja gestiona drawing_layers"
  on public.drawing_layers for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());
