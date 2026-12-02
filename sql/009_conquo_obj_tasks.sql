-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 009: Tareas Puntuales (conquo_obj.tasks)
-- Supports standalone tasks, tasks linked to an active Objective, or tasks
-- linked to an active Challenge, with cascade pause/delete, XP/streak & rings.
-- ============================================================================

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

CREATE INDEX IF NOT EXISTS idx_conquo_tasks_user_status
  ON conquo_obj.tasks(user_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_conquo_tasks_objective
  ON conquo_obj.tasks(objective_id);

CREATE INDEX IF NOT EXISTS idx_conquo_tasks_challenge
  ON conquo_obj.tasks(challenge_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.tasks TO authenticated, service_role;

ALTER TABLE conquo_obj.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tasks_owner_all ON conquo_obj.tasks;
CREATE POLICY tasks_owner_all ON conquo_obj.tasks
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

-- Update centralized streak & XP RPC so completing tasks also sustains daily streaks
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

NOTIFY pgrst, 'reload schema';
