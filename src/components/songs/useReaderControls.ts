"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { scrollPxPerMs, type ScrollSpeed } from "@/lib/player/autoscroll"

/**
 * Controls de lectura de les pàgines públiques (cançó i cançoner): notació,
 * lloc dels acords, mida de lletra i autoscroll. La transposició no hi és: en un cançoner cada
 * cançó té la seva, i la porta qui fa servir el hook. L'autoscroll es maneja
 * des del reproductor (components/player), que també hi posa el temps de la
 * cançó (`setSongMs`).
 */

export const FONT_MIN = 12
export const FONT_MAX = 22
export const FONT_DEFAULT = 14

export const SEMITONES_MIN = -11
export const SEMITONES_MAX = 11

export function useReaderControls() {
  const [flats, setFlats] = useState(false)
  /** Acords a l'esquerra de cada vers, en lloc de sobre la lletra. */
  const [chordsLeft, setChordsLeft] = useState(false)
  const [fontSize, setFontSize] = useState(FONT_DEFAULT)
  const [scrollSpeed, setScrollSpeed] = useState<ScrollSpeed>("normal")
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
    setFontSize((f) => Math.max(FONT_MIN, f - 1))
  }, [])
  const fontBigger = useCallback(() => {
    setFontSize((f) => Math.min(FONT_MAX, f + 1))
  }, [])

  const stopAutoscroll = useCallback(() => setAutoscroll(false), [])
  const toggleAutoscroll = useCallback(() => setAutoscroll((v) => !v), [])
  const setSongMs = useCallback((ms: number) => {
    songMs.current = ms
  }, [])
  const toggleFlats = useCallback(() => setFlats((v) => !v), [])
  const toggleChordsLeft = useCallback(() => setChordsLeft((v) => !v), [])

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
