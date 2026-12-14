import { NextResponse } from 'next/server'
import { rethinkSubject } from '@/lib/flipsi/cards'
import { fail } from '@/lib/flipsi/route'
import { withOwnerKey } from '@/lib/flipsi/owner-keys'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/flipsi/subject — a different picture idea for one card, before a redraw. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await rethinkSubject(withOwnerKey(await request.json(), request.headers.get('x-lexis-token'), 'anthropic')))
  } catch (err) {
    return fail(err)
  }
}
