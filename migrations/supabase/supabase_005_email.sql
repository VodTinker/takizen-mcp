-- migrations/supabase_005_email.sql
ALTER TABLE namespaces ADD COLUMN IF NOT EXISTS email TEXT;
