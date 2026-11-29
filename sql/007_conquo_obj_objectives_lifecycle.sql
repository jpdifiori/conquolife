-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 007: Unified Objective Lifecycle Parity
-- Gives conquo_obj.objectives full parity with conquo_obj.challenges for:
--   - Editable title + statement + motivation + area + topic
--   - Pause period dates (paused_at, pause_start, paused_until)
--   - Archival / deletion with cancellation_reason
-- ============================================================================

ALTER TABLE conquo_obj.objectives
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS pause_start date,
  ADD COLUMN IF NOT EXISTS paused_until date;

-- Backfill title on existing objectives from linked challenge or topic
UPDATE conquo_obj.objectives o
SET title = COALESCE(
  (SELECT c.title FROM conquo_obj.challenges c WHERE c.objective_id = o.id ORDER BY c.created_at DESC LIMIT 1),
  NULLIF(trim(o.topic), ''),
  left(o.statement, 80)
)
WHERE o.title IS NULL OR trim(o.title) = '';

-- Keep create_objective_bundle setting objectives.title automatically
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

NOTIFY pgrst, 'reload schema';
