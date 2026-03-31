import { countMemories, getAvgStrength, getUsageStats } from '../db'
import type { SupabaseClient } from '@supabase/supabase-js'

export async function statsTool(
  db: SupabaseClient,
  namespaceId: string
): Promise<{
  total_memories: number
  avg_strength: number
  remembers_this_month: number
  recalls_this_month: number
  recalls_today: number
}> {
  const [total_memories, avg_strength, usage] = await Promise.all([
    countMemories(db, namespaceId),
    getAvgStrength(db, namespaceId),
    getUsageStats(db, namespaceId),
  ])

  return {
    total_memories,
    avg_strength,
    remembers_this_month: usage.remembers_this_month,
    recalls_this_month: usage.recalls_this_month,
    recalls_today: usage.recalls_today,
  }
}
