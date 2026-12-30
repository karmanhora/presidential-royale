// Adapted from affectUI Dialog (clean) — Free, MIT License.
// Registry: https://www.affectui.com/r/dialog-clean.json (license: https://opensource.org/licenses/MIT).
// Docs and source read through the affectUI MCP and registry.
// Kept: native <dialog> + showModal(), data-autofocus, cancel handling, backdrop press start/end, scroll lock.
// Restyled completely to this project's cream card tokens. Removed: trigger, AlertDialog, contained mode, size presets,
// phone sheet layout, leaving transition, and all injected affectUI CSS.
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from "react";
import { CONTROL_LEGEND } from "../data/controls";
import type { Team } from "../data/roster";
import { playSfx } from "../game/audio/audio";
import { mapOption } from "../game/maps/options";
import { KNOCKOUTS_TO_WIN, KNOCKOUT_VOTES, SCORE_TARGET } from "../game/feel";
import {
  QUALITY_DETAIL,
  QUALITY_LABEL,
  type GameSettings,
  type Quality,
} from "../state/settings";
import { ArrowLeftIcon, CloseIcon } from "./Icons";

interface PauseMenuProps {
  open: boolean;
  team: Team;
  /** Active arena name and its how-to lines (default to Maple Heights). */
  mapName?: string;
  howtoIntro?: string;
  padNames?: string;
  settings: GameSettings;
  onResume: () => void;
  onQuit: () => void;
  onSettingsChange: (next: GameSettings) => void;
}

type View = "pause" | "howto";
const QUALITIES: readonly Quality[] = ["low", "medium", "high"];
// Defaults come from the single map text table so the fallback copy cannot drift from the arena.
const MAPLE_OPTION = mapOption("maple-heights");

export function PauseMenu({
  open,
  team,
  mapName = MAPLE_OPTION.name,
  howtoIntro = MAPLE_OPTION.howtoIntro,
  padNames = MAPLE_OPTION.padNames,
  settings,
  onResume,
  onQuit,
  onSettingsChange,
}: PauseMenuProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const downOnBackdrop = useRef(false);
  const [view, setView] = useState<View>("pause");

  // Open/close the native dialog. showModal() puts it in the top layer and makes the arena inert.
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      setView("pause");
      if (!el.open) el.showModal();
      document.documentElement.classList.add("has-modal");
    } else if (el.open) {
      el.close();
      document.documentElement.classList.remove("has-modal");
    }
    return () => {
      document.documentElement.classList.remove("has-modal");
    };
  }, [open]);

  // Move focus to the active view's first control whenever the view changes while open.
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !open) return;
    const target =
      el.querySelector<HTMLElement>("[data-autofocus]") ??
      el.querySelector<HTMLElement>(".pause-card");
    target?.focus({ preventScroll: true });
  }, [open, view]);

  const dismiss = () => {
    if (view === "howto") setView("pause");
    else onResume();
  };

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    dismiss();
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDialogElement>) => {
    downOnBackdrop.current = event.target === event.currentTarget;
  };

  const onClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    const hit = downOnBackdrop.current && event.target === event.currentTarget;
    downOnBackdrop.current = false;
    if (hit) dismiss();
  };

  return (
    <dialog
      ref={dialogRef}
      className="pause-dialog"
      aria-labelledby="pause-title"
      aria-describedby={view === "pause" ? "pause-desc" : undefined}
      onCancel={handleCancel}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <div className={`pause-card team-${team}`} tabIndex={-1}>
        {view === "pause" ? (
          <>
            <header className="pause-head">
              <div>
                <h2 id="pause-title" className="pause-title">
                  Paused
                </h2>
                <p id="pause-desc" className="pause-desc">
                  {mapName} can wait. The match clock is frozen.
                </p>
              </div>
              <button
                type="button"
                className="pause-close"
                aria-label="Resume game"
                onClick={onResume}
              >
                <CloseIcon />
              </button>
            </header>

            <div className="pause-grid">
              <div className="pause-actions" aria-label="Pause actions">
                <button
                  type="button"
                  className="pause-btn pause-btn--primary"
                  data-autofocus
                  onClick={onResume}
                >
                  <span>Resume</span>
                  <kbd className="keycap keycap--onink">ESC</kbd>
                </button>
                <button
                  type="button"
                  className="pause-btn"
                  onClick={() => {
                    playSfx("uiSelect");
                    setView("howto");
                  }}
                >
                  How to play
                </button>
                <button
                  type="button"
                  className="pause-btn pause-btn--quiet"
                  onClick={() => {
                    playSfx("uiSelect");
                    onQuit();
                  }}
                >
                  Quit to loadout
                </button>
                <p className="pause-note">
                  5v5 match: you and 4 allied bots vs 5 rival bots. First to {SCORE_TARGET} electoral votes ({KNOCKOUTS_TO_WIN} knockouts) takes {mapName}.
                </p>
              </div>

              <div className="pause-settings" role="group" aria-labelledby="settings-title">
                <h3 id="settings-title" className="pause-subtitle">
                  Settings
                </h3>

                <div className="setting-row">
                  <div className="setting-label-row">
                    <label htmlFor="pause-sensitivity">Mouse sensitivity</label>
                    <output htmlFor="pause-sensitivity" className="setting-value">
                      {settings.sensitivity.toFixed(2)}×
                    </output>
                  </div>
                  <input
                    id="pause-sensitivity"
                    name="sensitivity"
                    className="setting-range"
                    type="range"
                    autoComplete="off"
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    value={settings.sensitivity}
                    onChange={(event) => {
                      playSfx("uiSlider");
                      onSettingsChange({ ...settings, sensitivity: Number(event.target.value) });
                    }}
                  />
                </div>

                <div className="setting-row">
                  <div className="setting-label-row">
                    <label htmlFor="pause-fov">Field of view</label>
                    <output htmlFor="pause-fov" className="setting-value">
                      {settings.fov}°
                    </output>
                  </div>
                  <input
                    id="pause-fov"
                    name="fov"
                    className="setting-range"
                    type="range"
                    autoComplete="off"
                    min={65}
                    max={100}
                    step={1}
                    value={settings.fov}
                    onChange={(event) => {
                      playSfx("uiSlider");
                      onSettingsChange({ ...settings, fov: Number(event.target.value) });
                    }}
                  />
                </div>

                <div className="setting-row">
                  <div className="setting-label-row">
                    <span id="quality-label" className="setting-label">
                      Graphics quality
                    </span>
                  </div>
                  <div className="quality-options" role="group" aria-labelledby="quality-label">
                    {QUALITIES.map((quality) => (
                      <button
                        key={quality}
                        type="button"
                        className={`quality-option${settings.quality === quality ? " is-selected" : ""}`}
                        aria-pressed={settings.quality === quality}
                        onClick={() => {
                          playSfx("uiSelect");
                          onSettingsChange({ ...settings, quality });
                        }}
                      >
                        {QUALITY_LABEL[quality]}
                      </button>
                    ))}
                  </div>
                  <p className="setting-note" id="quality-detail">
                    {QUALITY_DETAIL[settings.quality]}
                  </p>
                </div>

                <div className="setting-row">
                  <div className="setting-label-row">
                    <label htmlFor="pause-volume">Master volume</label>
                    <output htmlFor="pause-volume" className="setting-value setting-value--quiet">
                      {settings.volume}%
                    </output>
                  </div>
                  <input
                    id="pause-volume"
                    name="volume"
                    className="setting-range"
                    type="range"
                    autoComplete="off"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.volume}
                    aria-describedby="volume-note"
                    onChange={(event) => {
                      playSfx("uiSlider");
                      onSettingsChange({ ...settings, volume: Number(event.target.value) });
                    }}
                  />
                  <p className="setting-note" id="volume-note">
                    Master volume for all game audio. Saved with your settings.
                  </p>
                </div>

                <div className="setting-row">
                  <div className="setting-label-row">
                    <span id="mute-label" className="setting-label">
                      Mute all sound
                    </span>
                    <output className="setting-value setting-value--quiet">
                      {settings.muted ? "On" : "Off"}
                    </output>
                  </div>
                  <div className="quality-options" role="group" aria-labelledby="mute-label">
                    {([false, true] as const).map((muted) => (
                      <button
                        key={String(muted)}
                        type="button"
                        className={`quality-option${settings.muted === muted ? " is-selected" : ""}`}
                        aria-pressed={settings.muted === muted}
                        onClick={() => {
                          playSfx("uiSelect");
                          onSettingsChange({ ...settings, muted });
                        }}
                      >
                        {muted ? "Muted" : "Sound on"}
                      </button>
                    ))}
                  </div>
                  <p className="setting-note">
                    Silences all sound effects and ambience.
                  </p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <header className="pause-head">
              <div>
                <h2 id="pause-title" className="pause-title">
                  How to play
                </h2>
                <p id="pause-desc" className="pause-desc">
                  {howtoIntro} You lead 4 allied bots against 5 rival candidates with random weapons.
                  Each knockout is {KNOCKOUT_VOTES} electoral votes. First to {SCORE_TARGET} ({KNOCKOUTS_TO_WIN} knockouts) takes the match; if the clock runs out the leader wins, and a tie goes to sudden death.
                </p>
              </div>
              <button
                type="button"
                className="pause-close"
                aria-label="Back to pause menu"
                onClick={() => {
                  playSfx("uiSelect");
                  setView("pause");
                }}
              >
                <CloseIcon />
              </button>
            </header>

            <div className="howto-grid">
              <dl className="howto-controls">
                {CONTROL_LEGEND.map((control) => (
                  <div className="howto-row" key={control.keys}>
                    <dt>
                      <kbd className="keycap">{control.keys}</kbd>
                      <span>{control.action}</span>
                    </dt>
                    <dd>{control.detail}</dd>
                  </div>
                ))}
              </dl>
              <aside className="howto-notes" aria-label="Field test notes">
                <h3 className="pause-subtitle">Field test notes</h3>
                <p>
                  Rival bots flash and burst confetti when knocked out, then respawn at their HQ
                  after 3 seconds. There is no blood in this game.
                </p>
                <p>
                  Clicking Resume asks the browser for pointer lock again. That click never fires
                  your weapon.
                </p>
                <p>
                  Walk over a glowing pad at the {padNames} to load a meme item.
                  Press F to use it and T to open the emote wheel. All sound is synthesized in the browser; the
                  volume and mute controls are in Settings.
                </p>
                <p>
                  Escape releases the mouse and pauses. Arrow keys rotate the loadout figure if
                  dragging is awkward.
                </p>
              </aside>
            </div>

            <div className="howto-foot">
              <button
                type="button"
                className="pause-btn pause-btn--primary howto-back"
                data-autofocus
                onClick={() => {
                  playSfx("uiSelect");
                  setView("pause");
                }}
              >
                <ArrowLeftIcon />
                <span>Back to pause</span>
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
