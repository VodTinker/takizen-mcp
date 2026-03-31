// src/index.ts — MCP server entry point for Cloudflare Workers
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { validateApiKey, extractApiKey, hashApiKey } from './auth'
import { rememberTool } from './tools/remember'
import { recallTool } from './tools/recall'
import { forgetTool } from './tools/forget'
import { listTool } from './tools/list'
import { linkTool } from './tools/link'
import { updateTool } from './tools/update'
import { statsTool } from './tools/stats'
import { cotFeedbackTool } from './tools/cot_feedback'
import { handleCron } from './cron'
import { handleAdminCreate, handleAdminMe, handleAdminStats, handleAdminNamespaces, handleAdminNamespaceDetail, handleAdminGdpr, handleAdminGdprProcess, handleAdminReEmbed } from './admin'
import { getDb } from './db'
import { sendEmail, addToAudience } from './email'
import { newsletterConfirmEmail, gdprRequestEmail, welcomeEmail } from './email-templates'
import { validateSupabaseJwt, validateSupabaseJwtFull } from './jwt'
import type { Env } from './types'
import { healthHtml } from './health'
import { checkRateLimit, rateLimitResponse } from './rate-limit'

function createMcpServer(env: Env, namespaceId: string, plan: 'free' | 'pro'): McpServer {
  const server = new McpServer({ name: 'memex', version: '1.0.0' })
  const db = getDb(env)

  server.tool(
    'remember',
    'Store a memory for future recall',
    {
      content: z.string().min(1).max(4000).describe('The information to remember'),
      tags: z.array(z.string()).optional().default([]).describe('Optional tags'),
    },
    async ({ content, tags }) => {
      const result = await rememberTool(env, db, namespaceId, plan, content, tags)
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'recall',
    'Search memories semantically, with optional graph expansion filtered by link type',
    {
      query: z.string().min(1).describe('What to search for'),
      k: z.number().int().min(1).max(20).optional().default(5).describe('Number of results'),
      link_type: z.enum(['related_to', 'contradicts', 'supports', 'part_of', 'caused_by']).optional().describe('Filter graph expansion to this link type only'),
      search_mode: z.enum(['semantic', 'keyword', 'hybrid']).optional().default('semantic').describe('Search strategy'),
      boost_by_cot: z.boolean().optional().default(false).describe('Boost results by CoT effectiveness feedback'),
      cot_boost_weight: z.number().min(0).max(1).optional().default(0.3).describe('Weight of CoT score vs semantic similarity (0=pure semantic, 1=pure CoT)'),
    },
    async ({ query, k, link_type, search_mode, boost_by_cot, cot_boost_weight }) => {
      const results = await recallTool(env, db, namespaceId, plan, query, k, link_type, search_mode, boost_by_cot, cot_boost_weight)
      return { content: [{ type: 'text' as const, text: JSON.stringify(results) }] }
    }
  )

  server.tool(
    'forget',
    'Remove a memory by ID',
    {
      memory_id: z.string().describe('ID of the memory to remove'),
    },
    async ({ memory_id }) => {
      const result = await forgetTool(env, db, namespaceId, memory_id)
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'list',
    'List stored memories',
    {
      tags: z.array(z.string()).optional().describe('Filter by tags'),
      min_strength: z.number().min(0).max(1).optional().default(0).describe('Minimum strength'),
      limit: z.number().int().min(1).max(100).optional().default(20).describe('Max results'),
    },
    async ({ tags, min_strength, limit }) => {
      const results = await listTool(env, db, namespaceId, { tags, minStrength: min_strength, limit })
      return { content: [{ type: 'text' as const, text: JSON.stringify(results) }] }
    }
  )

  server.tool(
    'link',
    'Create, delete, or list links between memories',
    {
      action: z.enum(['create', 'delete', 'list']).describe('Operation: create a link, delete a link, or list links for a memory'),
      from_id: z.string().optional().describe('Source memory ID (required for create and delete)'),
      to_id: z.string().optional().describe('Target memory ID (required for create and delete)'),
      type: z.enum(['related_to', 'contradicts', 'supports', 'part_of', 'caused_by']).optional().describe('Link type (required for create)'),
      memory_id: z.string().optional().describe('Memory ID to list links for (required for list)'),
    },
    async ({ action, from_id, to_id, type, memory_id }) => {
      if (action === 'create') {
        if (!from_id || !to_id || !type) throw new Error('create requires from_id, to_id, and type')
        const result = await linkTool(db, namespaceId, 'create', { from_id, to_id, type })
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
      }
      if (action === 'delete') {
        if (!from_id || !to_id) throw new Error('delete requires from_id and to_id')
        const result = await linkTool(db, namespaceId, 'delete', { from_id, to_id })
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
      }
      // list
      if (!memory_id) throw new Error('list requires memory_id')
      const result = await linkTool(db, namespaceId, 'list', { memory_id })
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'update',
    'Update the content or tags of an existing memory',
    {
      memory_id: z.string().describe('ID of the memory to update'),
      content: z.string().min(1).max(4000).optional().describe('New content (regenerates embedding)'),
      tags: z.array(z.string()).optional().describe('New tags (replaces existing)'),
    },
    async ({ memory_id, content, tags }) => {
      const result = await updateTool(env, db, namespaceId, memory_id, { content, tags })
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'stats',
    'Get usage statistics for this namespace',
    {},
    async () => {
      const result = await statsTool(db, namespaceId)
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  server.tool(
    'cot_feedback',
    'Record feedback for a Chain of Thought session (group of memories used together).\nThis helps the system learn which memory combinations work best.',
    {
      memory_ids: z.array(z.string()).min(1).describe('IDs of memories used in the CoT reasoning'),
      context_query: z.string().min(1).describe('The original problem/query that was solved'),
      effectiveness_score: z.number().min(0).max(1).describe('How effective was the reasoning (0=failed, 1=perfect)'),
      notes: z.string().optional().describe('Optional notes about why it worked or failed'),
    },
    async ({ memory_ids, context_query, effectiveness_score, notes }) => {
      const result = await cotFeedbackTool(env, db, namespaceId, {
        memory_ids,
        context_query,
        effectiveness_score,
        notes,
      })
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
    }
  )

  return server
}


export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health') {
      return new Response(healthHtml(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }

    const db = getDb(env)

    const origin = request.headers.get('Origin')
    const allowedOrigins = [
      env.FRONTEND_URL ?? '',
      'http://localhost:4321',
      'http://localhost:3000',
      'http://127.0.0.1:4321',
    ].filter(Boolean)
    const allowOrigin = origin && allowedOrigins.includes(origin) ? origin : (env.FRONTEND_URL ?? 'null')

    const CORS_HEADERS: Record<string, string> = {
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Vary': 'Origin',
    }

    if (request.method === 'OPTIONS' && (url.pathname.startsWith('/api/') || url.pathname === '/newsletter' || url.pathname === '/gdpr-request')) {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }

    const apiJson = (body: unknown, status = 200, extraHeaders?: Record<string, string>) =>
      Response.json(body, { status, headers: { ...CORS_HEADERS, ...extraHeaders } })

    const getUserId = async (): Promise<string | null> => {
      const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
      if (!token) return null
      return validateSupabaseJwt(token, env.SUPABASE_URL)
    }

    const getNamespaceByUser = async (userId: string) => {
      const { data } = await db
        .from('namespaces')
        .select('id, name, plan, email')
        .eq('user_id', userId)
        .single()
      return data
    }

    if (url.pathname === '/api/me' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)
      return apiJson({ namespace_id: ns.id, name: ns.name, plan: ns.plan, email: ns.email })
    }

    if (url.pathname === '/api/namespace' && request.method === 'POST') {
      const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
      if (!token) return apiJson({ error: 'Unauthorized' }, 401)
      const userInfo = await validateSupabaseJwtFull(token, env.SUPABASE_URL)
      if (!userInfo) return apiJson({ error: 'Unauthorized' }, 401)
      const { sub: userId, email: userEmail } = userInfo

      let body: { name?: string }
      try { body = await request.json() as { name?: string } }
      catch { return apiJson({ error: 'Invalid JSON' }, 400) }
      if (!body.name?.trim()) return apiJson({ error: 'name is required' }, 400)

      const { data: existing } = await db
        .from('namespaces').select('id').eq('user_id', userId).single()
      if (existing) return apiJson({ error: 'namespace_already_exists' }, 409)

      const namespaceId = `ns_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      const apiKey = `mk_${crypto.randomUUID().replace(/-/g, '')}`
      const keyHash = await hashApiKey(apiKey)

      const { error: nsError } = await db.from('namespaces').insert({
        id: namespaceId, name: body.name.trim(), plan: 'free', user_id: userId, email: userEmail,
      })
      if (nsError) return apiJson({ error: 'Failed to create namespace' }, 500)

      await db.from('api_keys').insert({
        namespace_id: namespaceId, key_hash: keyHash,
        key_prefix: apiKey.slice(0, 10), name: 'default',
      })

      await db.from('tos_acceptances').insert({
        namespace_id: namespaceId,
        tos_version: '1.0',
        accepted_at: new Date().toISOString(),
        method: 'checkbox',
        ip: request.headers.get('cf-connecting-ip') ?? null,
        user_agent: request.headers.get('user-agent') ?? null,
      })

      if (userEmail) {
        const tmpl = welcomeEmail(body.name.trim())
        await sendEmail(env.RESEND_API_KEY, userEmail, tmpl.subject, tmpl.html).catch(() => undefined)
      }

      return apiJson({ namespace_id: namespaceId, name: body.name.trim(), plan: 'free', api_key: apiKey }, 201, { 'Cache-Control': 'no-store' })
    }

    if (url.pathname === '/api/namespace' && request.method === 'PATCH') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)
      let body: { name?: string }
      try { body = await request.json() as { name?: string } }
      catch { return apiJson({ error: 'Invalid JSON' }, 400) }
      const name = body.name?.trim()
      if (!name || name.length < 1 || name.length > 64) return apiJson({ error: 'name must be 1-64 characters' }, 400)
      const { error } = await db.from('namespaces').update({ name }).eq('id', ns.id)
      if (error) return apiJson({ error: 'Failed to update namespace' }, 500)
      return apiJson({ namespace_id: ns.id, name, plan: ns.plan, email: ns.email })
    }

    if (url.pathname === '/api/memories' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '20'), 100)
      const offset = parseInt(url.searchParams.get('offset') ?? '0')

      const [{ data: memories }, { count: total }] = await Promise.all([
        db.from('memories')
          .select('id, content, tags, strength, recall_count, last_recalled_at, created_at')
          .eq('namespace_id', ns.id)
          .is('consolidated_into', null)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit - 1),
        db.from('memories')
          .select('*', { count: 'exact', head: true })
          .eq('namespace_id', ns.id)
          .is('consolidated_into', null),
      ])

      return apiJson({ memories: memories ?? [], total: total ?? 0 })
    }

    if (url.pathname === '/api/memories' && request.method === 'POST') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      let body: { content?: string; tags?: string[] }
      try { body = await request.json() as { content?: string; tags?: string[] } }
      catch { return apiJson({ error: 'Invalid JSON' }, 400) }
      if (!body.content?.trim()) return apiJson({ error: 'content is required' }, 400)
      if (body.content.length > 4000) return apiJson({ error: 'content must be at most 4000 characters' }, 400)

      const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === 'string') : []
      const result = await rememberTool(env, db, ns.id, ns.plan as 'free' | 'pro', body.content.trim(), tags)
      return apiJson(result, 201)
    }

    if (url.pathname === '/api/api-keys' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const { data: keys } = await db
        .from('api_keys')
        .select('id, name, key_prefix, created_at, last_used_at')
        .eq('namespace_id', ns.id)
        .order('created_at', { ascending: false })

      return apiJson({ keys: keys ?? [] })
    }

    if (url.pathname === '/api/api-keys' && request.method === 'POST') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      let body: { name?: string }
      try { body = await request.json() as { name?: string } }
      catch { return apiJson({ error: 'Invalid JSON' }, 400) }

      const keyName = body.name?.trim() || 'default'
      const apiKey = `mk_${crypto.randomUUID().replace(/-/g, '')}`
      const keyHash = await hashApiKey(apiKey)

      const { error } = await db.from('api_keys').insert({
        namespace_id: ns.id,
        key_hash: keyHash,
        key_prefix: apiKey.slice(0, 10),
        name: keyName,
      })
      if (error) return apiJson({ error: 'Failed to create key' }, 500)

      return apiJson({ api_key: apiKey, prefix: apiKey.slice(0, 10), name: keyName }, 201, { 'Cache-Control': 'no-store' })
    }

    if (url.pathname.startsWith('/api/api-keys/') && request.method === 'DELETE') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const keyId = url.pathname.replace('/api/api-keys/', '')
      const { error } = await db
        .from('api_keys')
        .update({ active: false })
        .match({ id: keyId, namespace_id: ns.id })

      if (error) return apiJson({ error: 'Failed to revoke key' }, 500)
      return apiJson({ ok: true })
    }

    if (url.pathname === '/api/stats' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const [stats, topTagsResult, topMemoriesResult] = await Promise.all([
        statsTool(db, ns.id),
        db.from('memories')
          .select('tags')
          .eq('namespace_id', ns.id)
          .is('consolidated_into', null)
          .not('tags', 'eq', '[]'),
        db.from('memories')
          .select('id, content, recall_count, strength')
          .eq('namespace_id', ns.id)
          .is('consolidated_into', null)
          .order('recall_count', { ascending: false })
          .limit(5),
      ])

      // Aggregate tags client-side (no RPC needed)
      const tagCounts = new Map<string, number>()
      for (const row of topTagsResult.data ?? []) {
        for (const tag of (row.tags as string[]) ?? []) {
          tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
        }
      }
      const topTags = [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([name, count]) => ({ name, count }))

      return apiJson({
        plan: ns.plan,
        total_memories: stats.total_memories,
        avg_strength: stats.avg_strength,
        remember_count: stats.remembers_this_month,
        recall_count: stats.recalls_this_month,
        recalls_today: stats.recalls_today,
        top_tags: topTags,
        top_memories: topMemoriesResult.data ?? [],
      })
    }

    if (url.pathname === '/api/activity' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const { data } = await db
        .from('usage')
        .select('month, remember_count, recall_count')
        .eq('namespace_id', ns.id)
        .order('month', { ascending: false })
        .limit(6)

      const months = ((data ?? []) as Array<{ month: string; remember_count: number; recall_count: number }>)
        .reverse()
        .map(row => ({ month: row.month, remembers: row.remember_count, recalls: row.recall_count }))

      return apiJson({ months })
    }

    if (url.pathname === '/api/cot' && request.method === 'GET') {
      const userId = await getUserId()
      if (!userId) return apiJson({ error: 'Unauthorized' }, 401)
      const ns = await getNamespaceByUser(userId)
      if (!ns) return apiJson({ error: 'namespace_not_found' }, 404)

      const [{ count: total_sessions }, { data: feedbackRows }] = await Promise.all([
        db.from('cot_sessions').select('*', { count: 'exact', head: true }).eq('namespace_id', ns.id) as Promise<{ count: number | null; error: unknown }>,
        db.from('cot_feedback').select('effectiveness_score, decay_score').eq('namespace_id', ns.id) as Promise<{ data: Array<{ effectiveness_score: number; decay_score: number }> | null; error: unknown }>,
      ])

      const rows = feedbackRows ?? []
      const avg_effectiveness = rows.length === 0
        ? null
        : rows.reduce((sum, r) => sum + r.effectiveness_score * r.decay_score, 0) / rows.length

      return apiJson({ total_sessions: total_sessions ?? 0, avg_effectiveness })
    }

    // Admin API routes (JWT + admin_users table)
    if (url.pathname === '/api/admin/me' && request.method === 'GET') {
      const res = await handleAdminMe(env, db, request)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname === '/api/admin/stats' && request.method === 'GET') {
      const res = await handleAdminStats(env, db, request)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname === '/api/admin/namespaces' && request.method === 'GET') {
      const res = await handleAdminNamespaces(env, db, request)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname.startsWith('/api/admin/namespaces/') && request.method === 'GET') {
      const nsId = url.pathname.replace('/api/admin/namespaces/', '')
      const res = await handleAdminNamespaceDetail(env, db, request, nsId)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname === '/api/admin/gdpr' && request.method === 'GET') {
      const res = await handleAdminGdpr(env, db, request)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname.startsWith('/api/admin/gdpr/') && request.method === 'PATCH') {
      const requestId = url.pathname.replace('/api/admin/gdpr/', '')
      const res = await handleAdminGdprProcess(env, db, request, requestId)
      return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), ...CORS_HEADERS } })
    }

    if (url.pathname === '/newsletter' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
      const rl = checkRateLimit(`newsletter:${ip}`, 3, 60_000) // 3 per minute per IP
      if (!rl.allowed) return rateLimitResponse(rl.retryAfterMs)

      let body: { email?: string }
      try { body = await request.json() as { email?: string } }
      catch { return Response.json({ error: 'Invalid JSON' }, { status: 400, headers: CORS_HEADERS }) }

      const email = body.email?.trim()
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return Response.json({ error: 'Valid email is required' }, { status: 400, headers: CORS_HEADERS })
      }

      try {
        await addToAudience(env.RESEND_API_KEY, env.RESEND_AUDIENCE_ID, email)
      } catch { /* best-effort */ }

      try {
        const { subject, html } = newsletterConfirmEmail()
        await sendEmail(env.RESEND_API_KEY, email, subject, html)
      } catch {
        return Response.json({ error: 'Failed to send confirmation' }, { status: 500, headers: CORS_HEADERS })
      }

      return Response.json({ ok: true }, { headers: CORS_HEADERS })
    }

    if (url.pathname === '/gdpr-request' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
      const rl = checkRateLimit(`gdpr:${ip}`, 3, 300_000) // 3 per 5 minutes per IP
      if (!rl.allowed) return rateLimitResponse(rl.retryAfterMs)

      let body: { namespace_id?: string; request_type?: string; requester_email?: string }
      try { body = await request.json() as typeof body }
      catch { return Response.json({ error: 'Invalid JSON' }, { status: 400, headers: CORS_HEADERS }) }

      if (!body.namespace_id || !body.request_type || !body.requester_email) {
        return Response.json({ error: 'namespace_id, request_type and requester_email are required' }, { status: 400, headers: CORS_HEADERS })
      }

      const email = body.requester_email.trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return Response.json({ error: 'Valid email is required' }, { status: 400, headers: CORS_HEADERS })
      }

      const validTypes = ['erasure', 'access', 'portability']
      if (!validTypes.includes(body.request_type)) {
        return Response.json({ error: `request_type must be one of: ${validTypes.join(', ')}` }, { status: 400, headers: CORS_HEADERS })
      }

      // Verify namespace + email — uniform error to prevent enumeration
      const { data: ns } = await db
        .from('namespaces')
        .select('id, email')
        .eq('id', body.namespace_id)
        .single()
      if (!ns || (ns.email && ns.email !== email)) {
        return Response.json({ error: 'Request could not be processed' }, { status: 400, headers: CORS_HEADERS })
      }

      const requestId = `gdpr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      const deadlineAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

      const { error } = await db.from('gdpr_requests').insert({
        id: requestId,
        namespace_id: body.namespace_id,
        request_type: body.request_type,
        requester_email: email,
        status: 'pending',
        received_at: new Date().toISOString(),
        deadline_at: deadlineAt,
      })
      if (error) return Response.json({ error: 'Failed to record request' }, { status: 500, headers: CORS_HEADERS })

      try {
        const { subject, html } = gdprRequestEmail(body.request_type, deadlineAt)
        await sendEmail(env.RESEND_API_KEY, email, subject, html)
      } catch { /* non-fatal */ }

      return Response.json({ deadline_at: deadlineAt }, { status: 201, headers: CORS_HEADERS })
    }

    if (url.pathname === '/admin/namespaces' && request.method === 'POST') {
      return handleAdminCreate(env, db, request)
    }

    if (url.pathname === '/admin/re-embed' && request.method === 'POST') {
      return handleAdminReEmbed(env, db, request)
    }

    if (url.pathname === '/mcp') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
      const rl = checkRateLimit(`mcp:${ip}`, 60, 60_000) // 60 per minute per IP
      if (!rl.allowed) return rateLimitResponse(rl.retryAfterMs)

      const apiKey = extractApiKey(request)
      if (!apiKey) {
        return Response.json(
          { error: 'Missing Authorization header (Bearer <api_key>)' },
          { status: 401 }
        )
      }

      const namespace = await validateApiKey(db, apiKey)
      if (!namespace) {
        return Response.json({ error: 'Invalid API key' }, { status: 403 })
      }

      const server = createMcpServer(env, namespace.id, namespace.plan)

      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      })

      await server.connect(transport)
      return transport.handleRequest(request)
    }

    // Proxy unmatched routes to the frontend deployment (if configured)
    if (!env.FRONTEND_URL) {
      return new Response('Not found', { status: 404 })
    }
    const pagesUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}${url.pathname}${url.search}`
    const pagesHeaders = new Headers(request.headers)
    pagesHeaders.delete('Authorization')
    pagesHeaders.delete('Cookie')
    const pagesRequest = new Request(pagesUrl, { method: request.method, headers: pagesHeaders })
    return fetch(pagesRequest)
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await handleCron(controller.cron, env)
  },
} satisfies ExportedHandler<Env>
