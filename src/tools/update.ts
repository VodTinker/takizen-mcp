// src/tools/update.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Env } from '../types'
import { getMemory, updateMemory } from '../db'
import { generateEmbedding } from '../embeddings'

export async function updateTool(
  env: Env,
  db: SupabaseClient,
  namespaceId: string,
  memoryId: string,
  updates: { content?: string; tags?: string[] }
): Promise<{ updated: boolean; memory_id: string }> {
  const existing = await getMemory(db, memoryId, namespaceId)
  if (!existing) {
    return { updated: false, memory_id: memoryId }
  }

  const dbUpdates: { content?: string; tags?: string[]; embedding?: number[] } = {}

  if (updates.content !== undefined) {
    dbUpdates.content = updates.content
    dbUpdates.embedding = await generateEmbedding(env.OPENROUTER_API_KEY, updates.content, 'document')
  }

  if (updates.tags !== undefined) {
    dbUpdates.tags = updates.tags
  }

  await updateMemory(db, memoryId, namespaceId, dbUpdates)

  return { updated: true, memory_id: memoryId }
}
