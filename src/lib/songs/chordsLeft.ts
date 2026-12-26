/**
 * src/lib/songs/chordsLeft.ts — Cos d'una cançó amb els acords a l'esquerra de cada vers (pur).
 *
 * La mateixa disposició que l'opció del PDF (`splitSongBody`, §8), per a la web. Fa servir els
 * atributs de `SyncedSongBody` (`.sync-line[data-b]`, `ch[data-b][data-ci]`), així serveix per al
 * cos normal i per al que segueix la reproducció. On hi havia cada acord dins la lletra hi queda
 * una marca buida (`i[data-at]`), que és per on passa el cursor.
 */

import { parse, type Block } from "../editor/model"

/** Amplada màxima de la columna d'acords (caràcters); si no hi caben, salten de línia. */
const MAX_COL = 9
const MIN_COL = 3

type LyricBlock = Extract<Block, { kind: "lyric" }>

const isBlank = (b: LyricBlock) => b.spans.every((s) => s.kind === "text" && !s.text.trim())
const hasLyric = (b: LyricBlock) => b.spans.some((s) => s.kind === "text" && s.text.trim())

/** Lletra amb les marques; els espais que només separaven acords es col·lapsen. */
function lyricHtml(b: LyricBlock): string {
  let html = ""
  let started = false
  let lastSpace = false
  b.spans.forEach((s, ci) => {
    if (s.kind === "chord") {
      html += `<i data-at="${ci}"></i>`
      return
    }
    for (const c of s.text) {
      if (c === " " && started && lastSpace) continue
      lastSpace = c === " "
      if (!lastSpace) started = true
      html += c
    }
  })
  return html
}

export function chordsLeftHtml(content: string, show: (chord: string) => string): string {
  const { blocks } = parse(content.replace(/\r/g, ""))
  const chordsOf = (b: LyricBlock) =>
    b.spans.flatMap((s, ci) => (s.kind === "chord" && s.chord.trim() ? [{ ci, label: show(s.chord.trim()) }] : []))

  // Columna comuna a tota la cançó, tan estreta com es pugui
  let col = 0
  for (const b of blocks) {
    if (b.kind === "lyric" && hasLyric(b)) {
      col = Math.max(col, chordsOf(b).map((c) => c.label).join(" ").length)
    }
  }
  const width = col ? Math.min(Math.max(col, MIN_COL), MAX_COL) : 0

  return blocks
    .map((block, b) => {
      if (block.kind === "section") return `<span class="sync-line cl-line cl-sec" data-b="${b}"><sec>${block.name}</sec></span>`
      if (block.kind === "empty" || isBlank(block)) return `<span class="cl-line cl-blank"><br></span>`
      const chords = chordsOf(block).map(
        (c) => `<ch data-b="${b}" data-ci="${c.ci}"><span class="sync-chip">${c.label}</span></ch>`,
      )
      // Intro, instrumental…: els acords seguits, a tota l'amplada
      if (!hasLyric(block)) return `<span class="sync-line cl-line" data-b="${b}">${chords.join("  ")}</span>`
      const text = `<span class="cl-text">${lyricHtml(block)}</span>`
      if (!width) return `<span class="sync-line cl-line" data-b="${b}">${text}</span>`
      return (
        `<span class="sync-line cl-line cl-row" data-b="${b}" style="--cl-w:${width}ch">` +
        `<span class="cl-chords">${chords.join(" ")}</span><span>${text}</span></span>`
      )
    })
    .join("")
}
