import { configured, getState } from '@/lib/flipsi/store'
import { asCaller } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/flipsi/sync/state — the caller's preferences and cards, in one trip. */
export const GET = (request: Request) =>
  asCaller(request, async owner => ({ configured: configured(), ...(await getState(owner)) }))
