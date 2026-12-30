import { config } from '@/lib/wordgems/accounts'
import { fail } from '@/lib/wordgems/route'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/wordgems/config — which keys this caller may use, and a guest's gems.
 * Never the keys, and nothing at all without a passphrase or an invite code. */
export async function GET(request: Request) {
  try {
    return NextResponse.json(await config(request.headers.get('x-lexis-token')))
  } catch (err) {
    return fail(err)
  }
}
