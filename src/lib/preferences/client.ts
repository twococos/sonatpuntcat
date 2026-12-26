"use client"
/**
 * Magatzem de les preferències al navegador (un per pestanya).
 *
 *  - localStorage: la còpia de sempre, amb sessió o sense.
 *  - cookie: la mateixa còpia perquè el servidor ja pinti la cançó com toca (server.ts); sense
 *    ella, la lletra canviaria de mida just després de carregar.
 *  - compte: amb sessió, `startAccountSync` hi baixa les del compte (manen) o hi puja les
 *    d'aquí si no en té cap; a partir de llavors, cada canvi s'hi desa.
 */

import { useMemo, useSyncExternalStore } from "react"
import { DEFAULT_PREFERENCES, parsePreferences, type Preferences, type PreferencesPatch } from "@/lib/schemas/preferences"
import { restoreMix } from "@/lib/player/options"
import { PREFS_COOKIE } from "./cookie"

const KEY = "preferences"
const OLD_MIX_KEY = "player.mix"
const SAVE_DELAY_MS = 800

/** Només el que l'usuari ha triat; la resta són els valors per defecte. */
let chosen: PreferencesPatch | null = null
let current: Preferences = DEFAULT_PREFERENCES
const listeners = new Set<() => void>()

let syncing = false
/** Canvis encara no desats al compte. */
let unsaved: PreferencesPatch = {}
let timer: ReturnType<typeof setTimeout> | null = null

function readLocal(): PreferencesPatch {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return parsePreferences(JSON.parse(saved))
    // La mescla es desava a part
    const mix = localStorage.getItem(OLD_MIX_KEY)
    if (mix) return { mix: restoreMix(JSON.parse(mix) as Record<string, unknown>) }
  } catch {
    // navegació privada o emmagatzematge bloquejat
  }
  return {}
}

function writeLocal() {
  const json = JSON.stringify(chosen ?? {})
  try {
    localStorage.setItem(KEY, json)
    localStorage.removeItem(OLD_MIX_KEY)
  } catch {
    // no es recorden
  }
  document.cookie = `${PREFS_COOKIE}=${encodeURIComponent(json)}; path=/; max-age=31536000; samesite=lax`
}

function apply(next: PreferencesPatch) {
  chosen = next
  current = { ...DEFAULT_PREFERENCES, ...next }
  for (const l of listeners) l()
}

export function getPreferences(): Preferences {
  if (chosen === null) {
    chosen = readLocal()
    current = { ...DEFAULT_PREFERENCES, ...chosen }
  }
  return current
}

export function setPreferences(patch: PreferencesPatch) {
  getPreferences()
  apply({ ...chosen, ...patch })
  writeLocal()
  if (!syncing) return
  unsaved = { ...unsaved, ...patch }
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void flush(), SAVE_DELAY_MS)
}

async function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  const patch = unsaved
  if (!Object.keys(patch).length) return
  unsaved = {}
  try {
    // keepalive: també arriba si s'està sortint de la pàgina
    const res = await fetch("/api/account/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
      keepalive: true,
    })
    if (!res.ok) throw new Error(String(res.status))
  } catch {
    // Sense xarxa: s'hi tornarà amb el proper canvi
    unsaved = { ...patch, ...unsaved }
  }
}

/** Amb sessió iniciada: les del compte manen; si no en té cap, hi van les d'aquest navegador. */
export function startAccountSync(): () => void {
  getPreferences()
  syncing = true
  let stopped = false
  void (async () => {
    try {
      const res = await fetch("/api/account/preferences")
      if (!res.ok) return
      const { preferences } = (await res.json()) as { preferences: unknown }
      if (stopped) return
      if (preferences) {
        // El que s'hagi tocat mentre arribaven no es perd
        apply({ ...parsePreferences(preferences), ...unsaved })
        writeLocal()
      } else {
        unsaved = { ...chosen, ...unsaved }
        void flush()
      }
    } catch {
      // sense xarxa: les d'aquest navegador
    }
  })()
  const onHide = () => void flush()
  window.addEventListener("pagehide", onHide)
  return () => {
    stopped = true
    void flush()
    syncing = false
    window.removeEventListener("pagehide", onHide)
  }
}

// Una altra pestanya ha canviat les preferències
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) apply(readLocal())
  })
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** Preferències actuals. `initial`: les de la cookie, llegides al servidor (server.ts). */
export function usePreferences(initial?: PreferencesPatch): Preferences {
  const server = useMemo(() => ({ ...DEFAULT_PREFERENCES, ...initial }), [initial])
  return useSyncExternalStore(subscribe, getPreferences, () => server)
}
