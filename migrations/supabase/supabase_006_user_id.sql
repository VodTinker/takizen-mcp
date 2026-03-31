-- migrations/supabase_006_user_id.sql
ALTER TABLE namespaces ADD COLUMN IF NOT EXISTS user_id TEXT UNIQUE;
