/**
 * src/lib/tuner/__tests__/tuner.test.ts — Afinador: detecció amb cordes sintètiques i cordes de cada afinació.
 * Execució: npx tsx src/lib/tuner/__tests__/tuner.test.ts
 */

import { detectPitch } from "../pitch.js"
import { TUNINGS, midiToHz, noteName, readPitch } from "../tunings.js"

let failed = false
function check(ok: boolean, label: string) {
  if (ok) return
  failed = true
  console.error(`  FALLA: ${label}`)
}

let seed = 1
const noise = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2147483648 - 1)

/** Corda: harmònics amb els nivells donats, una mica inharmònics, que s'apaguen, i soroll. */
function string(hz: number, sr: number, levels: number[], opts: { noise?: number; gain?: number; B?: number } = {}) {
  const { noise: nz = 0.01, gain = 0.2, B = 0.00005 } = opts
  return Float32Array.from({ length: 4096 }, (_, i) => {
    const t = i / sr
    let v = 0
    levels.forEach((l, k) => {
      const n = k + 1
      v += l * Math.exp(-t * n) * Math.sin(2 * Math.PI * hz * n * Math.sqrt(1 + B * n * n) * t + n * 1.3)
    })
    return gain * v + nz * noise()
  })
}

const PROFILES: Record<string, number[]> = {
  plena: [1, 0.6, 0.4, 0.25, 0.15],
  "fonamental fluixa": [0.12, 1, 0.7, 0.5, 0.3],
  "sense fonamental": [0, 1, 0.8, 0.6, 0.3],
}

let worst = 0
for (const sr of [44100, 48000]) {
  for (const [name, levels] of Object.entries(PROFILES)) {
    for (const midi of new Set(Object.values(TUNINGS).flat())) {
      for (const off of [-35, -4, 0, 12]) {
        const hz = midiToHz(midi + off / 100, 440)
        const p = detectPitch(string(hz, sr, levels), sr)
        const err = p ? 1200 * Math.log2(p.hz / hz) : NaN
        if (Math.abs(err) > worst) worst = Math.abs(err)
        check(Math.abs(err) < 3, `${name}, midi ${midi} ${off} cents a ${sr}: ${p ? `${p.hz.toFixed(2)} Hz (${err.toFixed(1)} cents)` : "res"}`)
      }
    }
  }
}
console.log(`Error màxim: ${worst.toFixed(2)} cents`)

check(detectPitch(new Float32Array(4096), 48000) === null, "silenci")
check(detectPitch(Float32Array.from({ length: 4096 }, () => 0.1 * noise()), 48000) === null, "soroll")
check(detectPitch(string(110, 48000, PROFILES.plena, { gain: 0.012, noise: 0.001 }), 48000) !== null, "una corda fluixa")

const r = readPitch(midiToHz(44.7, 440), "standard", 440, null)
check(r.string === 1 && Math.round(r.cents) === -30, "la més propera")
check(readPitch(midiToHz(42, 440), "standard", 440, 0).cents > 199, "corda fixada")
check(readPitch(438, "chromatic", 438, null).midi === 69, "cromàtic amb un altre La")
check(readPitch(midiToHz(38, 440), "dropD", 440, null).string === 0, "Drop D")
check(noteName(63, true) === "Eb" && noteName(63, false) === "D#", "noms")

if (failed) process.exit(1)
console.log("Tots els tests passen.")
