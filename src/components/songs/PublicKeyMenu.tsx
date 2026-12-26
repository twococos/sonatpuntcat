"use client"
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { ALL_FLATS, ALL_SHARPS, CHROMATIC, respellAccidentals, transposeKey } from "@/lib/transpose"
import { getT } from "@/lib/i18n"

interface Props {
  /** Posició ancla en coordenades de viewport (clientX/Y). */
  x: number
  y: number
  /** Tonalitat original de la cançó (per saber si és major o menor i no canviar de mode). */
  originalKey: string
  semitones: number
  flats: boolean
  open: boolean
  onClose: () => void
  onSemitonesChange: (s: number) => void
  /** Botó que l'obre: clicar-lo no compta com a clicar fora (el botó ja el tanca). */
  anchorRef: RefObject<HTMLElement | null>
}

/**
 * PublicKeyMenu — versió desacoblada del store de KeyMenu.tsx (cançoner).
 *
 * Només mostra les 12 tonalitats del MATEIX mode que l'original (majors o
 * menors). Transposar mai canvia el mode, per això és el comportament
 * correcte. L'obren la tonalitat de la capçalera i la transposició de la barra.
 */
export function PublicKeyMenu({
  x,
  y,
  originalKey,
  semitones,
  flats,
  open,
  onClose,
  onSemitonesChange,
  anchorRef,
}: Props) {
  const t = getT()
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  const [visible, setVisible] = useState(false)

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return
    setVisible(false)
    const w = menuRef.current.offsetWidth
    const h = menuRef.current.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left = x
    if (left + w > vw) left = vw - w - 8
    if (left < 8) left = 8
    let top = y
    if (top + h > vh) top = y - h - 12
    if (top < 8) top = 8
    setPos({ left, top })
    setVisible(true)
  }, [open, x, y])

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node
      if (menuRef.current && !menuRef.current.contains(target) && !anchorRef.current?.contains(target)) {
        onClose()
      }
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("mousedown", onDocClick)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("mousedown", onDocClick)
    }
  }, [open, onClose, anchorRef])

  if (!open) return null

  const isMinor = originalKey.endsWith("m")
  const keysForSong = (CHROMATIC as readonly string[]).map((note) =>
    isMinor ? note + "m" : note,
  )
  const original = transposeKey(originalKey, 0)
  const current = transposeKey(originalKey, semitones)
  const notation = flats ? ALL_FLATS : ALL_SHARPS

  /** Semitons des de l'original pel camí més curt (de -5 a +6). */
  function select(key: string) {
    const up = (keysForSong.indexOf(key) - keysForSong.indexOf(original) + 12) % 12
    onSemitonesChange(up > 6 ? up - 12 : up)
  }

  // Al body: la barra de controls té backdrop-filter i un `fixed` a dins s'hi posicionaria
  return createPortal(
    <div
      id="key-menu"
      ref={menuRef}
      style={{
        position: "fixed",
        left: pos.left,
        top: pos.top,
        zIndex: 1000,
        visibility: visible ? "visible" : "hidden",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="key-menu-title">{t.public.publicSong.controls.canviarTonalitat}</div>
      <div className="key-menu-grid">
        {keysForSong.map((k) => (
          <button
            key={k}
            type="button"
            className={`${k === current ? "current" : ""}${k === original ? " original" : ""}`}
            title={k === original ? t.public.publicSong.controls.original : undefined}
            onMouseDown={(e) => {
              e.preventDefault()
              select(k)
              onClose()
            }}
          >
            {respellAccidentals(k, notation)}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
