/**
 * src/lib/player/loop.ts — Tros de la cançó que es repeteix (pur).
 *
 * El bucle és un rang de línies que sonen seguides (`LoopItem`, en ordre de temps, no de lletra:
 * una tornada escrita un cop i que sona tres vegades hi surt tres vegades). Els límits en temps
 * cauen a la graella i el bucle dura un nombre sencer de compassos, perquè en tornar a començar no
 * es trenqui el pols. Si la primera línia entra abans del compàs (anacrusi), tot el bucle s'avança
 * les pulsacions que calgui.
 */

import { indexAt, type Timeline } from "./timeline"

export interface LoopItem {
  block: number
  /** Ocurrència (índex a `timeline.occurrences`), o -1: una secció sense línies que sonin. */
  occ: number
  /** Secció (índex a `timeline.sections`), o -1. */
  section: number
  start: number
  end: number
}

export interface LoopRange {
  /** Primera i última línia (índexs a `loopItems`). */
  first: number
  last: number
  /** ms de l'àudio. */
  from: number
  to: number
}

/** Una línia més curta que això no s'arriba a sentir (la sincronització no l'ha trobada). */
const MIN_ITEM_MS = 150
/** Una línia que comença això abans del compàs ja és anacrusi. */
const PICKUP_MS = 120

const cache = new WeakMap<Timeline, LoopItem[]>()

/** Línies que sonen, en ordre. */
export function loopItems(tl: Timeline): LoopItem[] {
  let items = cache.get(tl)
  if (items) return items
  items = []
  const starts = tl.sections.map((s) => ({ t: s.start }))
  tl.occurrences.forEach((o, i) => {
    if (o.end - o.start < MIN_ITEM_MS) return
    items!.push({ block: o.block, occ: i, section: indexAt(starts, o.start + 50), start: o.start, end: o.end })
  })
  tl.sections.forEach((s, i) => {
    if (s.end - s.start < tl.barMs / 2 || items!.some((it) => it.section === i)) return
    items!.push({ block: s.block, occ: -1, section: i, start: s.start, end: s.end })
  })
  items.sort((a, b) => a.start - b.start)
  cache.set(tl, items)
  return items
}

/** On comença de debò la línia: la primera d'una secció, on comença la secció. */
function itemStart(tl: Timeline, items: LoopItem[], i: number): number {
  const it = items[i]
  const sec = tl.sections[it.section]
  if (sec && items[i - 1]?.section !== it.section && sec.start < it.start) return sec.start
  return it.start
}

/** On s'acaba: on comença la següent, si no hi ha un buit llarg pel mig. */
function itemEnd(tl: Timeline, items: LoopItem[], i: number): number {
  const next = i + 1 < items.length ? itemStart(tl, items, i + 1) : Infinity
  return next - items[i].end > 2 * tl.barMs ? items[i].end : next
}

/** Bucle de la línia `first` a la `last`, amb els límits a la graella. */
export function loopRange(tl: Timeline, first: number, last: number): LoopRange {
  const items = loopItems(tl)
  const start = itemStart(tl, items, first)
  const end = itemEnd(tl, items, last)
  const bars = tl.pulses.flatMap((p, i) => (p.inBar === 0 ? [{ t: p.t, i }] : []))
  // La graella s'acaba amb l'últim temps: es continua fins al final de l'última línia
  if (bars.length) {
    const until = Math.min(end, tl.duration, items[last].end + tl.barMs)
    for (let t = bars[bars.length - 1].t + tl.barMs; t < until + tl.barMs / 2; t += tl.barMs) bars.push({ t, i: -1 })
  }
  if (bars.length < 2) return { first, last, from: start, to: Math.max(end, start + 1000) }

  const nearest = (t: number) => {
    const k = Math.max(indexAt(bars, t), 0)
    return k + 1 < bars.length && bars[k + 1].t - t < t - bars[k].t ? k + 1 : k
  }
  const a = Math.min(nearest(start), bars.length - 2)
  let b = Math.max(nearest(end), a + 1)

  // Anacrusi: quantes pulsacions abans del compàs entra la veu
  let lead = 0
  if (bars[a].i > 0 && start < bars[a].t - PICKUP_MS) {
    lead = Math.max(bars[a].i - Math.max(indexAt(tl.pulses, start + PICKUP_MS), 0), 0)
  }
  const pickup = lead > 0 ? bars[a].t - tl.pulses[bars[a].i - lead].t : 0
  const at = (bar: number) => (bars[bar].i < 0 ? bars[bar].t - pickup : tl.pulses[Math.max(bars[bar].i - lead, 0)].t)
  // Que no talli l'última paraula
  if (lead > 0 && b + 1 < bars.length && items[last].end > at(b) + PICKUP_MS) b++
  return { first, last, from: at(a), to: Math.min(at(b), tl.duration) }
}

/** Bucle de la secció que sona a `now` (o la primera). */
export function sectionLoop(tl: Timeline, now: number): LoopRange | null {
  const items = loopItems(tl)
  if (!items.length) return null
  const cur = Math.max(indexAt(tl.sections.map((s) => ({ t: s.start })), now + 150), 0)
  // Una secció que no sona no té línies: la següent que en tingui
  let first = items.findIndex((it) => it.section >= cur)
  if (first < 0) first = items.length - 1
  let last = first
  while (last + 1 < items.length && items[last + 1].section === items[first].section) last++
  return loopRange(tl, first, last)
}

/**
 * Bucle de les línies de la lletra del bloc `b1` al `b2`. Si sonen més d'un cop, la vegada que sona
 * o la propera. Un bloc que no sona (títol de secció, línia sense sincronitzar) compta com el del
 * costat, cap endins de la selecció.
 */
export function loopForBlocks(tl: Timeline, b1: number, b2: number, now: number): LoopRange | null {
  const items = loopItems(tl)
  if (!items.length) return null
  const lo = Math.min(b1, b2)
  const hi = Math.max(b1, b2)
  const blocks = [...new Set(items.map((it) => it.block))].sort((x, y) => x - y)
  let from = blocks.find((b) => b >= lo) ?? blocks[blocks.length - 1]
  let to = blocks.findLast((b) => b <= hi) ?? blocks[0]
  if (from > to) {
    // La selecció només té blocs que no sonen: la línia següent (el títol d'una secció → la seva)
    to = from
    if (hi < blocks[0]) from = to = blocks[0]
  }
  let best: { i: number; j: number } | null = null
  items.forEach((it, i) => {
    if (it.block !== from) return
    const j = items.findIndex((x, k) => k >= i && x.block === to)
    if (j < 0) return
    // La primera parella que encara no ha passat i, si no n'hi ha, la primera de totes
    if (!best || (items[best.j].end < now && items[j].end >= now)) best = { i, j }
  })
  const found = best as { i: number; j: number } | null
  if (found) return loopRange(tl, found.i, found.j)
  // Mai no sonen en aquest ordre: només la primera
  const i = items.findIndex((it) => it.block === from)
  return loopRange(tl, i, i)
}

/** Mou un límit fins al bloc `block` (arrossegant una nansa), sense passar de l'altre límit. */
export function moveLoopEdge(tl: Timeline, loop: LoopRange, edge: "start" | "end", block: number): LoopRange {
  const items = loopItems(tl)
  const cur = edge === "start" ? loop.first : loop.last
  const ok = (i: number) => (edge === "start" ? i <= loop.last : i >= loop.first)
  let best = cur
  let bestD = Infinity
  items.forEach((it, i) => {
    if (!ok(i)) return
    // Primer, la línia més a prop a la lletra; si sona més d'un cop, la vegada més a prop en el temps
    const d = Math.abs(it.block - block) * 10_000 + Math.abs(i - cur)
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  if (best === cur) return loop
  return edge === "start" ? loopRange(tl, best, loop.last) : loopRange(tl, loop.first, best)
}

/**
 * Trossos de la lletra que ocupa el bucle, com a rangs de blocs. Gairebé sempre un; en són més si
 * la cançó hi torna a una part escrita en un altre lloc. Si comença per la primera línia d'una
 * secció, hi entra el títol. `start` / `end`: on va cada nansa.
 */
export function loopSegments(tl: Timeline, loop: LoopRange): { a: number; b: number; start: boolean; end: boolean }[] {
  const items = loopItems(tl)
  const sounding = new Set(items.map((it) => it.block))
  const segs: { a: number; b: number; start: boolean; end: boolean }[] = []
  for (let i = loop.first; i <= loop.last; i++) {
    const { block, section } = items[i]
    const cur = segs[segs.length - 1]
    let follows = Boolean(cur) && block >= cur.b
    for (let b = (cur?.b ?? 0) + 1; follows && b < block; b++) if (sounding.has(b)) follows = false
    if (cur && follows) {
      cur.b = block
      continue
    }
    const head = items[i - 1]?.section !== section ? tl.sections[section]?.block : undefined
    const a = head !== undefined && head < block && block - head < 3 ? head : block
    segs.push({ a, b: block, start: false, end: false })
  }
  if (!segs.length) return []
  const first = segs[0]
  const last = segs[segs.length - 1]
  // Els que es toquen o se sobreposen, junts
  const merged: typeof segs = []
  for (const s of [...segs].sort((x, y) => x.a - y.a)) {
    const m = merged[merged.length - 1]
    const start = s === first
    const end = s === last
    if (m && s.a <= m.b) {
      m.b = Math.max(m.b, s.b)
      m.start ||= start
      m.end ||= end
    } else merged.push({ a: s.a, b: s.b, start, end })
  }
  return merged
}
