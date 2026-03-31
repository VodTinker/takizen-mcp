// src/tools/link.ts
import { createLink, deleteLink, getLinksForMemory, getMemory } from '../db'
import type { LinkType } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

type CreateParams = { from_id: string; to_id: string; type: LinkType }
type DeleteParams = { from_id: string; to_id: string }
type ListParams = { memory_id: string }

type LinkResult =
  | { action: 'linked'; from_id: string; to_id: string; type: LinkType }
  | { action: 'unlinked'; from_id: string; to_id: string }
  | { action: 'listed'; links: { from_id: string; to_id: string; type: LinkType; created_at: string }[] }

export async function linkTool(
  db: SupabaseClient,
  namespaceId: string,
  action: 'create',
  params: CreateParams
): Promise<LinkResult>
export async function linkTool(
  db: SupabaseClient,
  namespaceId: string,
  action: 'delete',
  params: DeleteParams
): Promise<LinkResult>
export async function linkTool(
  db: SupabaseClient,
  namespaceId: string,
  action: 'list',
  params: ListParams
): Promise<LinkResult>
export async function linkTool(
  db: SupabaseClient,
  namespaceId: string,
  action: 'create' | 'delete' | 'list',
  params: CreateParams | DeleteParams | ListParams
): Promise<LinkResult> {
  if (action === 'create') {
    const { from_id, to_id, type } = params as CreateParams

    if (from_id === to_id) throw new Error('Cannot link a memory to itself')

    const [memFrom, memTo] = await Promise.all([
      getMemory(db, from_id, namespaceId),
      getMemory(db, to_id, namespaceId),
    ])

    if (!memFrom) throw new Error('from_id not found')
    if (!memTo) throw new Error('to_id not found')

    await createLink(db, namespaceId, from_id, to_id, type)
    return { action: 'linked', from_id, to_id, type }
  }

  if (action === 'delete') {
    const { from_id, to_id } = params as DeleteParams
    await deleteLink(db, namespaceId, from_id, to_id)
    return { action: 'unlinked', from_id, to_id }
  }

  // list
  const { memory_id } = params as ListParams
  const links = await getLinksForMemory(db, namespaceId, memory_id)
  return { action: 'listed', links }
}
