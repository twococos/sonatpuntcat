/** src/lib/tuner/tunings.ts — Afinacions i distància d'una freqüència a les seves cordes (pur). */

import type { TuningId } from "../schemas/preferences"

/** Notes MIDI de cada corda, de la primera que es mostra a l'última. Cromàtic: cap. */
export const TUNINGS: Record<TuningId, readonly number[]> = {
  standard: [40, 45, 50, 55, 59, 64],
  dropD: [38, 45, 50, 55, 59, 64],
  halfDown: [39, 44, 49, 54, 58, 63],
  ukulele: [67, 60, 64, 69],
  chromatic: [],
}

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

export const noteName = (midi: number, flats: boolean) => (flats ? FLATS : SHARPS)[((midi % 12) + 12) % 12]
export const noteOctave = (midi: number) => Math.floor(midi / 12) - 1
export const midiToHz = (midi: number, a4: number) => a4 * Math.pow(2, (midi - 69) / 12)
/** Nota MIDI amb decimals. */
export const hzToMidi = (hz: number, a4: number) => 69 + 12 * Math.log2(hz / a4)

export interface Reading {
  /** Corda (índex a l'afinació), o -1 en cromàtic. */
  string: number
  midi: number
  /** Desviació en cents: negatiu = baixa. */
  cents: number
}

/**
 * Nota de referència per a una freqüència: la corda fixada, o la més propera (o el semitò, en
 * cromàtic).
 */
export function readPitch(hz: number, tuning: TuningId, a4: number, fixed: number | null): Reading {
  const m = hzToMidi(hz, a4)
  const strings = TUNINGS[tuning]
  let string = -1
  let midi = Math.round(m)
  if (strings.length) {
    string = fixed ?? 0
    if (fixed === null) {
      strings.forEach((s, i) => {
        if (Math.abs(s - m) < Math.abs(strings[string] - m)) string = i
      })
    }
    midi = strings[string]
  }
  return { string, midi, cents: (m - midi) * 100 }
}
