import { NextResponse } from 'next/server'
import { reviewCard } from '@/lib/flipsi/store'
import { guard } from '@/lib/flipsi/sync-route'
import { fail } from '@/lib/flipsi/route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/* POST /api/flipsi/sync/review — { id, grade: 'again' | 'got' } → { card } with
 * its new schedule. The server owns SM-2 (lib/flipsi/srs.ts). */
export async function POST(request: Request) {
  const denied = guard(request)
  if (denied) return denied
  try {
    const { id = '', grade } = (await request.json()) as { id?: string; grade?: 'again' | 'got' }
    return NextResponse.json({ card: await reviewCard(id, grade as 'again' | 'got') })
  } catch (err) {
    return fail(err)
  }
}
