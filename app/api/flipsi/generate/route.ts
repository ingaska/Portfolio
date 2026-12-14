import { NextResponse } from 'next/server'
import { writeCards } from '@/lib/flipsi/cards'
import { fail } from '@/lib/flipsi/route'
import { withOwnerKey } from '@/lib/flipsi/owner-keys'

export const runtime = 'nodejs'
export const maxDuration = 60

/* POST /api/flipsi/generate — Claude Haiku 4.5 writes the cards: with the
 * server's key for the owner (X-Lexis-Token), else the caller's own key,
 * forwarded to Anthropic and never stored. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await writeCards(withOwnerKey(await request.json(), request.headers.get('x-lexis-token'), 'anthropic')))
  } catch (err) {
    return fail(err)
  }
}
