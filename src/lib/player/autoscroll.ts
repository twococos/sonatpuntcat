/**
 * src/lib/player/autoscroll.ts — Velocitat de l'autoscroll (pur).
 *
 * «Normal» és el ritme mitjà de la cançó: el cos passa sencer en el temps que dura. Amb
 * sincronització, el temps és el de la primera línia a l'última; si no, la durada de l'anàlisi, i
 * si tampoc n'hi ha, una estimació per les línies de lletra. La resta de velocitats la multipliquen.
 */

import { parse } from "../editor/model"
import type { Timeline } from "./timeline"

export const SCROLL_SPEEDS = ["verySlow", "slow", "normal", "fast", "veryFast"] as const
export type ScrollSpeed = (typeof SCROLL_SPEEDS)[number]

export const SCROLL_FACTOR: Record<ScrollSpeed, number> = {
  verySlow: 0.5,
  slow: 0.75,
  normal: 1,
  fast: 1.35,
  veryFast: 1.8,
}

/** Mediana de les cançons analitzades (segons per línia de lletra, instrumentals inclosos). */
const MS_PER_LINE = 5700
const MIN_ESTIMATE_MS = 120_000
const MAX_ESTIMATE_MS = 300_000

/** Durada aproximada d'una cançó sense anàlisi. */
export function estimateSongMs(content: string): number {
  const lines = parse(content.replace(/\r/g, "")).blocks.filter(
    (b) => b.kind === "lyric" && b.spans.some((s) => s.kind === "text" && s.text.trim()),
  ).length
  return Math.min(Math.max(lines * MS_PER_LINE, MIN_ESTIMATE_MS), MAX_ESTIMATE_MS)
}

/** Temps que la cançó triga a recórrer la lletra, repeticions incloses (null si no se sap). */
export function timelineScrollMs(tl: Pick<Timeline, "occurrences">): number | null {
  if (tl.occurrences.length < 2) return null
  let start = Infinity
  let end = -Infinity
  for (const o of tl.occurrences) {
    start = Math.min(start, o.start)
    end = Math.max(end, o.end)
  }
  return end - start > 0 ? end - start : null
}

/** Píxels per mil·lisegon per a un cos de `height` píxels. */
export function scrollPxPerMs(height: number, songMs: number, speed: ScrollSpeed): number {
  return songMs > 0 ? (height / songMs) * SCROLL_FACTOR[speed] : 0
}
