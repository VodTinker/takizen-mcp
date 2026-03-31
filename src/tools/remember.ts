// src/tools/remember.ts
import { generateEmbedding } from '../embeddings'
import { insertMemory, getMemory, countMemories, incrementRememberCount, createLink, getMonthlyRememberCount } from '../db'
import type { Env } from '../types'
import { LIMITS } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

const DEDUP_THRESHOLD = 0.92
const LINK_THRESHOLD = 0.75
const MAX_AUTO_LINKS = 5

export async function rememberTool(
  env: Env,
  db: SupabaseClient,
  namespaceId: string,
  plan: 'free' | 'pro',
  content: string,
  tags: string[]
): Promise<{ memory_id: string; action: 'created' | 'updated'; message: string }> {
  const limit = LIMITS[plan].memories
  const current = await countMemories(db, namespaceId)
  if (current >= limit) {
    throw new Error(`Memory limit reached (${limit} for ${plan} plan)`)
  }

  const remembersThisMonth = await getMonthlyRememberCount(db, namespaceId)
  if (remembersThisMonth >= LIMITS[plan].remembers_per_month) {
    throw new Error(`Monthly remember limit reached (${LIMITS[plan].remembers_per_month} for ${plan} plan)`)
  }

  const embedding = await generateEmbedding(env.OPENROUTER_API_KEY, content, 'document')

  const { data: similar } = await db.rpc('find_similar_memory', {
    query_embedding: embedding,
    p_namespace_id: namespaceId,
    similarity_threshold: DEDUP_THRESHOLD,
  })

  const topMatch = similar?.[0]
  if (topMatch) {
    const existing = await getMemory(db, topMatch.id, namespaceId)
    if (existing) {
      await db.from('memories').update({
        content, tags, embedding, updated_at: new Date().toISOString(),
      }).eq('id', existing.id).eq('namespace_id', namespaceId)
      await incrementRememberCount(db, namespaceId)
      return { memory_id: existing.id, action: 'updated', message: 'Updated existing similar memory' }
    }
  }

  const newId = await insertMemory(db, namespaceId, content, tags, embedding)
  await incrementRememberCount(db, namespaceId)

  // Auto-linking: buscar memorias similares y crear links
  const { data: candidates } = await db.rpc('match_memories', {
    query_embedding: embedding,
    match_count: MAX_AUTO_LINKS + 1,
    p_namespace_id: namespaceId,
  })

  if (candidates?.length) {
    const toLink = (candidates as { id: string; similarity: number }[])
      .filter(m => m.id !== newId && m.similarity >= LINK_THRESHOLD)
      .slice(0, MAX_AUTO_LINKS)

    try {
      await Promise.all(toLink.map(m => createLink(db, namespaceId, newId, m.id, 'related_to')))
    } catch {
      // best-effort: link failures do not fail the remember operation
    }
  }

  return { memory_id: newId, action: 'created', message: 'Memory stored successfully' }
}
