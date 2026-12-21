-- =============================================================================
-- GYM-TRACKER-APP — Esquema SQL + Políticas RLS + Storage (Supabase / PostgreSQL)
-- Proyecto 100% independiente (Fase 1 PWA + Fase 2 Expo Nativo iOS)
--
-- Cómo usar:
-- 1. Abre tu NUEVO proyecto en Supabase -> SQL Editor -> New query
-- 2. Pega y ejecuta primero ESTE archivo (schema.sql)
-- 3. Luego pega y ejecuta supabase/seed_exercises.sql para cargar el catálogo
--    de ~125 ejercicios de gimnasio en español con fotos verificadas.
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLAS
-- =============================================================================

-- 1.1 Perfiles de usuario (vinculados 1 a 1 con auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  avatar_url text,
  role text not null default 'alumno' check (role in ('entrenador', 'alumno')),
  trainer_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_trainer check (trainer_id is null or trainer_id <> id)
);

-- 1.2 Catálogo central de ejercicios (base precargada + ejercicios propios del entrenador)
-- Soporta tanto FOTOS (inicio + fin para animación liviana tipo GIF) como GIF real y video corto
create table if not exists public.exercise_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  name text not null,
  muscle_group text not null check (
    muscle_group in (
      'pecho',
      'espalda',
      'piernas',
      'gluteos',
      'hombros',
      'biceps',
      'triceps',
      'core',
      'pantorrillas',
      'antebrazos'
    )
  ),
  equipment text not null check (
    equipment in (
      'barra',
      'mancuernas',
      'polea',
      'maquina',
      'barra_z',
      'banco',
      'peso_corporal',
      'otro'
    )
  ),
  uses_bench boolean not null default false,
  secondary_muscles text[] not null default '{}',
  instructions text,
  image_start_url text,
  image_end_url text,
  gif_url text,
  video_url text,
  is_custom boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1.3 Rutinas (Día / Sesión asignada a un alumno)
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  trainer_id uuid references public.profiles(id) on delete set null,
  title text not null,
  day_number int,
  session_type text not null check (session_type in ('carga_alta', 'carga_baja', 'tecnica')),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1.4 Bloques / Tandas dentro de una rutina (ej. Bloque 1 — 4 vueltas)
create table if not exists public.routine_blocks (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines(id) on delete cascade,
  name text not null,
  order_index int not null default 1 check (order_index > 0),
  rounds int not null default 4 check (rounds > 0),
  rest_seconds int default 90 check (rest_seconds is null or rest_seconds >= 0),
  notes text,
  created_at timestamptz not null default now()
);

-- 1.5 Ejercicios por bloque (3 o 4 ejercicios con reps objetivo, peso sugerido y enlace al catálogo)
create table if not exists public.block_exercises (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.routine_blocks(id) on delete cascade,
  exercise_id uuid references public.exercise_catalog(id) on delete set null,
  exercise_name text not null,
  muscle_group text,
  order_index int not null default 1 check (order_index > 0),
  target_reps int not null check (target_reps > 0),
  suggested_weight_kg numeric(6,2) check (suggested_weight_kg is null or suggested_weight_kg >= 0),
  notes text,
  created_at timestamptz not null default now()
);

-- 1.6 Registros de entrenamiento (Modo Gym — cada ejercicio completado por vuelta)
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  routine_id uuid references public.routines(id) on delete set null,
  block_id uuid references public.routine_blocks(id) on delete set null,
  block_exercise_id uuid references public.block_exercises(id) on delete set null,
  exercise_id uuid references public.exercise_catalog(id) on delete set null,
  -- Snapshots para conservar el historial aunque cambie o se elimine la rutina:
  exercise_name text not null,
  session_type text check (session_type in ('carga_alta', 'carga_baja', 'tecnica')),
  workout_session_id uuid not null default gen_random_uuid(),
  round_number int not null default 1 check (round_number > 0),
  weight_kg numeric(6,2) not null default 0 check (weight_kg >= 0),
  reps_completed int not null check (reps_completed >= 0),
  rpe numeric(3,1) check (rpe is null or (rpe >= 1 and rpe <= 10)),
  completed boolean not null default true,
  notes text,
  performed_at timestamptz not null default now()
);

-- 1.7 Métricas de salud (Apple Health: Apple Watch + Balanza Xiaomi vía Zepp Life / Mi Fitness)
-- Compatible al 100% con Fase 1 (Health Auto Export / carga manual) y Fase 2 (HealthKit en Expo)
create table if not exists public.health_metrics (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  measured_at timestamptz not null,
  source text not null default 'apple_health'
    check (source in ('apple_health', 'health_auto_export', 'healthkit_ios', 'manual')),
  -- Composición corporal (Balanza Xiaomi -> Apple Health)
  weight_kg numeric(5,2) check (weight_kg is null or weight_kg > 0),
  body_fat_pct numeric(5,2) check (body_fat_pct is null or (body_fat_pct >= 0 and body_fat_pct <= 100)),
  muscle_mass_kg numeric(5,2) check (muscle_mass_kg is null or muscle_mass_kg > 0),
  bmi numeric(4,2) check (bmi is null or bmi > 0),
  -- Actividad y recuperación (Apple Watch -> Apple Health)
  resting_heart_rate int check (resting_heart_rate is null or resting_heart_rate > 0),
  active_energy_kcal numeric(7,2) check (active_energy_kcal is null or active_energy_kcal >= 0),
  steps int check (steps is null or steps >= 0),
  sleep_hours numeric(4,2) check (sleep_hours is null or (sleep_hours >= 0 and sleep_hours <= 24)),
  -- Payload crudo opcional para depuración / futuras métricas
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  constraint unique_student_metric_timestamp unique (student_id, measured_at, source)
);

-- =============================================================================
-- 2. ÍNDICES PARA RENDIMIENTO (Buscador de ejercicios, Modo Gym y gráficos)
-- =============================================================================

create index if not exists idx_profiles_trainer_id
  on public.profiles(trainer_id);

create index if not exists idx_exercise_catalog_muscle_equipment
  on public.exercise_catalog(muscle_group, equipment);

create index if not exists idx_exercise_catalog_name
  on public.exercise_catalog(name);

create index if not exists idx_routines_student_active
  on public.routines(student_id, is_active, day_number);

create index if not exists idx_routine_blocks_routine_order
  on public.routine_blocks(routine_id, order_index);

create index if not exists idx_block_exercises_block_order
  on public.block_exercises(block_id, order_index);

create index if not exists idx_block_exercises_catalog
  on public.block_exercises(exercise_id);

create index if not exists idx_workout_logs_student_date
  on public.workout_logs(student_id, performed_at desc);

create index if not exists idx_workout_logs_last_weight
  on public.workout_logs(student_id, block_exercise_id, performed_at desc);

create index if not exists idx_workout_logs_exercise_evolution
  on public.workout_logs(student_id, exercise_name, performed_at desc);

create index if not exists idx_health_metrics_student_date
  on public.health_metrics(student_id, measured_at desc);

-- =============================================================================
-- 3. FUNCIONES AUXILIARES Y TRIGGERS
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_exercise_catalog_updated_at on public.exercise_catalog;
create trigger trg_exercise_catalog_updated_at
  before update on public.exercise_catalog
  for each row execute function public.set_updated_at();

drop trigger if exists trg_routines_updated_at on public.routines;
create trigger trg_routines_updated_at
  before update on public.routines
  for each row execute function public.set_updated_at();

-- Crear perfil automáticamente al registrarse en Supabase Auth (rol por defecto: 'alumno')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'alumno'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helpers SECURITY DEFINER para políticas RLS sin recursión infinita
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_trainer_of(target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = target_student_id
      and trainer_id = auth.uid()
      and public.current_user_role() = 'entrenador'
  );
$$;

create or replace function public.my_trainer_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select trainer_id from public.profiles where id = auth.uid();
$$;

-- =============================================================================
-- 4. VISTA ÚTIL: ÚLTIMO PESO LEVANTADO POR EJERCICIO (para precarga en Modo Gym)
-- =============================================================================

create or replace view public.latest_exercise_weights
with (security_invoker = true) as
select distinct on (student_id, block_exercise_id)
  student_id,
  block_exercise_id,
  exercise_id,
  exercise_name,
  weight_kg as last_weight_kg,
  reps_completed as last_reps_completed,
  performed_at as last_performed_at
from public.workout_logs
where block_exercise_id is not null
  and completed = true
order by student_id, block_exercise_id, performed_at desc;

-- =============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POR ROL ('entrenador' y 'alumno')
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.exercise_catalog enable row level security;
alter table public.routines enable row level security;
alter table public.routine_blocks enable row level security;
alter table public.block_exercises enable row level security;
alter table public.workout_logs enable row level security;
alter table public.health_metrics enable row level security;

-- -------------------------
-- 5.1 Políticas: profiles
-- -------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_select_assigned_students" on public.profiles;
create policy "profiles_select_assigned_students"
  on public.profiles for select
  using (
    public.current_user_role() = 'entrenador'
    and trainer_id = auth.uid()
  );

drop policy if exists "profiles_select_my_trainer" on public.profiles;
create policy "profiles_select_my_trainer"
  on public.profiles for select
  using (id = public.my_trainer_id());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = public.current_user_role()
    and trainer_id is not distinct from public.my_trainer_id()
  );

-- -------------------------
-- 5.2 Políticas: exercise_catalog
-- -------------------------
drop policy if exists "exercise_catalog_select_authenticated" on public.exercise_catalog;
create policy "exercise_catalog_select_authenticated"
  on public.exercise_catalog for select
  to authenticated
  using (
    is_custom = false
    or created_by = auth.uid()
    or created_by = public.my_trainer_id()
  );

drop policy if exists "exercise_catalog_insert_trainer" on public.exercise_catalog;
create policy "exercise_catalog_insert_trainer"
  on public.exercise_catalog for insert
  to authenticated
  with check (
    public.current_user_role() = 'entrenador'
    and is_custom = true
    and created_by = auth.uid()
  );

drop policy if exists "exercise_catalog_update_trainer" on public.exercise_catalog;
create policy "exercise_catalog_update_trainer"
  on public.exercise_catalog for update
  to authenticated
  using (
    public.current_user_role() = 'entrenador'
    and is_custom = true
    and created_by = auth.uid()
  )
  with check (
    public.current_user_role() = 'entrenador'
    and is_custom = true
    and created_by = auth.uid()
  );

drop policy if exists "exercise_catalog_delete_trainer" on public.exercise_catalog;
create policy "exercise_catalog_delete_trainer"
  on public.exercise_catalog for delete
  to authenticated
  using (
    public.current_user_role() = 'entrenador'
    and is_custom = true
    and created_by = auth.uid()
  );

-- -------------------------
-- 5.3 Políticas: routines
-- -------------------------
drop policy if exists "routines_select_student_or_trainer" on public.routines;
create policy "routines_select_student_or_trainer"
  on public.routines for select
  using (
    student_id = auth.uid()
    or public.is_trainer_of(student_id)
  );

drop policy if exists "routines_insert_trainer" on public.routines;
create policy "routines_insert_trainer"
  on public.routines for insert
  with check (
    public.current_user_role() = 'entrenador'
    and public.is_trainer_of(student_id)
    and (trainer_id is null or trainer_id = auth.uid())
  );

drop policy if exists "routines_update_trainer" on public.routines;
create policy "routines_update_trainer"
  on public.routines for update
  using (
    public.current_user_role() = 'entrenador'
    and public.is_trainer_of(student_id)
  )
  with check (
    public.current_user_role() = 'entrenador'
    and public.is_trainer_of(student_id)
  );

drop policy if exists "routines_delete_trainer" on public.routines;
create policy "routines_delete_trainer"
  on public.routines for delete
  using (
    public.current_user_role() = 'entrenador'
    and public.is_trainer_of(student_id)
  );

-- -------------------------
-- 5.4 Políticas: routine_blocks
-- -------------------------
drop policy if exists "routine_blocks_select_student_or_trainer" on public.routine_blocks;
create policy "routine_blocks_select_student_or_trainer"
  on public.routine_blocks for select
  using (
    exists (
      select 1 from public.routines r
      where r.id = routine_blocks.routine_id
        and (r.student_id = auth.uid() or public.is_trainer_of(r.student_id))
    )
  );

drop policy if exists "routine_blocks_modify_trainer" on public.routine_blocks;
create policy "routine_blocks_modify_trainer"
  on public.routine_blocks for all
  using (
    public.current_user_role() = 'entrenador'
    and exists (
      select 1 from public.routines r
      where r.id = routine_blocks.routine_id
        and public.is_trainer_of(r.student_id)
    )
  )
  with check (
    public.current_user_role() = 'entrenador'
    and exists (
      select 1 from public.routines r
      where r.id = routine_blocks.routine_id
        and public.is_trainer_of(r.student_id)
    )
  );

-- -------------------------
-- 5.5 Políticas: block_exercises
-- -------------------------
drop policy if exists "block_exercises_select_student_or_trainer" on public.block_exercises;
create policy "block_exercises_select_student_or_trainer"
  on public.block_exercises for select
  using (
    exists (
      select 1
      from public.routine_blocks b
      join public.routines r on r.id = b.routine_id
      where b.id = block_exercises.block_id
        and (r.student_id = auth.uid() or public.is_trainer_of(r.student_id))
    )
  );

drop policy if exists "block_exercises_modify_trainer" on public.block_exercises;
create policy "block_exercises_modify_trainer"
  on public.block_exercises for all
  using (
    public.current_user_role() = 'entrenador'
    and exists (
      select 1
      from public.routine_blocks b
      join public.routines r on r.id = b.routine_id
      where b.id = block_exercises.block_id
        and public.is_trainer_of(r.student_id)
    )
  )
  with check (
    public.current_user_role() = 'entrenador'
    and exists (
      select 1
      from public.routine_blocks b
      join public.routines r on r.id = b.routine_id
      where b.id = block_exercises.block_id
        and public.is_trainer_of(r.student_id)
    )
  );

-- -------------------------
-- 5.6 Políticas: workout_logs
-- -------------------------
drop policy if exists "workout_logs_select_student_or_trainer" on public.workout_logs;
create policy "workout_logs_select_student_or_trainer"
  on public.workout_logs for select
  using (
    student_id = auth.uid()
    or public.is_trainer_of(student_id)
  );

drop policy if exists "workout_logs_insert_student" on public.workout_logs;
create policy "workout_logs_insert_student"
  on public.workout_logs for insert
  with check (student_id = auth.uid());

drop policy if exists "workout_logs_update_student" on public.workout_logs;
create policy "workout_logs_update_student"
  on public.workout_logs for update
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists "workout_logs_delete_student" on public.workout_logs;
create policy "workout_logs_delete_student"
  on public.workout_logs for delete
  using (student_id = auth.uid());

-- -------------------------
-- 5.7 Políticas: health_metrics
-- -------------------------
drop policy if exists "health_metrics_select_student_or_trainer" on public.health_metrics;
create policy "health_metrics_select_student_or_trainer"
  on public.health_metrics for select
  using (
    student_id = auth.uid()
    or public.is_trainer_of(student_id)
  );

drop policy if exists "health_metrics_insert_student" on public.health_metrics;
create policy "health_metrics_insert_student"
  on public.health_metrics for insert
  with check (student_id = auth.uid());

drop policy if exists "health_metrics_update_student" on public.health_metrics;
create policy "health_metrics_update_student"
  on public.health_metrics for update
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists "health_metrics_delete_student" on public.health_metrics;
create policy "health_metrics_delete_student"
  on public.health_metrics for delete
  using (student_id = auth.uid());

-- =============================================================================
-- 6. SUPABASE STORAGE: BUCKET PARA FOTOS Y GIFS DE EJERCICIOS ('exercise-media')
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exercise-media',
  'exercise-media',
  true,
  10485760, -- 10 MB por archivo (suficiente para fotos HD y GIFs cortos)
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "exercise_media_public_read" on storage.objects;
create policy "exercise_media_public_read"
  on storage.objects for select
  using (bucket_id = 'exercise-media');

drop policy if exists "exercise_media_trainer_upload" on storage.objects;
create policy "exercise_media_trainer_upload"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'exercise-media'
    and public.current_user_role() = 'entrenador'
  );

drop policy if exists "exercise_media_trainer_update" on storage.objects;
create policy "exercise_media_trainer_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'exercise-media'
    and public.current_user_role() = 'entrenador'
  );

drop policy if exists "exercise_media_trainer_delete" on storage.objects;
create policy "exercise_media_trainer_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'exercise-media'
    and public.current_user_role() = 'entrenador'
  );
