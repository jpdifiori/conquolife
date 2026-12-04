-- ============================================================================
-- CONQUO OBJETIVOS APP — Migración 012: Ritual «Tu Yo de +10 Años» (Stanford VHIL)
-- Esquema: conquo_obj (100% aditiva, idempotente, con RLS por propietario y
-- bucket privado conquo-future-self para protección biométrica de retratos)
-- ============================================================================

-- 1. Perfil de continuidad con el Yo Futuro (1 fila por usuario)
CREATE TABLE IF NOT EXISTS conquo_obj.future_self_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  base_age integer CHECK (base_age IS NULL OR (base_age >= 14 AND base_age <= 110)),
  horizon_years integer NOT NULL DEFAULT 10 CHECK (horizon_years IN (5, 10, 20)),
  visual_mode text NOT NULL DEFAULT 'editorial_silhouette'
    CHECK (visual_mode IN ('photo', 'editorial_silhouette')),
  subtlety text NOT NULL DEFAULT 'natural'
    CHECK (subtlety IN ('sutil', 'natural', 'sabio')),
  include_diary boolean NOT NULL DEFAULT true,
  in_progress_draft jsonb,
  source_photo_path text,
  aged_photo_path text,
  non_negotiable_value text NOT NULL DEFAULT '',
  biggest_drift_fear text NOT NULL DEFAULT '',
  synthetic_backstory text NOT NULL DEFAULT '',
  portraits_generated_count integer NOT NULL DEFAULT 0 CHECK (portraits_generated_count >= 0),
  encounters_completed_count integer NOT NULL DEFAULT 0 CHECK (encounters_completed_count >= 0),
  last_encounter_at timestamptz,
  consent_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conquo_obj.future_self_profiles
  ALTER COLUMN base_age DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS include_diary boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS in_progress_draft jsonb;

CREATE INDEX IF NOT EXISTS idx_conquo_future_self_profiles_user
  ON conquo_obj.future_self_profiles(user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.future_self_profiles TO authenticated, service_role;

ALTER TABLE conquo_obj.future_self_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS future_self_profiles_owner_all ON conquo_obj.future_self_profiles;
CREATE POLICY future_self_profiles_owner_all ON conquo_obj.future_self_profiles
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

-- 2. Historial de encuentros, cartas desde +10 años y pactos accionables en Hoy
CREATE TABLE IF NOT EXISTS conquo_obj.future_self_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  session_number integer NOT NULL DEFAULT 1 CHECK (session_number >= 1),
  horizon_years integer NOT NULL DEFAULT 10 CHECK (horizon_years IN (5, 10, 20)),
  mode_focus text NOT NULL DEFAULT 'encuentro'
    CHECK (mode_focus IN ('encuentro', 'reencuentro_mensual', 'contraste_piloto')),
  turns jsonb NOT NULL DEFAULT '[]'::jsonb,
  key_insight text,
  letter_title text,
  letter_body text,
  pact_title text,
  saved_diary_note_id uuid REFERENCES conquo_obj.diary_notes(id) ON DELETE SET NULL,
  created_task_id uuid REFERENCES conquo_obj.tasks(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conquo_future_self_sessions_user
  ON conquo_obj.future_self_sessions(user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.future_self_sessions TO authenticated, service_role;

ALTER TABLE conquo_obj.future_self_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS future_self_sessions_owner_all ON conquo_obj.future_self_sessions;
CREATE POLICY future_self_sessions_owner_all ON conquo_obj.future_self_sessions
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

-- 3. Bucket privado `conquo-future-self` (solo lectura/escritura/borrado por auth.uid() vía Signed URLs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'conquo-future-self',
  'conquo-future-self',
  false,
  5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS conquo_future_self_owner_select ON storage.objects;
CREATE POLICY conquo_future_self_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'conquo-future-self'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_future_self_owner_insert ON storage.objects;
CREATE POLICY conquo_future_self_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'conquo-future-self'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_future_self_owner_update ON storage.objects;
CREATE POLICY conquo_future_self_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'conquo-future-self'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'conquo-future-self'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS conquo_future_self_owner_delete ON storage.objects;
CREATE POLICY conquo_future_self_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'conquo-future-self'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

-- 4. Métrica descriptiva de producto sin PII (inicio, pacto elegido, completado <=7d, con/sin foto)
-- PROHIBIDO guardar fotos, texto de Diario o texto de chat en esta tabla.
CREATE TABLE IF NOT EXISTS conquo_obj.future_self_metrics (
  encounter_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES conquo_obj.users(id) ON DELETE CASCADE,
  visual_mode text NOT NULL CHECK (visual_mode IN ('photo', 'editorial_silhouette')),
  diary_included boolean NOT NULL DEFAULT true,
  started_at timestamptz NOT NULL DEFAULT now(),
  pact_chosen_at timestamptz,
  pact_task_id uuid REFERENCES conquo_obj.tasks(id) ON DELETE SET NULL,
  pact_resolution text CHECK (
    pact_resolution IS NULL OR pact_resolution IN ('pending', 'completed', 'rescheduled', 'not_useful')
  ),
  pact_completed_at timestamptz,
  completed_within_7d boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_conquo_future_self_metrics_user
  ON conquo_obj.future_self_metrics(user_id, started_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON conquo_obj.future_self_metrics TO authenticated, service_role;

ALTER TABLE conquo_obj.future_self_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS future_self_metrics_owner_all ON conquo_obj.future_self_metrics;
CREATE POLICY future_self_metrics_owner_all ON conquo_obj.future_self_metrics
  FOR ALL TO authenticated
  USING (user_id = conquo_obj.current_user_id())
  WITH CHECK (user_id = conquo_obj.current_user_id());

NOTIFY pgrst, 'reload schema';
