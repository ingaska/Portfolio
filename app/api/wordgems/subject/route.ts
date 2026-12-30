import { NextResponse } from 'next/server'
import { rethinkSubject } from '@/lib/wordgems/cards'
import { fail } from '@/lib/wordgems/route'
import { paid } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/wordgems/subject — a different picture idea for one card, before a redraw. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await paid(request, 'anthropic', 0, rethinkSubject))
  } catch (err) {
    return fail(err)
  }
}
