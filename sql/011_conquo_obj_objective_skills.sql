-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 011: Skills a aprender por Objetivo
-- Adds skills_to_learn jsonb array to conquo_obj.objectives
-- ============================================================================

ALTER TABLE conquo_obj.objectives
  ADD COLUMN IF NOT EXISTS skills_to_learn jsonb NOT NULL DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
