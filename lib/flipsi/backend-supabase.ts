import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ServiceError } from './errors'
import { fileName, fromDataUrl } from './pictures'
import type { Account } from './accounts'
import type { Backend, Settings, StoredCard } from './store'

/* The store on Supabase (Postgres), used on sumska.io and, when the same
 * variables are set locally, in development too. The service-role key is
 * used only here, on the server; the tables have row-level security on with
 * no policies, so nothing else can read them.
 *
 * Tables (run once in the Supabase SQL editor; also in docs/supabase.sql):
 *   lexis_settings (owner, key, value jsonb, updated_at)   primary key (owner, key)
 *   lexis_accounts (owner primary key, code_hash unique, name, gems, closed, created_at, joined_at)
 *   lexis_cards    (owner, id, folder, greek, article, translation,
 *                   transliteration, sentence, grammar_note, tag, subject,
 *                   picture, tile, created_at, due_at, interval_days, ease, repetitions)
 *                                                          primary key (owner, id)
 *
 * A picture is a file in the public Storage bucket `lexis-pictures` (made on
 * first use); the row holds its URL. Inline, a hundred cards' pictures were
 * 50 MB on every open, and Vercel refuses a response over 4.5 MB. Anyone with
 * a file's URL can read it, only the service role can write.
 *
 * Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. */
const BUCKET = 'lexis-pictures'
const PUBLIC = `/storage/v1/object/public/${BUCKET}/`

export function supabaseBackend(): Backend {
  let client: SupabaseClient | null = null
  const db = () => {
    if (!client) {
      const url = process.env.SUPABASE_URL
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (!url || !key) throw new ServiceError(503, 'Sync is not set up on this server yet (Supabase variables missing)')
      client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        // Realtime is never used, but the client looks for a WebSocket at once and throws on Node 20, which has none.
        realtime: { transport: class {} as never },
      })
    }
    return client
  }

  const check = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new ServiceError(502, `Database error: ${r.error.message}`)
    return r.data
  }

  const toRow = (owner: string, c: StoredCard) => ({
    id: c.id, owner, folder: c.folder, greek: c.greek, article: c.article, translation: c.translation,
    transliteration: c.transliteration, sentence: c.sentence, grammar_note: c.grammarNote, tag: c.tag,
    subject: c.subject, picture: c.picture, tile: c.tile, created_at: c.createdAt, due_at: c.dueAt,
    interval_days: c.intervalDays, ease: c.ease, repetitions: c.repetitions,
  })

  const fromRow = (row: Record<string, unknown>): StoredCard => ({
    id: String(row.id),
    folder: String(row.folder),
    greek: String(row.greek),
    article: row.article == null ? null : String(row.article),
    translation: String(row.translation),
    transliteration: String(row.transliteration ?? ''),
    sentence: String(row.sentence ?? ''),
    grammarNote: String(row.grammar_note ?? ''),
    tag: String(row.tag ?? 'other'),
    subject: row.subject == null ? null : String(row.subject),
    picture: row.picture == null ? null : String(row.picture),
    tile: row.tile == null ? null : String(row.tile),
    createdAt: Number(row.created_at),
    dueAt: Number(row.due_at),
    intervalDays: Number(row.interval_days),
    ease: Number(row.ease),
    repetitions: Number(row.repetitions),
  })

  const toAccount = (r: Record<string, unknown>): Account => ({
    owner: String(r.owner), name: String(r.name), gems: Number(r.gems), closed: !!r.closed,
    createdAt: Number(r.created_at), joinedAt: r.joined_at == null ? null : Number(r.joined_at),
  })

  /** Drop files no card uses any more. A leftover file costs nothing, so a failure is only logged. */
  const removeFiles = async (pictures: unknown[]) => {
    const names = pictures.flatMap(p => (typeof p === 'string' && p.includes(PUBLIC) ? [p.split(PUBLIC)[1]] : []))
    if (!names.length) return
    const { error } = await db().storage.from(BUCKET).remove(names)
    if (error) console.warn('sync: could not remove old pictures:', error.message)
  }

  return {
    async getSettings(owner) {
      const rows = check(await db().from('lexis_settings').select('key, value').eq('owner', owner))
      const out: Settings = {}
      for (const row of rows ?? []) out[String(row.key)] = row.value
      return out
    },

    async putSettings(owner, patch, now) {
      const rows = Object.entries(patch).map(([key, value]) => ({
        owner, key, value: value ?? null, updated_at: new Date(now).toISOString(),
      }))
      if (rows.length) check(await db().from('lexis_settings').upsert(rows, { onConflict: 'owner,key' }))
    },

    async listCards(owner) {
      const rows = check(await db().from('lexis_cards').select('*').eq('owner', owner).order('created_at', { ascending: false }))
      return (rows ?? []).map(r => fromRow(r as Record<string, unknown>))
    },

    async getCard(owner, id) {
      const row = check(await db().from('lexis_cards').select('*').eq('owner', owner).eq('id', id).maybeSingle())
      return row ? fromRow(row as Record<string, unknown>) : null
    },

    async saveSchedule(owner, id, s) {
      check(await db().from('lexis_cards')
        .update({ due_at: s.dueAt, interval_days: s.intervalDays, ease: s.ease, repetitions: s.repetitions })
        .eq('owner', owner).eq('id', id))
    },

    async keepPicture(owner, cardId, dataUrl) {
      const file = await fromDataUrl(dataUrl)
      const name = fileName(owner, cardId, file)
      const files = db().storage.from(BUCKET)
      const upload = () => files.upload(name, file.bytes, { contentType: file.mimeType, cacheControl: '31536000', upsert: true })
      let { error } = await upload()
      if (error && /bucket not found/i.test(error.message)) {
        // The first picture ever. Another request may be making the bucket too, so only the upload counts.
        await db().storage.createBucket(BUCKET, { public: true })
        ;({ error } = await upload())
      }
      if (error) throw new ServiceError(502, `Could not store the picture: ${error.message}`)
      return files.getPublicUrl(name).data.publicUrl
    },

    async upsertCards(owner, cards) {
      if (!cards.length) return
      // A card sent without its picture keeps the one already stored (the
      // libSQL backend does this with COALESCE; Postgres upsert cannot).
      // A card sent without a picture keeps the stored one, tile included.
      const stored = check(await db().from('lexis_cards').select('id, picture, tile').eq('owner', owner).in('id', cards.map(c => c.id)))
      const before = new Map((stored ?? []).map(r => [String(r.id), r]))
      const replaced: unknown[] = []
      const rows = cards.map(c => {
        const old = before.get(c.id)
        if (!old?.picture) return toRow(owner, c)
        if (!c.picture) return toRow(owner, { ...c, picture: String(old.picture), tile: old.tile == null ? c.tile : String(old.tile) })
        if (c.picture !== old.picture) replaced.push(old.picture)
        return toRow(owner, c)
      })
      check(await db().from('lexis_cards').upsert(rows, { onConflict: 'owner,id' }))
      await removeFiles(replaced)
    },

    async deleteCards(owner, ids) {
      if (!ids.length) return
      const gone = check(await db().from('lexis_cards').delete().eq('owner', owner).in('id', ids).select('picture'))
      await removeFiles((gone ?? []).map(r => r.picture))
    },

    async deleteAllCards(owner) {
      const gone = check(await db().from('lexis_cards').delete().eq('owner', owner).select('picture'))
      await removeFiles((gone ?? []).map(r => r.picture))
    },

    async addAccount(a, codeHash) {
      check(await db().from('lexis_accounts').insert({
        owner: a.owner, code_hash: codeHash, name: a.name, gems: a.gems, closed: a.closed, created_at: a.createdAt, joined_at: a.joinedAt,
      }))
    },

    async accountByCode(codeHash) {
      const r = check(await db().from('lexis_accounts').select('*').eq('code_hash', codeHash).maybeSingle())
      return r ? toAccount(r as Record<string, unknown>) : null
    },

    async listAccounts() {
      const rows = check(await db().from('lexis_accounts').select('*').order('created_at'))
      return (rows ?? []).map(r => toAccount(r as Record<string, unknown>))
    },

    async updateAccount(owner, { closed, joinedAt, codeHash }) {
      check(await db().from('lexis_accounts')
        .update({ ...(closed === undefined ? {} : { closed }), ...(joinedAt === undefined ? {} : { joined_at: joinedAt }), ...(codeHash === undefined ? {} : { code_hash: codeHash }) })
        .eq('owner', owner))
    },

    async countCards(owner) {
      const { count, error } = await db().from('lexis_cards').select('id', { count: 'exact', head: true }).eq('owner', owner)
      if (error) throw new Error(error.message)
      return count ?? 0
    },

    async moveGems(owner, by) {
      // PostgREST cannot add to a column, so write only over the number just
      // read, and read again when another call got there first.
      for (let i = 0; i < 20; i++) {
        const now = check(await db().from('lexis_accounts').select('gems').eq('owner', owner).maybeSingle())
        if (!now || now.gems + by < 0) return false
        const done = check(await db().from('lexis_accounts').update({ gems: now.gems + by }).eq('owner', owner).eq('gems', now.gems).select('owner'))
        if (done?.length) return true
      }
      throw new ServiceError(429, 'Too many things at once. Try again in a moment')
    },
  }
}
