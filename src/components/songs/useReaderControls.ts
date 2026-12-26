"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { scrollPxPerMs, type ScrollSpeed } from "@/lib/player/autoscroll"
import { getPreferences, setPreferences, usePreferences } from "@/lib/preferences/client"
import { FONT_MAX, FONT_MIN, type PreferencesPatch } from "@/lib/schemas/preferences"

/**
 * Controls de lectura de les pàgines públiques (cançó i cançoner): notació,
 * lloc dels acords, mida de lletra i autoscroll. La transposició no hi és: en un cançoner cada
 * cançó té la seva, i la porta qui fa servir el hook. L'autoscroll es maneja
 * des del reproductor (components/player), que també hi posa el temps de la
 * cançó (`setSongMs`). Tot menys el que està en marxa es recorda (lib/preferences).
 */

export { FONT_MAX, FONT_MIN }

export const SEMITONES_MIN = -11
export const SEMITONES_MAX = 11

/** `initial`: preferències llegides al servidor (preferencesFromCookie), per al primer pintat. */
export function useReaderControls(initial?: PreferencesPatch) {
  const { flats, chordsLeft, fontSize, scrollSpeed } = usePreferences(initial)
  const [autoscroll, setAutoscroll] = useState(false)
  /** Temps en què la cançó recorre la lletra: dona la velocitat «Normal». */
  const songMs = useRef(0)

  /* ── Autoscroll ──────────────────────────────────────────── */

  const lastScrollY = useRef<number>(0)

  useEffect(() => {
    if (!autoscroll) return

    let raf = 0
    let last = performance.now()
    /* Acumulador de píxels fraccionals: window.scrollBy arrodoneix els
       valors < 1 a 0, de manera que a velocitats baixes el desplaçament
       per frame (típicament < 1 px) no es traduïa en cap moviment real.
       Acumulem aquí i només cridem scrollBy quan tenim ≥ 1 px sencer. */
    let acc = 0
    /* L'alçada canvia amb la mida de lletra: es torna a mirar de tant en tant */
    let height = 0
    let measuredAt = -Infinity
    lastScrollY.current = window.scrollY

    function tick(now: number) {
      const dt = now - last
      last = now
      if (now - measuredAt > 500) {
        height = document.querySelector<HTMLElement>(".public-song-card .song-body")?.offsetHeight ?? 0
        measuredAt = now
      }
      acc += scrollPxPerMs(height, songMs.current, scrollSpeed) * dt
      if (acc >= 1) {
        const whole = Math.floor(acc)
        acc -= whole
        window.scrollBy({ top: whole, behavior: "instant" })
        lastScrollY.current = window.scrollY
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    // Si l'usuari fa scroll manual amunt, parem l'autoscroll
    function onUserScroll() {
      if (window.scrollY < lastScrollY.current - 5) {
        setAutoscroll(false)
      }
      lastScrollY.current = window.scrollY
    }
    window.addEventListener("wheel", onUserScroll, { passive: true })
    window.addEventListener("touchmove", onUserScroll, { passive: true })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("wheel", onUserScroll)
      window.removeEventListener("touchmove", onUserScroll)
    }
  }, [autoscroll, scrollSpeed])

  const fontSmaller = useCallback(() => {
    setPreferences({ fontSize: Math.max(FONT_MIN, getPreferences().fontSize - 1) })
  }, [])
  const fontBigger = useCallback(() => {
    setPreferences({ fontSize: Math.min(FONT_MAX, getPreferences().fontSize + 1) })
  }, [])

  const stopAutoscroll = useCallback(() => setAutoscroll(false), [])
  const toggleAutoscroll = useCallback(() => setAutoscroll((v) => !v), [])
  const setSongMs = useCallback((ms: number) => {
    songMs.current = ms
  }, [])
  const setScrollSpeed = useCallback((s: ScrollSpeed) => setPreferences({ scrollSpeed: s }), [])
  const toggleFlats = useCallback(() => setPreferences({ flats: !getPreferences().flats }), [])
  const toggleChordsLeft = useCallback(() => setPreferences({ chordsLeft: !getPreferences().chordsLeft }), [])

  return {
    flats,
    toggleFlats,
    chordsLeft,
    toggleChordsLeft,
    fontSize,
    fontSmaller,
    fontBigger,
    scrollSpeed,
    setScrollSpeed,
    autoscroll,
    stopAutoscroll,
    toggleAutoscroll,
    setSongMs,
  }
}

export type ReaderControls = ReturnType<typeof useReaderControls>
