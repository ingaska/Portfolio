import { changeAccount, invite, listPeople, requireOwner } from '@/lib/wordgems/accounts'
import { asCaller } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* /api/wordgems/invites — the owner's list of people (People in Settings; `npm run invite` in flash-cards).
 * POST { name, gems? } → { code, account }: the only time a code is shown.
 * GET → { accounts }. PATCH { owner, addGems?, closed?, newCode? } → { accounts, code? }. */
const asOwner = (request: Request, run: () => Promise<unknown>) => asCaller(request, async () => {
  await requireOwner(request.headers.get('x-lexis-token'))
  return run()
})

export const GET = (request: Request) => asOwner(request, async () => ({ accounts: await listPeople() }))

export const POST = (request: Request) => asOwner(request, async () => {
  const { name = '', gems } = (await request.json()) as { name?: string; gems?: number }
  return invite(name, gems)
})

export const PATCH = (request: Request) => asOwner(request, async () => {
  const { owner = '', ...change } = (await request.json()) as { owner?: string; addGems?: number; closed?: boolean; newCode?: boolean }
  const changed = await changeAccount(owner, change)
  return { accounts: await listPeople(), ...changed }
})
