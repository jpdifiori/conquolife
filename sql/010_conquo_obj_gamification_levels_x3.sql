-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 010: Gamification Level Thresholds (x3)
-- Nivel 1 Despertar:     0 XP
-- Nivel 2 Constructor:   4.500 XP
-- Nivel 3 Arquitecto:   15.000 XP
-- Nivel 4 Maestro:      45.000 XP
-- ============================================================================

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

-- Sync existing user_gamification rows to the new level thresholds
UPDATE conquo_obj.user_gamification
SET level = CASE
  WHEN xp >= 45000 THEN 4
  WHEN xp >= 15000 THEN 3
  WHEN xp >= 4500 THEN 2
  ELSE 1
END,
updated_at = now();

NOTIFY pgrst, 'reload schema';
