// src/tools/forget.ts
import { getMemory, deleteMemory } from '../db'
import type { Env } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

export async function forgetTool(
  env: Env,
  db: SupabaseClient,
  namespaceId: string,
  memoryId: string
): Promise<{ success: boolean; message: string }> {
  const memory = await getMemory(db, memoryId, namespaceId)
  if (!memory) {
    return { success: false, message: `Memory ${memoryId} not found` }
  }

  const archiveKey = `archive:${namespaceId}:${memoryId}`
  await env.KV.put(archiveKey, JSON.stringify(memory), { expirationTtl: 60 * 60 * 24 * 90 })

  await deleteMemory(db, memoryId, namespaceId)

  return { success: true, message: 'Memory archived and removed' }
}
