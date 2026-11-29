-- ============================================================================
-- CONQUO OBJETIVOS APP — Migration 005: Email OTP Security Verification Table
-- Isolated inside schema conquo_obj. Stores SHA-256 hashed 6-digit OTP codes
-- and single-use signup verification tokens with brute-force attempt limits.
-- ============================================================================

CREATE TABLE IF NOT EXISTS conquo_obj.email_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  code_hash text NOT NULL,
  verification_token_hash text,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conquo_obj_email_verifications_lookup
  ON conquo_obj.email_verifications (email, created_at DESC);

ALTER TABLE conquo_obj.email_verifications ENABLE ROW LEVEL SECURITY;

-- Zero anon/authenticated policies: strictly accessible only by service_role Edge Function
REVOKE ALL ON TABLE conquo_obj.email_verifications FROM anon, authenticated;
GRANT USAGE ON SCHEMA conquo_obj TO service_role;
GRANT ALL ON TABLE conquo_obj.email_verifications TO service_role;

NOTIFY pgrst, 'reload schema';
