// src/auth.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Namespace } from './types'

export async function hashApiKey(key: string): Promise<string> {
  const data = new TextEncoder().encode(key)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function validateApiKey(
  db: SupabaseClient,
  apiKey: string
): Promise<Namespace | null> {
  const hash = await hashApiKey(apiKey)
  const now = new Date().toISOString()

  const { data } = await db
    .from('api_keys')
    .select('id, namespace_id, namespaces(id, name, plan)')
    .eq('key_hash', hash)
    .eq('active', true)
    .or(`expires_at.is.null,expires_at.gt.${now}`)
    .maybeSingle()

  if (!data) return null

  // Update last_used_at (best-effort, fire-and-forget)
  void (async () => {
    await db.from('api_keys')
      .update({ last_used_at: now })
      .eq('id', (data as { id: string }).id)
  })()

  const ns = (data as { namespaces: Namespace }).namespaces
  return ns ?? null
}

export function extractApiKey(request: Request): string | null {
  const auth = request.headers.get('Authorization')
  if (auth?.startsWith('Bearer ')) return auth.slice(7)
  return null
}
