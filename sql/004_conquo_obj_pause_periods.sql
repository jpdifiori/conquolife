-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 004: Challenge & Activity Pause Date Ranges
-- Persists Inicio & Final dates from "Pausá tu desafío" / "Pausá la actividad"
-- ============================================================================

ALTER TABLE conquo_obj.challenges
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

ALTER TABLE conquo_obj.activities
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

NOTIFY pgrst, 'reload schema';
