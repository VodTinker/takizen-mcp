// src/tools/list.ts
import { listMemories } from '../db'
import type { Env, Memory } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

export async function listTool(
  env: Env,
  db: SupabaseClient,
  namespaceId: string,
  opts: { tags?: string[]; minStrength?: number; limit?: number }
): Promise<Array<Pick<Memory, 'id' | 'content' | 'tags' | 'strength' | 'recall_count' | 'created_at'>>> {
  const memories = await listMemories(db, namespaceId, opts)
  return memories.map(({ id, content, tags, strength, recall_count, created_at }) => ({
    id, content, tags, strength, recall_count, created_at,
  }))
}
