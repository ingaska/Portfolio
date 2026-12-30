import { deleteAllCards, deleteCards, upsertCards, type NewCard } from '@/lib/flipsi/store'
import { asCaller } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/* POST /api/flipsi/sync/cards — insert or replace { cards: [...] }. */
export const POST = (request: Request) => asCaller(request, async owner => {
  const { cards = [] } = (await request.json()) as { cards?: NewCard[] }
  return { stored: await upsertCards(cards, owner) }
})

/* DELETE /api/flipsi/sync/cards — { ids: [...] }, or { all: true }. */
export const DELETE = (request: Request) => asCaller(request, async owner => {
  const { ids = [], all = false } = (await request.json()) as { ids?: string[]; all?: boolean }
  if (all === true) { await deleteAllCards(owner); return { deleted: 'all' } }
  return { deleted: await deleteCards(ids, owner) }
})
