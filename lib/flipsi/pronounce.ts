/* The pronunciation line of a card. Greek is read as it is written, so the
 * spelling gives it by rule: free, instant, and the same way every time. Models
 * got it wrong often enough (a lost article, "balcóni", letters read one by
 * one) that Claude is no longer asked for it. */

const LETTER: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks',
  ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'i', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
}
/** Two letters, one vowel. */
const VOWEL_PAIR: Record<string, string> = { ου: 'ou', αι: 'e', ει: 'i', οι: 'i', υι: 'i' }
/** Two letters, one consonant: [at the start or after a consonant, after a vowel]. */
const STOP_PAIR: Record<string, [string, string]> = {
  μπ: ['b', 'mb'], ντ: ['d', 'nd'], γκ: ['g', 'ng'], γγ: ['g', 'ng'], γχ: ['nch', 'nch'], γξ: ['nks', 'nks'],
}

const VOWEL = /[aeiou]/
const ACUTE = '\u0301'
/** The accent goes on the last vowel letter of a sound: "ou" gives "oú". */
const accent = (sound: string, stressed: boolean) => (stressed ? sound + ACUTE : sound)

function word(greek: string): string {
  // One entry a letter, with its accent and diaeresis read off it.
  const letters = [...greek.toLowerCase().normalize('NFD').matchAll(/(\p{L})(\p{M}*)/gu)]
    .map(m => ({ c: m[1], stress: /[\u0300\u0301\u0342]/.test(m[2]), split: m[2].includes('\u0308') }))
  const sounds: string[] = []
  const afterVowel = () => VOWEL.test(sounds.at(-1) ?? '')

  for (let i = 0; i < letters.length; i++) {
    const a = letters[i]
    const b = letters[i + 1]
    // "άι" and "αϊ" are two sounds; "αί" is one.
    const pair = b && !a.stress && !b.split ? a.c + b.c : ''
    if (pair === 'αυ' || pair === 'ευ') {
      const next = letters[i + 2]?.c
      sounds.push(accent(LETTER[a.c], b.stress), !next || 'θκξπστφχψ'.includes(next) ? 'f' : 'v')
      i++
    } else if (VOWEL_PAIR[pair]) {
      sounds.push(accent(VOWEL_PAIR[pair], b.stress))
      i++
    } else if (STOP_PAIR[pair]) {
      sounds.push(STOP_PAIR[pair][afterVowel() ? 1 : 0])
      i++
    } else if (a.c === 'γ') {
      sounds.push('γ') // "g" or "y": the next sound decides, below
    } else {
      sounds.push(accent(LETTER[a.c] ?? a.c, a.stress))
    }
  }

  // γ before an e or an i is a "y", and swallows an unstressed i that leads into
  // another vowel: "γυναίκα" yinéka, "γιατρός" yatrós, "γεια" ya.
  return sounds.map((s, i) => {
    if (s === 'γ') return /^[ei]/.test(sounds[i + 1] ?? '') ? 'y' : 'g'
    if (s === 'i' && sounds[i - 1] === 'γ' && VOWEL.test(sounds[i + 1] ?? '')) return ''
    return s
  }).join('').normalize('NFC')
}

/** "Σκύλος" with "ο" gives "/o skílos/". */
export function pronounce(greek: string, article?: string | null): string {
  const bare = greek.trim().normalize('NFC')
  const whole = article && !bare.toLowerCase().startsWith(`${article} `) ? `${article} ${bare}` : bare
  const words = whole.match(/[\p{L}\p{M}]+/gu) ?? []
  return words.length ? `/${words.map(word).join(' ')}/` : ''
}
