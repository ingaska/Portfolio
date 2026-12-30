import { NextResponse } from 'next/server'
import { rewriteSentence } from '@/lib/wordgems/cards'
import { fail } from '@/lib/wordgems/route'
import { GEMS } from '@/lib/wordgems/accounts'
import { paid } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/wordgems/sentence — a fresh example sentence for one card, with the user's key. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await paid(request, 'anthropic', GEMS.text, rewriteSentence))
  } catch (err) {
    return fail(err)
  }
}
