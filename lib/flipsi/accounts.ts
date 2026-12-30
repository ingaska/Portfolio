import { createHash, randomInt, randomUUID } from 'node:crypto'
import { ServiceError } from './errors'
import { findKey, type KeyKind } from './owner-keys'
import { OWNER, authorize, configured, store } from './store'

/* Who is calling. The owner sends the passphrase; everyone she invites sends
 * the invite code she gave them. The code is the whole sign-in: the first use
 * opens the account and any later use, on any device, opens the same one. Both
 * travel in X-Lexis-Token, so the apps have one field and one header for both.
 *
 * A code is random and long enough not to be guessed (31^10), and only its
 * hash is stored, so a lost code is replaced, not looked up.
 *
 * A guest's calls to Claude and Gemini run on the server's keys and are paid
 * for in gems, which are taken before the call and given back if it fails. */

export interface Account {
  owner: string
  /** What the owner calls this person, and the name the app greets first. */
  name: string
  gems: number
  /** Closed by the owner: the code stops working, the cards stay. */
  closed: boolean
  createdAt: number
  /** When the code was first used; null until then. */
  joinedAt: number | null
}

export interface Caller { owner: string; guest: Account | null }

/** What a call costs a guest. Speech, review and sync cost nothing. */
export const GEMS = { text: 1, picture: 5 } as const
/** What an invite brings when the owner does not say. */
export const GIFT = 100

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'   // no 0/O, 1/I/L
const newCode = () => {
  const s = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return `${s.slice(0, 5)}-${s.slice(5)}`
}
/** However it was typed: spaces, dashes and case do not matter. */
export const hashCode = (code: string) => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex')

const WRONG = 'This invite code or passphrase does not match'

/** The caller behind a token; 401 for a token that is nobody's. */
export async function identify(token: string | null | undefined): Promise<Caller> {
  if (!token) throw new ServiceError(401, WRONG)
  if (configured()) {
    try { authorize(token); return { owner: OWNER, guest: null } } catch { /* not the owner: a code, perhaps */ }
  }
  const guest = await store().accountByCode(hashCode(token))
  if (!guest) throw new ServiceError(401, WRONG)
  if (guest.closed) throw new ServiceError(401, 'This invite code is closed. Ask the person who gave it to you')
  if (!guest.joinedAt) await store().updateAccount(guest.owner, { joinedAt: Date.now() })
  return { owner: guest.owner, guest }
}

/** Only for the owner: invites are hers to give. */
export async function requireOwner(token: string | null | undefined): Promise<void> {
  if ((await identify(token)).guest) throw new ServiceError(403, 'Only the owner can manage invites')
}

export async function invite(name: string, gems: number = GIFT): Promise<{ code: string; account: Account }> {
  if (!name?.trim()) throw new ServiceError(400, 'an invite needs a name')
  if (name.trim().length > 40) throw new ServiceError(400, 'The name can be up to 40 characters')
  if (!Number.isInteger(gems) || gems < 0 || gems > 10_000) throw new ServiceError(400, 'gems must be a whole number up to 10,000')
  const code = newCode()
  const account: Account = { owner: `g-${randomUUID()}`, name: name.trim(), gems, closed: false, createdAt: Date.now(), joinedAt: null }
  await store().addAccount(account, hashCode(code))
  await store().putSettings(account.owner, { prefs: { name: account.name } }, Date.now())
  return { code, account }
}

export const listAccounts = () => store().listAccounts()

/** The same list for the People screen, with how many cards each person has made. */
export const listPeople = async () =>
  Promise.all((await listAccounts()).map(async a => ({ ...a, cards: await store().countCards(a.owner) })))

/** Give more gems, close and reopen an invite, or replace a lost code. The new
 *  code is returned, the only time it is seen; the old one stops working. */
export async function changeAccount(owner: string, change: { addGems?: number; closed?: boolean; newCode?: boolean }): Promise<{ code?: string }> {
  if (!(await listAccounts()).some(a => a.owner === owner)) throw new ServiceError(400, 'This person is not on the list any more')
  if (change.addGems !== undefined) {
    if (!Number.isInteger(change.addGems) || change.addGems < 1 || change.addGems > 10_000) throw new ServiceError(400, 'gems must be a whole number up to 10,000')
    await store().moveGems(owner, change.addGems)
  }
  if (change.closed !== undefined) await store().updateAccount(owner, { closed: change.closed })
  if (change.newCode !== true) return {}
  const code = newCode()
  await store().updateAccount(owner, { codeHash: hashCode(code) })
  return { code }
}

/** Which keys the server holds for this caller, and a guest's gems. Never the keys. */
export async function config(token: string | null | undefined, env: Record<string, string | undefined> = process.env) {
  const caller = await identify(token).catch(err => {
    if (err instanceof ServiceError && err.status === 401) return null
    throw err
  })
  return {
    anthropic: !!caller && !!findKey('anthropic', env),
    google: !!caller && !!findKey('google', env),
    guest: !!caller?.guest,
    gems: caller?.guest?.gems ?? null,
  }
}

type Env = Record<string, string | undefined>

/** Make a paid call for whoever is asking, on the right key. A request that
 *  brings its own key uses that; the owner uses the server's; a guest uses the
 *  server's too, for `gems`, and always the cheapest model. Anyone else is let
 *  through without a key, and the call itself says one is needed. */
export async function onBehalf<In extends { apiKey?: string; model?: string }, Out>(
  body: unknown, token: string | null | undefined, kind: KeyKind, gems: number, run: (input: In) => Promise<Out>, env: Env = process.env,
): Promise<Out> {
  const input = { ...(body as In) }
  if (input.apiKey || !token) return run(input)
  const { owner, guest } = await identify(token)
  input.apiKey = findKey(kind, env)
  if (!guest) return run(input)
  delete input.model
  if (!input.apiKey) return run(input)
  if (gems && !(await store().moveGems(owner, -gems))) {
    throw new ServiceError(402, `Not enough gems: this takes ${gems}, and you have ${guest.gems}. Reviewing your cards is always free`)
  }
  try {
    return await run(input)
  } catch (err) {
    if (gems) await store().moveGems(owner, gems).catch(e => console.error('gems: could not give back', gems, 'to', owner, e))
    throw err
  }
}
