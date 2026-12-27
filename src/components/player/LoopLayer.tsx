"use client"
/**
 * LoopLayer — el tros que es repeteix, dibuixat a sobre de la lletra que segueix la reproducció.
 *
 * La franja lila va darrere del text; les nanses, a la vora esquerra (on comença i on acaba), i la
 * creu (deixar de repetir), a dins a la dreta. `useLoopGestures` hi afegeix la selecció: mantenir premut un segon
 * sobre la lletra i arrossegar. Amb el ratolí, el que s'arrossega durant el segon d'espera ja hi
 * compta; amb el dit, moure's abans és fer scroll.
 *
 * Mentre s'arrossega només canvia el dibuix (`draft`); el so canvia en deixar anar.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { getT } from "@/lib/i18n"
import { IconX } from "@/components/shared/Icons"
import { loopForBlocks, loopSegments, moveLoopEdge, type LoopRange } from "@/lib/player/loop"
import type { Timeline } from "@/lib/player/timeline"
import { usePlayer, usePlayerActions } from "./PlayerProvider"

/** Temps que s'ha de mantenir premut; l'animació comença una mica després de prémer. */
const HOLD_MS = 1000
const HOLD_SHOW_MS = 180
/** Moviment del dit que ja és fer scroll. */
const TOUCH_SLOP_PX = 10
/** Franges de dalt i de baix de la finestra on la pàgina es desplaça mentre s'arrossega. */
const EDGE_TOP_PX = 110
const EDGE_BOTTOM_PX = 170
const EDGE_SPEED_PX = 14

/** Límits verticals de la línia d'un bloc (lletra i acords de sobre), en coordenades de finestra. */
export function lineExtent(line: HTMLElement): { top: number; bottom: number } | null {
  let top = Infinity
  let bottom = -Infinity
  for (const r of line.getClientRects()) {
    top = Math.min(top, r.top)
    bottom = Math.max(bottom, r.bottom)
  }
  for (const chip of line.querySelectorAll(".sync-chip")) top = Math.min(top, chip.getBoundingClientRect().top)
  return Number.isFinite(top) ? { top, bottom } : null
}

/** Bloc de la línia més a prop d'una alçada de la finestra. */
function blockAtY(body: HTMLElement, y: number): number | null {
  let best: number | null = null
  let bestD = Infinity
  for (const line of body.querySelectorAll<HTMLElement>(".sync-line[data-b]")) {
    const e = lineExtent(line)
    if (!e) continue
    const d = y < e.top ? e.top - y : y > e.bottom ? y - e.bottom : 0
    if (d < bestD) {
      bestD = d
      best = Number(line.dataset.b)
    }
    if (d === 0) break
  }
  return best
}

type Drag =
  | { kind: "new"; anchor: number; pointer: number; touch: boolean; x: number; y: number; armed: boolean }
  | { kind: "start" | "end"; pointer: number; y: number; base: LoopRange }

export interface LoopGestures {
  /** El que es veu: el que s'està arrossegant o el que sona. */
  shown: LoopRange | null
  dragging: boolean
  /** Nansa que s'està arrossegant. */
  held: "start" | "end" | null
  /** Línies on s'està mantenint premut, mentre no s'activa. */
  holding: { a: number; b: number } | null
  onPointerDown: (e: React.PointerEvent) => void
  grab: (edge: "start" | "end", e: React.PointerEvent) => void
  /** El clic que ve després d'arrossegar no ha de saltar a la línia. */
  swallowClick: () => boolean
}

export function useLoopGestures(
  wrapRef: RefObject<HTMLElement | null>,
  bodyRef: RefObject<HTMLElement | null>,
  timeline: Timeline | null,
): LoopGestures {
  const loop = usePlayer((s) => s.loop)
  const actions = usePlayerActions()
  const [draft, setDraft] = useState<LoopRange | null>(null)
  const [holding, setHolding] = useState<{ a: number; b: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [held, setHeld] = useState<"start" | "end" | null>(null)
  const drag = useRef<Drag | null>(null)
  const draftRef = useRef<LoopRange | null>(null)
  const swallow = useRef(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const show = useCallback((l: LoopRange | null) => {
    draftRef.current = l
    setDraft(l)
  }, [])

  const stop = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    drag.current = null
    setHolding(null)
    setDragging(false)
    setHeld(null)
    show(null)
  }, [show])

  /** Recalcula el tros amb la posició actual del punter. */
  const update = useCallback(() => {
    const d = drag.current
    const body = bodyRef.current
    if (!d || !body || !timeline) return
    const b = blockAtY(body, d.y)
    if (b === null) return
    if (d.kind === "new") {
      if (d.armed) show(loopForBlocks(timeline, d.anchor, b, actions.now()))
      else setHolding((h) => h && { a: Math.min(d.anchor, b), b: Math.max(d.anchor, b) })
    } else show(moveLoopEdge(timeline, d.base, d.kind, b))
  }, [actions, bodyRef, show, timeline])

  const capture = useCallback(
    (pointer: number) => {
      setDragging(true)
      try {
        wrapRef.current?.setPointerCapture(pointer)
      } catch {
        // el punter ja no hi és
      }
      window.getSelection()?.removeAllRanges()
    },
    [wrapRef],
  )

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      swallow.current = false
      const body = bodyRef.current
      if (!timeline || !body || drag.current || !e.isPrimary || e.button !== 0) return
      if ((e.target as HTMLElement).closest("a, button, .loop-handle")) return
      const anchor = blockAtY(body, e.clientY)
      if (anchor === null) return
      const touch = e.pointerType !== "mouse"
      drag.current = { kind: "new", anchor, pointer: e.pointerId, touch, x: e.clientX, y: e.clientY, armed: false }
      timers.current = [
        setTimeout(() => {
          setHolding({ a: anchor, b: anchor })
          update()
        }, HOLD_SHOW_MS),
        setTimeout(() => {
          const d = drag.current
          if (d?.kind !== "new") return
          d.armed = true
          setHolding(null)
          capture(d.pointer)
          navigator.vibrate?.(15)
          update()
        }, HOLD_MS),
      ]
    },
    [bodyRef, capture, timeline, update],
  )

  const grab = useCallback(
    (edge: "start" | "end", e: React.PointerEvent) => {
      if (!loop || drag.current || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      drag.current = { kind: edge, pointer: e.pointerId, y: e.clientY, base: loop }
      show(loop)
      setHeld(edge)
      capture(e.pointerId)
    },
    [capture, loop, show],
  )

  useEffect(() => {
    const active = (d: Drag | null) => d !== null && (d.kind !== "new" || d.armed)
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d || d.pointer !== e.pointerId) return
      if (d.kind === "new" && !d.armed && d.touch) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TOUCH_SLOP_PX) stop()
        return
      }
      d.y = e.clientY
      update()
    }
    const onUp = (e: PointerEvent) => {
      const d = drag.current
      if (!d || d.pointer !== e.pointerId) return
      const result = draftRef.current
      if (active(d)) {
        swallow.current = true
        if (result && !(d.kind !== "new" && result === d.base)) actions.setLoop(result)
      }
      stop()
    }
    const onCancel = (e: PointerEvent) => {
      if (drag.current?.pointer === e.pointerId) stop()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !drag.current) return
      swallow.current = true
      stop()
    }
    // Un cop activat, el dit selecciona en lloc de fer scroll (i no surt el menú de text del mòbil)
    const onTouchMove = (e: TouchEvent) => {
      if (active(drag.current) && e.cancelable) e.preventDefault()
    }
    const onContextMenu = (e: Event) => {
      const d = drag.current
      if (d && (d.kind !== "new" || d.touch)) e.preventDefault()
    }
    const onSelect = (e: Event) => {
      if (active(drag.current)) e.preventDefault()
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey)
    window.addEventListener("touchmove", onTouchMove, { passive: false })
    document.addEventListener("contextmenu", onContextMenu)
    document.addEventListener("selectstart", onSelect)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("touchmove", onTouchMove)
      document.removeEventListener("contextmenu", onContextMenu)
      document.removeEventListener("selectstart", onSelect)
    }
  }, [actions, stop, update])

  // Arrossegant cap a la vora de la finestra, la pàgina es desplaça
  useEffect(() => {
    if (!dragging) return
    document.body.classList.add("loop-dragging")
    let raf = 0
    const tick = () => {
      const y = drag.current?.y
      if (y !== undefined) {
        const up = EDGE_TOP_PX - y
        const down = y - (window.innerHeight - EDGE_BOTTOM_PX)
        const over = up > 0 ? -up / EDGE_TOP_PX : down > 0 ? down / EDGE_BOTTOM_PX : 0
        if (over) {
          window.scrollBy({ top: Math.max(Math.min(over, 1), -1) * EDGE_SPEED_PX, behavior: "instant" })
          update()
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      document.body.classList.remove("loop-dragging")
    }
  }, [dragging, update])

  useEffect(() => stop, [stop])

  const swallowClick = useCallback(() => {
    const s = swallow.current
    swallow.current = false
    return s
  }, [])

  return { shown: draft ?? loop, dragging, held, holding, onPointerDown, grab, swallowClick }
}

interface Box {
  top: number
  height: number
  start: boolean
  end: boolean
}

export function LoopLayer({
  gestures: g,
  timeline,
  bodyRef,
  html,
}: {
  gestures: LoopGestures
  timeline: Timeline | null
  bodyRef: RefObject<HTMLElement | null>
  /** Lletra pintada: si canvia (to, lloc dels acords), les línies es mouen. */
  html: string
}) {
  const tp = getT().public.player
  const actions = usePlayerActions()
  const { shown, holding, dragging } = g
  const [boxes, setBoxes] = useState<Box[]>([])
  const [hold, setHold] = useState<Box | null>(null)
  const [resized, setResized] = useState(0)

  useEffect(() => {
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(() => setResized((n) => n + 1))
    ro.observe(body)
    return () => ro.disconnect()
  }, [bodyRef])

  useLayoutEffect(() => {
    const body = bodyRef.current
    if (!body) return
    // El cos és el primer fill amb mida de l'embolcall: hi comparteix l'origen
    const base = body.getBoundingClientRect().top
    const measure = (a: number, b: number): { top: number; height: number } | null => {
      let top = Infinity
      let bottom = -Infinity
      for (const line of body.querySelectorAll<HTMLElement>(".sync-line[data-b]")) {
        const n = Number(line.dataset.b)
        const e = n >= a && n <= b ? lineExtent(line) : null
        if (!e) continue
        top = Math.min(top, e.top)
        bottom = Math.max(bottom, e.bottom)
      }
      return Number.isFinite(top) ? { top: top - base - 3, height: bottom - top + 6 } : null
    }
    const segs = shown && timeline ? loopSegments(timeline, shown) : []
    setBoxes(
      segs.flatMap((s) => {
        const m = measure(s.a, s.b)
        return m ? [{ ...m, start: s.start, end: s.end }] : []
      }),
    )
    const h = holding && measure(holding.a, holding.b)
    setHold(h ? { ...h, start: false, end: false } : null)
  }, [bodyRef, holding, html, resized, shown, timeline])

  return (
    <>
      {hold && <div className="loop-hold" style={{ top: hold.top, height: hold.height }} aria-hidden="true" />}
      {boxes.map((b, i) => (
        <div key={i}>
          <div
            className={`loop-box${dragging ? " is-dragging" : ""}`}
            style={{ top: b.top, height: b.height }}
            aria-hidden="true"
          />
          {b.start && (
            <>
              <div
                className={`loop-handle is-start${g.held === "start" ? " is-held" : ""}`}
                style={{ top: b.top }}
                title={tp.repeteixInici}
                onPointerDown={(e) => g.grab("start", e)}
              />
              {!dragging && (
                <button
                  type="button"
                  className="loop-close"
                  style={{ top: b.top }}
                  onClick={() => actions.setLoop(null)}
                  aria-label={tp.repeteixTreu}
                  title={tp.repeteixTreu}
                >
                  <IconX />
                </button>
              )}
            </>
          )}
          {b.end && (
            <div
              className={`loop-handle is-end${g.held === "end" ? " is-held" : ""}`}
              style={{ top: b.top + b.height }}
              title={tp.repeteixFinal}
              onPointerDown={(e) => g.grab("end", e)}
            />
          )}
        </div>
      ))}
    </>
  )
}
