import { NextResponse } from 'next/server'
import { ownerKeys } from '@/lib/flipsi/owner-keys'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/flipsi/config — which keys the server holds for this caller:
 * true only with the owner's sync passphrase in X-Lexis-Token. Never the keys. */
export function GET(request: Request) {
  return NextResponse.json(ownerKeys(request.headers.get('x-lexis-token')))
}
