"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { getT } from "@/lib/i18n"
import { IconChordsAbove, IconChordsLeft, IconSharp, IconFlat } from "@/components/shared/Icons"
import { usePlayerActions } from "@/components/player/PlayerProvider"
import { TunerButton } from "@/components/tuner/TunerButton"
import { PublicKeyMenu } from "./PublicKeyMenu"
import {
  FONT_MAX,
  FONT_MIN,
  SEMITONES_MAX,
  SEMITONES_MIN,
  type ReaderControls,
} from "./useReaderControls"

/**
 * Compacta la fila el mínim perquè hi càpiga: `data-fit` 0 (tot), 1 («0» en lloc d'«Original») o 2
 * (menú «Aa»). Es mesura de debò, no per amplada de pantalla: els botons que hi ha depenen de la
 * pàgina i del reproductor.
 */
function useFitRow(barRef: RefObject<HTMLElement | null>, rowRef: RefObject<HTMLElement | null>) {
  const fit = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    row.classList.add("is-measuring")
    for (const level of ["0", "1", "2"]) {
      row.dataset.fit = level
      if (row.scrollWidth <= row.clientWidth) break
    }
    row.classList.remove("is-measuring")
  }, [rowRef])

  useLayoutEffect(fit)

  useEffect(() => {
    const bar = barRef.current
    const row = rowRef.current
    if (!bar || !row) return
    const ro = new ResizeObserver(fit)
    ro.observe(bar)
    // Botons que apareixen sense que es torni a pintar la barra (el de repetir)
    const mo = new MutationObserver(fit)
    mo.observe(row, { childList: true, subtree: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [barRef, fit, rowRef])
}

/**
 * Barra flotant de controls de les pàgines públiques: transposició, notació,
 * lloc dels acords, mida i afinador. Va dins el PlayerProvider. `children` s'afegeix al principi (el play del reproductor, i
 * anterior/següent al visor de cançoners). `top` és la fila del reproductor en pantalles
 * estretes, a sobre dels controls dins el mateix requadre.
 *
 * Si no hi cap tot, primer «Original» passa a «0» i, si encara no, notació, lloc dels acords i mida
 * van en un menú que obre el botó «Aa» (`useFitRow`).
 */
export function SongControlsBar({
  controls: c,
  songKey,
  semitones,
  onSemitonesChange,
  top,
  children,
}: {
  controls: ReaderControls
  /** Tonalitat original de la cançó. */
  songKey: string
  semitones: number
  onSemitonesChange: (s: number) => void
  top?: ReactNode
  children?: ReactNode
}) {
  const t = getT()
  const tc = t.public.publicSong.controls
  const label = semitones === 0 ? "0" : semitones > 0 ? `+${semitones}` : `${semitones}`
  const keyBtnRef = useRef<HTMLButtonElement>(null)
  const [keyMenu, setKeyMenu] = useState<{ x: number; y: number } | null>(null)
  const closeKeyMenu = useCallback(() => setKeyMenu(null), [])

  const { pause } = usePlayerActions()
  const [textMenu, setTextMenu] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  useFitRow(barRef, rowRef)
  const textMenuRef = useRef<HTMLDivElement>(null)
  const textBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!textMenu) return
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node
      if (!textMenuRef.current?.contains(el) && !textBtnRef.current?.contains(el)) setTextMenu(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTextMenu(false)
    }
    document.addEventListener("pointerdown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [textMenu])

  function toggleKeyMenu() {
    const r = keyBtnRef.current?.getBoundingClientRect()
    setKeyMenu(keyMenu || !r ? null : { x: r.left, y: r.top })
  }

  return (
    <div ref={barRef} className="public-song-floating-bar" role="toolbar" aria-label={tc.ariaLabel}>
      <div className="public-song-floating-bar-inner">
        {top}
        <div ref={rowRef} className="public-song-bar-row">
          {children}
          <div className="public-song-bar-group" aria-label={tc.transposicio}>
            <button
              type="button"
              className="public-song-btn"
              onClick={() => onSemitonesChange(Math.max(SEMITONES_MIN, semitones - 1))}
              aria-label={tc.baixaUnSemito}
              disabled={semitones <= SEMITONES_MIN}
            >
              −
            </button>
            <button
              ref={keyBtnRef}
              type="button"
              className="public-song-semitones"
              onClick={toggleKeyMenu}
              title={tc.canviarTonalitat}
              aria-label={`${tc.canviarTonalitat} (${semitones === 0 ? tc.original : label})`}
              aria-haspopup="dialog"
              aria-expanded={keyMenu !== null}
            >
              <span className="public-song-semitones-full">
                {semitones === 0 ? tc.original : label}
              </span>
              <span className="public-song-semitones-short" aria-hidden="true">
                {label}
              </span>
            </button>
            <button
              type="button"
              className="public-song-btn"
              onClick={() => onSemitonesChange(Math.min(SEMITONES_MAX, semitones + 1))}
              aria-label={tc.pujaUnSemito}
              disabled={semitones >= SEMITONES_MAX}
            >
              +
            </button>
          </div>

          <button
            ref={textBtnRef}
            type="button"
            className={`public-song-btn public-song-text-btn${textMenu ? " is-active" : ""}`}
            onClick={() => setTextMenu((v) => !v)}
            aria-label={tc.text}
            title={tc.text}
            aria-expanded={textMenu}
          >
            Aa
          </button>
          <div ref={textMenuRef} className={`public-song-text-menu${textMenu ? " is-open" : ""}`}>
            <div className="public-song-bar-group" aria-label={tc.notacio}>
              <span className="public-song-text-label">{tc.notacioIAcords}</span>
              <button
                type="button"
                className={`public-song-btn ${c.flats ? "is-active" : ""}`}
                onClick={c.toggleFlats}
                aria-pressed={c.flats}
                aria-label={c.flats ? tc.mostrarSostinguts : tc.mostrarBemolls}
                title={c.flats ? tc.mostrarSostinguts : tc.mostrarBemolls}
              >
                {c.flats ? <IconFlat /> : <IconSharp />}
              </button>
              <button
                type="button"
                className="public-song-btn public-song-btn-chords"
                onClick={c.toggleChordsLeft}
                aria-label={c.chordsLeft ? tc.acordsASobre : tc.acordsALEsquerra}
                title={c.chordsLeft ? tc.acordsASobre : tc.acordsALEsquerra}
              >
                {c.chordsLeft ? <IconChordsLeft /> : <IconChordsAbove />}
              </button>
            </div>

            <div className="public-song-bar-group" aria-label={tc.midaDeLaFont}>
              <span className="public-song-text-label">{tc.midaDeLaFont}</span>
              <button
                type="button"
                className="public-song-btn public-song-btn-font-sm"
                onClick={c.fontSmaller}
                aria-label={tc.reduirMida}
                disabled={c.fontSize <= FONT_MIN}
              >
                A
              </button>
              <button
                type="button"
                className="public-song-btn public-song-btn-font-lg"
                onClick={c.fontBigger}
                aria-label={tc.augmentarMida}
                disabled={c.fontSize >= FONT_MAX}
              >
                A
              </button>
            </div>
          </div>
          <TunerButton flats={c.flats} onOpen={pause} />
        </div>
      </div>
      <PublicKeyMenu
        open={keyMenu !== null}
        originalKey={songKey}
        semitones={semitones}
        flats={c.flats}
        x={keyMenu?.x ?? 0}
        y={keyMenu?.y ?? 0}
        onSemitonesChange={onSemitonesChange}
        anchorRef={keyBtnRef}
        onClose={closeKeyMenu}
      />
    </div>
  )
}
