import Anthropic from '@anthropic-ai/sdk'
import { ServiceError } from './errors'
import { pronounce } from './pronounce'

/* CLAUDE.md § API integration — Claude writes the cards. One
 * request covers the whole selection: the model reads the pasted text,
 * picks out the vocabulary worth learning (or takes the words the caller
 * names) and returns every card in a single structured JSON object, so the
 * response never needs parsing by hand. */

/** A model, how it is asked, and what it charges. */
export interface Engine {
  model: string
  /** US dollars per million tokens. */
  price: { input: number; output: number; cacheWrite: number; cacheRead: number }
  /** How much the model thinks first; models before 5.5 do not take it. */
  effort?: 'low' | 'medium' | 'high'
  /** The same for a photo, when it differs. */
  photoEffort?: 'low' | 'medium' | 'high'
  /** Thinking counts towards it, so a model that thinks needs more. The longest
   *  answer so far, a menu, took 6,800. */
  maxTokens: number
}

/* The models Settings offers, by the name a request and the synced preferences
 * carry. Haiku, the cheapest, is the default: in the comparison of 2026-12-27
 * (npm run compare) it wrote no wrong Greek word in 112 cards. At low effort it
 * is faster, but it named a waterfall's pool the sea.
 *
 * A photo is the slow case, so Haiku thinks less about one. Measured 2026-12-30
 * on three photos, three times each: things 10.3 s → 5.2 s, a menu 17 s → 12 s,
 * with no wrong card on the menu either way. Without any thinking the menu took
 * 9 s but came back with wrong articles, plurals and a dish that was not there;
 * a smaller photo saved nothing. */
export const MODELS = {
  haiku: { model: 'claude-haiku-5-5', effort: 'medium', photoEffort: 'low', maxTokens: 12_000, price: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 } },
  sonnet: { model: 'claude-sonnet-5-6', effort: 'medium', maxTokens: 12_000, price: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 } },
  opus: { model: 'claude-opus-5-6', effort: 'medium', maxTokens: 12_000, price: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 } },
} satisfies Record<string, Engine>

/** The model a request asks for; the cheapest when it names none, or one we do not know. */
export const engineFor = (name: unknown): Engine =>
  typeof name === 'string' && Object.hasOwn(MODELS, name) ? MODELS[name as keyof typeof MODELS] : MODELS.haiku

/** What went wrong with a call to Claude, as a sentence the learner can act on. */
export function claudeError(err: unknown): unknown {
  if (err instanceof Anthropic.AuthenticationError) return new ServiceError(401, 'The Anthropic API key was rejected')
  if (err instanceof Anthropic.RateLimitError) return new ServiceError(429, 'Anthropic rate limit reached. Wait a minute, then try again')
  if (err instanceof Anthropic.APIConnectionError) return new ServiceError(502, 'Could not reach Claude. Try again in a moment')
  if (!(err instanceof Anthropic.APIError)) return err
  if ((err.status ?? 0) >= 500) return new ServiceError(502, 'Claude is busy right now. Wait a minute, then try again')
  // err.message is the status and the raw JSON; the sentence is inside it.
  const detail = (err.error as { error?: { message?: string } } | undefined)?.error?.message ?? err.message
  return new ServiceError(502, `Claude could not take this request: ${detail}`)
}

interface Ask {
  engine: Engine
  apiKey: string
  system: Anthropic.MessageCreateParams['system']
  content: Anthropic.MessageParam['content']
  schema: Record<string, unknown>
  /** Said when Claude will not answer. */
  declined: string
}

/** One question to Claude, answered as JSON in the shape of `schema`. */
async function ask<T>({ engine, apiKey, system, content, schema, declined }: Ask): Promise<{ answer: T; usage: Anthropic.Usage; cost: number }> {
  let message: Anthropic.Message
  try {
    message = await new Anthropic({ apiKey }).messages.create({
      model: engine.model,
      max_tokens: engine.maxTokens,
      system,
      messages: [{ role: 'user', content }],
      output_config: {
        format: { type: 'json_schema', schema },
        ...(engine.effort ? { effort: engine.effort } : {}),
      },
    })
  } catch (err) {
    throw claudeError(err)
  }

  if (message.stop_reason === 'refusal') throw new ServiceError(422, declined)
  if (message.stop_reason === 'max_tokens') throw new ServiceError(422, 'That is too much for one go. Try a shorter text')
  if (message.stop_reason !== 'end_turn') throw new ServiceError(502, 'Claude did not finish. Try again')
  // A model that thinks answers with its thinking first, so look for the text.
  const block = message.content.find(b => b.type === 'text')
  if (!block || block.type !== 'text') throw new ServiceError(502, 'No text in the response')

  const u = message.usage
  const { price } = engine
  const cost =
    (u.input_tokens * price.input +
      u.output_tokens * price.output +
      (u.cache_creation_input_tokens ?? 0) * price.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * price.cacheRead) / 1_000_000
  return { answer: JSON.parse(block.text) as T, usage: u, cost }
}

const SYSTEM_PROMPT = `You are a Modern Greek tutor writing spaced-repetition flashcards for an English-speaking learner who reads Greek text in the wild.

You receive either a passage of text (usually Greek, sometimes English words the learner wants in Greek), a list of words with the passage as context, or a photo. Produce one card per vocabulary item.

A photo is one of two kinds. A photo of text (a page, a sign, a menu, a label, a screen): read the Greek text in it yourself and treat it as the passage. A photo of things (a room, a street, a table of food, an animal, people doing something), with no Greek text worth reading: name in Greek the clearly visible, everyday things in it, and an action when someone is plainly doing one, the most useful words first, at most 8; write each example sentence about what the photo shows. Any typed text that comes with a photo is a note about what to focus on. Say which kind it was in photo_kind ("text" or "things"; "none" without a photo) and, in photo_seen, what you see in a few plain English words: "a page from a story about a garden", "a cup, a kettle and a window". photo_seen is "" without a photo. For a photo of text, also give photo_text: the Greek text you read, in reading order, as blocks of { "text", "heading" }, heading true for a title or headline and false for running text, with the original wording, accents and punctuation; stop after about 120 words, at the end of a sentence. The app sets this text as type and lights up the words you carded in it. photo_text is [] for a photo of things and without a photo.

Choosing words (when no list is given): pick the content words a learner would want on cards: nouns, verbs, adjectives, useful adverbs. Skip articles, pronouns, prepositions, conjunctions, numbers and names. Words listed under "Already in deck" still get a card (the app marks them itself). Merge inflected forms of the same word into one card. Keep the passage order. A single word or a short phrase is a valid passage, and the common case: "dog", "sun", "hi", "καλά" or "το σπίτι" each get their card. Never treat a real word as gibberish because it is short. The message names the learner's input languages. Greek text is vocabulary to card. Text in any other listed language (a whole passage, a few words, or mixed with Greek) is a request for the Greek equivalents: write the card for the Greek word (greek holds the Greek form, translation the English sense). Text in a language that is not listed still gets its best Greek equivalents rather than nothing. At most 12 cards. Return an empty list only when there are no words to work with at all (numbers, symbols, gibberish).

Each card:
- greek: the dictionary form (nominative singular for nouns, 1st person singular present for verbs), capitalised, in Greek letters with correct accents.
- article: the definite article for nouns, one of "ο", "η" or "το", or null for anything that is not a noun.
- translation: the concise English sense that fits the passage. One sense only, no lists of alternatives.
- example_sentence: one short natural Greek sentence using the word. Prefer the sentence from the passage if it is short and clear; otherwise write one a learner could reuse.
- grammar_note: a brief note in English, e.g. "noun, neuter" or "verb, 1st person singular present". Never Greek grammatical terms.
- difficulty_tag: one of "verb", "noun", "adjective", "other".
- image_subject: what a picture dictionary would draw for this word, as a short English phrase (at most 12 words) naming ONE simple, instantly recognisable thing. The rule: a verb or an action gets a person doing it ("a man running with a sports bag"); a word for a person or a role gets that person ("a girl with a backpack"); an object gets the object alone ("a red gift box with a yellow bow"); an abstract word or a natural force gets a plain object as its visual stand-in, never a person or a figure ("air": "three curved wind swooshes carrying two small leaves"; "freedom": "an open birdcage with a small bird flying out"). No text, no symbols, no metaphors that need explaining, no scenes with several elements.
- image_mode: "object" when the picture is one thing (or person) that can be cut out and placed on a coloured tile: things, animals, people, actions. "scene" when the word is a place, an environment, weather, a time of day, a landscape or anything that is by nature a whole view rather than a thing: sky, sea, forest, night, rain, city, beach. A scene fills its picture edge to edge; for "scene", image_subject describes the whole view ("a blue sky with a pale sun and three small clouds").
- box: only for a card that comes from a photo: where its word (in a photo of text, its first appearance) or its thing (in a photo of things, the whole object or person) sits in the photo, as [x, y, width, height], each a fraction from 0 to 1 of the photo's width and height, measured from the photo's top-left corner. Be as accurate as you can: the app draws a label on that spot. In a photo of things every card needs its box, a landscape or a large thing too: give your best estimate rather than null. null only for a card that does not come from a photo.
- found_as: only for a card from a photo of text: the word exactly as it is written in photo_text where it first appears (its inflected form, with its original case and accents, without punctuation or its article), so the app can light it up: "κορίτσι", "σκύλο". null for every other card.
- folder: which of the learner's folders (listed in the message) the card belongs in. Animals and creatures go to Animals; food, drink and meals go to Food; verbs go to Verbs; every other word, nouns first of all, goes to Nouns. The learner also makes folders of their own (Adjectives, Travel, Colours): when one of those names fits the word better, file it there. When a folder named above is not in the list, choose the closest listed name. Use exactly one of the listed names.

Examples of finished cards:
{"greek":"Σκύλος","article":"ο","translation":"Dog","example_sentence":"Ο σκύλος κάθεται και περιμένει","grammar_note":"noun, masculine","difficulty_tag":"noun","image_subject":"a golden retriever standing and facing the viewer","image_mode":"object","box":null,"found_as":null,"folder":"Animals"}
{"greek":"Διαβάζω","article":null,"translation":"I read","example_sentence":"Διαβάζω ένα βιβλίο το βράδυ","grammar_note":"verb, 1st person singular present","difficulty_tag":"verb","image_subject":"a young woman sitting and reading an open book","image_mode":"object","box":null,"found_as":null,"folder":"Verbs"}
{"greek":"Ουρανός","article":"ο","translation":"Sky","example_sentence":"Ο ουρανός είναι καθαρός σήμερα","grammar_note":"noun, masculine","difficulty_tag":"noun","image_subject":"a blue sky with a pale yellow sun and three small white clouds","image_mode":"scene","box":null,"found_as":null,"folder":"Nouns"}
From a photo of a kitchen table, where the cup stands left of centre:
{"greek":"Φλιτζάνι","article":"το","translation":"Cup","example_sentence":"Το φλιτζάνι είναι στο τραπέζι","grammar_note":"noun, neuter","difficulty_tag":"noun","image_subject":"a white coffee cup on a saucer","image_mode":"object","box":[0.22,0.41,0.18,0.2],"found_as":null,"folder":"Food"}`

/* Create's Sentences mode: the whole phrase goes on the card, not its words.
 * The answer has the same shape as for words; what a phrase has no use for
 * (article, example, place on the photo) is emptied in writeCards. */
const SENTENCES_PROMPT = `You are a Modern Greek tutor making spaced-repetition flashcards of whole phrases and sentences for an English-speaking learner.

You receive a text or a photo. Produce one card per sentence, in the order they come. Never break a sentence into words, and never card a single word out of a longer sentence.

What is one card: a sentence, a question, an exclamation, or a set phrase standing alone ("Καλή όρεξη", "Πού είναι η στάση;"). A text without sentence punctuation is one phrase, so one card, unless its lines are plainly separate phrases. A single word on its own is still one card. At most 12 cards: from a longer text take the 12 most useful sentences, in the order of the text. Phrases listed under "Already in deck" still get a card like any other (the app marks them itself). Return an empty list only when there is nothing to work with (numbers, symbols, gibberish).

Greek stays as the learner sent it: same words, same forms, same order. Correct only missing or wrong accents and obvious typos. The message names the learner's input languages: text in any language other than Greek is a request for the natural Greek equivalent of each sentence.

A photo of text (a page, a sign, a menu, a screen): read the Greek in it and card its sentences and phrases; photo_kind "text". A photo of things: write up to 5 short, everyday Greek sentences about what it shows; photo_kind "things". photo_seen says what you see in a few plain English words. For a photo of text, photo_text is the Greek text you read, in reading order, as blocks of { "text", "heading" }, heading true for a title, with the original wording, about 120 words at most, ending at the end of a sentence. Without a photo: photo_kind "none", photo_seen "", photo_text []. Typed text that comes with a photo is a note about what to focus on.

Each card:
- greek: the whole phrase in Greek letters with correct accents, starting with a capital, without a full stop at the end; keep a question mark (;) or an exclamation mark.
- translation: the whole phrase in natural English, starting with a capital, without a full stop at the end.
- grammar_note: a brief note in English on the one thing worth noticing, or "".
- image_subject: what a picture dictionary would draw for the phrase, as a short English phrase (at most 12 words) naming ONE simple, instantly recognisable thing or one person doing one thing. No text, no symbols.
- image_mode: "object" when that is one thing or person that can be cut out; "scene" when it is a place, weather or a landscape.
- Always: article null, example_sentence "", difficulty_tag "other", box null, found_as null, and folder the one listed in the message.`

/** What goes on the cards: each word, or the whole phrase. */
export type CardKind = 'words' | 'sentences'

/** The folder name asked for in Sentences mode; the app files the cards itself. */
const SENTENCES_FOLDER = 'Sentences'

/* How much Greek the learner knows, as chosen in the app, and what that means
 * for picking words. It goes in the message, so the cached prompt stays the
 * same for everyone. */
const LEVELS = {
  starting: 'just starting: knows the alphabet and a few words. Card the most common everyday words first, even the very basic ones',
  basics: 'knows the basics: everyday words and simple sentences. Leave out words from the first lessons of any course (σπίτι, νερό, είμαι, έχω, καλός, μέρα) and card the ones after them',
  reading: 'reads simple texts: signs, menus and short articles. Leave out common everyday words and card the less common ones',
} as const

/** The line about the learner's level; '' when none, or one we do not know, was sent. */
export const levelLine = (level: unknown): string =>
  typeof level === 'string' && Object.hasOwn(LEVELS, level)
    ? `The learner ${level === 'starting' ? 'is ' : ''}${LEVELS[level as keyof typeof LEVELS]}. This is only for choosing among the words of a Greek passage or a photo of text: a single word, a short phrase, a list of words, text in another language and the things in a photo are always carded. If leaving words out would leave no cards, card the most useful words anyway.\n`
    : ''

/** The folders a card may be filed in, when the caller names none. */
const DEFAULT_FOLDERS = ['Verbs', 'Animals', 'Food', 'Nouns']

/* Built per request: the folder enum is the learner's own folder list. */
const cardSchema = (folderNames: string[]) => ({
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          greek: { type: 'string' },
          // No enum here: the validator rejects `null` inside an enum on a
          // string-or-null type. The prompt names the three articles.
          article: { type: ['string', 'null'] },
          translation: { type: 'string' },
          example_sentence: { type: 'string' },
          grammar_note: { type: 'string' },
          difficulty_tag: { type: 'string', enum: ['verb', 'noun', 'adjective', 'other'] },
          image_subject: { type: 'string' },
          image_mode: { type: 'string', enum: ['object', 'scene'] },
          // [x, y, width, height] as fractions of the photo; checked in readBox.
          box: { type: ['array', 'null'], items: { type: 'number' } },
          found_as: { type: ['string', 'null'] },
          folder: { type: 'string', enum: folderNames },
        },
        required: ['greek', 'article', 'translation', 'example_sentence', 'grammar_note', 'difficulty_tag', 'image_subject', 'image_mode', 'box', 'found_as', 'folder'],
        additionalProperties: false,
      },
    },
    photo_kind: { type: 'string', enum: ['none', 'text', 'things'] },
    photo_seen: { type: 'string' },
    photo_text: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, heading: { type: 'boolean' } },
        required: ['text', 'heading'],
        additionalProperties: false,
      },
    },
  },
  required: ['cards', 'photo_kind', 'photo_seen', 'photo_text'],
  additionalProperties: false,
} as const)

export interface GeneratedCard {
  greek: string
  article: string | null
  translation: string
  /** From the spelling, not from Claude (see pronounce.ts). */
  transliteration: string
  example_sentence: string
  grammar_note: string
  difficulty_tag: 'verb' | 'noun' | 'adjective' | 'other'
  /** What to draw for the card, decided by Claude (see the prompt). */
  image_subject: string
  /** A cut-out on a tile, or a view that fills the picture edge to edge. */
  image_mode: 'object' | 'scene'
  /** One of the learner's folder names, as passed in `folders`. */
  folder: string
  /** Where the word or thing sits in the photo: [x, y, width, height] as
   *  fractions of its size from the top-left; null without a photo. */
  box: [number, number, number, number] | null
  /** In a photo of text, the word as written there (its first appearance),
   *  so the app can light it up in the photo's text; null otherwise. */
  found_as: string | null
  /** True when the word (or its article-less form) is already in the deck. */
  in_deck: boolean
}

/** One block of the text read from a photo: a title, or a run of text. */
export interface PhotoTextBlock {
  text: string
  heading: boolean
}

/** What a photo turned out to be: Greek text to read, or things to name. */
export interface PhotoReading {
  kind: 'text' | 'things'
  /** What Claude saw, in a few plain English words. */
  seen: string
  /** For a photo of text, the text read from it, in reading order; [] otherwise. */
  text: PhotoTextBlock[]
}

export interface WriteCardsInput {
  text?: string
  words?: string[]
  known?: string[]
  /** A photo of Greek text, read by Claude directly (no separate OCR step). */
  image?: { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' }
  /** The learner's folder names; each card is filed into one of them. */
  folders?: string[]
  /** Languages the text may be in, Greek first. Defaults to Greek and English. */
  languages?: string[]
  /** One of MODELS, as chosen in Settings. */
  model?: string
  /** One of LEVELS: how much Greek the learner knows. */
  level?: string
  /** 'sentences' puts whole phrases on the cards; anything else, words. */
  kind?: string
  apiKey?: string
}

export interface WriteCardsResult {
  cards: GeneratedCard[]
  /** Set when a photo was sent. */
  photo: PhotoReading | null
  usage: {
    input_tokens: number
    output_tokens: number
    cache_read_input_tokens: number
    cache_creation_input_tokens: number
  }
  /** US dollars, from the model's list prices. */
  cost: number
}

/** A word or phrase as the deck check compares it: no article before it, no punctuation after it. */
export const norm = (s: string) => s.trim().toLowerCase().replace(/^(ο|η|το)\s+/, '').replace(/[\s.;;!…·?]+$/u, '')

/** What a phrase card leaves empty, whatever Claude answers. */
const PHRASE = { article: null, example_sentence: '', difficulty_tag: 'other', box: null, found_as: null } as const

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

/** A box the app can draw: four finite numbers, clamped inside the photo, not empty. */
function readBox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(n => typeof n === 'number' && Number.isFinite(n))) return null
  // A model that answers in percent or pixels-of-1000 rather than fractions.
  const scale = Math.max(...raw) > 1.5 ? (Math.max(...raw) > 100 ? 1000 : 100) : 1
  const clamp = (n: number) => Math.min(1, Math.max(0, n / scale))
  const [x, y] = [clamp(raw[0]), clamp(raw[1])]
  const [w, h] = [Math.min(clamp(raw[2]), 1 - x), Math.min(clamp(raw[3]), 1 - y)]
  return w > 0.005 && h > 0.005 ? [x, y, w, h] : null
}

/** `engine` is for the comparison in server/compare; the app names a `model`. */
export async function writeCards({ text, words, known, languages, image, folders, model, level, kind: cardKind, apiKey }: WriteCardsInput, engine: Engine = engineFor(model)): Promise<WriteCardsResult> {
  if (!apiKey) throw new ServiceError(400, 'apiKey is required')
  if (!text?.trim() && !words?.length && !image) throw new ServiceError(400, 'text, words or an image is required')
  if ((text?.length ?? 0) > 20_000) throw new ServiceError(413, 'That is too much for one go. Try a shorter text')
  if (image) {
    if (!IMAGE_TYPES.has(image.mediaType)) throw new ServiceError(400, 'the image must be JPEG, PNG, WebP or GIF')
    if (!image.data || image.data.length > 7_000_000) throw new ServiceError(413, 'the image is too large; the app should have resized it')
  }

  const knownSet = new Set((known ?? []).map(norm))
  const spoken = [...new Set(['Greek', ...(languages?.length ? languages : ['English'])])]
  const folderNames = [...new Set((folders ?? []).map(f => f.trim()).filter(Boolean))]
  const phrases = cardKind === 'sentences'
  const shelves = phrases ? [SENTENCES_FOLDER] : folderNames.length ? folderNames : DEFAULT_FOLDERS
  const user =
    `Input languages: ${spoken.join(', ')}\nFolders: ${shelves.join(', ')}\n${phrases ? '' : levelLine(level)}\n` +
    (words?.length
      ? `Words: ${words.join(', ')}\n\nContext:\n${text?.trim() || '(none)'}`
      : image
        ? `Photo attached: ${phrases ? 'card the sentences in it, or, if it shows things rather than text, write sentences about them' : 'read the Greek text in it, or, if it shows things rather than text, name the things'}.${text?.trim() ? `\nNote from the learner: ${text.trim()}` : ''}`
        : `Text:\n${text!.trim()}`) +
    (knownSet.size ? `\n\nAlready in deck: ${[...knownSet].join(', ')}` : '')
  const content: Anthropic.MessageParam['content'] = image
    ? [
        { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
        { type: 'text', text: user },
      ]
    : user

  const started = Date.now()
  const { answer: parsed, usage: u, cost } = await ask<{
    cards: (Omit<GeneratedCard, 'in_deck' | 'box' | 'found_as' | 'transliteration'> & { box: unknown; found_as?: string | null })[]
    photo_kind: 'none' | 'text' | 'things'
    photo_seen: string
    photo_text?: PhotoTextBlock[]
  }>({
    engine: image && engine.photoEffort ? { ...engine, effort: engine.photoEffort } : engine,
    apiKey,
    // The prompt is the same on every call, so it is cached for the next one.
    system: [{ type: 'text', text: phrases ? SENTENCES_PROMPT : SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    content,
    schema: cardSchema(shelves),
    declined: 'Claude declined to write cards for this text',
  })
  const kind = parsed.photo_kind === 'things' ? 'things' : 'text'
  const photoText = image && kind === 'text'
    ? (parsed.photo_text ?? []).filter(b => typeof b?.text === 'string' && b.text.trim()).map(b => ({ text: b.text.trim(), heading: !!b.heading }))
    : []
  const cards: GeneratedCard[] = parsed.cards.map(c => ({
    ...c,
    transliteration: pronounce(c.greek, c.article),
    box: image ? readBox(c.box) : null,
    found_as: photoText.length && typeof c.found_as === 'string' && c.found_as.trim() ? c.found_as.trim() : null,
    in_deck: knownSet.has(norm(c.greek)),
    ...(phrases ? { ...PHRASE, transliteration: pronounce(c.greek) } : {}),
  }))
  const photo: PhotoReading | null = image
    ? { kind, seen: parsed.photo_seen?.trim() ?? '', text: photoText }
    : null

  console.log(`generate: ${engine.model} wrote ${cards.length} ${phrases ? 'sentence ' : ''}cards (${cards.filter(c => c.in_deck).length} in deck) from ${image ? `a photo (${Math.round(image.data.length * 0.75 / 1024)} KB)` : `${(text ?? '').length} chars`} in ${((Date.now() - started) / 1000).toFixed(1)}s, $${cost.toFixed(5)}`)

  return {
    cards,
    photo,
    usage: {
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    },
    cost,
  }
}

/* ---- One sentence, again ------------------------------------------------ */

const SENTENCE_PROMPT = `You are a Modern Greek tutor. Write ONE new example sentence for a flashcard: short, natural, everyday Modern Greek that a learner could reuse, using the given word in its given sense. It must differ clearly from the current sentence (different situation or structure, not a paraphrase). Correct accents. No translation, no quotes, no explanation.`

const SENTENCE_SCHEMA = {
  type: 'object',
  properties: { sentence: { type: 'string' } },
  required: ['sentence'],
  additionalProperties: false,
} as const

export interface RewriteSentenceInput {
  greek?: string
  article?: string | null
  translation?: string
  /** The sentence on the card now, so the new one differs. */
  current?: string
  model?: string
  apiKey?: string
}

export async function rewriteSentence({ greek, article, translation, current, model, apiKey }: RewriteSentenceInput): Promise<{ sentence: string; cost: number }> {
  if (!apiKey) throw new ServiceError(400, 'apiKey is required')
  if (!greek?.trim() || !translation?.trim()) throw new ServiceError(400, 'greek and translation are required')

  const { answer: { sentence }, cost } = await ask<{ sentence: string }>({
    engine: engineFor(model),
    apiKey,
    system: SENTENCE_PROMPT,
    content: `Word: ${article ? `${article} ` : ''}${greek} (${translation})\nCurrent sentence: ${current?.trim() || '(none)'}`,
    schema: SENTENCE_SCHEMA,
    declined: 'Claude declined to write a sentence for this word',
  })
  console.log(`sentence: "${greek}" → "${sentence}" $${cost.toFixed(5)}`)
  return { sentence: sentence.trim(), cost }
}

/* ---- A different picture idea ------------------------------------------ */

const SUBJECT_PROMPT = `You are choosing what a picture dictionary should draw for a Greek flashcard, for a second attempt: the learner did not like the first picture, so the new subject must be a clearly different depiction, not a variation of the current one (a different object, action or stand-in, not the same thing recoloured or reposed).

Rules for the subject, as a short English phrase (at most 12 words) naming ONE simple, instantly recognisable thing: a verb or an action gets a person doing it ("a man running with a sports bag"); a word for a person or a role gets that person ("a girl with a backpack"); an object gets the object alone ("a red gift box with a yellow bow"); an abstract word or a natural force gets a plain object as its visual stand-in, never a person or a figure ("air": "three curved wind swooshes carrying two small leaves"; "freedom": "an open birdcage with a small bird flying out"). No text, no symbols, no metaphors that need explaining, no scenes with several elements.

mode: "object" when the picture is one thing (or person) that can be cut out and placed on a coloured tile; "scene" when the word is a place, an environment, weather, a time of day or a landscape, in which case the subject describes the whole view.`

const SUBJECT_SCHEMA = {
  type: 'object',
  properties: {
    subject: { type: 'string' },
    mode: { type: 'string', enum: ['object', 'scene'] },
  },
  required: ['subject', 'mode'],
  additionalProperties: false,
} as const

export interface RethinkSubjectInput {
  greek?: string
  translation?: string
  /** What the current picture shows, so the new idea differs. */
  current?: string | null
  model?: string
  apiKey?: string
}

export async function rethinkSubject({ greek, translation, current, model, apiKey }: RethinkSubjectInput): Promise<{ subject: string; mode: 'object' | 'scene'; cost: number }> {
  if (!apiKey) throw new ServiceError(400, 'apiKey is required')
  if (!greek?.trim() || !translation?.trim()) throw new ServiceError(400, 'greek and translation are required')

  const { answer: { subject, mode }, cost } = await ask<{ subject: string; mode: 'object' | 'scene' }>({
    engine: engineFor(model),
    apiKey,
    system: SUBJECT_PROMPT,
    content: `Word: ${greek} (${translation})\nCurrent picture: ${current?.trim() || '(unknown; a plain depiction of the word)'}`,
    schema: SUBJECT_SCHEMA,
    declined: 'Claude declined to suggest a picture for this word',
  })
  console.log(`subject: "${greek}" ${current ? `"${current}" → ` : ''}"${subject}" (${mode}) $${cost.toFixed(5)}`)
  return { subject: subject.trim(), mode, cost }
}
