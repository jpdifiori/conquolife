-- ============================================================================
-- CONQUO OBJETIVOS APP — SCRIPT MAESTRO CONSOLIDADO E IDEMPOTENTE (001..008)
-- Esquema aislado: conquo_obj (NO modifica tablas de Finaply en public)
-- Seguro de ejecutar múltiples veces en Supabase SQL Editor (DEV / PROD).
--
-- IMPORTANTE EN SUPABASE DASHBOARD:
-- Project Settings -> Data API -> Exposed schemas -> agregar: conquo_obj
-- ============================================================================

-- 0. Esquema y permisos base
CREATE SCHEMA IF NOT EXISTS conquo_obj;
GRANT USAGE ON SCHEMA conquo_obj TO anon, authenticated, service_role;

-- 1. Tabla base de usuarios Conquo (vinculada a auth.users)
CREATE TABLE IF NOT EXISTS conquo_obj.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  avatar_url text,
  gender text,
  birth_date date,
  city text,
  country text,
  subscription_plan text NOT NULL DEFAULT 'free',
  account_status text NOT NULL DEFAULT 'active',
  pause_duration text,
  pause_reason text,
  pause_start date,
  paused_until date,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  email_verified_at timestamptz,
  terms_accepted_at timestamptz DEFAULT now(),
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Columnas incrementales sobre conquo_obj.users (por si la tabla ya existía)
ALTER TABLE conquo_obj.users
  ALTER COLUMN terms_accepted_at SET DEFAULT now();

ALTER TABLE conquo_obj.users
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS subscription_plan text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS pause_duration text,
  ADD COLUMN IF NOT EXISTS pause_reason text,
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date,
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.users'::regclass
      AND conname = 'users_auth_id_fkey'
  ) THEN
    DELETE FROM conquo_obj.users u
    WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = u.auth_id);

    ALTER TABLE conquo_obj.users
      ADD CONSTRAINT users_auth_id_fkey
      FOREIGN KEY (auth_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.users'::regclass
      AND conname = 'users_account_status_chk'
  ) THEN
    ALTER TABLE conquo_obj.users
      ADD CONSTRAINT users_account_status_chk
      CHECK (account_status IN ('active', 'paused'));
  END IF;
END $$;

-- Helper: resolver conquo_obj.users.id desde el JWT actual (auth.uid())
CREATE OR REPLACE FUNCTION conquo_obj.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = conquo_obj, public
AS $$
  SELECT id FROM conquo_obj.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION conquo_obj.current_user_id() TO anon, authenticated, service_role;

-- 2. Estado de onboarding y borradores de entrevista con Conqui IA
CREATE TABLE IF NOT EXISTS conquo_obj.user_onboarding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  selected_area text,
  selected_topic text,
  onboarding_step integer NOT NULL DEFAULT 1,
  draft_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.user_onboarding
  ADD COLUMN IF NOT EXISTS draft_state jsonb NOT NULL DEFAULT '{}'::jsonb;

DELETE FROM conquo_obj.user_onboarding a
USING conquo_obj.user_onboarding b
WHERE a.user_id = b.user_id AND a.ctid < b.ctid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.user_onboarding'::regclass
      AND conname = 'user_onboarding_user_id_key'
  ) THEN
    ALTER TABLE conquo_obj.user_onboarding
      ADD CONSTRAINT user_onboarding_user_id_key UNIQUE (user_id);
  END IF;
END $$;

-- 3. Categorías personalizadas creadas por el usuario (+)
CREATE TABLE IF NOT EXISTS conquo_obj.user_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (length(trim(slug)) >= 2),
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'sparkle-star',
  color text NOT NULL DEFAULT '#9664F4',
  subtopics jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);

-- 4. Objetivos (editar, pausar y borrar unificado con Desafíos)
CREATE TABLE IF NOT EXISTS conquo_obj.objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  title text,
  area text NOT NULL CHECK (length(trim(area)) >= 2),
  topic text NOT NULL,
  statement text NOT NULL,
  motivation text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  paused_at timestamptz,
  pause_start date,
  paused_until date,
  cancellation_reason text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.objectives
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- 5. Desafíos (plan de acción asociado a cada objetivo)
CREATE TABLE IF NOT EXISTS conquo_obj.challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES conquo_obj.objectives(id) ON DELETE CASCADE,
  title text NOT NULL,
  area text NOT NULL CHECK (length(trim(area)) >= 2),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  duration_weeks integer NOT NULL DEFAULT 4,
  started_at timestamptz NOT NULL DEFAULT now(),
  paused_at timestamptz,
  pause_start date,
  paused_until date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.challenges
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

-- Backfill de título en objetivos previos sin título
UPDATE conquo_obj.objectives o
SET title = COALESCE(
  (SELECT c.title FROM conquo_obj.challenges c WHERE c.objective_id = o.id ORDER BY c.created_at DESC LIMIT 1),
  NULLIF(trim(o.topic), ''),
  left(o.statement, 80)
)
WHERE o.title IS NULL OR trim(o.title) = '';

-- 6. Actividades de cada desafío
CREATE TABLE IF NOT EXISTS conquo_obj.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL REFERENCES conquo_obj.challenges(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  frequency_type text NOT NULL DEFAULT 'weekly' CHECK (frequency_type IN ('daily', 'weekly', 'custom')),
  days_of_week integer[] NOT NULL DEFAULT '{1,3,5}',
  target_per_week integer NOT NULL DEFAULT 3,
  scheduled_time text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  pause_start date,
  paused_until date,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.activities
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

-- 7. Recursos semanales
CREATE TABLE IF NOT EXISTS conquo_obj.weekly_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL REFERENCES conquo_obj.challenges(id) ON DELETE CASCADE,
  title text NOT NULL,
  resource_type text NOT NULL DEFAULT 'tip',
  content text,
  url text,
  week_number integer NOT NULL DEFAULT 1,
  is_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Logs diarios de actividades
CREATE TABLE IF NOT EXISTS conquo_obj.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL REFERENCES conquo_obj.challenges(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL REFERENCES conquo_obj.activities(id) ON DELETE CASCADE,
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  completed boolean NOT NULL DEFAULT true,
  notes text,
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (activity_id, log_date)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.activity_logs'::regclass
      AND conname = 'activity_logs_not_future_chk'
  ) THEN
    DELETE FROM conquo_obj.activity_logs WHERE log_date > (CURRENT_DATE + 1);
    ALTER TABLE conquo_obj.activity_logs
      ADD CONSTRAINT activity_logs_not_future_chk
      CHECK (log_date <= (CURRENT_DATE + 1));
  END IF;
END $$;

-- 9. Notas de Mi Diario (guiadas e instantáneas, con soporte a categorías personalizadas)
CREATE TABLE IF NOT EXISTS conquo_obj.diary_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  note_type text NOT NULL DEFAULT 'guided' CHECK (note_type IN ('guided', 'flash')),
  category text CHECK (category IS NULL OR length(trim(category)) >= 2),
  title text,
  content text,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  intensity text CHECK (intensity IS NULL OR intensity IN ('baja', 'media', 'alta')),
  is_favorite boolean NOT NULL DEFAULT false,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Relajar CHECKs antiguos de 3 valores fijos si existían de migración 001
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'conquo_obj.objectives'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.objectives DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  FOR rec IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'conquo_obj.challenges'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.challenges DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  FOR rec IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'conquo_obj.diary_notes'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%Relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.diary_notes DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.objectives'::regclass AND conname = 'objectives_area_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.objectives
      ADD CONSTRAINT objectives_area_nonempty_chk CHECK (length(trim(area)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.challenges'::regclass AND conname = 'challenges_area_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.challenges
      ADD CONSTRAINT challenges_area_nonempty_chk CHECK (length(trim(area)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.diary_notes'::regclass AND conname = 'diary_notes_category_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.diary_notes
      ADD CONSTRAINT diary_notes_category_nonempty_chk
      CHECK (category IS NULL OR length(trim(category)) >= 2);
  END IF;
END $$;

-- 10. Conversaciones y mensajes con Conqui IA
CREATE TABLE IF NOT EXISTS conquo_obj.conqui_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Conversación con Conqui',
  topic text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conquo_obj.conqui_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conquo_obj.conqui_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Gamificación (XP, niveles y rachas)
CREATE TABLE IF NOT EXISTS conquo_obj.user_gamification (
  user_id uuid PRIMARY KEY REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  xp integer NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 1,
  current_streak integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  last_activity_date date,
  badges jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Tickets de soporte (Mi Perfil -> Ayuda y Comentarios & Conqui SOPORTE)
CREATE TABLE IF NOT EXISTS conquo_obj.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  message text NOT NULL,
  attachment_name text,
  attachment_url text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.support_tickets
  ADD COLUMN IF NOT EXISTS attachment_url text;

-- 13. Verificaciones OTP por email (solo accesible por Edge Function service_role)
CREATE TABLE IF NOT EXISTS conquo_obj.email_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  code_hash text NOT NULL,
  verification_token_hash text,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 13b. Tareas Puntuales (libres o asociadas a un Objetivo o Desafío activo)
CREATE TABLE IF NOT EXISTS conquo_obj.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  objective_id uuid REFERENCES conquo_obj.objectives(id) ON DELETE CASCADE,
  challenge_id uuid REFERENCES conquo_obj.challenges(id) ON DELETE CASCADE,
  area text CHECK (area IS NULL OR length(trim(area)) >= 2),
  title text NOT NULL CHECK (length(trim(title)) >= 1),
  description text,
  due_date date,
  scheduled_time text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paused', 'completed')),
  pause_start date,
  paused_until date,
  completed_date date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_conquo_user_categories_user ON conquo_obj.user_categories(user_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_conquo_objectives_user ON conquo_obj.objectives(user_id);
CREATE INDEX IF NOT EXISTS idx_conquo_challenges_user ON conquo_obj.challenges(user_id, status);
CREATE INDEX IF NOT EXISTS idx_conquo_activities_challenge ON conquo_obj.activities(challenge_id, status);
CREATE INDEX IF NOT EXISTS idx_conquo_activity_logs_user_date ON conquo_obj.activity_logs(user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_conquo_tasks_user_status ON conquo_obj.tasks(user_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_conquo_tasks_objective ON conquo_obj.tasks(objective_id);
CREATE INDEX IF NOT EXISTS idx_conquo_tasks_challenge ON conquo_obj.tasks(challenge_id);
CREATE INDEX IF NOT EXISTS idx_conquo_diary_notes_user_date ON conquo_obj.diary_notes(user_id, note_date DESC);
CREATE INDEX IF NOT EXISTS idx_conquo_messages_conv ON conquo_obj.conqui_messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_conquo_support_tickets_user ON conquo_obj.support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conquo_obj_email_verifications_lookup ON conquo_obj.email_verifications(email, created_at DESC);

-- Permisos de tablas y RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA conquo_obj TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA conquo_obj GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;

-- Proteger email_verifications exclusivamente para service_role
REVOKE ALL ON TABLE conquo_obj.email_verifications FROM anon, authenticated;
GRANT ALL ON TABLE conquo_obj.email_verifications TO service_role;

ALTER TABLE conquo_obj.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.user_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.user_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.weekly_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.diary_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.conqui_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.conqui_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.user_gamification ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.email_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_owner_all ON conquo_obj.users;
CREATE POLICY users_owner_all ON conquo_obj.users
  FOR ALL TO authenticated
  USING (auth_id = (SELECT auth.uid()))
  WITH CHECK (auth_id = (SELECT auth.uid()));

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_onboarding',
    'user_categories',
    'objectives',
    'challenges',
    'activities',
    'weekly_resources',
    'activity_logs',
    'diary_notes',
    'conqui_conversations',
    'conqui_messages',
    'user_gamification',
    'support_tickets',
    'tasks'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON conquo_obj.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_owner_all ON conquo_obj.%I FOR ALL TO authenticated USING (user_id = conquo_obj.current_user_id()) WITH CHECK (user_id = conquo_obj.current_user_id());',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 14. Función RPC: recálculo determinístico de XP, Nivel y Racha
CREATE OR REPLACE FUNCTION conquo_obj.recompute_user_gamification(
  p_user_id uuid,
  p_delta_xp integer DEFAULT 0,
  p_reference_date date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = conquo_obj, public
AS $$
DECLARE
  v_caller uuid := conquo_obj.current_user_id();
  v_prev_xp integer := 0;
  v_prev_longest integer := 0;
  v_next_xp integer := 0;
  v_level integer := 1;
  v_current_streak integer := 0;
  v_calc_longest integer := 0;
  v_longest_streak integer := 0;
  v_last_date date := NULL;
  v_saved conquo_obj.user_gamification%ROWTYPE;
BEGIN
  IF v_caller IS NOT NULL AND v_caller <> p_user_id THEN
    RAISE EXCEPTION 'No autorizado para actualizar gamificación de otro usuario';
  END IF;

  SELECT COALESCE(xp, 0), COALESCE(longest_streak, 0)
  INTO v_prev_xp, v_prev_longest
  FROM conquo_obj.user_gamification
  WHERE user_id = p_user_id;

  v_next_xp := GREATEST(0, COALESCE(v_prev_xp, 0) + COALESCE(p_delta_xp, 0));

  v_level := CASE
    WHEN v_next_xp >= 45000 THEN 4
    WHEN v_next_xp >= 15000 THEN 3
    WHEN v_next_xp >= 4500 THEN 2
    ELSE 1
  END;

  WITH distinct_days AS (
    SELECT DISTINCT log_date AS active_date
    FROM conquo_obj.activity_logs
    WHERE user_id = p_user_id
      AND completed = true
      AND log_date <= p_reference_date
    UNION
    SELECT DISTINCT completed_date AS active_date
    FROM conquo_obj.tasks
    WHERE user_id = p_user_id
      AND status = 'completed'
      AND completed_date IS NOT NULL
      AND completed_date <= p_reference_date
  ),
  numbered AS (
    SELECT
      active_date,
      active_date - (ROW_NUMBER() OVER (ORDER BY active_date))::integer AS grp
    FROM distinct_days
  ),
  streaks AS (
    SELECT
      MIN(active_date) AS start_date,
      MAX(active_date) AS end_date,
      COUNT(*)::integer AS len
    FROM numbered
    GROUP BY grp
  )
  SELECT
    COALESCE(
      (SELECT len FROM streaks WHERE end_date >= (p_reference_date - 1) ORDER BY end_date DESC LIMIT 1),
      0
    ),
    COALESCE((SELECT MAX(len) FROM streaks), 0),
    (SELECT MAX(active_date) FROM distinct_days)
  INTO v_current_streak, v_calc_longest, v_last_date;

  v_longest_streak := GREATEST(COALESCE(v_prev_longest, 0), v_calc_longest, v_current_streak);

  INSERT INTO conquo_obj.user_gamification (
    user_id, xp, level, current_streak, longest_streak, last_activity_date, updated_at
  )
  VALUES (
    p_user_id, v_next_xp, v_level, v_current_streak, v_longest_streak, v_last_date, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    xp = EXCLUDED.xp,
    level = EXCLUDED.level,
    current_streak = EXCLUDED.current_streak,
    longest_streak = EXCLUDED.longest_streak,
    last_activity_date = EXCLUDED.last_activity_date,
    updated_at = now()
  RETURNING * INTO v_saved;

  RETURN jsonb_build_object(
    'user_id', v_saved.user_id,
    'xp', v_saved.xp,
    'level', v_saved.level,
    'current_streak', v_saved.current_streak,
    'longest_streak', v_saved.longest_streak,
    'last_activity_date', v_saved.last_activity_date
  );
END;
$$;

GRANT EXECUTE ON FUNCTION conquo_obj.recompute_user_gamification(uuid, integer, date)
  TO authenticated, service_role;

-- 15. Función RPC transaccional: crear Objetivo + Desafío + Actividades + Recursos + Historial IA
CREATE OR REPLACE FUNCTION conquo_obj.create_objective_bundle(
  p_user_id uuid,
  p_area text,
  p_topic text,
  p_title text,
  p_statement text,
  p_motivation text,
  p_activities jsonb DEFAULT '[]'::jsonb,
  p_resources jsonb DEFAULT '[]'::jsonb,
  p_messages jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = conquo_obj, public
AS $$
DECLARE
  v_caller uuid := conquo_obj.current_user_id();
  v_obj conquo_obj.objectives%ROWTYPE;
  v_ch conquo_obj.challenges%ROWTYPE;
  v_conv_id uuid;
  v_acts jsonb := '[]'::jsonb;
  v_res jsonb := '[]'::jsonb;
  v_gam jsonb;
BEGIN
  IF v_caller IS NULL OR v_caller <> p_user_id THEN
    RAISE EXCEPTION 'No autorizado para crear objetivos en otra cuenta';
  END IF;

  INSERT INTO conquo_obj.objectives (
    user_id, title, area, topic, statement, motivation, status
  )
  VALUES (
    p_user_id,
    COALESCE(NULLIF(trim(p_title), ''), NULLIF(trim(p_topic), ''), 'Objetivo consciente'),
    p_area,
    p_topic,
    p_statement,
    p_motivation,
    'active'
  )
  RETURNING * INTO v_obj;

  INSERT INTO conquo_obj.challenges (
    user_id, objective_id, title, area, status, duration_weeks
  )
  VALUES (
    p_user_id, v_obj.id, p_title, p_area, 'active', 4
  )
  RETURNING * INTO v_ch;

  IF jsonb_typeof(p_activities) = 'array' AND jsonb_array_length(p_activities) > 0 THEN
    WITH inserted_acts AS (
      INSERT INTO conquo_obj.activities (
        user_id, challenge_id, title, description, frequency_type,
        days_of_week, target_per_week, status, sort_order
      )
      SELECT
        p_user_id,
        v_ch.id,
        COALESCE(NULLIF(trim(elem->>'title'), ''), 'Acción consciente'),
        NULLIF(trim(COALESCE(elem->>'description', '')), ''),
        'weekly',
        ARRAY(
          SELECT (d.val)::integer
          FROM jsonb_array_elements_text(COALESCE(elem->'days_of_week', '[1,3,5]'::jsonb)) AS d(val)
        ),
        COALESCE((elem->>'target_per_week')::integer, 3),
        'active',
        (ord - 1)::integer
      FROM jsonb_array_elements(p_activities) WITH ORDINALITY AS t(elem, ord)
      RETURNING *
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(inserted_acts) ORDER BY sort_order ASC), '[]'::jsonb)
    INTO v_acts
    FROM inserted_acts;
  END IF;

  IF jsonb_typeof(p_resources) = 'array' AND jsonb_array_length(p_resources) > 0 THEN
    WITH inserted_res AS (
      INSERT INTO conquo_obj.weekly_resources (
        user_id, challenge_id, title, content, week_number
      )
      SELECT
        p_user_id,
        v_ch.id,
        COALESCE(NULLIF(trim(elem->>'title'), ''), 'Guía semanal'),
        COALESCE(elem->>'content', ''),
        ord::integer
      FROM jsonb_array_elements(p_resources) WITH ORDINALITY AS t(elem, ord)
      RETURNING *
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(inserted_res) ORDER BY week_number ASC), '[]'::jsonb)
    INTO v_res
    FROM inserted_res;
  END IF;

  IF jsonb_typeof(p_messages) = 'array' AND jsonb_array_length(p_messages) > 0 THEN
    INSERT INTO conquo_obj.conqui_conversations (
      user_id, title, topic
    )
    VALUES (
      p_user_id, 'Objetivo · ' || p_title, 'objective_creator:' || p_area
    )
    RETURNING id INTO v_conv_id;

    INSERT INTO conquo_obj.conqui_messages (
      conversation_id, user_id, role, content, metadata
    )
    SELECT
      v_conv_id,
      p_user_id,
      CASE WHEN (elem->>'role') = 'assistant' THEN 'assistant' ELSE 'user' END,
      COALESCE(elem->>'content', ''),
      COALESCE(elem->'metadata', '{}'::jsonb) || jsonb_build_object(
        'objective_id', v_obj.id,
        'challenge_id', v_ch.id
      )
    FROM jsonb_array_elements(p_messages) AS t(elem);
  END IF;

  INSERT INTO conquo_obj.user_onboarding (
    user_id, selected_area, selected_topic, onboarding_step, draft_state, updated_at
  )
  VALUES (
    p_user_id, p_area, p_topic, 4, '{}'::jsonb, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    selected_area = EXCLUDED.selected_area,
    selected_topic = EXCLUDED.selected_topic,
    onboarding_step = 4,
    draft_state = '{}'::jsonb,
    updated_at = now();

  v_gam := conquo_obj.recompute_user_gamification(p_user_id, 100, CURRENT_DATE);

  RETURN jsonb_build_object(
    'objective', to_jsonb(v_obj),
    'challenge', to_jsonb(v_ch),
    'activities', v_acts,
    'resources', v_res,
    'gamification', v_gam
  );
END;
$$;

GRANT EXECUTE ON FUNCTION conquo_obj.create_objective_bundle(
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb
) TO authenticated, service_role;

-- 16. Buckets de Storage (conquo-avatars público + conquo-support privado) y políticas RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('conquo-avatars', 'conquo-avatars', true, 2097152, ARRAY['image/webp', 'image/jpeg', 'image/png']),
  ('conquo-support', 'conquo-support', false, 5242880, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS conquo_avatars_public_read ON storage.objects;
CREATE POLICY conquo_avatars_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'conquo-avatars');

DROP POLICY IF EXISTS conquo_avatars_owner_write ON storage.objects;
CREATE POLICY conquo_avatars_owner_write ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'conquo-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_avatars_owner_update ON storage.objects;
CREATE POLICY conquo_avatars_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'conquo-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'conquo-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_avatars_owner_delete ON storage.objects;
CREATE POLICY conquo_avatars_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'conquo-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_support_owner_select ON storage.objects;
CREATE POLICY conquo_support_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'conquo-support'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_support_owner_insert ON storage.objects;
CREATE POLICY conquo_support_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'conquo-support'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

-- Recargar caché de PostgREST
NOTIFY pgrst, 'reload schema';
