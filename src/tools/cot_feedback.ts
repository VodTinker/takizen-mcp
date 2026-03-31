// src/tools/cot_feedback.ts
// Track effectiveness of memory combinations used in Chain of Thought reasoning

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Env } from '../types'
import { createCotSession, addMemoryToSession, saveCotFeedback } from '../db'

export interface CotFeedbackInput {
  memory_ids: string[]
  context_query: string
  effectiveness_score: number
  notes?: string
}

export interface CotFeedbackResult {
  session_id: string
  feedback_id: string
  memories_count: number
  effectiveness_score: number
  message: string
}

/**
 * Record feedback for a CoT session (group of memories used together).
 * This enables the system to learn which memory combinations work well for different contexts.
 */
export async function cotFeedbackTool(
  _env: Env,
  db: SupabaseClient,
  namespaceId: string,
  input: CotFeedbackInput
): Promise<CotFeedbackResult> {
  const { memory_ids, context_query, effectiveness_score, notes } = input

  if (!memory_ids || memory_ids.length === 0) {
    throw new Error('At least one memory_id is required')
  }

  if (effectiveness_score < 0 || effectiveness_score > 1) {
    throw new Error('effectiveness_score must be between 0 and 1')
  }

  // Create a session for this CoT reasoning attempt
  const sessionId = await createCotSession(db, namespaceId, context_query)

  // Verify all memory IDs belong to this namespace before linking
  const { data: validMemories } = await db
    .from('memories')
    .select('id')
    .eq('namespace_id', namespaceId)
    .in('id', memory_ids)
  const validIds = new Set((validMemories ?? []).map(m => m.id))
  const verifiedIds = memory_ids.filter(id => validIds.has(id))
  if (verifiedIds.length === 0) {
    throw new Error('None of the provided memory_ids belong to this namespace')
  }

  // Link verified memories to this session
  await Promise.all(
    verifiedIds.map(memoryId => addMemoryToSession(db, namespaceId, sessionId, memoryId))
  )

  // Save the feedback for the session
  const feedbackId = await saveCotFeedback(db, namespaceId, sessionId, effectiveness_score, notes)

  return {
    session_id: sessionId,
    feedback_id: feedbackId,
    memories_count: verifiedIds.length,
    effectiveness_score,
    message: `CoT feedback recorded: ${effectiveness_score >= 0.7 ? 'effective' : effectiveness_score >= 0.4 ? 'moderate' : 'ineffective'} reasoning pattern`,
  }
}
