import { synthesize } from '@/lib/wordgems/tts'
import { cache, fail } from '@/lib/wordgems/route'
import { paid } from '@/lib/wordgems/sync-route'

export const runtime = 'nodejs'
export const maxDuration = 30

/* POST /api/wordgems/tts — Google Text-to-Speech reads a word aloud. */
export async function POST(request: Request) {
  try {
    const { mp3, cached } = await paid(request, 'google', 0, input => synthesize(input, cache))
    return new Response(new Uint8Array(mp3), {
      headers: { 'Content-Type': 'audio/mpeg', 'X-Lexis-Cache': cached ? 'hit' : 'miss' },
    })
  } catch (err) {
    return fail(err)
  }
}
