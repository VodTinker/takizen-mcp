// src/cron.ts
import { generateEmbedding } from './embeddings'
import { getDb, getMemory, decayCotFeedback } from './db'
import type { Env } from './types'
import type { SupabaseClient } from '@supabase/supabase-js'
import OpenAI from 'openai'
import { sendEmail } from './email'
import { usageAlertEmail } from './email-templates'
import { LIMITS } from './types'

const DECAY_RATE = 0.05
const DECAY_CRON = '0 2 * * *'
const CONSOLIDATE_CRON = '0 3 * * SUN'
const CONSOLIDATION_THRESHOLD = 0.88
const COT_DECAY_RATE = 0.02  // Slower decay for CoT feedback (more stable)

export async function handleCron(cron: string, env: Env, db?: SupabaseClient): Promise<void> {
  const client = db ?? getDb(env)
  if (cron === DECAY_CRON) {
    await runDecay(env, client)
  } else if (cron === CONSOLIDATE_CRON) {
    await runConsolidation(env, client)
  }
}

async function runDecay(env: Env, db: SupabaseClient): Promise<void> {
  // Decay memory strengths
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const { data: toDecay } = await db
    .from('memories')
    .select('id, namespace_id, strength, content')
    .is('consolidated_into', null)
    .or(`last_recalled_at.is.null,last_recalled_at.lt.${sevenDaysAgo}`)
    .limit(20)

  await Promise.all((toDecay ?? []).map(async (mem) => {
    const newStrength = Math.max(0, (mem.strength ?? 1) - DECAY_RATE)
    if (newStrength <= 0) {
      const { data: full } = await db.from('memories').select('*').eq('id', mem.id).eq('namespace_id', mem.namespace_id).single()
      if (full) {
        await env.KV.put(
          `archive:${mem.namespace_id}:${mem.id}:decayed`,
          JSON.stringify(full),
          { expirationTtl: 60 * 60 * 24 * 30 }
        )
        await db.from('memories').delete().eq('id', mem.id).eq('namespace_id', mem.namespace_id)
      }
    } else {
      await db.from('memories').update({
        strength: newStrength,
        updated_at: new Date().toISOString(),
      }).eq('id', mem.id).eq('namespace_id', mem.namespace_id)
    }
  }))

  // Decay CoT feedback scores
  const { data: namespaces } = await db
    .from('namespaces')
    .select('id')
    .eq('active', true)
    .limit(50)
  for (const ns of namespaces ?? []) {
    try {
      await decayCotFeedback(db, ns.id, COT_DECAY_RATE)
    } catch {
      // Best-effort: don't fail the entire decay job if one namespace fails
    }
  }

  await sendUsageAlerts(env, db)
}

async function runConsolidation(env: Env, db: SupabaseClient): Promise<void> {
  const { data: namespaces } = await db
    .from('namespaces')
    .select('id')
    .eq('plan', 'pro')

  for (const ns of namespaces ?? []) {
    try {
      await consolidateNamespace(env, db, ns.id)
    } catch {
      // Best-effort: don't fail entire consolidation if one namespace errors
    }
  }
}

async function sendUsageAlerts(env: Env, db: SupabaseClient): Promise<void> {
  const { data: rows } = await db
    .from('usage')
    .select('namespace_id, recalls_today, namespaces(id, name, plan, email)')
    .gt('recalls_today', 0)
    .limit(20)

  for (const row of (rows ?? []) as Array<{
    namespace_id: string
    recalls_today: number
    namespaces: { id: string; name: string; plan: string; email: string | null } | null
  }>) {
    const ns = row.namespaces
    if (!ns?.email) continue

    const planKey = ns.plan as keyof typeof LIMITS
    const limit = LIMITS[planKey]?.recalls_per_day ?? 50
    const percent = Math.round((row.recalls_today / limit) * 100)
    if (percent <= 80) continue

    try {
      const { subject, html } = usageAlertEmail(ns.name, percent, ns.plan)
      await sendEmail(env.RESEND_API_KEY, ns.email, subject, html)
    } catch {
      // best-effort
    }
  }
}

async function consolidateNamespace(env: Env, db: SupabaseClient, namespaceId: string): Promise<void> {
  const { data: memories } = await db
    .from('memories')
    .select('id, content')
    .eq('namespace_id', namespaceId)
    .is('consolidated_into', null)
    .order('created_at', { ascending: true })
    .limit(20)

  const rows = memories ?? []
  if (rows.length < 5) return

  const openai = new OpenAI({
    apiKey: env.OPENROUTER_API_KEY,
    baseURL: 'https://openrouter.ai/api/v1',
  })

  for (const row of rows) {
    const embedding = await generateEmbedding(env.OPENROUTER_API_KEY, row.content, 'document')

    const { data: similar } = await db.rpc('match_memories', {
      query_embedding: embedding,
      match_count: 3,
      p_namespace_id: namespaceId,
    })

    const candidates = (similar ?? []).filter(
      (m: { id: string; similarity: number }) =>
        m.id !== row.id && m.similarity >= CONSOLIDATION_THRESHOLD
    )
    if (candidates.length === 0) continue

    const candidateContents = await Promise.all(
      candidates.map(async (c: { id: string }) => {
        const mem = await getMemory(db, c.id, namespaceId)
        return mem?.content ?? null
      })
    )
    const contents = [row.content, ...candidateContents.filter((c): c is string => c !== null)]

    const response = await openai.chat.completions.create({
      model: 'anthropic/claude-haiku-4-5',
      messages: [{ role: 'user', content: `Summarize these related memories into one concise memory:\n${contents.join('\n---\n')}` }],
      max_tokens: 500,
    })
    const summary = response.choices[0].message.content ?? ''

    const newId = `mem_consolidated_${crypto.randomUUID().slice(0, 8)}`
    const summaryEmbedding = await generateEmbedding(env.OPENROUTER_API_KEY, summary, 'document')

    await db.from('memories').insert({
      id: newId,
      namespace_id: namespaceId,
      content: summary,
      tags: [],
      embedding: summaryEmbedding,
    })

    for (const candidate of [row, ...candidates]) {
      await db.from('memories').update({
        consolidated_into: newId,
        updated_at: new Date().toISOString(),
      }).eq('id', candidate.id).eq('namespace_id', namespaceId)
    }

    break
  }
}
