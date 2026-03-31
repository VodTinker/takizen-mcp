-- migrations/supabase_003_legal_security.sql
-- Compliance legal, seguridad y GDPR

-- ============================================================
-- 1. AUDIT LOG — registro inmutable de operaciones
-- ============================================================

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  namespace_id TEXT,                   -- nullable: ops de admin sin namespace
  table_name TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE', 'SELECT', 'ADMIN')),
  row_id TEXT,                         -- PK de la fila afectada
  old_data JSONB,                      -- estado anterior (UPDATE/DELETE)
  new_data JSONB,                      -- estado nuevo (INSERT/UPDATE)
  actor TEXT NOT NULL,                 -- 'service_role' | 'cron' | 'admin' | key_prefix
  ip INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only: prevenir UPDATE y DELETE
CREATE RULE audit_log_no_update AS ON UPDATE TO audit_log DO INSTEAD NOTHING;
CREATE RULE audit_log_no_delete AS ON DELETE TO audit_log DO INSTEAD NOTHING;

-- Índices mínimos para consultas GDPR (Art. 30)
CREATE INDEX IF NOT EXISTS idx_audit_log_namespace ON audit_log (namespace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_row ON audit_log (table_name, row_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);

-- RLS: solo service_role accede
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_deny_anon ON audit_log AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY audit_log_deny_auth ON audit_log AS RESTRICTIVE FOR ALL TO authenticated USING (false);

-- ============================================================
-- 2. TOS_ACCEPTANCES — historial versionado de aceptación de ToS
-- GDPR Art. 7: el controlador debe poder demostrar el consentimiento
-- ============================================================

CREATE TABLE IF NOT EXISTS tos_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace_id TEXT NOT NULL REFERENCES namespaces(id) ON DELETE CASCADE,
  tos_version TEXT NOT NULL,           -- e.g. "v1.0", "v2.0-2026-01"
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  method TEXT NOT NULL DEFAULT 'api',  -- 'web' | 'api' | 'dashboard'
  ip INET,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_tos_namespace ON tos_acceptances (namespace_id, accepted_at DESC);

ALTER TABLE tos_acceptances ENABLE ROW LEVEL SECURITY;
CREATE POLICY tos_deny_anon ON tos_acceptances AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY tos_deny_auth ON tos_acceptances AS RESTRICTIVE FOR ALL TO authenticated USING (false);

-- ============================================================
-- 3. GDPR_REQUESTS — solicitudes de sujetos de datos
-- GDPR Art. 17 (erasure), Art. 15 (access), Art. 16 (rectification)
-- Deadline: 30 días calendario (GDPR Art. 12)
-- ============================================================

CREATE TABLE IF NOT EXISTS gdpr_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace_id TEXT REFERENCES namespaces(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('erasure', 'access', 'rectification', 'portability', 'restriction')),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_progress', 'completed', 'denied')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deadline_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  processed_at TIMESTAMPTZ,
  processed_by TEXT,                   -- email del operador que lo procesó
  requester_email TEXT,                -- mínimo necesario para responder
  notes TEXT,
  proof JSONB                          -- evidencia mínima: hashes de rows eliminados, refs, etc.
);

CREATE INDEX IF NOT EXISTS idx_gdpr_namespace ON gdpr_requests (namespace_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_gdpr_status ON gdpr_requests (status, deadline_at);

ALTER TABLE gdpr_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY gdpr_deny_anon ON gdpr_requests AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY gdpr_deny_auth ON gdpr_requests AS RESTRICTIVE FOR ALL TO authenticated USING (false);

-- ============================================================
-- 4. API_KEYS — añadir key_prefix para identificación visible
-- El usuario puede ver "mk_a1b2c3d4..." sin exponer el hash
-- ============================================================

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_prefix TEXT;

-- ============================================================
-- 5. LIMPIEZA: índices duplicados
-- ============================================================

DROP INDEX IF EXISTS idx_api_keys_hash;          -- duplicado de idx_api_keys_active_hash
DROP INDEX IF EXISTS idx_api_keys_ns;             -- duplicado de idx_api_keys_namespace
DROP INDEX IF EXISTS memory_links_from_id_idx;    -- duplicado de idx_memory_links_from
DROP INDEX IF EXISTS memory_links_namespace_id_idx; -- duplicado de idx_memory_links_namespace

-- ============================================================
-- 6. NAMESPACES — eliminar columna api_key_hash (legacy)
-- Las API keys ahora viven en la tabla api_keys con key_hash
-- ============================================================

ALTER TABLE namespaces DROP COLUMN IF EXISTS api_key_hash;
