import { configured, getState } from '@/lib/wordgems/store'
import { asCaller } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/wordgems/sync/state — the caller's preferences and cards, in one trip. */
export const GET = (request: Request) =>
  asCaller(request, async owner => ({ configured: configured(), ...(await getState(owner)) }))
