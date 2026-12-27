"use client"
/**
 * TunerDialog — afinador amb el micròfon.
 *
 * El so s'analitza aquí mateix (lib/tuner/pitch.ts) i no surt del navegador. L'anell marca la
 * desviació amb un punt que s'hi mou com amb una molla; quan la nota és a lloc, l'anell es tanca en
 * verd i, si s'hi aguanta, la corda queda feta. El que canvia a cada frame s'escriu directament al
 * DOM; React només pinta els canvis de nota, corda i consell.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { getT } from "@/lib/i18n"
import { IconX } from "@/components/shared/Icons"
import { useWakeLock } from "@/hooks/useWakeLock"
import { setPreferences, usePreferences } from "@/lib/preferences/client"
import { A4_MAX, A4_MIN, TUNING_IDS } from "@/lib/schemas/preferences"
import { detectPitch, rms } from "@/lib/tuner/pitch"
import { TUNINGS, hzToMidi, midiToHz, noteName, noteOctave, readPitch } from "@/lib/tuner/tunings"

const FFT_SIZE = 4096
const DETECT_EVERY_MS = 33
/** Desviació que ja és afinada, i temps que s'ha d'aguantar. */
const IN_TUNE_CENTS = 5
const HOLD_MS = 700
/** Sense cap nota durant aquest temps, l'agulla descansa. */
const IDLE_MS = 1500
/** Un salt més gran que això (semitons) és una altra nota: no es barreja amb l'anterior. */
const NEW_NOTE = 0.8
const TONE_S = 1.6
/** Cents a cada extrem de l'anell, i l'angle on cauen. */
const RANGE_CENTS = 50
const RANGE_DEG = 130

/** `insecure`: sense HTTPS (ni localhost) el navegador no dona el micròfon ni ho pregunta. */
type Mic = "asking" | "on" | "denied" | "missing" | "busy" | "insecure"

const MIC_KEY = "tuner.mic"
/** Per sota d'això no arriba res: ni el soroll de fons d'un micròfon obert. */
const DEAD_RMS = 0.00005
const DEAD_MS = 4000

/** Micròfon triat: és de cada aparell, no va amb les preferències del compte. */
function savedMic(): string {
  try {
    return localStorage.getItem(MIC_KEY) ?? ""
  } catch {
    return ""
  }
}

function micError(e: unknown): Mic {
  const name = e instanceof DOMException ? e.name : ""
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing"
  return name === "NotReadableError" || name === "AbortError" ? "busy" : "denied"
}
type Hint = "idle" | "low" | "high" | "ok"

interface View {
  string: number
  midi: number | null
  hint: Hint
}

const IDLE: View = { string: -1, midi: null, hint: "idle" }

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]

export function TunerDialog({ ctx, flats, onClose }: { ctx: AudioContext; flats: boolean; onClose: () => void }) {
  const t = getT().public.tuner
  const { tuning, a4 } = usePreferences()
  const strings = TUNINGS[tuning]
  const [mic, setMic] = useState<Mic>("asking")
  /** Micròfon triat i intent: canviar-ne qualsevol el torna a demanar. */
  const [source, setSource] = useState(() => ({ id: savedMic(), attempt: 0 }))
  const [mics, setMics] = useState<{ id: string; label: string }[]>([])
  const [currentMic, setCurrentMic] = useState("")
  const [dead, setDead] = useState(false)
  const [view, setView] = useState<View>(IDLE)
  const [fixed, setFixed] = useState<number | null>(null)
  const [done, setDone] = useState<ReadonlySet<number>>(new Set())
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const dialRef = useRef<SVGSVGElement>(null)
  const centsRef = useRef<HTMLSpanElement>(null)
  /** Mentre sona un to de referència no s'escolta: s'afinaria ell mateix. */
  const deafUntil = useRef(0)
  const toneRef = useRef<OscillatorNode | null>(null)
  useWakeLock(true)

  // Micròfon, sense els filtres de veu (que es mengen les cordes)
  useEffect(() => {
    let stream: MediaStream | null = null
    let input: MediaStreamAudioSourceNode | null = null
    let gone = false
    setMic("asking")
    setDead(false)
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMic(window.isSecureContext ? "missing" : "insecure")
        return
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            ...(source.id ? { deviceId: { ideal: source.id } } : {}),
          },
        })
        if (gone) {
          s.getTracks().forEach((x) => x.stop())
          return
        }
        stream = s
        void ctx.resume()
        input = ctx.createMediaStreamSource(s)
        const node = ctx.createAnalyser()
        node.fftSize = FFT_SIZE
        input.connect(node)
        setAnalyser(node)
        setMic("on")
        setCurrentMic(s.getAudioTracks()[0]?.getSettings().deviceId ?? "")
        // Els noms només se saben amb el permís donat
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (gone) return
        setMics(devices.filter((d) => d.kind === "audioinput" && d.label).map((d) => ({ id: d.deviceId, label: d.label })))
      } catch (e) {
        if (!gone) setMic(micError(e))
      }
    }
    // Ajornat: en desenvolupament React munta dos cops, i es demanaria dos cops
    const timer = setTimeout(() => void open(), 0)
    return () => {
      gone = true
      clearTimeout(timer)
      input?.disconnect()
      stream?.getTracks().forEach((x) => x.stop())
      setAnalyser(null)
    }
  }, [ctx, source])

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  // Una altra afinació o un altre La: es torna a començar
  useEffect(() => {
    setDone(new Set())
    setFixed(null)
  }, [tuning, a4])

  // Escolta i animació
  useEffect(() => {
    const dial = dialRef.current
    if (!analyser || !dial) return
    const buf = new Float32Array(analyser.fftSize)
    let raf = 0
    let last = performance.now()
    let detectedAt = 0
    let heardAt = -Infinity
    let recent: number[] = []
    let jump = 0
    let shown: View = IDLE
    let target = 0
    let pos = 0
    let vel = 0
    let hold = 0
    let locked = false
    let level = 0
    let advanceAt = 0
    let aliveAt = last

    const frame = (now: number) => {
      const dt = Math.min(now - last, 50) / 1000
      last = now
      if (now - detectedAt >= DETECT_EVERY_MS) {
        detectedAt = now
        analyser.getFloatTimeDomainData(buf)
        const deaf = now < deafUntil.current
        const loud = rms(buf)
        if (loud > DEAD_RMS) aliveAt = now
        setDead(now - aliveAt > DEAD_MS)
        level = deaf ? 0 : Math.max(Math.min(loud * 12, 1), level * 0.9)
        const p = deaf ? null : detectPitch(buf, ctx.sampleRate)
        if (p) {
          const m = hzToMidi(p.hz, a4)
          if (recent.length && Math.abs(m - median(recent)) > NEW_NOTE) {
            // Una lectura estranya sola no compta; dues seguides, és una altra nota
            if (++jump >= 2) recent = [m]
          } else {
            jump = 0
            recent = [...recent.slice(-4), m]
          }
          if (!jump || recent.length === 1) heardAt = now
          if (jump >= 2) jump = 0
        }
      }

      const hearing = now - heardAt < IDLE_MS && recent.length >= 2
      const fresh = now - heardAt < 150
      let next = IDLE
      if (hearing) {
        const r = readPitch(midiToHz(median(recent), a4), tuning, a4, fixed)
        target = Math.max(Math.min(r.cents, RANGE_CENTS), -RANGE_CENTS)
        const off = Math.abs(r.cents)
        // Un cop dins, una mica més de marge perquè no parpellegi
        const ok = off <= (shown.hint === "ok" && shown.midi === r.midi ? IN_TUNE_CENTS + 2 : IN_TUNE_CENTS)
        next = { string: r.string, midi: r.midi, hint: ok ? "ok" : r.cents < 0 ? "low" : "high" }
        if (centsRef.current) {
          const c = Math.round(r.cents)
          centsRef.current.textContent = Math.abs(c) > 99 ? "" : `${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c)}`
        }
      } else {
        target = 0
        if (now - heardAt >= IDLE_MS) recent = []
        if (centsRef.current) centsRef.current.textContent = ""
      }

      if (next.string !== shown.string || next.midi !== shown.midi || next.hint !== shown.hint) {
        if (next.midi !== shown.midi) {
          hold = 0
          locked = false
        }
        shown = next
        setView(next)
      }

      if (next.hint === "ok") hold = fresh ? Math.min(hold + (dt * 1000) / HOLD_MS, 1) : hold
      else {
        hold = Math.max(hold - dt * 4, 0)
        if (!hold) locked = false
      }
      if (hold >= 1 && !locked) {
        locked = true
        navigator.vibrate?.(25)
        dial.classList.remove("is-locked")
        void dial.getBoundingClientRect() // reinicia l'animació del pols
        dial.classList.add("is-locked")
        const s = next.string
        if (s >= 0) {
          setDone((d) => new Set(d).add(s))
          if (fixed !== null) advanceAt = now + 900
        }
      }
      if (advanceAt && now > advanceAt) {
        advanceAt = 0
        setFixed((f) => (f !== null && f + 1 < strings.length ? f + 1 : null))
      }

      // Molla amb una mica d'esmorteïment de menys: hi arriba viva, sense tremolar
      vel += ((target - pos) * 130 - vel * 17) * dt
      pos += vel * dt
      const deg = (pos / RANGE_CENTS) * RANGE_DEG
      const near = Math.max(1 - Math.abs(pos) / 35, 0)
      dial.style.setProperty("--deg", `${deg.toFixed(2)}deg`)
      dial.style.setProperty("--arc", Math.abs(deg).toFixed(2))
      dial.style.setProperty("--side", deg < 0 ? "-1" : "1")
      dial.style.setProperty("--hue", (8 + near * near * 137).toFixed(0))
      dial.style.setProperty("--hold", hold.toFixed(3))
      dial.style.setProperty("--level", level.toFixed(3))
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [analyser, ctx, tuning, a4, fixed, strings])

  const playTone = useCallback(
    (midi: number) => {
      try {
        toneRef.current?.stop()
      } catch {
        // ja s'havia acabat
      }
      void ctx.resume()
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      // Harmònics que baixen, com una corda polsada: se sent també en altaveus petits
      osc.setPeriodicWave(
        ctx.createPeriodicWave(new Float32Array(7), Float32Array.from([0, 1, 0.55, 0.35, 0.2, 0.12, 0.06])),
      )
      osc.frequency.value = midiToHz(midi, a4)
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.35, now + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, now + TONE_S)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + TONE_S)
      toneRef.current = osc
      deafUntil.current = performance.now() + TONE_S * 1000 + 150
    },
    [a4, ctx],
  )

  const active = fixed ?? view.string
  const note = view.midi ?? (fixed !== null ? strings[fixed] : null)
  const failed = mic !== "on" && mic !== "asking"
  const message =
    mic !== "on"
      ? t.micro[mic]
      : dead
        ? t.microMut
        : view.hint === "idle"
            ? done.size > 0 && done.size === strings.length
              ? t.totes
              : fixed !== null
                ? t.tocaAquesta
                : t.tocaUna
            : view.hint === "ok"
              ? t.afinada
              : view.hint === "low"
                ? t.tensa
                : t.afluixa

  return createPortal(
    <div
      className="tuner-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        className="tuner"
        role="dialog"
        aria-modal="true"
        aria-label={t.titol}
        tabIndex={-1}
        // Espai i les fletxes són del reproductor i del cançoner, que són a sota
        onKeyDown={(e) => {
          if (e.key !== "Escape") e.stopPropagation()
        }}
      >
        <div className="tuner-head">
          <select
            className="tuner-select"
            value={tuning}
            onChange={(e) => setPreferences({ tuning: TUNING_IDS.find((id) => id === e.target.value) })}
            aria-label={t.afinacio}
          >
            {TUNING_IDS.map((id) => (
              <option key={id} value={id}>
                {t.afinacions[id]}
              </option>
            ))}
          </select>
          <button type="button" className="player-icon-btn" onClick={onClose} aria-label={t.tanca} title={t.tanca}>
            <IconX />
          </button>
        </div>

        <div className={`tuner-dial-wrap is-${view.hint}`}>
          <svg ref={dialRef} className="tuner-dial" viewBox="0 0 300 300" aria-hidden="true">
            <circle className="tuner-glow" cx="150" cy="150" r="96" />
            <circle className="tuner-pulse" cx="150" cy="150" r="120" />
            <circle className="tuner-track" cx="150" cy="150" r="120" />
            {[-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50].map((c) => (
              <line
                key={c}
                className={`tuner-tick${c === 0 ? " is-zero" : ""}`}
                x1="150"
                x2="150"
                y1={c === 0 ? 8 : 14}
                y2="20"
                transform={`rotate(${(c / RANGE_CENTS) * RANGE_DEG} 150 150)`}
              />
            ))}
            <circle className="tuner-arc" cx="150" cy="150" r="120" pathLength={360} />
            <circle className="tuner-ring" cx="150" cy="150" r="120" pathLength={360} />
            <g className="tuner-needle">
              <circle cx="150" cy="30" r="11" />
            </g>
          </svg>
          <div className="tuner-note" aria-live="polite">
            {note !== null ? (
              <span key={note} className="tuner-note-name">
                {noteName(note, flats)}
                <sub>{noteOctave(note)}</sub>
              </span>
            ) : (
              <span className="tuner-note-name is-empty">·</span>
            )}
            <span ref={centsRef} className="tuner-cents" aria-hidden="true" />
          </div>
        </div>

        <p className={`tuner-message is-${failed || dead ? "error" : view.hint}`}>{message}</p>
        {failed && mic !== "insecure" && (
          <button type="button" className="tuner-retry" onClick={() => setSource((s) => ({ ...s, attempt: s.attempt + 1 }))}>
            {t.tornaHi}
          </button>
        )}

        {strings.length > 0 && (
          <div className="tuner-strings" role="group" aria-label={t.cordes}>
            {strings.map((m, i) => (
              <button
                key={i}
                type="button"
                className={`tuner-string${i === active ? " is-active" : ""}${done.has(i) ? " is-done" : ""}`}
                aria-pressed={fixed === i}
                onClick={() => {
                  setFixed(i)
                  playTone(m)
                }}
                title={t.escolta(noteName(m, flats))}
                aria-label={`${t.escolta(noteName(m, flats))}${done.has(i) ? ` (${t.feta})` : ""}`}
              >
                {noteName(m, flats)}
              </button>
            ))}
          </div>
        )}

        <div className="tuner-foot">
          {strings.length > 0 && (
            <button type="button" className={`tuner-auto${fixed === null ? " is-on" : ""}`} aria-pressed={fixed === null} onClick={() => setFixed(null)}>
              {t.auto}
            </button>
          )}
          <span className="tuner-a4">
            <button type="button" onClick={() => setPreferences({ a4: a4 - 1 })} disabled={a4 <= A4_MIN} aria-label={t.a4Baixa}>
              −
            </button>
            <button type="button" className="tuner-a4-value" onClick={() => playTone(69)} title={t.escolta(noteName(69, flats))}>
              {t.a4(a4)}
            </button>
            <button type="button" onClick={() => setPreferences({ a4: a4 + 1 })} disabled={a4 >= A4_MAX} aria-label={t.a4Puja}>
              +
            </button>
          </span>
        </div>
        {mics.length > 1 && (
          <select
            className="tuner-mic"
            value={currentMic}
            onChange={(e) => {
              const id = e.target.value
              try {
                localStorage.setItem(MIC_KEY, id)
              } catch {
                // no es recorda
              }
              setSource((s) => ({ ...s, id }))
            }}
            aria-label={t.triaMicro}
            title={t.triaMicro}
          >
            {mics.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>,
    document.body,
  )
}
