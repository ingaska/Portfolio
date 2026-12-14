/* Spaced repetition: SM-2 with Wordgems' two grades (CLAUDE.md § Core loop).
 *
 * Pure TypeScript with no imports, so it deploys with the rest of server/core
 * and the web prototype imports it directly: one schedule, wherever a card is
 * graded. `Again` is SM-2 quality 0, `Got it` quality 4. */

export type Grade = 'again' | 'got'

export interface Schedule {
  /** When the card is next due, ms since the epoch. */
  dueAt: number
  /** Days from the last review to `dueAt`. */
  intervalDays: number
  /** SM-2 ease factor, never below 1.3. */
  ease: number
  /** Reviews passed in a row since the last `Again`. */
  repetitions: number
}

const QUALITY: Record<Grade, number> = { again: 0, got: 4 }
const DAY = 24 * 60 * 60 * 1000
const MIN_EASE = 1.3

/** A card that has never been reviewed: due at once, the SM-2 starting ease. */
export function newSchedule(now: number): Schedule {
  return { dueAt: now, intervalDays: 1, ease: 2.5, repetitions: 0 }
}

/** The schedule after grading a card now. */
export function review(s: Schedule, grade: Grade, now: number): Schedule {
  const q = QUALITY[grade]
  const ease = Math.max(MIN_EASE, s.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  if (q < 3) return { dueAt: now + DAY, intervalDays: 1, ease, repetitions: 0 }
  const intervalDays = s.repetitions === 0 ? 1 : s.repetitions === 1 ? 6 : Math.round(s.intervalDays * s.ease)
  return { dueAt: now + intervalDays * DAY, intervalDays, ease, repetitions: s.repetitions + 1 }
}

/** How many days until the card would be due again, for naming it before the grade. */
export const nextIntervalDays = (s: Schedule, grade: Grade): number => review(s, grade, 0).intervalDays

/** Due today: on or before the end of the learner's local day, so a card
 *  reviewed in the evening comes back on the morning of its day. */
export function isDueToday(dueAt: number, now: number): boolean {
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  return dueAt <= end.getTime()
}
