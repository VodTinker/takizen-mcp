// src/jwt.ts

// Cache JWKS for 5 minutes to avoid fetching on every request
let jwksCache: { keys: JsonWebKey[]; expiresAt: number } | null = null

/** Only for use in tests */
export function _clearJwksCache() { jwksCache = null }

async function getJwks(supabaseUrl: string): Promise<JsonWebKey[]> {
  const now = Date.now()
  if (jwksCache && jwksCache.expiresAt > now) return jwksCache.keys

  const jwksUrl = `${supabaseUrl}/auth/v1/.well-known/jwks.json`
  const jwksRes = await fetch(jwksUrl)
  if (!jwksRes.ok) throw new Error('Failed to fetch JWKS')
  const { keys } = await jwksRes.json() as { keys: JsonWebKey[] }

  jwksCache = { keys, expiresAt: now + 5 * 60 * 1000 }
  return keys
}

export async function validateSupabaseJwt(
  token: string,
  supabaseUrl: string,
): Promise<string | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, sigB64] = parts

    const header = JSON.parse(atob(headerB64.replace(/-/g, '+').replace(/_/g, '/'))) as {
      alg: string
      kid?: string
    }

    if (header.alg !== 'ES256') return null

    const keys = await getJwks(supabaseUrl)

    const jwk = header.kid
      ? keys.find((k) => (k as { kid?: string }).kid === header.kid)
      : keys[0]
    if (!jwk) return null

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )

    const sigBytes = Uint8Array.from(
      atob(sigB64.replace(/-/g, '+').replace(/_/g, '/')),
      c => c.charCodeAt(0),
    )
    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, data)
    if (!valid) return null

    const payload = JSON.parse(atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/')))
    if (payload.exp && payload.exp < Date.now() / 1000) return null

    return payload.sub ?? null
  } catch {
    return null
  }
}

export async function validateSupabaseJwtFull(
  token: string,
  supabaseUrl: string,
): Promise<{ sub: string; email: string } | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, sigB64] = parts

    const header = JSON.parse(atob(headerB64.replace(/-/g, '+').replace(/_/g, '/'))) as {
      alg: string
      kid?: string
    }
    if (header.alg !== 'ES256') return null

    const keys = await getJwks(supabaseUrl)
    const jwk = header.kid
      ? keys.find((k) => (k as { kid?: string }).kid === header.kid)
      : keys[0]
    if (!jwk) return null

    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
    )
    const sigBytes = Uint8Array.from(
      atob(sigB64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0),
    )
    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, data)
    if (!valid) return null

    const payload = JSON.parse(atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/')))
    if (payload.exp && payload.exp < Date.now() / 1000) return null
    if (!payload.sub || !payload.email) return null

    return { sub: payload.sub, email: payload.email }
  } catch {
    return null
  }
}
