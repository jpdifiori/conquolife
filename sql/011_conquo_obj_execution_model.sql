-- ============================================================================
-- Migración 011: Modelo Aditivo Destino → Bloque Mensual → Ejecución & Métricas
-- Esquema: conquo_obj (100% aditiva, idempotente, sin borrar ni inventar fechas)
-- ============================================================================

-- 1. OBJETIVOS (Destino: resultado deseado, fecha o «por confirmar», criterio de éxito, métrica opcional e hitos)
ALTER TABLE conquo_obj.objectives
  ADD COLUMN IF NOT EXISTS target_date date,
  ADD COLUMN IF NOT EXISTS target_date_tbd boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS target_period_label text,
  ADD COLUMN IF NOT EXISTS success_criteria text,
  ADD COLUMN IF NOT EXISTS is_measurable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS metric_name text,
  ADD COLUMN IF NOT EXISTS metric_unit text,
  ADD COLUMN IF NOT EXISTS baseline_value numeric,
  ADD COLUMN IF NOT EXISTS target_value numeric,
  ADD COLUMN IF NOT EXISTS milestones jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. DESAFÍOS (Bloque mensual de 4 semanas: frente, resultado verificable, fechas reales inicio/fin y plan semanal)
ALTER TABLE conquo_obj.challenges
  ADD COLUMN IF NOT EXISTS front_label text,
  ADD COLUMN IF NOT EXISTS verifiable_outcome text,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS end_date date,
  ADD COLUMN IF NOT EXISTS weekly_plan jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. ACTIVIDADES / SESIONES RECURRENTES (qué hacer, recurrencia, cantidad prevista opcional, métrica y modo de registro)
ALTER TABLE conquo_obj.activities
  ADD COLUMN IF NOT EXISTS action_kind text NOT NULL DEFAULT 'session',
  ADD COLUMN IF NOT EXISTS metric_key text,
  ADD COLUMN IF NOT EXISTS metric_label text,
  ADD COLUMN IF NOT EXISTS quantity_unit text,
  ADD COLUMN IF NOT EXISTS planned_quantity numeric,
  ADD COLUMN IF NOT EXISTS log_mode text NOT NULL DEFAULT 'check_note';

-- 4. LOGS DE EJECUCIÓN Y REPROGRAMACIÓN (sesión única con session_group_id, cantidad real nullable, reprogramación e historial)
ALTER TABLE conquo_obj.activity_logs
  ADD COLUMN IF NOT EXISTS occurrence_status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS actual_quantity numeric,
  ADD COLUMN IF NOT EXISTS quantity_unit text,
  ADD COLUMN IF NOT EXISTS metric_key text,
  ADD COLUMN IF NOT EXISTS original_scheduled_date date,
  ADD COLUMN IF NOT EXISTS rescheduled_to_date date,
  ADD COLUMN IF NOT EXISTS session_group_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquo_obj.activity_logs'::regclass
      AND conname = 'activity_logs_occurrence_status_chk'
  ) THEN
    ALTER TABLE conquo_obj.activity_logs
      ADD CONSTRAINT activity_logs_occurrence_status_chk
      CHECK (occurrence_status IN ('completed', 'rescheduled', 'skipped'));
  END IF;

  -- Permitir reprogramaciones u omisiones en fechas futuras manteniendo el bloqueo de completados futuros
  ALTER TABLE conquo_obj.activity_logs
    DROP CONSTRAINT IF EXISTS activity_logs_not_future_chk;

  ALTER TABLE conquo_obj.activity_logs
    ADD CONSTRAINT activity_logs_not_future_chk
    CHECK (completed = false OR log_date <= (CURRENT_DATE + 1));
END $$;

CREATE INDEX IF NOT EXISTS idx_conquo_activity_logs_session_group
  ON conquo_obj.activity_logs(user_id, session_group_id);

CREATE INDEX IF NOT EXISTS idx_conquo_activity_logs_rescheduled
  ON conquo_obj.activity_logs(user_id, rescheduled_to_date)
  WHERE occurrence_status = 'rescheduled';

-- 5. Actualizar RPC create_objective_bundle soportando metadatos aditivos de Objetivo, Desafío y Sesiones
DROP FUNCTION IF EXISTS conquo_obj.create_objective_bundle(
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb
);

CREATE OR REPLACE FUNCTION conquo_obj.create_objective_bundle(
  p_user_id uuid,
  p_area text,
  p_topic text,
  p_title text,
  p_statement text,
  p_motivation text,
  p_activities jsonb DEFAULT '[]'::jsonb,
  p_resources jsonb DEFAULT '[]'::jsonb,
  p_messages jsonb DEFAULT '[]'::jsonb,
  p_objective_meta jsonb DEFAULT '{}'::jsonb,
  p_challenge_meta jsonb DEFAULT '{}'::jsonb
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
  v_obj_title text;
  v_ch_title text;
  v_duration_weeks integer;
  v_start_date date;
  v_end_date date;
BEGIN
  IF v_caller IS NULL OR v_caller <> p_user_id THEN
    RAISE EXCEPTION 'No autorizado para crear objetivos en otra cuenta';
  END IF;

  v_obj_title := COALESCE(
    NULLIF(trim(COALESCE(p_objective_meta->>'title', '')), ''),
    NULLIF(trim(p_title), ''),
    NULLIF(trim(p_topic), ''),
    'Objetivo consciente'
  );

  v_ch_title := COALESCE(
    NULLIF(trim(COALESCE(p_challenge_meta->>'title', '')), ''),
    NULLIF(trim(p_title), ''),
    v_obj_title
  );

  v_duration_weeks := GREATEST(1, COALESCE((p_challenge_meta->>'duration_weeks')::integer, 4));
  v_start_date := NULLIF(trim(COALESCE(p_challenge_meta->>'start_date', '')), '')::date;
  v_end_date := COALESCE(
    NULLIF(trim(COALESCE(p_challenge_meta->>'end_date', '')), '')::date,
    CASE WHEN v_start_date IS NOT NULL THEN (v_start_date + (v_duration_weeks * 7 - 1)) ELSE NULL END
  );

  INSERT INTO conquo_obj.objectives (
    user_id,
    title,
    area,
    topic,
    statement,
    motivation,
    status,
    target_date,
    target_date_tbd,
    target_period_label,
    success_criteria,
    is_measurable,
    metric_name,
    metric_unit,
    baseline_value,
    target_value,
    milestones
  )
  VALUES (
    p_user_id,
    v_obj_title,
    p_area,
    p_topic,
    p_statement,
    NULLIF(trim(COALESCE(p_motivation, '')), ''),
    'active',
    NULLIF(trim(COALESCE(p_objective_meta->>'target_date', '')), '')::date,
    COALESCE((p_objective_meta->>'target_date_tbd')::boolean, false),
    NULLIF(trim(COALESCE(p_objective_meta->>'target_period_label', '')), ''),
    NULLIF(trim(COALESCE(p_objective_meta->>'success_criteria', '')), ''),
    COALESCE((p_objective_meta->>'is_measurable')::boolean, false),
    NULLIF(trim(COALESCE(p_objective_meta->>'metric_name', '')), ''),
    NULLIF(trim(COALESCE(p_objective_meta->>'metric_unit', '')), ''),
    NULLIF(trim(COALESCE(p_objective_meta->>'baseline_value', '')), '')::numeric,
    NULLIF(trim(COALESCE(p_objective_meta->>'target_value', '')), '')::numeric,
    CASE
      WHEN jsonb_typeof(p_objective_meta->'milestones') = 'array' THEN p_objective_meta->'milestones'
      ELSE '[]'::jsonb
    END
  )
  RETURNING * INTO v_obj;

  INSERT INTO conquo_obj.challenges (
    user_id,
    objective_id,
    title,
    area,
    status,
    duration_weeks,
    front_label,
    verifiable_outcome,
    start_date,
    end_date,
    weekly_plan
  )
  VALUES (
    p_user_id,
    v_obj.id,
    v_ch_title,
    p_area,
    'active',
    v_duration_weeks,
    NULLIF(trim(COALESCE(p_challenge_meta->>'front_label', '')), ''),
    NULLIF(trim(COALESCE(p_challenge_meta->>'verifiable_outcome', '')), ''),
    v_start_date,
    v_end_date,
    CASE
      WHEN jsonb_typeof(p_challenge_meta->'weekly_plan') = 'array' THEN p_challenge_meta->'weekly_plan'
      ELSE '[]'::jsonb
    END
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
        scheduled_time,
        action_kind,
        metric_key,
        metric_label,
        quantity_unit,
        planned_quantity,
        log_mode,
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
        NULLIF(trim(COALESCE(elem->>'scheduled_time', '')), ''),
        COALESCE(NULLIF(trim(elem->>'action_kind'), ''), 'session'),
        NULLIF(trim(COALESCE(elem->>'metric_key', '')), ''),
        NULLIF(trim(COALESCE(elem->>'metric_label', '')), ''),
        NULLIF(trim(COALESCE(elem->>'quantity_unit', '')), ''),
        NULLIF(trim(COALESCE(elem->>'planned_quantity', '')), '')::numeric,
        COALESCE(NULLIF(trim(elem->>'log_mode'), ''), 'check_note'),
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
        user_id, challenge_id, title, content, week_number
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
      p_user_id, 'Objetivo · ' || v_obj_title, 'objective_creator:' || p_area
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

  v_gam := conquo_obj.recompute_user_gamification(
    p_user_id,
    100,
    COALESCE(v_start_date, CURRENT_DATE)
  );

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
  uuid, text, text, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
