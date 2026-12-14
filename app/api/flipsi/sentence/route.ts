import { NextResponse } from 'next/server'
import { rewriteSentence } from '@/lib/flipsi/cards'
import { fail } from '@/lib/flipsi/route'
import { withOwnerKey } from '@/lib/flipsi/owner-keys'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/flipsi/sentence — a fresh example sentence for one card, with the user's key. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await rewriteSentence(withOwnerKey(await request.json(), request.headers.get('x-lexis-token'), 'anthropic')))
  } catch (err) {
    return fail(err)
  }
}
