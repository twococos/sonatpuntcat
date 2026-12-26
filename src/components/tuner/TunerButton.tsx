"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { getT } from "@/lib/i18n"
import { IconTuner } from "@/components/shared/Icons"
import { createUnlockedAudioContext } from "@/lib/player/audioUnlock"

const TunerDialog = dynamic(() => import("./TunerDialog").then((m) => m.TunerDialog), { ssr: false })

/** Botó de l'afinador. `onOpen`: aturar el que soni (el micròfon ho sentiria). */
export function TunerButton({ flats, onOpen }: { flats: boolean; onOpen: () => void }) {
  const t = getT().public.tuner
  // El context es crea dins el clic: si no, Safari no deixa sonar els tons de referència
  const ctxRef = useRef<AudioContext | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [ctx, setCtx] = useState<AudioContext | null>(null)

  const close = useCallback(() => {
    void ctxRef.current?.close()
    ctxRef.current = null
    setCtx(null)
    btnRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(
    () => () => {
      void ctxRef.current?.close()
      ctxRef.current = null
    },
    [],
  )

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="public-song-btn public-song-tuner-btn"
        onClick={() => {
          onOpen()
          ctxRef.current = createUnlockedAudioContext()
          setCtx(ctxRef.current)
        }}
        aria-label={t.titol}
        title={t.titol}
        aria-haspopup="dialog"
      >
        <IconTuner />
      </button>
      {ctx && <TunerDialog ctx={ctx} flats={flats} onClose={close} />}
    </>
  )
}
