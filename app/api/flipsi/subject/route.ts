import { NextResponse } from 'next/server'
import { rethinkSubject } from '@/lib/flipsi/cards'
import { fail } from '@/lib/flipsi/route'
import { paid } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/flipsi/subject — a different picture idea for one card, before a redraw. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await paid(request, 'anthropic', 0, rethinkSubject))
  } catch (err) {
    return fail(err)
  }
}
