-- migrations/supabase_001_initial.sql
-- Schema inicial para Supabase + pgvector

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS namespaces (
  id TEXT PRIMARY KEY,
  api_key_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  namespace_id TEXT NOT NULL REFERENCES namespaces(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]',
  embedding VECTOR(1536),
  strength REAL NOT NULL DEFAULT 1.0,
  recall_count INTEGER NOT NULL DEFAULT 0,
  last_recalled_at TIMESTAMPTZ,
  consolidated_into TEXT REFERENCES memories(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memories_namespace ON memories(namespace_id);
CREATE INDEX IF NOT EXISTS idx_memories_strength ON memories(namespace_id, strength DESC);
CREATE INDEX IF NOT EXISTS idx_memories_consolidated ON memories(namespace_id, consolidated_into);
CREATE INDEX IF NOT EXISTS idx_memories_last_recalled ON memories(last_recalled_at);
CREATE INDEX IF NOT EXISTS idx_memories_tags ON memories USING GIN(tags);

CREATE TABLE IF NOT EXISTS usage (
  namespace_id TEXT NOT NULL REFERENCES namespaces(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  remember_count INTEGER NOT NULL DEFAULT 0,
  recall_count INTEGER NOT NULL DEFAULT 0,
  recalls_today INTEGER NOT NULL DEFAULT 0,
  recalls_today_date TEXT,
  PRIMARY KEY (namespace_id, month)
);

-- Función para búsqueda semántica (recall)
CREATE OR REPLACE FUNCTION match_memories(
  query_embedding VECTOR(1536),
  match_count INT,
  p_namespace_id TEXT
)
RETURNS TABLE (
  id TEXT, content TEXT, tags JSONB, strength REAL,
  recall_count INT, last_recalled_at TIMESTAMPTZ,
  consolidated_into TEXT, created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ, similarity FLOAT
)
LANGUAGE SQL STABLE AS $$
  SELECT id, content, tags, strength, recall_count, last_recalled_at,
         consolidated_into, created_at, updated_at,
         1 - (embedding <=> query_embedding) AS similarity
  FROM memories
  WHERE namespace_id = p_namespace_id
    AND consolidated_into IS NULL
    AND embedding IS NOT NULL
  ORDER BY embedding <=> query_embedding
  LIMIT match_count;
$$;

-- Función para dedup semántico (remember)
CREATE OR REPLACE FUNCTION find_similar_memory(
  query_embedding VECTOR(1536),
  p_namespace_id TEXT,
  similarity_threshold FLOAT
)
RETURNS TABLE (id TEXT, similarity FLOAT)
LANGUAGE SQL STABLE AS $$
  SELECT id, 1 - (embedding <=> query_embedding) AS similarity
  FROM memories
  WHERE namespace_id = p_namespace_id
    AND consolidated_into IS NULL
    AND embedding IS NOT NULL
    AND 1 - (embedding <=> query_embedding) >= similarity_threshold
  ORDER BY embedding <=> query_embedding
  LIMIT 1;
$$;

-- Namespace de desarrollo
INSERT INTO namespaces (id, api_key_hash, name, plan)
VALUES ('ns_dev', 'dev_key_hash', 'Development', 'pro')
ON CONFLICT DO NOTHING;
