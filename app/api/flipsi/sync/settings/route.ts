import { putSettings } from '@/lib/flipsi/store'
import { asCaller } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* PUT /api/flipsi/sync/settings — merge a patch of preferences. */
export const PUT = (request: Request) =>
  asCaller(request, async owner => ({ settings: await putSettings(await request.json(), owner) }))
