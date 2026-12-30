/* Keys on the server (decided 2026-12-14): the owner's Anthropic and Google
 * keys live in the server's environment (`ANTHROPIC_API_KEY`,
 * `GOOGLE_API_KEY`, set in Vercel), never on a device. Who may use them, and
 * for what, is decided in accounts.ts (`onBehalf`); a request from nobody we
 * know must bring its own key, so the public page cannot spend them. Only whether a key is held ever leaves the
 * server, never the key.
 *
 * Pictures have a kind of their own: Google may let one key speak but not draw
 * (seen 2026-12-27: a key from the Cloud console read words aloud, and Gemini
 * answered it 403). `GEMINI_API_KEY`, from AI Studio, draws when it is set;
 * without it `GOOGLE_API_KEY` does both. */

export type KeyKind = 'anthropic' | 'google' | 'gemini'
/** The variables that can hold each key; the first one set wins. */
export const KEY_ENV: Record<KeyKind, string[]> = {
  anthropic: ['ANTHROPIC_API_KEY'],
  google: ['GOOGLE_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
}

export function findKey(kind: KeyKind, env: Record<string, string | undefined>): string | undefined {
  return KEY_ENV[kind].map(name => env[name]).find(Boolean)
}
