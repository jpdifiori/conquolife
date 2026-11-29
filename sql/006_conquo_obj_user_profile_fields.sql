-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 006: Complete Mi Perfil User Fields
-- Adds structured profile, subscription & account-pause columns to conquo_obj.users
-- ============================================================================

ALTER TABLE conquo_obj.users
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS subscription_plan text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS pause_duration text,
  ADD COLUMN IF NOT EXISTS pause_reason text,
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.users'::regclass
      AND conname = 'users_account_status_chk'
  ) THEN
    ALTER TABLE conquo_obj.users
      ADD CONSTRAINT users_account_status_chk
      CHECK (account_status IN ('active', 'paused'));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
