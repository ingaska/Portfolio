import { reviewCard } from '@/lib/flipsi/store'
import { asCaller } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/* POST /api/flipsi/sync/review — { id, grade: 'again' | 'got' } → { card } with
 * its new schedule. The server owns SM-2 (lib/flipsi/srs.ts). */
export const POST = (request: Request) => asCaller(request, async owner => {
  const { id = '', grade } = (await request.json()) as { id?: string; grade?: 'again' | 'got' }
  return { card: await reviewCard(id, grade as 'again' | 'got', owner) }
})
