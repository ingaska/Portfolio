import { authorize } from './store'

/* Keys on the server (decided 2026-12-14): the owner's Anthropic and Google
 * keys live in the server's environment (`ANTHROPIC_API_KEY`,
 * `GOOGLE_API_KEY`, set in Vercel), never on a device. A request that carries
 * the sync passphrase in X-Lexis-Token and no key of its own is given the
 * server's key; a request without the passphrase must bring its own, so the
 * public page cannot spend them. Only whether a key is held ever leaves the
 * server, never the key. */

export type KeyKind = 'anthropic' | 'google'
export const KEY_ENV: Record<KeyKind, string> = { anthropic: 'ANTHROPIC_API_KEY', google: 'GOOGLE_API_KEY' }

/** True when the token is the owner's sync passphrase (false when the server has none). */
export function isOwner(token: string | null | undefined): boolean {
  try {
    authorize(token)
    return true
  } catch {
    return false
  }
}

/** Which keys the server holds for this caller: only for the owner. */
export function ownerKeys(token: string | null | undefined, env: Record<string, string | undefined> = process.env) {
  const owner = isOwner(token)
  return { anthropic: owner && !!env[KEY_ENV.anthropic], google: owner && !!env[KEY_ENV.google] }
}

/** The request body, with the server's key filled in for the owner when the body has none. */
export function withOwnerKey<T>(body: unknown, token: string | null | undefined, kind: KeyKind, env: Record<string, string | undefined> = process.env): T {
  const b = (body ?? {}) as { apiKey?: string }
  const key = env[KEY_ENV[kind]]
  if (!b.apiKey && key && isOwner(token)) b.apiKey = key
  return b as T
}
