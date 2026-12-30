import type { CSSProperties } from "react";
import { FEEL } from "../game/feel";

/**
 * Run 2.13: Ronald Grump's "The Rally King" cinematic overlay.
 * Letterbox bars turn the 16:9 canvas into a widescreen frame; the live canvas behind shows
 * the front-orbit camera, the crown drop, the HUGE! sign and confetti. Skip with the button
 * or with Space / Enter / Esc.
 */

interface CinematicProps {
  /** Seconds left on the cinematic clock (from the HUD snapshot). */
  seconds: number;
  /** Full cinematic length in seconds. */
  total: number;
  onSkip?: () => void;
}

export function Cinematic({ seconds, total, onSkip }: CinematicProps) {
  const c = FEEL.cinematic.grumpRally;
  const ratio = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  const style = { "--cine-bar": `${c.letterboxPct}vh` } as CSSProperties;
  return (
    <section className="cinematic" role="dialog" aria-label="Special cinematic" data-testid="cinematic" style={style}>
      <div className="cinematic-bar cinematic-bar--top">
        <span className="cinematic-live">
          <span className="cinematic-live-dot" aria-hidden="true" />
          Live · Public Opinion Special
        </span>
        <span className="cinematic-skip">
          <button type="button" className="cinematic-skip-btn" onClick={onSkip} data-testid="skip-cinematic">
            Skip ▸
          </button>
          <span className="cinematic-hint">Space / Enter / Esc</span>
        </span>
      </div>
      <div className="cinematic-frame" aria-hidden="true" />
      <div className="cinematic-bar cinematic-bar--bottom">
        <div className="cinematic-caption">
          <span className="cinematic-kicker">{c.kicker}</span>
          <h2 className="cinematic-title">{c.title}</h2>
          <p className="cinematic-sub">{c.subtitle}</p>
        </div>
        <div className="cinematic-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
      </div>
    </section>
  );
}
