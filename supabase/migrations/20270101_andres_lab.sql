-- ============================================================================
-- Migration: Laboratorio Andrés (Exclusive Private Access + Tables + RLS)
-- Project: gym-tracker-app (lukiclemozkykejcphrq)
-- ============================================================================

-- 1. Strict access flag on profiles (ONLY Andrés gets true)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS andres_lab boolean NOT NULL DEFAULT false;

UPDATE public.profiles
SET andres_lab = true
WHERE lower(email) = 'andres@gymtracker.app';

-- 2. Private daily nutrition log table (Desayuno / Almuerzo / Merienda / Batido / Cena)
CREATE TABLE IF NOT EXISTS public.andres_nutrition_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  meal_slot text NOT NULL CHECK (meal_slot IN ('desayuno', 'almuerzo', 'merienda', 'batido', 'cena')),
  description text NOT NULL,
  protein_min_g numeric NOT NULL DEFAULT 0,
  protein_max_g numeric NOT NULL DEFAULT 0,
  fiber_min_g numeric NOT NULL DEFAULT 0,
  fiber_max_g numeric NOT NULL DEFAULT 0,
  sat_fat_pct_est numeric NOT NULL DEFAULT 0,
  sodium_min_mg numeric NOT NULL DEFAULT 0,
  sodium_max_mg numeric NOT NULL DEFAULT 0,
  carbs_min_g numeric NOT NULL DEFAULT 0,
  carbs_max_g numeric NOT NULL DEFAULT 0,
  verdict_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_andres_nutrition_logs_student_date
  ON public.andres_nutrition_logs (student_id, log_date DESC, created_at DESC);

ALTER TABLE public.andres_nutrition_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "andres_lab_nutrition_own" ON public.andres_nutrition_logs;
CREATE POLICY "andres_lab_nutrition_own"
  ON public.andres_nutrition_logs
  FOR ALL
  USING (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  )
  WITH CHECK (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  );

-- 3. Private experimental plans table (drafts saved inside Laboratorio Andrés)
CREATE TABLE IF NOT EXISTS public.andres_lab_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  mode text NOT NULL,
  goal text NOT NULL,
  plan_json jsonb NOT NULL,
  loaded_to_gym boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_andres_lab_plans_student_created
  ON public.andres_lab_plans (student_id, created_at DESC);

ALTER TABLE public.andres_lab_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "andres_lab_plans_own" ON public.andres_lab_plans;
CREATE POLICY "andres_lab_plans_own"
  ON public.andres_lab_plans
  FOR ALL
  USING (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  )
  WITH CHECK (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  );

-- 4. Allow Andrés (andres_lab = true) to load Lab plans directly into his own Modo Gym
DROP POLICY IF EXISTS "andres_lab_manage_own_routines" ON public.routines;
CREATE POLICY "andres_lab_manage_own_routines"
  ON public.routines
  FOR ALL
  USING (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  )
  WITH CHECK (
    auth.uid() = student_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.andres_lab = true
    )
  );

DROP POLICY IF EXISTS "andres_lab_manage_own_blocks" ON public.routine_blocks;
CREATE POLICY "andres_lab_manage_own_blocks"
  ON public.routine_blocks
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.routines r
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE r.id = routine_blocks.routine_id
        AND r.student_id = auth.uid()
        AND p.andres_lab = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.routines r
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE r.id = routine_blocks.routine_id
        AND r.student_id = auth.uid()
        AND p.andres_lab = true
    )
  );

DROP POLICY IF EXISTS "andres_lab_manage_own_block_exercises" ON public.block_exercises;
CREATE POLICY "andres_lab_manage_own_block_exercises"
  ON public.block_exercises
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.routine_blocks rb
      JOIN public.routines r ON r.id = rb.routine_id
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE rb.id = block_exercises.block_id
        AND r.student_id = auth.uid()
        AND p.andres_lab = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.routine_blocks rb
      JOIN public.routines r ON r.id = rb.routine_id
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE rb.id = block_exercises.block_id
        AND r.student_id = auth.uid()
        AND p.andres_lab = true
    )
  );
