import { NextResponse } from 'next/server'
import { writeCards } from '@/lib/wordgems/cards'
import { fail } from '@/lib/wordgems/route'
import { GEMS } from '@/lib/wordgems/accounts'
import { paid } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 60

/* POST /api/wordgems/generate — Claude writes the cards: with the
 * server's key for the owner or a guest (X-Lexis-Token), else the caller's own key,
 * forwarded to Anthropic and never stored. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await paid(request, 'anthropic', GEMS.text, input => writeCards(input)))
  } catch (err) {
    return fail(err)
  }
}
