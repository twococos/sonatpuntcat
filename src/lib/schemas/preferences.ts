/**
 * Preferències de lectura i del reproductor: les que valen per a tota la web (el to i la velocitat
 * de cada cançó no hi són). Es desen al navegador i, amb sessió, a `users.preferences`.
 */

import { z } from "zod"
import { SCROLL_SPEEDS } from "@/lib/player/autoscroll"
import { DEFAULT_MIX } from "@/lib/player/options"

export const FONT_MIN = 12
export const FONT_MAX = 22

export const TUNING_IDS = ["standard", "dropD", "halfDown", "ukulele", "chromatic"] as const
export type TuningId = (typeof TUNING_IDS)[number]
export const A4_MIN = 430
export const A4_MAX = 450

const level = z.number().min(0).max(1)

const shape = {
  /** Alteracions amb bemolls en lloc de sostinguts. */
  flats: z.boolean(),
  /** Acords a l'esquerra de cada vers, en lloc de sobre la lletra. */
  chordsLeft: z.boolean(),
  fontSize: z.number().int().min(FONT_MIN).max(FONT_MAX),
  scrollSpeed: z.enum(SCROLL_SPEEDS),
  /** Mescla de l'acompanyament. */
  mix: z.object({ acoustic: level, electric: level, keys: level, bass: level, drums: level, click: level }),
  /** Afinador. */
  tuning: z.enum(TUNING_IDS),
  a4: z.number().int().min(A4_MIN).max(A4_MAX),
}

export const preferencesSchema = z.object(shape)
export const preferencesPatchSchema = preferencesSchema.partial()

export type Preferences = z.infer<typeof preferencesSchema>
export type PreferencesPatch = Partial<Preferences>

export const DEFAULT_PREFERENCES: Preferences = {
  flats: false,
  chordsLeft: false,
  fontSize: 14,
  scrollSpeed: "normal",
  mix: DEFAULT_MIX,
  tuning: "standard",
  a4: 440,
}

/** El que hi hagi desat de bo; cada camp dolent o desconegut s'ignora sense perdre la resta. */
export function parsePreferences(raw: unknown): PreferencesPatch {
  if (!raw || typeof raw !== "object") return {}
  const out: Record<string, unknown> = {}
  for (const [k, schema] of Object.entries(shape)) {
    const r = schema.safeParse((raw as Record<string, unknown>)[k])
    if (r.success) out[k] = r.data
  }
  return out as PreferencesPatch
}
