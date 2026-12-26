"use client"
import { useCallback, useRef, useState, type ReactNode } from "react"
import { getT } from "@/lib/i18n"
import { IconChordsAbove, IconChordsLeft, IconSharp, IconFlat } from "@/components/shared/Icons"
import { PublicKeyMenu } from "./PublicKeyMenu"
import {
  FONT_MAX,
  FONT_MIN,
  SEMITONES_MAX,
  SEMITONES_MIN,
  type ReaderControls,
} from "./useReaderControls"

/**
 * Barra flotant de controls de les pàgines públiques: transposició, notació,
 * lloc dels acords i mida. `children` s'afegeix al principi (el play del reproductor, i
 * anterior/següent al visor de cançoners).
 */
export function SongControlsBar({
  controls: c,
  songKey,
  semitones,
  onSemitonesChange,
  children,
}: {
  controls: ReaderControls
  /** Tonalitat original de la cançó. */
  songKey: string
  semitones: number
  onSemitonesChange: (s: number) => void
  children?: ReactNode
}) {
  const t = getT()
  const tc = t.public.publicSong.controls
  const label = semitones === 0 ? "0" : semitones > 0 ? `+${semitones}` : `${semitones}`
  const keyBtnRef = useRef<HTMLButtonElement>(null)
  const [keyMenu, setKeyMenu] = useState<{ x: number; y: number } | null>(null)
  const closeKeyMenu = useCallback(() => setKeyMenu(null), [])

  function toggleKeyMenu() {
    const r = keyBtnRef.current?.getBoundingClientRect()
    setKeyMenu(keyMenu || !r ? null : { x: r.left, y: r.top })
  }

  return (
    <div className="public-song-floating-bar" role="toolbar" aria-label={tc.ariaLabel}>
      <div className="public-song-floating-bar-inner">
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

        <div className="public-song-bar-group" aria-label={tc.notacio}>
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
