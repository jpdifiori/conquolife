-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 003: Transactional Bundles, Deterministic
-- Streaks, Draft State Hydration & Secure Storage Buckets
-- ============================================================================

-- 1. Draft interview/challenge session persistence on conquo_obj.user_onboarding
ALTER TABLE conquo_obj.user_onboarding
  ADD COLUMN IF NOT EXISTS draft_state jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Real screenshot path on conquo_obj.support_tickets
ALTER TABLE conquo_obj.support_tickets
  ADD COLUMN IF NOT EXISTS attachment_url text;

-- 3. Prevent logging completed habits far in the future (+1 day tolerance for timezones)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'conquo_obj.activity_logs'::regclass
      AND conname = 'activity_logs_not_future_chk'
  ) THEN
    DELETE FROM conquo_obj.activity_logs WHERE log_date > (CURRENT_DATE + 1);
    ALTER TABLE conquo_obj.activity_logs
      ADD CONSTRAINT activity_logs_not_future_chk
      CHECK (log_date <= (CURRENT_DATE + 1));
  END IF;
END $$;

-- 4. Deterministic Streak + XP + Level Recomputer (Gaps-and-Islands over activity_logs)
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
    WHEN v_next_xp >= 1500 THEN 4
    WHEN v_next_xp >= 800 THEN 3
    WHEN v_next_xp >= 300 THEN 2
    ELSE 1
  END;

  WITH distinct_days AS (
    SELECT DISTINCT log_date
    FROM conquo_obj.activity_logs
    WHERE user_id = p_user_id
      AND completed = true
      AND log_date <= p_reference_date
  ),
  numbered AS (
    SELECT
      log_date,
      log_date - (ROW_NUMBER() OVER (ORDER BY log_date))::integer AS grp
    FROM distinct_days
  ),
  streaks AS (
    SELECT
      MIN(log_date) AS start_date,
      MAX(log_date) AS end_date,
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
    (SELECT MAX(log_date) FROM distinct_days)
  INTO v_current_streak, v_calc_longest, v_last_date;

  v_longest_streak := GREATEST(COALESCE(v_prev_longest, 0), v_calc_longest, v_current_streak);

  INSERT INTO conquo_obj.user_gamification (
    user_id,
    xp,
    level,
    current_streak,
    longest_streak,
    last_activity_date,
    updated_at
  )
  VALUES (
    p_user_id,
    v_next_xp,
    v_level,
    v_current_streak,
    v_longest_streak,
    v_last_date,
    now()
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

-- 5. Atomic Transactional Objective + Challenge + Activities + Resources + Transcript RPC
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
    user_id, area, topic, statement, motivation, status
  )
  VALUES (
    p_user_id, p_area, p_topic, p_statement, p_motivation, 'active'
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
        user_id,
        challenge_id,
        title,
        description,
        frequency_type,
        days_of_week,
        target_per_week,
        status,
        sort_order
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
        user_id,
        challenge_id,
        title,
        content,
        week_number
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

-- 6. Dedicated Storage Buckets (conquo-avatars public + conquo-support private) + RLS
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

NOTIFY pgrst, 'reload schema';
