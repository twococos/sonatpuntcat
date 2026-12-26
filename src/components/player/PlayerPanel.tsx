"use client"
/**
 * Disposició del reproductor «Toca-la»:
 *  - `PlayerPanel`: escriptori ample, columna esquerra enganxosa al costat de la targeta (vídeo,
 *    acord que sona amb la tira de compassos, seccions i ajustos).
 *  - Pantalles estretes: el panell deixa només el vídeo, com a miniatura flotant que es pot
 *    plegar (l'iframe no es desmunta mai: plegar-lo no l'atura), i `PlayerStrip` és la fila de
 *    dalt de la barra de controls, amb l'acord, les seccions i un full d'ajustos.
 *  - `PlayerButton`: primer botó de la barra de controls. Obre el reproductor i després fa de
 *    play/pausa, amb el de repetir al costat. En una cançó sense sincronització només hi ha l'autoscroll.
 */

import { useSession } from "next-auth/react"
import { getT } from "@/lib/i18n"
import { IconLoop, IconPause, IconPlay, IconSettings, IconX, IconChevronDown, IconChevronUp } from "@/components/shared/Icons"
import type { PlayerAvailability } from "@/lib/player/options"
import {
  ModeSwitch,
  NowPlaying,
  PlayerMini,
  PlayerSettings,
  ScrollMini,
  ScrollSettings,
  ScrollSpeeds,
  SectionNav,
  StylePicker,
} from "./PlayerParts"
import { useIsPlaying, usePlayer, usePlayerActions } from "./PlayerProvider"

/** La cançó no es pot sentir si la sincronització és dolenta, llevat dels admins (amb avís). */
export function usePlayerAllowed(quality: PlayerAvailability | null): { allowed: boolean; warn: boolean } {
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === "admin"
  if (!quality) return { allowed: false, warn: false }
  if (quality.ok) return { allowed: true, warn: false }
  return { allowed: isAdmin, warn: isAdmin }
}

export function PlayerButton({ syncable }: { syncable: boolean }) {
  const tp = getT().public.player
  const open = usePlayer((s) => s.open)
  const playing = useIsPlaying()
  const loading = usePlayer((s) => s.open && !s.scroll && s.status === "loading")
  const canLoop = usePlayer((s) => !s.scroll && s.timeline !== null)
  const looping = usePlayer((s) => s.loop !== null)
  const actions = usePlayerActions()
  if (!open) {
    return (
      <div className="public-song-bar-group player-bar-group">
        <button
          type="button"
          className="public-song-btn player-start-btn"
          onClick={actions.start}
          onPointerEnter={actions.prefetch}
          onFocus={actions.prefetch}
          aria-label={syncable ? tp.tocala : tp.modeScroll}
          title={syncable ? tp.tocalaTitle : tp.autoscrollTitle}
        >
          <IconPlay />
        </button>
      </div>
    )
  }
  return (
    <div className="public-song-bar-group player-bar-group">
      <button
        type="button"
        className={`public-song-btn player-toggle-btn${playing ? " is-playing" : ""}`}
        onClick={actions.toggle}
        disabled={loading}
        aria-label={playing ? tp.pausa : tp.play}
        title={playing ? tp.pausa : tp.play}
      >
        {playing ? <IconPause /> : <IconPlay />}
      </button>
      {canLoop && (
        <button
          type="button"
          className={`public-song-btn player-loop-btn${looping ? " is-active" : ""}`}
          onClick={actions.toggleLoop}
          aria-pressed={looping}
          aria-label={looping ? tp.repeteixAtura : tp.repeteix}
          title={looping ? tp.repeteixAtura : tp.repeteix}
        >
          <IconLoop />
        </button>
      )}
    </div>
  )
}

function StatusLine() {
  const tp = getT().public.player
  const status = usePlayer((s) => s.status)
  const error = usePlayer((s) => s.error)
  const unsynced = usePlayer((s) => s.unsynced)
  if (status === "loading") return <p className="player-status">{tp.carregant}</p>
  if (error === "load") return <p className="player-status is-error">{tp.errorCarrega}</p>
  if (error === "video") return <p className="player-status">{tp.errorVideo}</p>
  if (unsynced > 0) return <p className="player-status">{tp.senseSincronia(unsynced)}</p>
  return null
}

function FollowButton({ compact = false }: { compact?: boolean }) {
  const tp = getT().public.player
  const following = usePlayer((s) => s.following)
  const actions = usePlayerActions()
  if (following) return null
  return (
    <button
      type="button"
      className={`player-follow-btn${compact ? " is-compact" : ""}`}
      onClick={() => actions.setFollowing(true)}
    >
      {tp.tornaALaLinia}
    </button>
  )
}

/**
 * `folded` / `onFold` (visor de cançoners, escriptori): el panell es plega cap avall i en queda
 * `PlayerMini`. El vídeo no es desmunta (continua sonant), només s'amaga.
 */
export function PlayerPanel({
  warn,
  folded = false,
  onFold,
}: {
  warn: boolean
  folded?: boolean
  onFold?: () => void
}) {
  const tp = getT().public.player
  const mode = usePlayer((s) => s.mode)
  const scroll = usePlayer((s) => s.scroll)
  const syncable = usePlayer((s) => s.syncable)
  const videoOk = usePlayer((s) => s.videoOk)
  const collapsed = usePlayer((s) => s.videoCollapsed)
  const actions = usePlayerActions()
  const showVideo = mode === "video" && videoOk && !scroll

  return (
    <aside className={`player-panel${folded ? " is-folded" : ""}`} aria-label={tp.titol}>
      <div className="player-panel-head">
        <span className="player-title">{syncable ? tp.titol : tp.modeScroll}</span>
        <span className="player-panel-head-actions">
          {onFold && (
            <button
              type="button"
              className="player-icon-btn"
              onClick={onFold}
              aria-expanded={!folded}
              aria-label={folded ? tp.desplega : tp.plega}
              title={folded ? tp.desplega : tp.plega}
            >
              {folded ? <IconChevronUp /> : <IconChevronDown />}
            </button>
          )}
          <button type="button" className="player-icon-btn" onClick={actions.close} aria-label={tp.tancar} title={tp.tancar}>
            <IconX />
          </button>
        </span>
      </div>
      {folded && (scroll ? <ScrollMini /> : <PlayerMini />)}
      <ModeSwitch />
      {syncable && (
        <div className={`player-video-box${showVideo ? "" : " is-hidden"}${collapsed ? " is-collapsed" : ""}`}>
          <div className="player-video" ref={actions.setVideoElement} />
          <button
            type="button"
            className="player-video-toggle"
            onClick={() => actions.setVideoCollapsed(!collapsed)}
            aria-label={collapsed ? tp.videoMostra : tp.videoAmaga}
            title={collapsed ? tp.videoMostra : tp.videoAmaga}
          >
            {collapsed ? <IconChevronUp /> : <IconChevronDown />}
          </button>
        </div>
      )}
      {scroll ? (
        <ScrollSettings />
      ) : (
        <>
          <StatusLine />
          <StylePicker />
          <NowPlaying />
          <SectionNav />
          <FollowButton />
          <PlayerSettings />
        </>
      )}
      {warn && <p className="player-warn">{tp.avisAdmin}</p>}
    </aside>
  )
}

export function PlayerStrip({ warn }: { warn: boolean }) {
  const tp = getT().public.player
  const settingsOpen = usePlayer((s) => s.settingsOpen)
  const scroll = usePlayer((s) => s.scroll)
  const syncable = usePlayer((s) => s.syncable)
  const open = usePlayer((s) => s.open)
  const actions = usePlayerActions()
  if (!open) return null
  return (
    <>
      <div className="player-strip" role="region" aria-label={tp.titol}>
        {scroll ? (
          <ScrollSpeeds />
        ) : (
          <>
            <NowPlaying compact />
            <SectionNav compact />
            <FollowButton compact />
          </>
        )}
        {syncable && (
          <button
            type="button"
            className={`player-icon-btn${settingsOpen ? " is-active" : ""}`}
            onClick={() => actions.setSettingsOpen(!settingsOpen)}
            aria-label={tp.ajustos}
            aria-expanded={settingsOpen}
            title={tp.ajustos}
          >
            <IconSettings />
          </button>
        )}
        <button type="button" className="player-icon-btn" onClick={actions.close} aria-label={tp.tancar} title={tp.tancar}>
          <IconX />
        </button>
      </div>
      {settingsOpen && (
        <div className="player-sheet" role="dialog" aria-label={tp.ajustos}>
          <div className="player-sheet-head">
            <span className="player-title">{tp.ajustos}</span>
            <button type="button" className="player-icon-btn" onClick={() => actions.setSettingsOpen(false)} aria-label={tp.tancar}>
              <IconX />
            </button>
          </div>
          {!scroll && <StatusLine />}
          <ModeSwitch />
          {scroll ? (
            <ScrollSettings />
          ) : (
            <>
              <StylePicker />
              <SectionNav />
              <PlayerSettings />
            </>
          )}
          {warn && <p className="player-warn">{tp.avisAdmin}</p>}
        </div>
      )}
    </>
  )
}
