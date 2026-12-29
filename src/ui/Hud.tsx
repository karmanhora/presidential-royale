import { useSyncExternalStore, type CSSProperties } from "react";
import type { DistrictZone } from "../game/map";
import {
  CARDS_GAG_SCORES,
  PHONE_GAG_LINES,
  SPLIT_GAG_LABEL,
} from "../game/meme";
import {
  getHitSnapshot,
  getHudSnapshot,
  subscribeHits,
  subscribeHud,
  type HudSnapshot,
} from "../state/hudStore";
import { bannerFlair } from "../data/shop";
import { useProfile } from "../state/profile";
import { EmoteWheel, LevelUpOverlay, MatchPayout } from "./MetaHud";

interface HudProps {
  /** Run 2.0: Play Again on the win/lose screen. */
  onPlayAgain: () => void;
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
      className={`hitmarker hitmarker--${hit.kind}`}
      aria-hidden="true"
    >
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
      <span className="hitmarker-tick" />
    </div>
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
  if (!hud.specialReady) return null;
  return (
    <div className="special-ready" role="status" aria-live="polite">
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

/** Rotating knockout banner. Keyed by serial so each knockout replays its short gag. */
function KnockoutBanner({ hud }: { hud: HudSnapshot }) {
  if (!hud.bannerKind) return null;
  const kind = hud.bannerKind;
  const duration = `${Math.max(0.8, hud.bannerMax)}s`;
  return (
    <div className="hud-banner-slot">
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

export function Hud({ onPlayAgain }: HudProps) {
  const hud = useSyncExternalStore(subscribeHud, getHudSnapshot);
  // The equipped nameplate banner also flairs the knockout feed lines the player scores.
  const profile = useProfile();
  const feedFlair = bannerFlair(profile.equipped.banner);
  const hpRatio = Math.max(0, Math.min(1, hud.hp / hud.maxHp));
  const partyLetter = hud.team === "red" ? "R" : "D";
  const win = hud.winner === hud.team;
  const ruleLabel = hud.matchOver ? "MATCH OVER" : hud.suddenDeath ? "SUDDEN DEATH" : `FIRST TO ${hud.targetScore}`;
  const hurtOpacity = Math.min(1, hud.hurtTimer / 0.5);

  return (
    <div className="hud" role="region" aria-label="Presidential Royale match HUD">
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
            <span className="score-num score-num--red">{hud.redScore}</span>
            <span className="score-sep">·</span>
            <span className="score-clock">{hud.timer}</span>
            <span className="score-sep">·</span>
            <span className="score-num score-num--blue">{hud.blueScore}</span>
          </div>
          <p className={`score-rule${hud.suddenDeath && !hud.matchOver ? " is-sudden" : ""}`} aria-hidden="true">
            {ruleLabel}
          </p>
          <div aria-hidden="true">
            <DistrictPills zones={hud.zones} current={hud.location} />
          </div>
        </section>
      </div>

      <KnockoutBanner hud={hud} />
      <SpecialBanner hud={hud} />
      {hud.captureTimer > 0 && hud.captureDistrict && (
        <div className="hud-capture" key={hud.captureSerial} role="status" aria-live="polite">
          <span>District captured</span>
          <strong>{hud.captureDistrict}</strong>
          <span className="hud-capture-reward">+25 CC · +50 XP</span>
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
                {feedFlair && entry.id > 0 && entry.team === hud.team && (
                  <span className="feed-flair">{feedFlair}</span>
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
          aria-label={`Approval ${hud.hp} of ${hud.maxHp}`}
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
        <div className="respawn-card" role="status" aria-live="polite">
          <p className="respawn-title">Knocked out</p>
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
              aria-label={`Final score: Red ${hud.redScore}, Blue ${hud.blueScore}`}
            >
              <span className="score-num score-num--red">Red {hud.redScore}</span>
              <span className="score-sep">·</span>
              <span className="score-num score-num--blue">Blue {hud.blueScore}</span>
            </p>
            <p className="match-over-sub">
              {win
                ? `${hud.mapName} is yours. The other candidate is drafting a concession speech.`
                : `The other candidate took ${hud.mapName}. Call for a recount and run it back.`}
            </p>
            <MatchPayout />
            <button type="button" className="match-over-btn" onClick={onPlayAgain}>
              Play Again
            </button>
          </div>
        </div>
      )}

      <EmoteWheel />
      <LevelUpOverlay />
    </div>
  );
}
