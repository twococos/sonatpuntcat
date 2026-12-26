/**
 * src/lib/player/__tests__/loop.test.ts — Bucle: rang de línies, límits a la graella i trossos.
 * Execució: npx tsx src/lib/player/__tests__/loop.test.ts
 */

import { loopForBlocks, loopItems, loopRange, loopSegments, moveLoopEdge, sectionLoop } from "../loop.js"
import { testTimeline } from "../testTimeline.js"
import type { Timeline } from "../timeline.js"

let failed = false
function assertEqual(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return
  failed = true
  console.error(`  FALLA: ${label}\n    esperat: ${JSON.stringify(expected)}\n    rebut:   ${JSON.stringify(actual)}`)
}

/** Compassos de 2 s. Lletra: 0 sec, 1-2 estrofa, 3 sec, 4-5 tornada, 6 sec, 7-8 estrofa. Sona: E1 T E2 T. */
function song(shift: number[] = []): Timeline {
  const { tl } = testTimeline({ chords: ["C"], bpm: 120, pulsesPerBar: 4, compound: false, sections: [{ pattern: "a", bars: 16 }] })
  const occ = (block: number, rep: number, bar: number, i: number) => ({
    block, rep, start: bar * 2000 + (shift[i] ?? 0), end: bar * 2000 + 3700 + (shift[i] ?? 0), words: [], chords: [],
  })
  return {
    ...tl,
    occurrences: [occ(1, 0, 0, 0), occ(2, 0, 2, 1), occ(4, 0, 4, 2), occ(5, 0, 6, 3), occ(7, 0, 8, 4), occ(8, 0, 10, 5), occ(4, 1, 12, 6), occ(5, 1, 14, 7)],
    sections: [
      { block: 0, rep: 0, start: 0, end: 8000 },
      { block: 3, rep: 0, start: 8000, end: 16000 },
      { block: 6, rep: 0, start: 16000, end: 24000 },
      { block: 3, rep: 1, start: 24000, end: 32000 },
    ],
  }
}
const ft = (r: { from: number; to: number } | null) => r && [r.from, r.to]

const tl = song()
assertEqual(loopItems(tl).map((i) => i.section), [0, 0, 1, 1, 2, 2, 3, 3], "seccions de cada línia")
assertEqual(ft(sectionLoop(tl, 9000)), [8000, 16000], "secció que sona")
assertEqual(ft(sectionLoop(tl, 25000)), [24000, 32000], "última secció: fins al final")
assertEqual(ft(loopForBlocks(tl, 2, 4, 0)), [4000, 12000], "de l'estrofa a la tornada")
assertEqual(ft(loopForBlocks(tl, 4, 2, 0)), [4000, 12000], "arrossegant cap amunt és el mateix")
assertEqual(ft(loopForBlocks(tl, 4, 4, 0)), [8000, 12000], "repetida: la primera")
assertEqual(ft(loopForBlocks(tl, 4, 4, 20000)), [24000, 28000], "repetida: la propera")
assertEqual(ft(loopForBlocks(tl, 3, 3, 0)), [8000, 12000], "títol de secció → la primera línia")
assertEqual(ft(loopForBlocks(tl, 8, 99, 0)), [20000, 24000], "fins més enllà de l'última")

// Els límits cauen al compàs encara que la veu vagi una mica desplaçada
assertEqual(ft(loopRange(song([0, 80, -60]), 1, 1)), [4000, 8000], "desplaçaments petits")
// Anacrusi d'una pulsació a les dues línies: el bucle s'avança sencer (4 compassos)
assertEqual(ft(loopRange(song([0, -500, -500, -500, -500]), 1, 1)), [3500, 7500], "anacrusi")
// L'última línia acaba més tard: un compàs més, no una paraula tallada
{
  const t = song([0, -500])
  t.occurrences[1].end = 8400
  assertEqual(ft(loopRange(t, 1, 1)), [3500, 9500], "sense tallar l'última paraula")
}

const l = loopRange(tl, 2, 3)
assertEqual(ft(moveLoopEdge(tl, l, "end", 8)), [8000, 24000], "nansa de baix fins a la segona estrofa")
assertEqual(ft(moveLoopEdge(tl, l, "start", 1)), [0, 16000], "nansa de dalt fins al principi")
assertEqual(moveLoopEdge(tl, l, "start", 8).first, 3, "la nansa de dalt no passa de la de baix")
assertEqual(moveLoopEdge(tl, l, "end", 5), l, "sense moure's, el mateix objecte")

assertEqual(loopSegments(tl, l), [{ a: 3, b: 5, start: true, end: true }], "el títol hi entra")
assertEqual(loopSegments(tl, loopRange(tl, 3, 4)), [{ a: 5, b: 7, start: true, end: true }], "a cavall de dues seccions")
assertEqual(
  loopSegments(tl, loopRange(tl, 5, 7)),
  [{ a: 3, b: 5, start: false, end: true }, { a: 8, b: 8, start: true, end: false }],
  "torna a una tornada escrita més amunt",
)

if (failed) process.exit(1)
console.log("Tots els tests passen.")
