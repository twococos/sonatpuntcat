/**
 * src/lib/reports/merge.ts — Afegeix una correcció a la llista d'un report en curs (pur).
 *
 * En mode correcció es poden marcar moltes coses seguides, i és fàcil tornar a tocar el mateix
 * lloc: l'última correcció d'un lloc substitueix l'anterior (si no, en aplicar-les xocarien), i
 * tornar a marcar com a sobrant una cosa que ja ho està ho desfà.
 */

import type { ReportItem } from "@/lib/schemas/report"
import { normalizeChord, overlap } from "./apply"

type ChordItem = Extract<ReportItem, { kind: "chord_replace" | "chord_remove" | "chord_move" }>

const isChordItem = (it: ReportItem): it is ChordItem =>
  it.kind === "chord_replace" || it.kind === "chord_remove" || it.kind === "chord_move"

const isAll = (it: ReportItem) => it.kind === "chord_replace" && it.scope === "all"

/** `next` fa referència al mateix lloc que `prev` i el substitueix. */
function replaces(prev: ReportItem, next: ReportItem): boolean {
  if (isChordItem(prev) && isChordItem(next)) {
    // «Tots els X» conviu amb les correccions d'un acord concret, que manen
    if (isAll(prev) && !isAll(next)) return false
    if (prev.kind === "chord_replace" && next.kind === "chord_replace" && isAll(prev) && isAll(next)) {
      return normalizeChord(prev.from) === normalizeChord(next.from)
    }
    return prev.block === next.block && prev.chord_idx === next.chord_idx
  }
  if (prev.kind === "lyric_replace" && next.kind === "lyric_replace") {
    return prev.block === next.block && overlap(prev, next)
  }
  if (
    (prev.kind === "section_rename" || prev.kind === "section_remove") &&
    (next.kind === "section_rename" || next.kind === "section_remove")
  ) {
    return prev.block === next.block
  }
  if (prev.kind === "section_add" && next.kind === "section_add") return prev.block === next.block
  if (prev.kind === "song_key" && next.kind === "song_key") return true
  if (prev.kind === "meta" && next.kind === "meta") return prev.field === next.field
  return false
}

/** Treu una cosa que ja s'havia marcat igual com a sobrant. */
function undoes(prev: ReportItem, next: ReportItem): boolean {
  if (prev.kind === "chord_remove" && next.kind === "chord_remove") return replaces(prev, next)
  if (prev.kind === "section_remove" && next.kind === "section_remove") return replaces(prev, next)
  return (
    prev.kind === "lyric_replace" &&
    next.kind === "lyric_replace" &&
    prev.to === "" &&
    next.to === "" &&
    prev.block === next.block &&
    prev.start === next.start &&
    prev.end === next.end
  )
}

export function mergeItem(items: ReportItem[], next: ReportItem): ReportItem[] {
  const kept = items.filter((it) => !replaces(it, next))
  return items.some((it) => undoes(it, next)) ? kept : [...kept, next]
}
