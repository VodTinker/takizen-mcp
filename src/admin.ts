// src/admin.ts
import { extractApiKey, hashApiKey } from './auth'
import type { Env } from './types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendEmail } from './email'
import { welcomeEmail } from './email-templates'
import { validateSupabaseJwtFull } from './jwt'
import { generateEmbedding } from './embeddings'

// ─── Admin JWT auth ────────────────────────────────────────────────────────────

async function validateAdminToken(
  request: Request,
  env: Env,
  db: SupabaseClient,
): Promise<{ sub: string; email: string; role: string } | null> {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
  if (!token) return null

  const jwt = await validateSupabaseJwtFull(token, env.SUPABASE_URL)
  if (!jwt) return null

  const { data } = await db
    .from('admin_users')
    .select('email, role')
    .eq('email', jwt.email)
    .maybeSingle()

  if (!data) return null
  return { sub: jwt.sub, email: (data as { email: string; role: string }).email, role: (data as { email: string; role: string }).role }
}

// ─── handleAdminMe ────────────────────────────────────────────────────────────

export async function handleAdminMe(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
  if (!token) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })

  return Response.json({ email: admin.email, role: admin.role })
}

// ─── handleAdminStats ─────────────────────────────────────────────────────────

export async function handleAdminStats(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const [nsResult, memResult, usageResult] = await Promise.all([
    db.from('namespaces').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    db.from('memories').select('id', { count: 'exact', head: true }),
    db.from('usage').select('remember_count, recall_count'),
  ])

  const totalNamespaces = (nsResult as unknown as { count: number | null }).count ?? 0
  const totalMemories = (memResult as unknown as { count: number | null }).count ?? 0
  const usageRows = (usageResult.data ?? []) as { remember_count: number; recall_count: number }[]
  const totalRemembers = usageRows.reduce((s, r) => s + (r.remember_count ?? 0), 0)
  const totalRecalls = usageRows.reduce((s, r) => s + (r.recall_count ?? 0), 0)

  return Response.json({ total_namespaces: totalNamespaces, total_memories: totalMemories, total_remembers: totalRemembers, total_recalls: totalRecalls })
}

// ─── handleAdminNamespaces ────────────────────────────────────────────────────

export async function handleAdminNamespaces(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const url = new URL(request.url)
  const search = url.searchParams.get('search') ?? ''
  const limit = Math.min(100, parseInt(url.searchParams.get('limit') ?? '20'))
  const offset = Math.max(0, parseInt(url.searchParams.get('offset') ?? '0'))

  let query = db.from('namespaces')
    .select('id, name, plan, email, active, created_at', { count: 'exact' })
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (search) query = (query as unknown as { ilike: (col: string, val: string) => typeof query }).ilike('email', `%${search}%`)

  const result = await query
  const { data, error } = result as unknown as { data: unknown[]; error: unknown; count: number }
  const count = (result as unknown as { count: number }).count

  if (error) return Response.json({ error: 'DB error' }, { status: 500 })
  return Response.json({ namespaces: data ?? [], total: count ?? 0 })
}

// ─── handleAdminNamespaceDetail ───────────────────────────────────────────────

export async function handleAdminNamespaceDetail(
  env: Env, db: SupabaseClient, request: Request, nsId: string
): Promise<Response> {
  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const { data: ns, error } = await db.from('namespaces')
    .select('id, name, plan, email, active, created_at')
    .eq('id', nsId)
    .single()

  if (error || !ns) return Response.json({ error: 'Not found' }, { status: 404 })

  const [memResult, usageResult] = await Promise.all([
    db.from('memories').select('id', { count: 'exact', head: true }).eq('namespace_id', nsId),
    db.from('usage').select('remember_count, recall_count, month').eq('namespace_id', nsId),
  ])

  return Response.json({
    namespace: ns,
    total_memories: (memResult as unknown as { count: number | null }).count ?? 0,
    usage: usageResult.data ?? [],
  })
}

// ─── handleAdminGdpr ─────────────────────────────────────────────────────────

export async function handleAdminGdpr(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const { data, error } = await db.from('gdpr_requests')
    .select('id, namespace_id, request_type, status, received_at, deadline_at, requester_email')
    .eq('status', 'pending')
    .order('deadline_at', { ascending: true })

  if (error) return Response.json({ error: 'DB error' }, { status: 500 })
  return Response.json({ requests: data ?? [] })
}

// ─── handleAdminGdprProcess ───────────────────────────────────────────────────

export async function handleAdminGdprProcess(
  env: Env, db: SupabaseClient, request: Request, requestId: string
): Promise<Response> {
  const admin = await validateAdminToken(request, env, db)
  if (!admin) return Response.json({ error: 'Forbidden' }, { status: 403 })
  if (admin.role !== 'admin') return Response.json({ error: 'Requires admin role' }, { status: 403 })

  let body: { status?: string }
  try { body = await request.json() as { status?: string } }
  catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }

  if (!['completed', 'rejected'].includes(body.status ?? '')) {
    return Response.json({ error: 'status must be completed or rejected' }, { status: 400 })
  }

  const { data, error } = await db.from('gdpr_requests')
    .update({ status: body.status, processed_at: new Date().toISOString(), processed_by: admin.email })
    .eq('id', requestId)
    .single()

  if (error) return Response.json({ error: 'DB error' }, { status: 500 })
  return Response.json({ request: data })
}


export async function handleAdminCreate(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const secret = extractApiKey(request)
  if (!secret) return Response.json({ error: 'Missing Authorization' }, { status: 401 })
  if (secret !== env.ADMIN_SECRET) return Response.json({ error: 'Forbidden' }, { status: 403 })

  let body: { name?: string; plan?: string; email?: string }
  try {
    body = await request.json() as { name?: string; plan?: string; email?: string }
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!body.name?.trim()) {
    return Response.json({ error: 'name is required' }, { status: 400 })
  }

  const plan = body.plan === 'pro' ? 'pro' : 'free'
  const namespaceId = `ns_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
  const apiKey = `mk_${crypto.randomUUID().replace(/-/g, '')}`
  const keyHash = await hashApiKey(apiKey)

  const { error: nsError } = await db.from('namespaces').insert({
    id: namespaceId,
    name: body.name.trim(),
    plan,
    ...(body.email?.trim() ? { email: body.email.trim() } : {}),
  })
  if (nsError) return Response.json({ error: 'Failed to create namespace' }, { status: 500 })

  const { error: akError } = await db.from('api_keys').insert({
    namespace_id: namespaceId,
    key_hash: keyHash,
    key_prefix: apiKey.slice(0, 10),
    name: 'default',
  })
  if (akError) return Response.json({ error: 'Failed to create API key' }, { status: 500 })

  if (body.email?.trim()) {
    try {
      const { subject, html } = welcomeEmail(body.name.trim())
      await sendEmail(env.RESEND_API_KEY, body.email.trim(), subject, html)
    } catch {
      // non-fatal: namespace was created successfully
    }
  }

  return Response.json({
    namespace_id: namespaceId,
    api_key: apiKey,
    name: body.name.trim(),
    plan,
    ...(body.email?.trim() ? { email: body.email.trim() } : {}),
  }, { status: 201 })
}

// ─── handleAdminReEmbed ───────────────────────────────────────────────────────
// Re-embeds memories with NULL embedding using the current model.
// Processes up to `batch` memories per call (default 50).
// Call repeatedly until processed === 0.

export async function handleAdminReEmbed(env: Env, db: SupabaseClient, request: Request): Promise<Response> {
  const secret = extractApiKey(request)
  if (!secret) return Response.json({ error: 'Missing Authorization' }, { status: 401 })
  if (secret !== env.ADMIN_SECRET) return Response.json({ error: 'Forbidden' }, { status: 403 })

  const url = new URL(request.url)
  const batch = Math.min(parseInt(url.searchParams.get('batch') ?? '50', 10), 100)

  const { data: memories, error } = await db
    .from('memories')
    .select('id, content')
    .is('embedding', null)
    .limit(batch)

  if (error) return Response.json({ error: error.message }, { status: 500 })
  if (!memories?.length) return Response.json({ processed: 0, message: 'All memories have embeddings' })

  let processed = 0
  let failed = 0

  for (const mem of memories) {
    try {
      const embedding = await generateEmbedding(env.OPENROUTER_API_KEY, (mem as { id: string; content: string }).content, 'document')
      await db.from('memories').update({ embedding }).eq('id', (mem as { id: string }).id)
      processed++
    } catch {
      failed++
    }
  }

  const remaining = await db
    .from('memories')
    .select('id', { count: 'exact', head: true })
    .is('embedding', null)

  return Response.json({
    processed,
    failed,
    remaining: remaining.count ?? 0,
    message: processed > 0 ? `Re-embedded ${processed} memories` : 'No memories to process',
  })
}
