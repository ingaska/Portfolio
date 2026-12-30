import { putSettings } from '@/lib/wordgems/store'
import { asCaller } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* PUT /api/wordgems/sync/settings — merge a patch of preferences. */
export const PUT = (request: Request) =>
  asCaller(request, async owner => ({ settings: await putSettings(await request.json(), owner) }))
