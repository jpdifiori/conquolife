-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 002: Complete Per-User Persistence
-- Closes remaining persistence gaps inside isolated schema conquo_obj:
--   1. conquo_obj.users.preferences (JSONB per-user settings)
--   2. conquo_obj.user_onboarding UNIQUE (user_id) for atomic upserts
--   3. conquo_obj.objectives.cancellation_reason & archived_at (Flow 9 exit reason)
--   4. conquo_obj.support_tickets + RLS owner policy (Flow 18 SOPORTE & Mi Perfil)
-- ============================================================================

-- 1. User preferences JSONB + strict auth.users(id) ON DELETE CASCADE FK on conquo_obj.users
ALTER TABLE conquo_obj.users
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

DELETE FROM conquo_obj.users u
WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = u.auth_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.users'::regclass
      AND conname = 'users_auth_id_fkey'
  ) THEN
    ALTER TABLE conquo_obj.users
      ADD CONSTRAINT users_auth_id_fkey
      FOREIGN KEY (auth_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 2. Deduplicate user_onboarding (if any) and enforce UNIQUE (user_id)
DELETE FROM conquo_obj.user_onboarding a
USING conquo_obj.user_onboarding b
WHERE a.user_id = b.user_id
  AND a.ctid < b.ctid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.user_onboarding'::regclass
      AND conname = 'user_onboarding_user_id_key'
  ) THEN
    ALTER TABLE conquo_obj.user_onboarding
      ADD CONSTRAINT user_onboarding_user_id_key UNIQUE (user_id);
  END IF;
END $$;

-- 3. Objective archival metadata when a user deletes/retires a challenge (Flow 9)
ALTER TABLE conquo_obj.objectives
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- 4. Support Tickets (Flow 18 SOPORTE & Mi Perfil -> Ayuda y Comentarios)
CREATE TABLE IF NOT EXISTS conquo_obj.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  message text NOT NULL,
  attachment_name text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conquo_support_tickets_user
  ON conquo_obj.support_tickets(user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.support_tickets TO authenticated, service_role;

ALTER TABLE conquo_obj.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_owner_all ON conquo_obj.support_tickets;
CREATE POLICY support_tickets_owner_all ON conquo_obj.support_tickets
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

NOTIFY pgrst, 'reload schema';
