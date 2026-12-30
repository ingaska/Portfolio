import { changeAccount, invite, listAccounts, requireOwner } from '@/lib/flipsi/accounts'
import { asCaller } from '@/lib/flipsi/sync-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* /api/flipsi/invites — the owner's list of people (`npm run invite` in flash-cards).
 * POST { name, gems? } → { code, account }: the only time a code is shown.
 * GET → { accounts }. PATCH { owner, addGems?, closed? }. */
const asOwner = (request: Request, run: () => Promise<unknown>) => asCaller(request, async () => {
  await requireOwner(request.headers.get('x-lexis-token'))
  return run()
})

export const GET = (request: Request) => asOwner(request, async () => ({ accounts: await listAccounts() }))

export const POST = (request: Request) => asOwner(request, async () => {
  const { name = '', gems } = (await request.json()) as { name?: string; gems?: number }
  return invite(name, gems)
})

export const PATCH = (request: Request) => asOwner(request, async () => {
  const { owner = '', ...change } = (await request.json()) as { owner?: string; addGems?: number; closed?: boolean }
  await changeAccount(owner, change)
  return { accounts: await listAccounts() }
})
