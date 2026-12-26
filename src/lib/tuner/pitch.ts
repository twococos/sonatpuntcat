/**
 * src/lib/tuner/pitch.ts — Freqüència fonamental d'un tros d'àudio (pur).
 *
 * Mètode de McLeod: autocorrelació normalitzada (NSDF) i el primer pic prou alt. Mesura el període
 * de l'ona, no el pic de l'espectre: les cordes greus sonen sovint amb la fonamental més fluixa que
 * els harmònics (i el micròfon d'un mòbil encara la retalla més).
 */

export interface Pitch {
  hz: number
  /** 0–1: com de periòdic és el so (una veu o un soroll baixen). */
  clarity: number
}

export const PITCH_MIN_HZ = 55
export const PITCH_MAX_HZ = 1100
/** Per sota d'aquest nivell (RMS) només hi ha soroll de fons. */
const MIN_RMS = 0.003
/** El primer pic que arriba a aquesta fracció del més alt és el del període (els altres, múltiples). */
const PEAK_RATIO = 0.9
const MIN_CLARITY = 0.8

export function rms(x: Float32Array): number {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i] * x[i]
  return Math.sqrt(s / x.length)
}

export function detectPitch(x: Float32Array, sampleRate: number): Pitch | null {
  if (rms(x) < MIN_RMS) return null
  const n = x.length
  const maxLag = Math.min(Math.ceil(sampleRate / PITCH_MIN_HZ), n >> 1)
  const minLag = Math.max(Math.floor(sampleRate / PITCH_MAX_HZ), 2)

  const nsdf = new Float32Array(maxLag + 1)
  let energy = 0
  for (let i = 0; i < n; i++) energy += 2 * x[i] * x[i]
  nsdf[0] = 1
  for (let lag = 1; lag <= maxLag; lag++) {
    energy -= x[lag - 1] * x[lag - 1] + x[n - lag] * x[n - lag]
    let r = 0
    for (let i = 0, end = n - lag; i < end; i++) r += x[i] * x[i + lag]
    nsdf[lag] = energy > 0 ? (2 * r) / energy : 0
  }

  // Un pic per cada tram positiu, després del primer pas per zero
  let lag = 1
  while (lag <= maxLag && nsdf[lag] > 0) lag++
  const peaks: number[] = []
  let best = -1
  for (; lag < maxLag; lag++) {
    if (nsdf[lag] > 0) {
      if (lag >= minLag && nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] > nsdf[lag + 1] && (best < 0 || nsdf[lag] > nsdf[best])) {
        best = lag
      }
    } else if (best >= 0) {
      peaks.push(best)
      best = -1
    }
  }
  if (best >= 0) peaks.push(best)
  if (!peaks.length) return null

  const top = Math.max(...peaks.map((p) => nsdf[p]))
  const p = peaks.find((k) => nsdf[k] >= PEAK_RATIO * top) as number
  // Paràbola pels tres punts del pic: precisió per sota de la mostra
  const [a, b, c] = [nsdf[p - 1], nsdf[p], nsdf[p + 1]]
  const den = a - 2 * b + c
  const shift = den ? (a - c) / (2 * den) : 0
  const clarity = Math.min(b - ((a - c) * shift) / 4, 1)
  return clarity >= MIN_CLARITY ? { hz: sampleRate / (p + shift), clarity } : null
}
