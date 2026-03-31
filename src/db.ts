// src/db.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Env, Memory, LinkType } from './types'

export function getDb(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  })
}

export async function insertMemory(
  db: SupabaseClient,
  namespaceId: string,
  content: string,
  tags: string[],
  embedding: number[]
): Promise<string> {
  const id = `mem_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
  const { error } = await db.from('memories').insert({
    id, namespace_id: namespaceId, content, tags, embedding,
  })
  if (error) throw new Error(error.message)
  return id
}

export async function getMemory(
  db: SupabaseClient,
  id: string,
  namespaceId: string
): Promise<Memory | null> {
  const { data, error } = await db
    .from('memories')
    .select('id, namespace_id, content, tags, strength, recall_count, last_recalled_at, consolidated_into, created_at, updated_at')
    .eq('id', id)
    .eq('namespace_id', namespaceId)
    .is('consolidated_into', null)
    .maybeSingle()
  if (error || !data) return null
  return data as Memory
}

export async function deleteMemory(db: SupabaseClient, id: string, namespaceId: string): Promise<void> {
  const { error } = await db.from('memories').delete().eq('id', id).eq('namespace_id', namespaceId)
  if (error) throw new Error(error.message)
}

export async function listMemories(
  db: SupabaseClient,
  namespaceId: string,
  opts: { tags?: string[]; minStrength?: number; limit?: number } = {}
): Promise<Memory[]> {
  const { tags, minStrength = 0, limit = 50 } = opts

  let query = db
    .from('memories')
    .select('id, namespace_id, content, tags, strength, recall_count, last_recalled_at, consolidated_into, created_at, updated_at')
    .eq('namespace_id', namespaceId)
    .is('consolidated_into', null)
    .gte('strength', minStrength)
    .order('strength', { ascending: false })

  if (tags && tags.length > 0) {
    query = query.overlaps('tags', tags)
  }

  const { data, error } = await query.limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as Memory[]
}

export async function reinforceMemory(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc('reinforce_memory', { p_id: id })
  if (error) throw new Error(error.message)
}

export async function countMemories(db: SupabaseClient, namespaceId: string): Promise<number> {
  const { count, error } = await db
    .from('memories')
    .select('*', { count: 'exact', head: true })
    .eq('namespace_id', namespaceId)
    .is('consolidated_into', null)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function getDailyRecalls(
  db: SupabaseClient,
  namespaceId: string
): Promise<{ recalls_today: number; recalls_today_date: string | null }> {
  const today = new Date().toISOString().slice(0, 10)
  const month = today.slice(0, 7)
  const { data } = await db
    .from('usage')
    .select('recalls_today, recalls_today_date')
    .eq('namespace_id', namespaceId)
    .eq('month', month)
    .maybeSingle()
  if (!data || data.recalls_today_date !== today) return { recalls_today: 0, recalls_today_date: today }
  return data
}

export async function incrementDailyRecalls(db: SupabaseClient, namespaceId: string): Promise<void> {
  const { error } = await db.rpc('increment_daily_recalls', { p_namespace_id: namespaceId })
  if (error) throw new Error(error.message)
}

export async function incrementRememberCount(db: SupabaseClient, namespaceId: string): Promise<void> {
  const { error } = await db.rpc('increment_remember_count', { p_namespace_id: namespaceId })
  if (error) throw new Error(error.message)
}

export async function createLink(
  db: SupabaseClient,
  namespaceId: string,
  fromId: string,
  toId: string,
  type: LinkType
): Promise<void> {
  if (fromId === toId) return  // no crear self-links
  const links = [
    { namespace_id: namespaceId, from_id: fromId, to_id: toId, type },
    { namespace_id: namespaceId, from_id: toId, to_id: fromId, type },
  ]
  const { error } = await db.from('memory_links').upsert(links, { onConflict: 'from_id,to_id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

export async function deleteLink(
  db: SupabaseClient,
  namespaceId: string,
  fromId: string,
  toId: string
): Promise<void> {
  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    db.from('memory_links').delete()
      .eq('namespace_id', namespaceId).eq('from_id', fromId).eq('to_id', toId),
    db.from('memory_links').delete()
      .eq('namespace_id', namespaceId).eq('from_id', toId).eq('to_id', fromId),
  ])
  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)
}

export async function getLinksForMemory(
  db: SupabaseClient,
  namespaceId: string,
  memoryId: string
): Promise<{ from_id: string; to_id: string; type: LinkType; created_at: string }[]> {
  const [{ data: outgoing, error: e1 }, { data: incoming, error: e2 }] = await Promise.all([
    db.from('memory_links').select('from_id, to_id, type, created_at')
      .eq('namespace_id', namespaceId).eq('from_id', memoryId),
    db.from('memory_links').select('from_id, to_id, type, created_at')
      .eq('namespace_id', namespaceId).eq('to_id', memoryId),
  ])
  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)
  return [...(outgoing ?? []), ...(incoming ?? [])]
}

export async function getNeighborIds(
  db: SupabaseClient,
  namespaceId: string,
  memoryIds: string[]
): Promise<{ from_id: string; to_id: string; type: LinkType }[]> {
  if (!memoryIds.length) return []
  const { data, error } = await db
    .from('memory_links')
    .select('from_id, to_id, type')
    .eq('namespace_id', namespaceId)
    .in('from_id', memoryIds)
  if (error) throw new Error(error.message)
  return data ?? []
}

export async function updateMemory(
  db: SupabaseClient,
  id: string,
  namespaceId: string,
  updates: { content?: string; tags?: string[]; embedding?: number[] }
): Promise<void> {
  const fields: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (updates.content !== undefined) fields['content'] = updates.content
  if (updates.tags !== undefined) fields['tags'] = updates.tags
  if (updates.embedding !== undefined) fields['embedding'] = updates.embedding
  const { error } = await db
    .from('memories')
    .update(fields)
    .eq('id', id)
    .eq('namespace_id', namespaceId)
  if (error) throw new Error(error.message)
}

export async function hybridSearch(
  db: SupabaseClient,
  namespaceId: string,
  queryText: string,
  embedding: number[],
  k: number
): Promise<Array<{
  id: string
  content: string
  tags: string[]
  strength: number
  recall_count: number
  last_recalled_at: string | null
  consolidated_into: string | null
  created_at: string
  updated_at: string
  similarity: number
}>> {
  const { data, error } = await db.rpc('hybrid_search', {
    query_text: queryText,
    query_embedding: embedding,
    match_count: k,
    p_namespace_id: namespaceId,
  })
  if (error) throw new Error(error.message)
  return data ?? []
}

export async function getAvgStrength(db: SupabaseClient, namespaceId: string): Promise<number> {
  const { data, error } = await db.rpc('get_avg_strength', { p_namespace_id: namespaceId })
  if (error) throw new Error(error.message)
  return (data as number | null) ?? 0
}

export async function getMonthlyRememberCount(db: SupabaseClient, namespaceId: string): Promise<number> {
  const month = new Date().toISOString().slice(0, 7)
  const { data } = await db
    .from('usage')
    .select('remember_count')
    .eq('namespace_id', namespaceId)
    .eq('month', month)
    .maybeSingle()
  return (data as { remember_count: number } | null)?.remember_count ?? 0
}

export async function getUsageStats(
  db: SupabaseClient,
  namespaceId: string
): Promise<{ remembers_this_month: number; recalls_this_month: number; recalls_today: number }> {
  const today = new Date().toISOString().slice(0, 10)
  const month = today.slice(0, 7)
  const { data } = await db
    .from('usage')
    .select('remember_count, recall_count, recalls_today, recalls_today_date')
    .eq('namespace_id', namespaceId)
    .eq('month', month)
    .maybeSingle()
  const row = data as {
    remember_count: number
    recall_count: number
    recalls_today: number
    recalls_today_date: string | null
  } | null
  return {
    remembers_this_month: row?.remember_count ?? 0,
    recalls_this_month: row?.recall_count ?? 0,
    recalls_today: row?.recalls_today_date === today ? (row?.recalls_today ?? 0) : 0,
  }
}

// === CoT Feedback Functions ===

export async function createCotSession(
  db: SupabaseClient,
  namespaceId: string,
  contextQuery: string
): Promise<string> {
  const { data, error } = await db
    .from('cot_sessions')
    .insert({ namespace_id: namespaceId, context_query: contextQuery })
    .select('id')
    .single()
  
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Failed to create CoT session')
  return data.id
}

export async function addMemoryToSession(
  db: SupabaseClient,
  namespaceId: string,
  sessionId: string,
  memoryId: string
): Promise<void> {
  const { error } = await db
    .from('cot_session_memories')
    .insert({
      namespace_id: namespaceId,
      session_id: sessionId,
      memory_id: memoryId,
    })
  
  if (error) throw new Error(error.message)
}

export async function saveCotFeedback(
  db: SupabaseClient,
  namespaceId: string,
  sessionId: string,
  effectivenessScore: number,
  notes?: string
): Promise<string> {
  const { data, error } = await db
    .from('cot_feedback')
    .insert({
      namespace_id: namespaceId,
      session_id: sessionId,
      effectiveness_score: effectivenessScore,
      notes: notes ?? null,
    })
    .select('id')
    .single()
  
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Failed to save CoT feedback')
  return data.id
}

export async function decayCotFeedback(
  db: SupabaseClient,
  namespaceId: string,
  decayRate: number = 0.05
): Promise<number> {
  const { data, error } = await db.rpc('decay_cot_feedback', {
    p_namespace_id: namespaceId,
    decay_rate: decayRate,
  })
  
  if (error) throw new Error(error.message)
  return data ?? 0
}

export async function matchMemoriesCotBoosted(
  db: SupabaseClient,
  namespaceId: string,
  queryEmbedding: number[],
  matchCount: number,
  cotBoostWeight: number = 0.3
): Promise<Array<{
  id: string
  content: string
  tags: string[]
  similarity: number
  strength: number
  cot_score: number
  boosted_score: number
}>> {
  const { data, error } = await db.rpc('match_memories_cot_boosted', {
    query_embedding: queryEmbedding,
    match_count: matchCount,
    p_namespace_id: namespaceId,
    cot_boost_weight: cotBoostWeight,
  })
  
  if (error) throw new Error(error.message)
  
  return (data ?? []).map((m: {
    id: string
    content: string
    tags: unknown
    similarity: number
    strength: number
    cot_score: number
    boosted_score: number
  }) => ({
    id: m.id,
    content: m.content,
    tags: Array.isArray(m.tags) ? m.tags : [],
    similarity: m.similarity,
    strength: m.strength,
    cot_score: m.cot_score,
    boosted_score: m.boosted_score,
  }))
}
