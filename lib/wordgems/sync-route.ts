import { NextResponse } from 'next/server'
import { identify, onBehalf } from './accounts'
import type { KeyKind } from './owner-keys'
import { fail } from './route'

/* Who is calling the /api/wordgems routes: X-Lexis-Token carries the owner's
 * passphrase or a guest's invite code (accounts.ts). Unlike local dev, a server
 * without LEXIS_OWNER_TOKEN has no owner; it never accepts just anyone. */
const token = (request: Request) => request.headers.get('x-lexis-token')

/** Answer with what `run` returns for this caller's own rows. */
export async function asCaller(request: Request, run: (owner: string) => Promise<unknown>): Promise<NextResponse> {
  try {
    return NextResponse.json(await run((await identify(token(request))).owner))
  } catch (err) {
    return fail(err)
  }
}

/** Make a paid call for this caller, on the server's key when they may use it. */
export const paid = async <In extends { apiKey?: string; model?: string }, Out>(
  request: Request, kind: KeyKind, gems: number, run: (input: In) => Promise<Out>,
): Promise<Out> => onBehalf(await request.json(), token(request), kind, gems, run)
