"use client"
import { useMemo } from "react"
import { getT } from "@/lib/i18n"
import { IconChordsAbove, IconChordsLeft, IconFlat, IconSharp } from "@/components/shared/Icons"
import { SCROLL_SPEEDS } from "@/lib/player/autoscroll"
import { setPreferences, usePreferences } from "@/lib/preferences/client"
import { DEFAULT_PREFERENCES, FONT_MAX, FONT_MIN } from "@/lib/schemas/preferences"
import { chordsLeftHtml } from "@/lib/songs/chordsLeft"
import { ALL_FLATS, ALL_SHARPS, respellContent } from "@/lib/transpose"

/**
 * Preferències de lectura: les mateixes que es trien a la barra de les cançons, amb una mostra.
 * Es desen soles (lib/preferences).
 */
export function PreferencesCard() {
  const t = getT().app.account.preferences
  const speeds = getT().public.player.velocitatsScroll
  const p = usePreferences()
  const sample = useMemo(() => {
    const shown = respellContent(t.mostra, p.flats ? ALL_FLATS : ALL_SHARPS)
    return p.chordsLeft ? chordsLeftHtml(shown, (c) => c) : shown
  }, [t.mostra, p.flats, p.chordsLeft])

  return (
    <div className="account-card account-card-full">
      <h2 className="account-card-title">{t.titol}</h2>
      <p className="account-field-hint account-prefs-hint">{t.descripcio}</p>
      <div className="account-prefs">
        <div>
          <Choice
            label={t.notacio}
            value={p.flats}
            onChange={(flats) => setPreferences({ flats })}
            options={[
              [false, <><IconSharp /> {t.sostinguts}</>],
              [true, <><IconFlat /> {t.bemolls}</>],
            ]}
          />
          <Choice
            label={t.acords}
            value={p.chordsLeft}
            onChange={(chordsLeft) => setPreferences({ chordsLeft })}
            options={[
              [false, <><IconChordsAbove /> {t.aSobre}</>],
              [true, <><IconChordsLeft /> {t.aLEsquerra}</>],
            ]}
          />
          <div className="account-field">
            <label htmlFor="pref-font">
              {t.mida} <strong>{p.fontSize}</strong>
            </label>
            <input
              id="pref-font"
              type="range"
              min={FONT_MIN}
              max={FONT_MAX}
              value={p.fontSize}
              onChange={(e) => setPreferences({ fontSize: Number(e.target.value) })}
            />
          </div>
          <div className="account-field">
            <label htmlFor="pref-scroll">{t.autoscroll}</label>
            <select
              id="pref-scroll"
              className="player-select"
              value={p.scrollSpeed}
              onChange={(e) => setPreferences({ scrollSpeed: SCROLL_SPEEDS.find((s) => s === e.target.value) })}
            >
              {SCROLL_SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {speeds[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="account-prefs-sample song" data-style="classic" aria-label={t.mostraLabel}>
          <div
            className={`song-body${p.chordsLeft ? " is-chords-left" : ""}`}
            style={{ fontSize: p.fontSize }}
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: sample }}
          />
        </div>
      </div>
      <div className="account-actions">
        <button type="button" className="player-link-btn" onClick={() => setPreferences(DEFAULT_PREFERENCES)}>
          {t.restaura}
        </button>
      </div>
    </div>
  )
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: boolean
  options: [boolean, React.ReactNode][]
  onChange: (v: boolean) => void
}) {
  return (
    <div className="account-field" role="radiogroup" aria-label={label}>
      <span className="account-prefs-label">{label}</span>
      <div className="account-prefs-choice">
        {options.map(([v, content]) => (
          <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>
            {content}
          </button>
        ))}
      </div>
    </div>
  )
}
