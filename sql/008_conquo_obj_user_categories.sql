-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 008: Custom User Categories (Areas)
-- Allows users to create unlimited custom categories (+ Nueva Categoría)
-- persisted in conquo_obj.user_categories and usable across Objectives,
-- Challenges, Progress filters, Conqui IA, and Diary Notes.
-- ============================================================================

-- 1. Create per-user custom categories table inside isolated schema conquo_obj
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

CREATE INDEX IF NOT EXISTS idx_conquo_user_categories_user
  ON conquo_obj.user_categories(user_id, created_at ASC);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.user_categories TO authenticated, service_role;

ALTER TABLE conquo_obj.user_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_categories_owner_all ON conquo_obj.user_categories;
CREATE POLICY user_categories_owner_all ON conquo_obj.user_categories
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

-- 2. Relax hardcoded 3-value area/category CHECK constraints on objectives, challenges & diary_notes
DO $$
DECLARE
  rec record;
BEGIN
  -- Drop old area CHECK constraints on conquo_obj.objectives
  FOR rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.objectives'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.objectives DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  -- Drop old area CHECK constraints on conquo_obj.challenges
  FOR rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.challenges'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.challenges DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  -- Drop old category CHECK constraints on conquo_obj.diary_notes
  FOR rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.diary_notes'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%Relaciones%'
  LOOP
    EXECUTE format('ALTER TABLE conquo_obj.diary_notes DROP CONSTRAINT IF EXISTS %I;', rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.objectives'::regclass
      AND conname = 'objectives_area_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.objectives
      ADD CONSTRAINT objectives_area_nonempty_chk CHECK (length(trim(area)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.challenges'::regclass
      AND conname = 'challenges_area_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.challenges
      ADD CONSTRAINT challenges_area_nonempty_chk CHECK (length(trim(area)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.diary_notes'::regclass
      AND conname = 'diary_notes_category_nonempty_chk'
  ) THEN
    ALTER TABLE conquo_obj.diary_notes
      ADD CONSTRAINT diary_notes_category_nonempty_chk
      CHECK (category IS NULL OR length(trim(category)) >= 2);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
