-- Migration: CoT Feedback System
-- Tracks effectiveness of memory combinations used in Chain of Thought reasoning

-- Sessions of CoT reasoning (group of memories used together)
CREATE TABLE cot_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace_id UUID NOT NULL REFERENCES namespaces(id) ON DELETE CASCADE,
    context_query TEXT NOT NULL,           -- the original problem/query
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Junction table: which memories were used in which session
CREATE TABLE cot_session_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES cot_sessions(id) ON DELETE CASCADE,
    memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
    namespace_id UUID NOT NULL,            -- denormalized for RLS/query perf
    UNIQUE(session_id, memory_id)
);

-- Feedback for a session (effectiveness of the memory combination)
CREATE TABLE cot_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES cot_sessions(id) ON DELETE CASCADE,
    namespace_id UUID NOT NULL REFERENCES namespaces(id) ON DELETE CASCADE,
    effectiveness_score DECIMAL(3,2) NOT NULL CHECK (effectiveness_score >= 0 AND effectiveness_score <= 1),
    notes TEXT,                            -- why it worked or didn't
    decay_score DECIMAL(3,2) NOT NULL DEFAULT 1.0 CHECK (decay_score >= 0 AND decay_score <= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_cot_sessions_namespace ON cot_sessions(namespace_id);
CREATE INDEX idx_cot_sessions_created ON cot_sessions(created_at);
CREATE INDEX idx_cot_session_memories_session ON cot_session_memories(session_id);
CREATE INDEX idx_cot_session_memories_memory ON cot_session_memories(memory_id);
CREATE INDEX idx_cot_session_memories_namespace ON cot_session_memories(namespace_id);
CREATE INDEX idx_cot_feedback_namespace ON cot_feedback(namespace_id);
CREATE INDEX idx_cot_feedback_session ON cot_feedback(session_id);
CREATE INDEX idx_cot_feedback_score ON cot_feedback(namespace_id, effectiveness_score * decay_score DESC);

-- RLS policies
ALTER TABLE cot_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cot_session_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE cot_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY deny_all_cot_sessions ON cot_sessions FOR ALL TO anon, authenticated USING (false);
CREATE POLICY deny_all_cot_session_memories ON cot_session_memories FOR ALL TO anon, authenticated USING (false);
CREATE POLICY deny_all_cot_feedback ON cot_feedback FOR ALL TO anon, authenticated USING (false);

-- Function to decay CoT feedback scores daily (similar to memory decay)
CREATE OR REPLACE FUNCTION decay_cot_feedback(
    p_namespace_id UUID,
    decay_rate DECIMAL DEFAULT 0.05
) RETURNS INTEGER AS $$
DECLARE
    updated_count INTEGER;
BEGIN
    UPDATE cot_feedback
    SET decay_score = GREATEST(0, decay_score - decay_rate),
        updated_at = NOW()
    WHERE namespace_id = p_namespace_id
      AND decay_score > 0;
    
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    RETURN updated_count;
END;
$$ LANGUAGE plpgsql;

-- Function to get effective score (effectiveness_score * decay_score)
CREATE OR REPLACE FUNCTION get_cot_memory_score(
    p_memory_id UUID,
    p_namespace_id UUID
) RETURNS DECIMAL AS $$
DECLARE
    avg_score DECIMAL;
BEGIN
    SELECT AVG(f.effectiveness_score * f.decay_score)
    INTO avg_score
    FROM cot_feedback f
    JOIN cot_session_memories sm ON f.session_id = sm.session_id
    WHERE sm.memory_id = p_memory_id
      AND f.namespace_id = p_namespace_id;
    
    RETURN COALESCE(avg_score, 0);
END;
$$ LANGUAGE plpgsql;

-- Function to boost memory search results by CoT effectiveness
CREATE OR REPLACE FUNCTION match_memories_cot_boosted(
    query_embedding VECTOR(1536),
    match_count INTEGER,
    p_namespace_id UUID,
    cot_boost_weight DECIMAL DEFAULT 0.3  -- 0 = pure semantic, 1 = pure CoT score
) RETURNS TABLE(
    id UUID,
    content TEXT,
    tags JSONB,
    similarity DECIMAL,
    strength DECIMAL,
    cot_score DECIMAL,
    boosted_score DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        m.id,
        m.content,
        m.tags,
        (1 - (m.embedding <=> query_embedding))::DECIMAL as similarity,
        m.strength,
        COALESCE(get_cot_memory_score(m.id, p_namespace_id), 0) as cot_score,
        (
            (1 - cot_boost_weight) * (1 - (m.embedding <=> query_embedding)) +
            cot_boost_weight * COALESCE(get_cot_memory_score(m.id, p_namespace_id), 0) / NULLIF(
                (SELECT MAX(get_cot_memory_score(mem.id, p_namespace_id)) FROM memories mem WHERE mem.namespace_id = p_namespace_id), 0
            )
        )::DECIMAL as boosted_score
    FROM memories m
    WHERE m.namespace_id = p_namespace_id
      AND m.strength > 0
    ORDER BY boosted_score DESC
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql;
