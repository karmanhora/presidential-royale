import { useSyncExternalStore, type CSSProperties } from "react";
import type { DistrictZone } from "../game/map";
import {
  CARDS_GAG_SCORES,
  PHONE_GAG_LINES,
  SPLIT_GAG_LABEL,
} from "../game/meme";
import { FEEL } from "../game/feel";
import { matchResultSummary } from "../game/results";
import {
  getDamageSnapshot,
  getHitSnapshot,
  getHudSnapshot,
  getKnockoutPulse,
  subscribeDamage,
  subscribeHits,
  subscribeHud,
  subscribeKnockoutPulse,
  type HudSnapshot,
} from "../state/hudStore";
import { EmoteWheel, LevelUpOverlay, MatchPayout } from "./MetaHud";
import { FaceOff } from "./FaceOff";
import { Cinematic } from "./Cinematic";
import { ResultsTicket } from "./ResultsTicket";

interface HudProps {
  /** Run 2.0: Play Again on the win/lose screen. */
  onPlayAgain: () => void;
  /** Run 2.8: Return to Lobby on the results screen. */
  onReturnToLobby: () => void;
  /** Run 2.13: skip the face-off intro (same as Space, Enter or Esc). */
  onSkipIntro?: () => void;
  /** Run 2.13: skip the ultimate cinematic. */
  onSkipCinematic?: () => void;
  /** Run 2.14: pause state, so the intro clock and 3D scene freeze together behind the pause card. */
  paused?: boolean;
}

function DistrictPills({ zones, current }: { zones: readonly DistrictZone[]; current: string }) {
  // "Rooftop Lane" is the Maple Heights deck, which sits in the Town Hall district.
  const activeLabel = current === "Rooftop Lane" ? "Town Hall" : current;
  return (
    <ul className="district-pills" aria-label="District zones">
      {zones.map((zone) => {
        const active = activeLabel === zone.label;
        return (
          <li
            key={zone.id}
            className={`district-pill${active ? " is-active" : ""}${
              zone.team ? ` district-pill--${zone.team}` : ""
            }`}
          >
            {zone.team && (
              <span className={`district-mark district-mark--${zone.team}`} aria-hidden="true" />
            )}
            <span>{zone.label}</span>
            {active && <span className="sr-only"> (you are here)</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Crosshair({
  aiming,
  sliding,
  firstPerson,
  gap,
  hidden,
}: {
  aiming: boolean;
  sliding: boolean;
  firstPerson: boolean;
  gap: number;
  hidden: boolean;
}) {
  // The Exit Poll scope reticle replaces the crosshair in first-person ADS.
  if (hidden) return null;
  // First-person: the tick gap follows the live weapon spread. Third-person keeps the CSS gap.
  const style = firstPerson ? ({ "--gap": `${gap}px` } as CSSProperties) : undefined;
  return (
    <div
      className={`crosshair${aiming ? " is-aiming" : ""}${sliding ? " is-sliding" : ""}${
        firstPerson ? " is-first-person" : ""
      }`}
      style={style}
      aria-hidden="true"
    >
      <span className="crosshair-dot" />
      <span className="crosshair-tick crosshair-tick--top" />
      <span className="crosshair-tick crosshair-tick--right" />
      <span className="crosshair-tick crosshair-tick--bottom" />
      <span className="crosshair-tick crosshair-tick--left" />
    </div>
  );
}

/** Exit Poll Marksman scope: lens mask, cream reticle and range tag over the first-person view. */
function ScopeOverlay() {
  return (
    <div className="fp-scope" aria-hidden="true">
      <div className="fp-scope-lens">
        <span className="fp-scope-line fp-scope-line--h" />
        <span className="fp-scope-line fp-scope-line--v" />
        <span className="fp-scope-tick fp-scope-tick--left" />
        <span className="fp-scope-tick fp-scope-tick--right" />
        <span className="fp-scope-tick fp-scope-tick--top" />
        <span className="fp-scope-tick fp-scope-tick--bottom" />
        <span className="fp-scope-dot" />
      </div>
      <span className="fp-scope-tag">EXIT POLL · 6×</span>
    </div>
  );
}

/** Redacted Files in first-person: black censor bars slide in at the top and bottom edges. */
function FpRedactionBars() {
  return (
    <div className="fp-redact" aria-hidden="true">
      <span className="fp-redact-bar fp-redact-bar--top" />
      <span className="fp-redact-bar fp-redact-bar--bottom" />
      <span className="fp-redact-tag">REDACTED</span>
    </div>
  );
}

export function HitMarker() {
  const hit = useSyncExternalStore(subscribeHits, getHitSnapshot);
  if (hit.id === 0) return null;
  return (
    <div
      key={hit.id}
      className={`hitmarker hitmarker--${hit.kind}${hit.headshot ? " hitmarker--headshot" : ""}`}
      aria-hidden="true"
      data-headshot={hit.headshot ? "true" : undefined}
    >
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
    </div>
  );
}

/** Run 2.8: split damage numbers floating off the player (blue shield hit, red health hit). */
function DamageNumbers() {
  const dmg = useSyncExternalStore(subscribeDamage, getDamageSnapshot);
  if (dmg.id === 0) return null;
  const s = Math.round(dmg.shield);
  const h = Math.round(dmg.health);
  return (
    <div className="damage-numbers" key={dmg.id} aria-hidden="true">
      {dmg.headshot && <span className="damage-tag damage-tag--head">HEADSHOT</span>}
      {s > 0 && (
        <span className="damage-num damage-num--shield" data-damage="shield">
          -{s} <small>SHIELD</small>
        </span>
      )}
      {h > 0 && (
        <span className="damage-num damage-num--health" data-damage="health">
          -{h} <small>HEALTH</small>
        </span>
      )}
    </div>
  );
}

/** Run 2.8: shield-break screen crack overlay (SVG cracks, plays once per break via key). */
function ShieldCrack({ serial }: { serial: number }) {
  return (
    <div className="shield-crack" key={serial} aria-hidden="true" data-testid="shield-crack">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="none">
        <g fill="none" stroke="#bfe9ff" strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 90 L210 170 L300 120 L420 210 L520 180" strokeWidth="5" />
          <path d="M300 120 L330 30" strokeWidth="3" />
          <path d="M420 210 L390 300 L470 360" strokeWidth="3" />
          <path d="M1600 120 L1420 190 L1340 140 L1220 230 L1130 200" strokeWidth="5" />
          <path d="M1340 140 L1310 50" strokeWidth="3" />
          <path d="M1220 230 L1250 320 L1180 380" strokeWidth="3" />
          <path d="M0 810 L190 730 L290 780 L400 700" strokeWidth="5" />
          <path d="M290 780 L320 870" strokeWidth="3" />
          <path d="M1600 800 L1430 720 L1330 770 L1210 690" strokeWidth="5" />
          <path d="M1330 770 L1300 860" strokeWidth="3" />
          <path d="M800 0 L760 110 L840 190 L790 300" strokeWidth="4" />
          <path d="M840 190 L910 230" strokeWidth="3" />
        </g>
      </svg>
    </div>
  );
}

function HeadshotGlyph() {
  return (
    <svg className="feed-headshot" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5" strokeLinecap="round" />
    </svg>
  );
}

function PhoneGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5Z" />
    </svg>
  );
}

function MicGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v4M8.5 21.5h7" />
    </svg>
  );
}

/** Bottom-centre meme status: the held pickup item and any running effect timers. */
function MemeStatus({ hud }: { hud: HudSnapshot }) {
  const effects: Array<{ key: string; label: string; seconds?: number }> = [];
  if (hud.redactedTimer > 0) effects.push({ key: "redacted", label: "Redacted", seconds: hud.redactedTimer });
  if (hud.shieldTimer > 0) effects.push({ key: "shield", label: "Shield", seconds: hud.shieldTimer });
  if (hud.laserTimer > 0) effects.push({ key: "laser", label: "Laser eyes", seconds: hud.laserTimer });
  if (hud.filibusterTimer > 0) effects.push({ key: "filibuster", label: "Filibuster", seconds: hud.filibusterTimer });
  if (hud.taunt > 0 && hud.tauntName) effects.push({ key: "taunt", label: `Taunt · ${hud.tauntName}` });
  if (hud.emote && hud.emoteName) effects.push({ key: "emote", label: `Emote · ${hud.emoteName}`, seconds: hud.emoteTimer });

  if (!hud.heldItem && effects.length === 0) return null;

  return (
    <div className="hud-meme">
      {hud.heldItem && (
        <div className="hud-held" role="status" aria-live="polite" key={hud.heldItem}>
          <span className="hud-micro hud-held-tag">Held item</span>
          <span className="hud-held-name">{hud.heldItemName}</span>
          <span className="hud-held-cue">{hud.heldItemCue}</span>
        </div>
      )}
      {effects.length > 0 && (
        <div className="hud-effects" aria-hidden="true">
          {effects.map((fx) => (
            <span className="hud-effect" key={fx.key}>
              <span>{fx.label}</span>
              {fx.seconds !== undefined && (
                <strong className="hud-effect-time">{fx.seconds.toFixed(1)}s</strong>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Public Opinion meter: ten segmented pips (one per tenth of the meter). */
function OpinionPips({ ratio }: { ratio: number }) {
  return (
    <div className="opinion-pips" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <span className="opinion-pip" key={i}>
          <span
            className="opinion-pip-fill"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, ratio * 10 - i))})` }}
          />
        </span>
      ))}
    </div>
  );
}

/**
 * Broadcast-style special overlays: a "SPECIAL READY" flag when the meter is full, then the
 * full-width character banner while the special runs (keyed by serial so it replays).
 */
function SpecialBanner({ hud }: { hud: HudSnapshot }) {
  if (hud.specialActive) {
    return (
      <div
        key={hud.specialSerial}
        className={`special-banner special-banner--${hud.specialKind}`}
        role="status"
        aria-live="polite"
      >
        <span className="special-banner-kicker">
          <span className="special-banner-live" aria-hidden="true">
            LIVE
          </span>
          PUBLIC OPINION SPECIAL · {hud.specialName}
        </span>
        <p className="special-banner-title">{hud.specialBanner}</p>
        <span className="special-banner-rule">{hud.specialRule}</span>
        <span className="special-banner-timer" aria-hidden="true">
          {hud.specialTimer.toFixed(1)}s
        </span>
      </div>
    );
  }
  // Run 2.12: the ready flag flashes once in the top flow, then the bottom-bar chip carries it.
  if (!hud.specialReady || hud.specialReadyFlash <= 0) return null;
  return (
    <div className="special-ready special-ready--flash" role="status" aria-live="polite" data-testid="special-ready-flash">
      <span className="special-ready-dot" aria-hidden="true" />
      <span className="special-ready-text">SPECIAL READY</span>
      <span className="special-ready-sub">
        {hud.specialName} · press <kbd className="keycap keycap--dark">X</kbd>
      </span>
    </div>
  );
}

/** Phone-call panel gag: two panels, three deadpan lines. */
function PhoneGag() {
  return (
    <div className="banner-card banner-phone">
      <div className="phone-heads">
        <span className="phone-head phone-head--win">
          <PhoneGlyph />
          On the phone
        </span>
        <span className="phone-head phone-head--lose">
          <PhoneGlyph />
          Also on the phone
        </span>
      </div>
      <div className="phone-lines">
        {PHONE_GAG_LINES.map((line, index) => (
          <p key={line} className={`phone-line phone-line--${index % 2 === 0 ? "a" : "b"}`}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Split-screen comparison reel. */
function SplitGag() {
  return (
    <div className="banner-card banner-split">
      <div className="split-half split-half--win">
        <span className="hud-micro split-micro">Winner</span>
        <p className="split-title">AT THE RALLY</p>
        <span className="split-sub">Your crowd. Your confetti.</span>
      </div>
      <span className="split-divider" aria-hidden="true" />
      <div className="split-half split-half--lose">
        <span className="hud-micro split-micro">Loser</span>
        <p className="split-title split-title--lose">{SPLIT_GAG_LABEL}</p>
        <span className="split-sub">Same rally. Worse optics.</span>
      </div>
    </div>
  );
}

/** Three judge score cards. */
function CardsGag() {
  return (
    <div className="banner-cards">
      {CARDS_GAG_SCORES.map((score, index) => {
        const isText = score.length > 5;
        return (
          <div
            key={score}
            className="judge-card"
            style={{ animationDelay: `${100 + index * 130}ms` }}
          >
            <span className="hud-micro">Judge {index + 1}</span>
            <span className={`judge-score${isText ? " judge-score--text" : ""}`}>{score}</span>
          </div>
        );
      })}
    </div>
  );
}

function MicDropGag() {
  return (
    <div className="banner-card banner-micdrop">
      <span className="micdrop-glyph" aria-hidden="true">
        <MicGlyph />
      </span>
      <p className="micdrop-title">MIC DROP</p>
    </div>
  );
}

/**
 * Rotating knockout banner. Keyed by serial so each knockout replays its short gag.
 * Run 2.12: one at a time, small and docked at the right edge while alive; the large version
 * sits in the top flow only while the player is knocked out.
 */
function KnockoutBanner({ hud, large }: { hud: HudSnapshot; large: boolean }) {
  if (!hud.bannerKind) return null;
  const kind = hud.bannerKind;
  const duration = `${Math.max(0.8, hud.bannerMax)}s`;
  return (
    <div
      className={`hud-banner-slot ${large ? "hud-banner-slot--large" : "hud-banner-slot--small"}`}
      data-variant={large ? "large" : "small"}
    >
      <div
        key={hud.bannerSerial}
        className="hud-banner"
        style={{ animationDuration: duration }}
        role="status"
        aria-live="polite"
      >
        {kind === "phone" && <PhoneGag />}
        {kind === "split" && <SplitGag />}
        {kind === "cards" && <CardsGag />}
        {kind === "mic-drop" && <MicDropGag />}
      </div>
    </div>
  );
}

/** Run 2.13: gold screen flash and a comic word beside (never over) the crosshair for the player's own knockouts. */
function KnockoutPulse() {
  const pulse = useSyncExternalStore(subscribeKnockoutPulse, getKnockoutPulse);
  if (pulse.id === 0) return null;
  const flashStyle = {
    animationDuration: `${FEEL.knockout.flash.seconds}s`,
    "--ko-flash-strength": FEEL.knockout.flash.screenOpacity,
  } as CSSProperties;
  const comicStyle = {
    animationDuration: `${pulse.seconds}s`,
    "--comic-x": `${FEEL.knockout.comic.offsetX}px`,
  } as CSSProperties;
  return (
    <>
      <div key={`ko-flash-${pulse.id}`} className="ko-flash" style={flashStyle} aria-hidden="true" />
      <div key={`comic-${pulse.id}`} className="comic-word" style={comicStyle} aria-hidden="true">
        {pulse.word}
      </div>
    </>
  );
}

export function Hud({ onPlayAgain, onReturnToLobby, onSkipIntro, onSkipCinematic, paused = false }: HudProps) {
  const hud = useSyncExternalStore(subscribeHud, getHudSnapshot);
  const hpRatio = Math.max(0, Math.min(1, hud.hp / hud.maxHp));
  const shieldRatio = Math.max(0, Math.min(1, hud.shield / hud.maxShield));
  const partyLetter = hud.team === "red" ? "R" : "D";
  const win = hud.winner === hud.team;
  const ctf = hud.mode === "ctf";
  const ruleLabel = hud.matchOver
    ? "MATCH OVER"
    : hud.suddenDeath
      ? "SUDDEN DEATH"
      : ctf
        ? `FIRST TO ${hud.ctfTarget} FLAGS`
        : `FIRST TO ${hud.targetScore}`;
  const hurtOpacity = Math.min(1, hud.hurtTimer / 0.5);
  const regenActive = hud.shield < hud.maxShield && hud.shieldRegenTimer <= 0 && !hud.dead;
  const result = hud.matchOver && hud.winner ? matchResultSummary(hud.stats, hud.mode, win) : null;
  const flagLabel = (state: string): string =>
    state === "carried" ? "CARRIED" : state === "dropped" ? "DROPPED" : "AT HQ";

  return (
    <div
      className={`hud mode-${hud.mode}${hud.lowHealth ? " is-low-health" : ""}${hud.shieldCrackTimer > 0 ? " is-shield-broken" : ""}${hud.introActive ? " is-intro" : ""}${hud.cinematicActive ? " is-cinematic" : ""}`}
      role="region"
      aria-label="Presidential Royale match HUD"
    >
      <div className="hud-topleft">
        <div className="hud-panel hud-location">
          <p className="hud-loc-head">
            <span className="hud-team-square" aria-hidden="true" />
            <span className="hud-micro">Location</span>
          </p>
          <p className="hud-location-name">{hud.location}</p>
        </div>
      </div>

      <div className="hud-topcenter">
        <section
          className="hud-scoreboard"
          aria-label={`Red ${hud.redScore}. Clock ${hud.timer}. Blue ${hud.blueScore}. ${ruleLabel}.`}
        >
          <div className="score-panel" aria-hidden="true">
            <span className="score-num score-num--red">{ctf ? hud.ctfRed : hud.redScore}</span>
            <span className="score-sep">·</span>
            <span className="score-clock">{hud.timer}</span>
            <span className="score-sep">·</span>
            <span className="score-num score-num--blue">{ctf ? hud.ctfBlue : hud.blueScore}</span>
          </div>
          <p className={`score-rule${hud.suddenDeath && !hud.matchOver ? " is-sudden" : ""}`} aria-hidden="true">
            {ruleLabel}
          </p>
          {ctf && (
            <div className="ctf-strip" aria-label={`Capture the Flag: Red ${hud.ctfRed} of ${hud.ctfTarget}, Blue ${hud.ctfBlue} of ${hud.ctfTarget}`}>
              <span className={`ctf-chip ctf-chip--red ctf-chip--${hud.ctfRedFlag}`}>
                <span className="ctf-chip-flag" aria-hidden="true" />
                Red flag · {flagLabel(hud.ctfRedFlag)}
              </span>
              <span className={`ctf-chip ctf-chip--blue ctf-chip--${hud.ctfBlueFlag}`}>
                <span className="ctf-chip-flag" aria-hidden="true" />
                Blue flag · {flagLabel(hud.ctfBlueFlag)}
              </span>
            </div>
          )}
          <div aria-hidden="true">
            <DistrictPills zones={hud.zones} current={hud.location} />
          </div>
        </section>
        {/* Run 2.12: every transient top message stacks below the score strip in this column,
            so nothing can overlap the score or the district pills. */}
        {ctf && hud.ctfEventTimer > 0 && hud.ctfEvent && (
          <div className={`hud-ctf-event ctf-event--${hud.ctfEventTeam ?? "none"}`} key={`ctf-event-${hud.ctfEventSerial}`} role="status" aria-live="polite">
            {hud.ctfEvent}
          </div>
        )}
        {hud.dead && <KnockoutBanner hud={hud} large />}
        <SpecialBanner hud={hud} />
        {hud.captureTimer > 0 && hud.captureDistrict && (
          <div className="hud-capture" key={`capture-${hud.captureSerial}`} role="status" aria-live="polite">
            <span>District captured</span>
            <strong>{hud.captureDistrict}</strong>
            <span className="hud-capture-reward">+25 CC · +50 XP</span>
          </div>
        )}
      </div>

      {/* Small side dock for knockout gags while alive (large versions live in the top flow). */}
      {!hud.dead && <KnockoutBanner hud={hud} large={false} />}

      {hud.toastTimer > 0 && hud.toastText && (
        <div
          className={`hud-toast hud-toast--${hud.toastKind ?? "item"}`}
          key={`toast-${hud.toastSerial}`}
          data-testid="pickup-toast"
          data-kind={hud.toastKind ?? "item"}
          data-serial={hud.toastSerial}
          role="status"
          aria-live="polite"
        >
          <span className="hud-toast-mark" aria-hidden="true" />
          <span className="hud-toast-text">{hud.toastText}</span>
        </div>
      )}

      <div className="hud-topright">
        <aside className="hud-panel hud-feed" aria-label="Knockout feed">
          <p className="hud-micro">Knockout feed</p>
          {hud.feed.map((entry, index) => (
            <div
              key={entry.id}
              className={`feed-row${index === 0 && entry.id > 0 ? " is-new" : ""}`}
            >
              <span className={`feed-badge feed-badge--${entry.team}`} aria-hidden="true">
                {entry.team === "red" ? "R" : "D"}
              </span>
              <span className="feed-line">
                {entry.headshot && <HeadshotGlyph />}
                {entry.flair && entry.id > 0 && (
                  <span className="feed-flair">{entry.flair}</span>
                )}
                {entry.line}
              </span>
            </div>
          ))}
        </aside>
      </div>

      <Crosshair
        aiming={hud.aiming}
        sliding={hud.sliding}
        firstPerson={hud.firstPerson}
        gap={hud.crosshairGap}
        hidden={hud.scoped || hud.dead || hud.emote !== null}
      />
      {hud.scoped && <ScopeOverlay />}
      {hud.firstPerson && !hud.dead && hud.redactedTimer > 0 && <FpRedactionBars />}
      {hud.firstPerson && !hud.dead && hud.laserTimer > 0 && <div className="fp-laser" aria-hidden="true" />}
      <HitMarker />
      <DamageNumbers />
      {hud.shieldCrackTimer > 0 && !hud.matchOver && <ShieldCrack serial={hud.crackSerial} />}
      {hud.lowHealth && !hud.matchOver && (
        <>
          <div className="low-health-vignette" aria-hidden="true" data-testid="low-health" />
          <div className="low-health-tag" aria-hidden="true">
            <span className="low-health-dot" />
            APPROVAL CRITICAL · {Math.round(hud.hp)}
          </div>
        </>
      )}
      {hud.hurtTimer > 0 && !hud.matchOver && (
        <>
          <div
            className="hurt-vignette"
            style={{ opacity: (hurtOpacity * 0.6).toFixed(2) }}
            aria-hidden="true"
          />
          <div
            className="hurt-arc"
            style={{ "--hurt-angle": `${hud.hurtAngle}deg`, "--hurt-alpha": hurtOpacity.toFixed(2) } as CSSProperties}
            aria-hidden="true"
          />
        </>
      )}

      <div className="hud-bottomleft">
        <section
          className={`hud-panel hud-approval team-${hud.team}`}
          aria-label={`Shield ${Math.round(hud.shield)} of ${hud.maxShield}. Approval ${Math.round(hud.hp)} of ${hud.maxHp}.`}
        >
          <div className="hud-panel-head">
            <span className="hud-micro">Approval</span>
            <span className="hud-ticket">
              <span className={`feed-badge feed-badge--${hud.team}`} aria-hidden="true">
                {partyLetter}
              </span>
              ticket
            </span>
          </div>
          {/* Run 2.8: shield bar sits above the health bar; 100 shield absorbs before 100 health. */}
          <div className={`shield-row${regenActive ? " is-regen" : ""}`} data-shield={Math.round(hud.shield)} data-regen={regenActive ? "true" : "false"}>
            <span className="shield-tag">Shield</span>
            <span className="shield-track" aria-hidden="true">
              <span className="shield-fill" style={{ transform: `scaleX(${shieldRatio})` }} />
            </span>
            <span className="shield-num">{Math.round(hud.shield)}</span>
          </div>
          <div className="approval-figure" aria-hidden="true">
            <span className="approval-num">{Math.round(hud.hp)}</span>
            <span className="approval-max">/ {hud.maxHp}</span>
          </div>
          <div className="approval-bar" aria-hidden="true">
            <span
              className="approval-fill"
              style={{ transform: `scaleX(${hpRatio})` }}
            />
          </div>
        </section>
        <section
          className={`hud-panel hud-opinion team-${hud.team}${hud.specialReady ? " is-ready" : ""}${
            hud.specialActive ? " is-active" : ""
          }`}
          aria-label={`Public Opinion ${Math.round(hud.opinion)} of ${hud.opinionMax}. Special: ${hud.specialName}. ${
            hud.specialActive ? "Active." : hud.specialReady ? "Special ready. Press X." : ""
          }`}
        >
          <div className="hud-panel-head">
            <span className="hud-micro">Public Opinion</span>
            <span className="hud-ticket opinion-special">{hud.specialName}</span>
          </div>
          <OpinionPips ratio={hud.opinion / hud.opinionMax} />
          <p className="opinion-status">
            {hud.specialActive
              ? `${hud.specialBanner} · ${hud.specialTimer.toFixed(1)}s`
              : hud.specialReady
                ? "SPECIAL READY · PRESS X"
                : "Hit +4 · KO +10 · Meme +25"}
          </p>
        </section>
      </div>

      <div className="hud-bottomcenter">
        <MemeStatus hud={hud} />
        {/* Run 2.12: after its one-shot top flash ends, Special Ready sits small in the bottom bar. */}
        {hud.specialReady && !hud.specialActive && hud.specialReadyFlash <= 0 && (
          <span className="event-pip event-pip--special" data-testid="special-ready-chip">
            SPECIAL READY · X
          </span>
        )}
        <div
          className="hud-events"
          role="group"
          aria-label="Campaign events"
        >
          <span className="event-pip event-pip--ready">RALLY READY · 3</span>
          <span className="event-pip">ATTACK AD · 4</span>
        </div>
      </div>

      <div className="hud-bottomright">
        <section
          className={`hud-panel hud-ammo team-${hud.team}`}
          aria-label={`${hud.weaponName}. ${hud.ammo} rounds loaded, ${hud.reserve} in reserve.${
            hud.reloading ? " Reloading." : ""
          }`}
        >
          <div className="ammo-head">
            <div className="ammo-title-wrap">
              <p className="ammo-weapon">{hud.weaponName}</p>
              <p className="hud-micro ammo-kicker">{hud.weaponKicker}</p>
            </div>
            <span className="ammo-slot" aria-hidden="true">
              Slot {hud.slot}
            </span>
          </div>
          <div className="ammo-figure" aria-hidden="true">
            <span className={`ammo-num${hud.ammo === 0 ? " is-empty" : ""}`}>{hud.ammo}</span>
            <span className="ammo-reserve">/ {hud.reserve}</span>
          </div>
          {hud.reloading ? (
            <div className="reload-row" aria-hidden="true">
              <span className="reload-label">Reloading</span>
              <span className="reload-track">
                <span
                  className="reload-fill"
                  style={{ transform: `scaleX(${hud.reloadProgress})` }}
                />
              </span>
            </div>
          ) : (
            <p className="ammo-hint" aria-hidden="true">
              1 / 2 swap / R reload / V melee
            </p>
          )}
        </section>
      </div>

      {hud.dead && !hud.matchOver && (
        <div className="respawn-card" role="status" aria-live="polite" data-testid="respawn-card">
          <p className="respawn-title">Knocked out</p>
          {hud.killedBy && (
            <div className="respawn-killer" data-testid="respawn-killer" data-angle={hud.killerAngle}>
              <span
                className="respawn-arrow"
                style={{ transform: `rotate(${hud.killerAngle}deg)` }}
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" focusable="false">
                  <path d="M12 2.5 L20 21 L12 16.6 L4 21 Z" fill="currentColor" />
                </svg>
              </span>
              <span className="respawn-killer-text">
                by <strong>{hud.killedBy}</strong> · {hud.killedWith}
              </span>
            </div>
          )}
          <p className="respawn-sub">
            Back at {hud.team === "red" ? "Red" : "Blue"} HQ in {hud.respawnTimer.toFixed(1)} s
          </p>
        </div>
      )}

      {hud.matchOver && hud.winner && (
        <div
          className={`match-over match-over--${win ? "win" : "lose"}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-over-title"
        >
          <div className="match-over-card">
            <p className="match-over-kicker">Match over</p>
            <h2 id="match-over-title" className="match-over-title">
              {win ? "Victory" : "Defeat"}
            </h2>
            <p
              className="match-over-score"
              aria-label={
                ctf
                  ? `Final flags: Red ${hud.ctfRed}, Blue ${hud.ctfBlue}`
                  : `Final score: Red ${hud.redScore}, Blue ${hud.blueScore}`
              }
            >
              <span className="score-num score-num--red">
                {ctf ? `Red ${hud.ctfRed}` : `Red ${hud.redScore}`}
              </span>
              <span className="score-sep">·</span>
              <span className="score-num score-num--blue">
                {ctf ? `Blue ${hud.ctfBlue}` : `Blue ${hud.blueScore}`}
              </span>
            </p>
            <p className="match-over-sub">
              {win
                ? `${hud.mapName} is yours. The rival ticket is drafting a concession speech.`
                : `The rival ticket took ${hud.mapName}. Call for a recount and run it back.`}
            </p>
            <ResultsTicket />
            {result && (
              <>
                <p className="match-highlight" data-testid="match-highlight" aria-label={`Match highlight: ${result.highlight}`}>
                  <span className="match-highlight-label">Highlight</span>
                  <span className="match-highlight-text">{result.highlight}</span>
                </p>
                <div className="match-stats" aria-label="Your match results">
                  <div className="match-stat" data-stat="place">
                    <span className="match-stat-label">Place</span>
                    <span className="match-stat-value">{result.placing.label}</span>
                  </div>
                  <div className="match-stat" data-stat="accuracy">
                    <span className="match-stat-label">Accuracy</span>
                    <span className="match-stat-value">{result.accuracy}%</span>
                    <span className="match-stat-note">{result.accuracyDetail}</span>
                  </div>
                  <div className="match-stat" data-stat="knockouts">
                    <span className="match-stat-label">Knockouts</span>
                    <span className="match-stat-value">{result.knockouts}</span>
                  </div>
                  <div className="match-stat" data-stat="captures">
                    <span className="match-stat-label">Captures</span>
                    <span className="match-stat-value">{result.captures}</span>
                  </div>
                  <div className="match-stat" data-stat="headshots">
                    <span className="match-stat-label">Headshots</span>
                    <span className="match-stat-value">{hud.stats.headshots}</span>
                  </div>
                  <div className="match-stat" data-stat="deaths">
                    <span className="match-stat-label">Deaths</span>
                    <span className="match-stat-value">{hud.stats.deaths}</span>
                  </div>
                </div>
              </>
            )}
            <MatchPayout />
            <div className="match-over-actions">
              <button type="button" className="match-over-btn" onClick={onPlayAgain} data-testid="play-again">
                Play Again
              </button>
              <button
                type="button"
                className="match-over-btn match-over-btn--ghost"
                onClick={onReturnToLobby}
                data-testid="return-to-lobby"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      <KnockoutPulse />
      {hud.introActive && (
        <FaceOff seconds={hud.introSeconds} total={hud.introTotal} onSkip={onSkipIntro} paused={paused} />
      )}
      {hud.cinematicActive && (
        <Cinematic
          seconds={hud.cinematicSeconds}
          total={hud.cinematicTotal}
          kind={hud.cinematicKind ?? undefined}
          onSkip={onSkipCinematic}
        />
      )}
      <EmoteWheel />
      <LevelUpOverlay />
    </div>
  );
}
