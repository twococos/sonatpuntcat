"use client"
import { useEffect } from "react"

/**
 * Manté la pantalla encesa mentre `active`. El navegador la deixa anar quan la pestanya s'amaga:
 * es torna a demanar en tornar-hi. Si no ho permet (sense HTTPS, bateria baixa…), no passa res.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return
    let lock: WakeLockSentinel | null = null
    let done = false
    const request = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return
      try {
        const l = await navigator.wakeLock.request("screen")
        if (done) void l.release()
        else lock = l
      } catch {
        // no es pot: la pantalla s'apagarà com sempre
      }
    }
    void request()
    document.addEventListener("visibilitychange", request)
    return () => {
      done = true
      document.removeEventListener("visibilitychange", request)
      void lock?.release().catch(() => {})
    }
  }, [active])
}
