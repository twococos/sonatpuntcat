import "server-only"
import { cookies } from "next/headers"
import { parsePreferences, type PreferencesPatch } from "@/lib/schemas/preferences"
import { PREFS_COOKIE } from "./cookie"

/** Preferències del navegador que demana la pàgina, per pintar-la ja com toca. */
export async function preferencesFromCookie(): Promise<PreferencesPatch> {
  const raw = (await cookies()).get(PREFS_COOKIE)?.value
  if (!raw) return {}
  try {
    return parsePreferences(JSON.parse(raw))
  } catch {
    return {}
  }
}
