"use client"
/**
 * PlayerProvider — estat i accions del reproductor «Toca-la» d'una cançó.
 *
 * Store Zustand PER INSTÀNCIA (createStore dins un context, no global): al visor de cançoners es
 * tornarà a crear a cada cançó (amb `key`). El controlador (src/lib/player/controller.ts) es
 * carrega amb import() dinàmic el primer cop que es prem «Toca-la»; l'AudioContext es crea abans,
 * dins el clic. La posició no viu al store (canvia a cada frame): qui la necessita es subscriu a
 * `usePlayerFrame`, que la llegeix del controlador amb requestAnimationFrame.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react"
import { createStore, type StoreApi } from "zustand/vanilla"
import { useStore } from "zustand"
import { useToastStore } from "@/hooks/useToasts"
import { getT } from "@/lib/i18n"
import { createUnlockedAudioContext } from "@/lib/player/audioUnlock"
import type { ControllerState, PlayerController } from "@/lib/player/controller"
import { DEFAULT_MIX, type Mix, type PlayerTab } from "@/lib/player/options"
import { getPreferences, setPreferences } from "@/lib/preferences/client"
import { useWakeLock } from "@/hooks/useWakeLock"
import { estimateSongMs, timelineScrollMs } from "@/lib/player/autoscroll"
import type { ReaderControls } from "@/components/songs/useReaderControls"
import { indexAt } from "@/lib/player/timeline"
import { sectionLoop, type LoopRange } from "@/lib/player/loop"
import { applyArrangement } from "@/lib/arrangement/apply"
import type { QuickArrangement } from "@/lib/schemas/arrangement"

export interface PlayerSong {
  id: number
  /** Content de la BD (noms de les seccions). */
  content: string
  youtubeId: string | null
  capo: number
  /** Estil fixat per l'admin (`songs.rhythm`). */
  rhythm: string | null
  /** Arranjament ràpid del cançoner (§22): sona i es veu l'arranjament. */
  arrangement?: QuickArrangement | null
  /** Durada de l'àudio analitzat, si n'hi ha (velocitat de l'autoscroll). */
  durationS?: number | null
}

/** L'autoscroll del lector (useReaderControls), que es maneja des del reproductor. */
type ReaderScroll = Pick<
  ReaderControls,
  "autoscroll" | "toggleAutoscroll" | "stopAutoscroll" | "scrollSpeed" | "setScrollSpeed" | "setSongMs"
>

export interface PlayerUiState extends ControllerState {
  open: boolean
  /** Pestanya «Autoscroll»: no sona res i el play fa baixar la lletra. */
  scroll: boolean
  /** La cançó es pot sentir (té sincronització); si no, només hi ha l'autoscroll. */
  syncable: boolean
  /** El cos de la cançó segueix la línia que sona (s'atura si l'usuari fa scroll). */
  following: boolean
  /** Miniatura del vídeo plegada (pantalles estretes). */
  videoCollapsed: boolean
  /** Full d'ajustos obert (pantalles estretes). */
  settingsOpen: boolean
  /** Mescla de l'acompanyament (mode sol). */
  mix: Mix
  /** Tros que es repeteix. */
  loop: LoopRange | null
  /** Estil fixat ara mateix a la BD (pot canviar si l'admin el fixa des del panell). */
  fixedStyle: string | null
}

export interface PlayerActions {
  start: () => void
  close: () => void
  toggle: () => void
  /** Atura el que soni o l'autoscroll. */
  pause: () => void
  seek: (ms: number) => void
  setLoop: (l: LoopRange | null) => void
  /** Repeteix la secció que sona o, si ja es repeteix un tros, deixa de fer-ho. */
  toggleLoop: () => void
  setTab: (t: PlayerTab) => void
  setStyle: (s: string) => void
  setMix: (m: Partial<Mix>) => void
  setRate: (r: number) => void
  setFollowing: (f: boolean) => void
  setVideoCollapsed: (c: boolean) => void
  setSettingsOpen: (o: boolean) => void
  setVideoElement: (el: HTMLElement | null) => void
  /** Admin: desa l'estil actual (o null) com a `songs.rhythm`. */
  fixStyle: (style: string | null) => Promise<void>
  /** Salta a la secció anterior (-1) o següent (+1). */
  stepSection: (dir: -1 | 1) => void
  now: () => number
  prefetch: () => void
}

interface PlayerContextValue {
  store: StoreApi<PlayerUiState>
  actions: PlayerActions
  subscribeFrame: (cb: (t: number) => void) => () => void
  song: PlayerSong
  reader: ReaderScroll
  /** El que es veu: el content, o el content arranjat (noms de les seccions de la cronologia). */
  displayContent: string
  semitones: number
  flats: boolean
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

/** Clicar l'inici del tros que es repeteix pot caure una mica abans: encara hi és. */
const LOOP_EDGE_MS = 400

const loadController = () => import("@/lib/player/controller")

function initialState(song: PlayerSong): PlayerUiState {
  return {
    open: false,
    scroll: false,
    syncable: false,
    status: "loading",
    error: null,
    mode: song.youtubeId ? "video" : "solo",
    playing: false,
    videoOk: Boolean(song.youtubeId),
    style: "pop",
    styleSource: "default",
    detected: null,
    styles: [],
    tracks: [],
    soundsLoading: false,
    rate: 1,
    timeline: null,
    unsynced: 0,
    following: true,
    videoCollapsed: false,
    settingsOpen: false,
    mix: { ...DEFAULT_MIX },
    loop: null,
    fixedStyle: song.rhythm,
  }
}

export function PlayerProvider({
  song,
  semitones,
  flats,
  syncable,
  reader,
  children,
}: {
  song: PlayerSong
  semitones: number
  flats: boolean
  /** La cançó té sincronització i aquest usuari la pot fer servir (`usePlayerAllowed`). */
  syncable: boolean
  reader: ReaderScroll
  children: ReactNode
}) {
  const storeRef = useRef<StoreApi<PlayerUiState> | null>(null)
  if (!storeRef.current) storeRef.current = createStore<PlayerUiState>(() => initialState(song))
  const store = storeRef.current
  const ctrlRef = useRef<PlayerController | null>(null)
  const videoElRef = useRef<HTMLElement | null>(null)
  const frameSubs = useRef(new Set<(t: number) => void>())
  const semitonesRef = useRef(semitones)
  const readerRef = useRef(reader)
  readerRef.current = reader
  const syncableRef = useRef(syncable)
  syncableRef.current = syncable

  // La transposició de la vista arriba al controlador (en mode sol, canvia el to de la guitarra)
  useEffect(() => {
    semitonesRef.current = semitones
    ctrlRef.current?.setSemitones(semitones)
  }, [semitones])

  const subscribeFrame = useCallback((cb: (t: number) => void) => {
    frameSubs.current.add(cb)
    return () => {
      frameSubs.current.delete(cb)
    }
  }, [])

  const open = useStore(store, (s) => s.open)

  // Una altra cançó (visor de cançoners: el mateix provider per a totes): s'apaga i es reinicia
  const songKey = `${song.id}|${song.arrangement ? JSON.stringify(song.arrangement) : ""}`
  const lastSongKey = useRef(songKey)
  useEffect(() => {
    if (lastSongKey.current === songKey) return
    lastSongKey.current = songKey
    ctrlRef.current?.destroy()
    ctrlRef.current = null
    store.setState(initialState(song))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songKey])

  // Un sol bucle de frames per a tots els subscriptors, només amb el reproductor obert
  useEffect(() => {
    if (!open) return
    let raf = 0
    const loop = () => {
      const c = ctrlRef.current
      if (c) {
        const t = c.now()
        for (const cb of frameSubs.current) cb(t)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [open])

  // Mentre sona o baixa la lletra, la pantalla no s'apaga
  const playing = useStore(store, (s) => s.open && !s.scroll && s.playing)
  useWakeLock(playing || (open && reader.autoscroll))

  // En desmuntar la pàgina, s'apaga tot
  useEffect(
    () => () => {
      ctrlRef.current?.destroy()
      ctrlRef.current = null
    },
    [],
  )

  const actions = useMemo<PlayerActions>(() => {
    const set = (patch: Partial<PlayerUiState>) => store.setState(patch)

    const start = () => {
      const c = ctrlRef.current
      if (c) {
        c.toggle()
        return
      }
      if (store.getState().open) return
      if (!syncableRef.current) {
        set({ open: true, scroll: true, syncable: false })
        readerRef.current.toggleAutoscroll()
        return
      }
      // Dins el clic: el context d'àudio i el desbloqueig d'iOS
      const ctx = createUnlockedAudioContext()
      const savedMix = getPreferences().mix
      // ?estil=<id>: per provar un estil (l'enllaç de l'editor d'estils de l'admin)
      const userStyle = new URLSearchParams(window.location.search).get("estil")
      set({ open: true, scroll: false, syncable: true, status: "loading", error: null, following: true })
      void loadController().then(async ({ PlayerController }) => {
        if (!store.getState().open) {
          void ctx.close()
          return
        }
        const ctrl = new PlayerController(
          {
            songId: song.id,
            youtubeId: song.youtubeId,
            capo: song.capo,
            content: song.content,
            fixedStyle: store.getState().fixedStyle,
            userStyle,
            arrangement: song.arrangement ? { content: song.content, qa: song.arrangement } : null,
            onChange: set,
          },
          ctx,
        )
        ctrl.restoreMix(savedMix)
        ctrl.setSemitones(semitonesRef.current)
        ctrl.setSuspended(store.getState().scroll)
        ctrlRef.current = ctrl
        set({ mix: ctrl.getMix() })
        if (videoElRef.current) await ctrl.setVideoElement(videoElRef.current)
        await ctrl.load()
      })
    }

    const setLoop = (loop: LoopRange | null) => {
      ctrlRef.current?.setLoop(loop)
      set(loop ? { loop, following: true } : { loop })
    }

    /** Salta a `ms`. Fora del tros que es repeteix, el desfà. */
    const seek = (ms: number) => {
      const { loop } = store.getState()
      if (loop && ms >= loop.from - LOOP_EDGE_MS && ms < loop.to) ms = Math.max(ms, loop.from)
      else if (loop) setLoop(null)
      ctrlRef.current?.seek(ms)
      set({ following: true })
    }

    return {
      start,
      setLoop,
      toggleLoop: () => {
        const { timeline, loop, scroll } = store.getState()
        if (scroll || !timeline || !ctrlRef.current) return
        setLoop(loop ? null : sectionLoop(timeline, ctrlRef.current.now()))
      },
      close: () => {
        readerRef.current.stopAutoscroll()
        ctrlRef.current?.destroy()
        ctrlRef.current = null
        store.setState({ ...initialState(song), fixedStyle: store.getState().fixedStyle })
      },
      toggle: () => {
        if (store.getState().scroll) readerRef.current.toggleAutoscroll()
        else if (ctrlRef.current) ctrlRef.current.toggle()
        else start()
      },
      pause: () => {
        readerRef.current.stopAutoscroll()
        ctrlRef.current?.pause()
      },
      seek,
      // Canviar de pestanya conserva si estava en marxa o en pausa
      setTab: (tab) => {
        const c = ctrlRef.current
        const { scroll } = store.getState()
        if (tab === "scroll") {
          if (scroll) return
          const wasPlaying = c?.isPlaying() ?? false
          setLoop(null)
          c?.setSuspended(true)
          set({ scroll: true })
          if (wasPlaying) readerRef.current.toggleAutoscroll()
          return
        }
        const wasScrolling = scroll && readerRef.current.autoscroll
        if (scroll) {
          readerRef.current.stopAutoscroll()
          c?.setSuspended(false)
          set({ scroll: false, following: true })
        }
        c?.setMode(tab)
        if (wasScrolling) c?.play()
      },
      setStyle: (s) => ctrlRef.current?.setStyle(s),
      setMix: (m) => {
        const c = ctrlRef.current
        if (!c) return
        c.setMix(m)
        set({ mix: c.getMix() })
        setPreferences({ mix: c.getMix() })
      },
      setRate: (r) => ctrlRef.current?.setRate(r),
      setFollowing: (f) => set({ following: f }),
      setVideoCollapsed: (c) => set({ videoCollapsed: c }),
      setSettingsOpen: (o) => set({ settingsOpen: o }),
      setVideoElement: (el) => {
        videoElRef.current = el
        void ctrlRef.current?.setVideoElement(el)
      },
      fixStyle: async (style) => {
        const t = getT()
        const res = await fetch(`/api/admin/songs/${song.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rhythm: style }),
        })
        if (!res.ok) {
          useToastStore.getState().show(t.common.errors.errorGuardar, { type: "error" })
          return
        }
        set({ fixedStyle: style, styleSource: style ? "fixed" : store.getState().styleSource })
        useToastStore.getState().show(t.public.player.fixaRitmeFet)
      },
      stepSection: (dir) => {
        const c = ctrlRef.current
        const tl = store.getState().timeline
        if (!c || !tl || tl.sections.length === 0 || store.getState().scroll) return
        const now = c.now()
        const i = indexAt(tl.sections.map((s) => ({ t: s.start })), now + 300)
        // Enrere: si fa poc que ha començat la secció, a l'anterior; si no, al seu inici
        let target = i + dir
        if (dir === -1 && i >= 0 && now - tl.sections[i].start > 2000) target = i
        target = Math.min(Math.max(target, 0), tl.sections.length - 1)
        seek(tl.sections[target].start)
      },
      now: () => ctrlRef.current?.now() ?? 0,
      prefetch: () => {
        if (syncableRef.current) void loadController()
      },
    }
  }, [store, song])

  // Mentre es reporta un error (body.report-active, PublicSongCard), la reproducció s'atura
  useEffect(() => {
    if (!open) return
    const body = document.body
    const mo = new MutationObserver(() => {
      if (body.classList.contains("report-active") && ctrlRef.current?.isPlaying()) ctrlRef.current.pause()
    })
    mo.observe(body, { attributes: true, attributeFilter: ["class"] })
    return () => mo.disconnect()
  }, [open])

  // Teclat: Espai (play/pausa), L (repeteix la secció) i Maj+fletxes (secció), només amb el reproductor obert
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return
      if (e.key === " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        actions.toggle()
      } else if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault()
        actions.stepSection(e.key === "ArrowLeft" ? -1 : 1)
      } else if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        actions.toggleLoop()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, actions])

  const displayContent = useMemo(() => applyArrangement(song.content, song.arrangement), [song.content, song.arrangement])

  // Velocitat «Normal» de l'autoscroll: el temps real de la lletra, o el millor que se'n sap
  const timeline = useStore(store, (s) => s.timeline)
  const { setSongMs } = reader
  useEffect(() => {
    const known = timeline ? timelineScrollMs(timeline) : null
    setSongMs(known ?? (song.durationS ? song.durationS * 1000 : estimateSongMs(displayContent)))
  }, [timeline, song.durationS, displayContent, setSongMs])

  const value = useMemo<PlayerContextValue>(
    () => ({ store, actions, subscribeFrame, song, reader, displayContent, semitones, flats }),
    [store, actions, subscribeFrame, song, reader, displayContent, semitones, flats],
  )

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}

function usePlayerContext(): PlayerContextValue {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error("usePlayer fora de PlayerProvider")
  return ctx
}

/** Selector fi sobre l'estat del reproductor. */
export function usePlayer<T>(selector: (s: PlayerUiState) => T): T {
  return useStore(usePlayerContext().store, selector)
}

/** Autoscroll del lector (velocitat i si està en marxa). */
export function usePlayerScroll(): ReaderScroll {
  return usePlayerContext().reader
}

/** S'està reproduint: sona o, a la pestanya «Autoscroll», baixa la lletra. */
export function useIsPlaying(): boolean {
  const { store, reader } = usePlayerContext()
  return useStore(store, (s) => (s.scroll ? reader.autoscroll : s.playing))
}

export function usePlayerActions(): PlayerActions {
  return usePlayerContext().actions
}

export function usePlayerView(): { song: PlayerSong; displayContent: string; semitones: number; flats: boolean } {
  const { song, displayContent, semitones, flats } = usePlayerContext()
  return { song, displayContent, semitones, flats }
}

/** `cb(t)` a cada frame mentre el reproductor és obert (t = ms de l'àudio original). */
export function usePlayerFrame(cb: (t: number) => void) {
  const { subscribeFrame } = usePlayerContext()
  const cbRef = useRef(cb)
  cbRef.current = cb
  useEffect(() => subscribeFrame((t) => cbRef.current(t)), [subscribeFrame])
}
