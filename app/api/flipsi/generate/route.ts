import { NextResponse } from 'next/server'
import { writeCards } from '@/lib/flipsi/cards'
import { fail } from '@/lib/flipsi/route'
import { GEMS } from '@/lib/flipsi/accounts'
import { paid } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 60

/* POST /api/flipsi/generate — Claude writes the cards: with the
 * server's key for the owner or a guest (X-Lexis-Token), else the caller's own key,
 * forwarded to Anthropic and never stored. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await paid(request, 'anthropic', GEMS.text, input => writeCards(input)))
  } catch (err) {
    return fail(err)
  }
}
