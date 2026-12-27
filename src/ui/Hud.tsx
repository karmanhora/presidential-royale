import { useSyncExternalStore } from "react";
import { ZONES } from "../game/map";
import {
  getHitSnapshot,
  getHudSnapshot,
  subscribeHits,
  subscribeHud,
} from "../state/hudStore";

const PLACEHOLDER_RED = 187;
const PLACEHOLDER_BLUE = 164;

function DistrictPills({ current }: { current: string }) {
  const activeLabel = current === "Rooftop Lane" ? "Town Hall" : current;
  return (
    <ul className="district-pills" aria-label="District zones">
      {ZONES.map((zone) => {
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

function Crosshair({ aiming, sliding }: { aiming: boolean; sliding: boolean }) {
  return (
    <div
      className={`crosshair${aiming ? " is-aiming" : ""}${sliding ? " is-sliding" : ""}`}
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

export function Hud() {
  const hud = useSyncExternalStore(subscribeHud, getHudSnapshot);
  const hpRatio = Math.max(0, Math.min(1, hud.hp / hud.maxHp));
  const partyLetter = hud.team === "red" ? "R" : "D";

  return (
    <div className="hud" role="region" aria-label="Match HUD">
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
          aria-label={`Red ${PLACEHOLDER_RED}. Clock ${hud.timer}. Blue ${PLACEHOLDER_BLUE}. First to 270.`}
        >
          <div className="score-panel" aria-hidden="true">
            <span className="score-num score-num--red">{PLACEHOLDER_RED}</span>
            <span className="score-sep">·</span>
            <span className="score-clock">{hud.timer}</span>
            <span className="score-sep">·</span>
            <span className="score-num score-num--blue">{PLACEHOLDER_BLUE}</span>
          </div>
          <p className="score-rule" aria-hidden="true">
            FIRST TO 270
          </p>
          <div aria-hidden="true">
            <DistrictPills current={hud.location} />
          </div>
        </section>
      </div>

      <div className="hud-topright">
        <aside className="hud-panel hud-feed" aria-label="Knockout feed">
          <p className="hud-micro">Knockout feed</p>
          <div className="feed-row">
            <span className="feed-badge feed-badge--red" aria-hidden="true">
              R
            </span>
            <span className="feed-line">Grump ▸ Byden</span>
          </div>
          <div className="feed-row">
            <span className="feed-badge feed-badge--blue" aria-hidden="true">
              D
            </span>
            <span className="feed-line">O’Bama ▸ Shrub</span>
          </div>
        </aside>
      </div>

      <Crosshair aiming={hud.aiming} sliding={hud.sliding} />
      <HitMarker />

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
            <span className="approval-num">{hud.hp}</span>
            <span className="approval-max">/ {hud.maxHp}</span>
          </div>
          <div className="approval-bar" aria-hidden="true">
            <span
              className="approval-fill"
              style={{ transform: `scaleX(${hpRatio})` }}
            />
          </div>
        </section>
      </div>

      <div className="hud-bottomcenter">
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
              1 / 2 swap / R reload
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
