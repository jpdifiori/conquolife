-- ============================================================================
-- CONQUO OBJETIVOS APP — Schema conquo_obj (Isolated Data Model + Shared Auth)
-- Shares auth.users & reads initial profile from public.user_profile (Finaply),
-- while storing 100% of Conquo app domain data inside schema conquo_obj.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS conquo_obj;

GRANT USAGE ON SCHEMA conquo_obj TO anon, authenticated, service_role;

-- Ensure existing users table allows seamless auto-provisioning on login
ALTER TABLE conquo_obj.users
  ALTER COLUMN terms_accepted_at SET DEFAULT now();

-- Helper: resolve current conquo_obj.users.id from Supabase Auth JWT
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

-- 1. Objectives (Relaciones / Bienestar / Finanzas)
CREATE TABLE IF NOT EXISTS conquo_obj.objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  area text NOT NULL CHECK (area IN ('relaciones', 'bienestar', 'finanzas')),
  topic text NOT NULL,
  statement text NOT NULL,
  motivation text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Challenges (Plan asociado a cada objetivo)
CREATE TABLE IF NOT EXISTS conquo_obj.challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES conquo_obj.objectives(id) ON DELETE CASCADE,
  title text NOT NULL,
  area text NOT NULL CHECK (area IN ('relaciones', 'bienestar', 'finanzas')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  duration_weeks integer NOT NULL DEFAULT 4,
  started_at timestamptz NOT NULL DEFAULT now(),
  paused_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Activities (Actividades semanales/diarias de cada desafío)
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
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Weekly Resources (Recursos semanales sugeridos para el desafío)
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

-- 5. Activity Logs (Check diario desde Inicio + métricas reales en Mi Progreso)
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

-- 6. Diary Notes (Notas guiadas y Notas Flash categorizables + Favoritos)
CREATE TABLE IF NOT EXISTS conquo_obj.diary_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  note_type text NOT NULL DEFAULT 'guided' CHECK (note_type IN ('guided', 'flash')),
  category text CHECK (category IS NULL OR category IN ('Relaciones', 'Bienestar', 'Finanzas')),
  title text,
  content text,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  intensity text CHECK (intensity IS NULL OR intensity IN ('baja', 'media', 'alta')),
  is_favorite boolean NOT NULL DEFAULT false,
  note_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Conqui IA Conversations & Messages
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

-- 8. Gamification (XP, Niveles y Rachas)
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

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_conquo_objectives_user ON conquo_obj.objectives(user_id);
CREATE INDEX IF NOT EXISTS idx_conquo_challenges_user ON conquo_obj.challenges(user_id, status);
CREATE INDEX IF NOT EXISTS idx_conquo_activities_challenge ON conquo_obj.activities(challenge_id, status);
CREATE INDEX IF NOT EXISTS idx_conquo_activity_logs_user_date ON conquo_obj.activity_logs(user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_conquo_diary_notes_user_date ON conquo_obj.diary_notes(user_id, note_date DESC);
CREATE INDEX IF NOT EXISTS idx_conquo_messages_conv ON conquo_obj.conqui_messages(conversation_id, created_at);

-- Table privileges for PostgREST roles
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA conquo_obj TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA conquo_obj GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;

-- Row Level Security (RLS)
ALTER TABLE conquo_obj.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.user_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.weekly_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.diary_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.conqui_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.conqui_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE conquo_obj.user_gamification ENABLE ROW LEVEL SECURITY;

-- Policies on conquo_obj.users
DROP POLICY IF EXISTS users_owner_all ON conquo_obj.users;
CREATE POLICY users_owner_all ON conquo_obj.users
  FOR ALL TO authenticated
  USING (auth_id = (SELECT auth.uid()))
  WITH CHECK (auth_id = (SELECT auth.uid()));

-- Policies on child tables using conquo_obj.current_user_id()
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_onboarding',
    'objectives',
    'challenges',
    'activities',
    'weekly_resources',
    'activity_logs',
    'diary_notes',
    'conqui_conversations',
    'conqui_messages',
    'user_gamification'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON conquo_obj.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_owner_all ON conquo_obj.%I FOR ALL TO authenticated USING (user_id = conquo_obj.current_user_id()) WITH CHECK (user_id = conquo_obj.current_user_id());',
      tbl, tbl
    );
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
