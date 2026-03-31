// src/types.ts
export interface Env {
  KV: KVNamespace
  SUPABASE_URL: string
  SUPABASE_SERVICE_KEY: string
  OPENROUTER_API_KEY: string
  ADMIN_SECRET: string
  RESEND_API_KEY: string
  RESEND_AUDIENCE_ID: string
  // Optional: URL of your frontend deployment (e.g. https://your-app.pages.dev)
  // The Worker proxies unmatched routes here. If omitted, unmatched routes return 404.
  FRONTEND_URL?: string
}

export interface Memory {
  id: string
  namespace_id: string
  content: string
  tags: string[]
  strength: number
  recall_count: number
  last_recalled_at: string | null
  consolidated_into: string | null
  created_at: string
  updated_at: string
}

export interface Namespace {
  id: string
  name: string
  plan: 'free' | 'pro'
}

export const LIMITS = {
  free: { memories: 200, recalls_per_day: 50, remembers_per_month: 500 },
  pro: { memories: 10_000, recalls_per_day: 1_000, remembers_per_month: 10_000 },
} as const

export type LinkType = 'related_to' | 'contradicts' | 'supports' | 'part_of' | 'caused_by'

export interface MemoryLink {
  id: string
  namespace_id: string
  from_id: string
  to_id: string
  type: LinkType
  created_at: string
}
