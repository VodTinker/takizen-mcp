// src/tools/recall.ts
import { generateEmbedding } from '../embeddings'
import { getDailyRecalls, incrementDailyRecalls, reinforceMemory, getNeighborIds, hybridSearch, matchMemoriesCotBoosted } from '../db'
import type { Env, LinkType } from '../types'
import { LIMITS } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface RecallResult {
  memory_id: string
  content: string
  tags: string[]
  score: number
  strength: number
  cot_score?: number
  boosted_score?: number
  linked_via?: LinkType
  linked_from?: string
}

export async function recallTool(
  env: Env,
  db: SupabaseClient,
  namespaceId: string,
  plan: 'free' | 'pro',
  query: string,
  k: number,
  link_type?: LinkType,
  search_mode: 'semantic' | 'keyword' | 'hybrid' = 'semantic',
  boost_by_cot: boolean = false,
  cot_boost_weight: number = 0.3
): Promise<RecallResult[]> {
  const { recalls_today } = await getDailyRecalls(db, namespaceId)
  if (recalls_today >= LIMITS[plan].recalls_per_day) {
    throw new Error(`Daily recall limit reached (${LIMITS[plan].recalls_per_day} for ${plan} plan)`)
  }

  const embedding = await generateEmbedding(env.OPENROUTER_API_KEY, query, 'query')

  let matches: Array<{ id: string; content: string; tags: string[]; similarity: number; strength: number; cot_score?: number; boosted_score?: number }>

  if (boost_by_cot) {
    // Use CoT boosted search
    matches = await matchMemoriesCotBoosted(db, namespaceId, embedding, k, cot_boost_weight)
  } else if (search_mode === 'semantic') {
    const { data, error } = await db.rpc('match_memories', {
      query_embedding: embedding,
      match_count: k,
      p_namespace_id: namespaceId,
    })
    if (error) throw new Error(error.message)
    matches = data ?? []
  } else {
    matches = await hybridSearch(db, namespaceId, query, embedding, k)
  }

  if (!matches?.length) return []

  await incrementDailyRecalls(db, namespaceId)
  await Promise.all(matches.map((m: { id: string }) => reinforceMemory(db, m.id)))

  const semanticResults: RecallResult[] = matches.map((m: {
    id: string; content: string; tags: string[];
    similarity: number; strength: number; cot_score?: number; boosted_score?: number
  }) => ({
    memory_id: m.id,
    content: m.content,
    tags: m.tags,
    score: boost_by_cot && m.boosted_score !== undefined ? m.boosted_score : m.similarity,
    strength: m.strength,
    ...(boost_by_cot ? {
      cot_score: m.cot_score ?? 0,
      boosted_score: m.boosted_score ?? m.similarity,
    } : {}),
  }))

  // Graph expansion
  const semanticIds = semanticResults.map(r => r.memory_id)
  const allLinks = await getNeighborIds(db, namespaceId, semanticIds)
  const links = link_type ? allLinks.filter(l => l.type === link_type) : allLinks

  const neighborIds = [...new Set(
    links.map(l => l.to_id).filter(id => !semanticIds.includes(id))
  )]

  if (!neighborIds.length) return semanticResults

  const { data: neighborMemories, error: neighborError } = await db
    .from('memories')
    .select('id, content, tags, strength')
    .eq('namespace_id', namespaceId)
    .in('id', neighborIds)

  if (neighborError || !neighborMemories?.length) return semanticResults

  const neighborResults: RecallResult[] = neighborMemories
    .map((m: {
      id: string; content: string; tags: string[]; strength: number
    }) => {
      const link = links.find(l => l.to_id === m.id)
      if (!link) return null
      return {
        memory_id: m.id,
        content: m.content,
        tags: m.tags,
        score: 0,
        strength: m.strength,
        linked_via: link.type,
        linked_from: link.from_id,
      }
    })
    .filter((r): r is RecallResult => r !== null)

  return [...semanticResults, ...neighborResults]
}
