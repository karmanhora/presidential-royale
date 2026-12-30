import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CAMPAIGN_CLASSES,
  POLITICIANS,
  getCampaignClass,
  getPolitician,
  scattergunNameFor,
  type ClassId,
} from "../data/roster";
import { CONTROL_LEGEND } from "../data/controls";
import { playSfx, unlockAudio } from "../game/audio/audio";
import { resolveAppliedCosmetics } from "../game/cosmetics/apply";
import { useProfile } from "../state/profile";
import { MAP_OPTIONS, mapOption } from "../game/maps/options";
import type { MapId } from "../game/maps/types";
import { clamp } from "../game/math";
import {
  MELEE_SKINS,
  PRIMARY_WEAPON_IDS,
  secondaryWeaponFor,
  weaponById,
  type MeleeSkinId,
  type WeaponId,
} from "../game/weapons";
import type { MatchMode } from "../game/types";
import { levelFromXp } from "../data/economy";
import { BannerChip } from "./BannerChip";
import { DeployButton } from "./DeployButton";
import { CheckIcon, DragIcon } from "./Icons";
import { LockerScreen } from "./LockerScreen";
import { ComingSoonModal } from "./Modals";
import { PassScreen } from "./PassScreen";
import { ProfileChip } from "./ProfileChip";
import { ShopScreen } from "./ShopScreen";
import { WeaponPreview } from "./WeaponPreview";
import {
  INSPECT_LIMITS,
  INSPECT_START,
  InspectStage,
  type InspectController,
} from "./InspectStage";
import { StatBars, type Stat } from "./StatBars";

interface LoadoutScreenProps {
  politicianId: string;
  classId: ClassId;
  primary: WeaponId;
  melee: MeleeSkinId;
  mapId: MapId;
  /** Run 2.8 match mode: Skirmish or Capture the Flag (Maple Heights). */
  mode: MatchMode;
  onSelectMode: (mode: MatchMode) => void;
  onSelectPolitician: (id: string) => void;
  onSelectClass: (id: ClassId) => void;
  onSelectPrimary: (id: WeaponId) => void;
  onSelectMelee: (id: MeleeSkinId) => void;
  onSelectMap: (id: MapId) => void;
  onDeploy: () => void;
  deploying: boolean;
  deployError?: string | null;
}

function statsFor(weaponId: WeaponId): readonly Stat[] {
  const s = weaponById(weaponId).stats;
  return [
    { label: "Impact", value: s.impact, max: 7 },
    { label: "Cadence", value: s.cadence, max: 7 },
    { label: "Range", value: s.range, max: 7 },
    { label: "Stability", value: s.stability, max: 7 },
  ];
}

export function LoadoutScreen({
  politicianId,
  classId,
  primary,
  melee,
  mapId,
  mode,
  onSelectMode,
  onSelectPolitician,
  onSelectClass,
  onSelectPrimary,
  onSelectMelee,
  onSelectMap,
  onDeploy,
  deploying,
  deployError = null,
}: LoadoutScreenProps) {
  const politician = getPolitician(politicianId);
  const classDef = getCampaignClass(classId);
  const primaryDef = weaponById(primary);
  const primaryStats = statsFor(primary);
  const initials = `${politician.firstName.charAt(0)}${politician.lastName.charAt(0)}`;
  const selectedMap = mapOption(mapId);

  // Lobby tabs: loadout stage, Campaign Store (buy), Campaign Trail Pass and Locker (equip).
  const [tab, setTab] = useState<"loadout" | "shop" | "pass" | "locker">("loadout");
  const [donorOpen, setDonorOpen] = useState(false);
  const profile = useProfile();
  const appliedCosmetics = useMemo(
    () => resolveAppliedCosmetics(profile.equipped, politician.team),
    [profile.equipped, politician.team],
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const inspectRef = useRef<InspectController | null>(null);
  const radioRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const classRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mapRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [dragging, setDragging] = useState(false);
  const drag = useRef({
    active: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
    rotX: INSPECT_START.pitch as number,
    rotY: INSPECT_START.yaw as number,
  });

  const applyRotation = useCallback(() => {
    inspectRef.current?.setRotation(drag.current.rotY, drag.current.rotX);
  }, []);

  // Reset the inspect pose when a different candidate steps onto the stage.
  useEffect(() => {
    drag.current.rotX = INSPECT_START.pitch;
    drag.current.rotY = INSPECT_START.yaw;
    drag.current.active = false;
    setDragging(false);
    applyRotation();
  }, [politicianId, applyRotation]);

  // Deploy on Enter, except when a focused control needs Enter for its own action.
  useEffect(() => {
    if (tab !== "loadout") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target?.closest(
          'button, a, input, select, textarea, [role="radio"], [role="tab"], [role="slider"]',
        )
      ) {
        return;
      }
      event.preventDefault();
      if (!deploying) onDeploy();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deploying, onDeploy, tab]);

  const handlePresidentKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % POLITICIANS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + POLITICIANS.length) % POLITICIANS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = POLITICIANS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const next = POLITICIANS[nextIndex];
    unlockAudio();
    playSfx("uiSelect");
    onSelectPolitician(next.id);
    window.requestAnimationFrame(() => radioRefs.current[next.id]?.focus());
  };

  const handleClassKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % CAMPAIGN_CLASSES.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + CAMPAIGN_CLASSES.length) % CAMPAIGN_CLASSES.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = CAMPAIGN_CLASSES.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const next = CAMPAIGN_CLASSES[nextIndex];
    unlockAudio();
    playSfx("uiSelect");
    onSelectClass(next.id);
    window.requestAnimationFrame(() => classRefs.current[next.id]?.focus());
  };

  const handleMapKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (deploying) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % MAP_OPTIONS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + MAP_OPTIONS.length) % MAP_OPTIONS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MAP_OPTIONS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const next = MAP_OPTIONS[nextIndex];
    unlockAudio();
    playSfx("uiSelect");
    onSelectMap(next.id);
    window.requestAnimationFrame(() => mapRefs.current[next.id]?.focus());
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input")) return;
    drag.current.active = true;
    drag.current.pointerId = event.pointerId;
    drag.current.lastX = event.clientX;
    drag.current.lastY = event.clientY;
    stageRef.current?.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current.active || drag.current.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.current.lastX;
    const dy = event.clientY - drag.current.lastY;
    drag.current.lastX = event.clientX;
    drag.current.lastY = event.clientY;
    drag.current.rotY = clamp(
      drag.current.rotY + dx * 0.34,
      -INSPECT_LIMITS.yaw,
      INSPECT_LIMITS.yaw,
    );
    drag.current.rotX = clamp(
      drag.current.rotX - dy * 0.2,
      -INSPECT_LIMITS.pitch,
      INSPECT_LIMITS.pitch,
    );
    applyRotation();
  };

  const endStageDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current.active || drag.current.pointerId !== event.pointerId) return;
    drag.current.active = false;
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const onStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      drag.current.rotY = clamp(
        drag.current.rotY + (event.key === "ArrowRight" ? 10 : -10),
        -INSPECT_LIMITS.yaw,
        INSPECT_LIMITS.yaw,
      );
      applyRotation();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      drag.current.rotX = clamp(
        drag.current.rotX + (event.key === "ArrowUp" ? 5 : -5),
        -INSPECT_LIMITS.pitch,
        INSPECT_LIMITS.pitch,
      );
      applyRotation();
    } else if (event.key === "Home" || event.key === "0") {
      event.preventDefault();
      drag.current.rotX = INSPECT_START.pitch;
      drag.current.rotY = INSPECT_START.yaw;
      applyRotation();
    }
  };

  const resetInspect = () => {
    drag.current.rotX = INSPECT_START.pitch;
    drag.current.rotY = INSPECT_START.yaw;
    applyRotation();
  };

  const shellClass = `loadout-shell lobby-shell lobby-shell--${tab} team-${politician.team}${deploying ? " is-deploying" : ""}`;
  const selectTab = (next: "loadout" | "shop" | "pass" | "locker") => {
    if (next === tab) return;
    unlockAudio();
    playSfx("uiSelect");
    setTab(next);
  };
  // Run 2.8 secondary rule: slot 2 is always a different class than the primary.
  const secondaryId = secondaryWeaponFor(primaryDef.id);
  const secondaryDef = weaponById(secondaryId);
  const primaryName = primaryDef.id === "scattergun" ? scattergunNameFor(politician.team) : primaryDef.name;
  const secondaryName = secondaryId === "scattergun" ? scattergunNameFor(politician.team) : secondaryDef.name;

  return (
    <div className={shellClass}>
      <header className="loadout-header">
        <div className="masthead">
          <h1 className="logo" aria-label="Presidential Royale">
            <span className="logo-red">Presidential</span>
            <span className="logo-blue">Royale</span>
          </h1>
          <div className="masthead-row">
            <p className="logo-tagline">{mode === "ctf" ? "Capture the Flag · Maple Heights." : "First to 270."}</p>
            <div className="mode-tabs" role="tablist" aria-label="Game mode">
              {([
                { id: "skirmish", label: "Skirmish", title: "5v5 · first to 270 electoral votes" },
                { id: "ctf", label: "Capture the Flag", title: "Maple Heights · first to 3 captures" },
              ] as const).map((entry) => {
                const selected = mode === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`mode-tab${selected ? " is-selected" : ""}`}
                    data-testid={`mode-${entry.id}`}
                    title={entry.title}
                    onPointerEnter={() => playSfx("uiHover")}
                    onClick={() => {
                      if (deploying || selected) return;
                      unlockAudio();
                      playSfx("uiSelect");
                      onSelectMode(entry.id);
                    }}
                  >
                    {entry.label}
                  </button>
                );
              })}
            </div>
            <div className="map-picker" role="radiogroup" aria-label="Map">
              <span className="map-picker-label" aria-hidden="true">
                Map
              </span>
              <div className="map-tabs">
                {MAP_OPTIONS.map((option, index) => {
                  const selected = option.id === mapId;
                  return (
                    <button
                      key={option.id}
                      ref={(node) => {
                        mapRefs.current[option.id] = node;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={deploying}
                      tabIndex={selected ? 0 : -1}
                      className={`map-tab${selected ? " is-selected" : ""}`}
                      title={`${option.name} · ${option.blurb}`}
                      onPointerEnter={() => playSfx("uiHover")}
                      onClick={() => {
                        if (deploying || selected) return;
                        unlockAudio();
                        playSfx("uiSelect");
                        onSelectMap(option.id);
                      }}
                      onKeyDown={(event) => handleMapKeyDown(event, index)}
                    >
                      <span className="map-tab-full">{option.name}</span>
                      <span className="map-tab-short">{option.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <aside className="representing" aria-label="Representing candidate">
          <div className="representing-copy">
            <p className="micro-label">Representing</p>
            <p className="representing-name">{politician.name}</p>
            <p className="representing-meta">
              <span className={`party-chip party-chip--${politician.team}`}>{politician.party}</span>
              {politician.teamName}
              <span className="meta-slash">/</span>
              {politician.slogan}
            </p>
          </div>
          <div className="badge-pin" aria-hidden="true">
            <span>{initials}</span>
          </div>
          <span className="script-note representing-note">always on message</span>
        </aside>

        <div className="lobby-bar">
          <div className="lobby-tabs" role="tablist" aria-label="Lobby sections">
            {([
              { id: "loadout", no: "01", label: "Loadout" },
              { id: "shop", no: "02", label: "Shop" },
              { id: "pass", no: "03", label: "Pass" },
              { id: "locker", no: "04", label: "Locker" },
            ] as const).map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={tab === entry.id}
                aria-controls="lobby-panel"
                className={`lobby-tab${tab === entry.id ? " is-selected" : ""}`}
                data-testid={`lobby-tab-${entry.id}`}
                onClick={() => selectTab(entry.id)}
                onPointerEnter={() => playSfx("uiHover")}
              >
                <span className="lobby-tab-no" aria-hidden="true">
                  {entry.no}
                </span>
                {entry.label}
                {entry.id === "pass" && profile.passClaimed.length < 30 && (
                  <span className="lobby-tab-dot" aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
          <ProfileChip onDonorClick={() => { playSfx("uiStamp"); setDonorOpen(true); }} />
        </div>
      </header>

      <div
        id="lobby-panel"
        role="tabpanel"
        aria-label={
          tab === "loadout"
            ? "Loadout"
            : tab === "shop"
              ? "Campaign Store"
              : tab === "pass"
                ? "Campaign Trail Pass"
                : "Locker"
        }
        className="lobby-panel"
      >
      {tab === "loadout" && (
      <main className="loadout-body">
        <div className="loadout-column">
          <section className="loadout-section section-presidents">
            <div className="section-head">
              <span className="section-no" aria-hidden="true">
                01
              </span>
              <h2 id="presidents-heading">Your president</h2>
            </div>
            <div
              className="president-grid"
              role="radiogroup"
              aria-labelledby="presidents-heading"
            >
              {POLITICIANS.map((candidate, index) => {
                const selected = candidate.id === politician.id;
                return (
                  <button
                    key={candidate.id}
                    ref={(node) => {
                      radioRefs.current[candidate.id] = node;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    className={`president-card party-edge--${candidate.team}${selected ? " is-selected" : ""}`}
                    onPointerEnter={() => playSfx("uiHover")}
                    onClick={() => {
                      unlockAudio();
                      playSfx("uiSelect");
                      onSelectPolitician(candidate.id);
                    }}
                    onKeyDown={(event) => handlePresidentKeyDown(event, index)}
                  >
                    <span className="president-card-top">
                      <span className={`party-chip party-chip--${candidate.team}`}>
                        {candidate.party}
                      </span>
                      {selected && (
                        <span className="president-check" aria-hidden="true">
                          <CheckIcon />
                        </span>
                      )}
                    </span>
                    <span className="president-name">{candidate.name}</span>
                    <span className="president-slogan">{candidate.slogan}</span>
                    <span className="sr-only">{selected ? "Selected. " : ""}{candidate.trait}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="loadout-section section-class">
            <div className="section-head">
              <span className="section-no" aria-hidden="true">
                02
              </span>
              <h2 id="class-heading">Class</h2>
            </div>
            <div className="class-tabs" role="tablist" aria-labelledby="class-heading">
              {CAMPAIGN_CLASSES.map((campaignClass, index) => {
                const selected = campaignClass.id === classId;
                return (
                  <button
                    key={campaignClass.id}
                    ref={(node) => {
                      classRefs.current[campaignClass.id] = node;
                    }}
                    id={`class-tab-${campaignClass.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="inspect-stage"
                    tabIndex={selected ? 0 : -1}
                    className={`class-tab${selected ? " is-selected" : ""}`}
                    onPointerEnter={() => playSfx("uiHover")}
                    onClick={() => {
                      unlockAudio();
                      playSfx("uiSelect");
                      onSelectClass(campaignClass.id);
                    }}
                    onKeyDown={(event) => handleClassKeyDown(event, index)}
                  >
                    {campaignClass.name}
                  </button>
                );
              })}
            </div>
            <p className="class-note">
              {classDef.line}
            </p>
          </section>

          <section className="loadout-section section-weapon">
            <div className="section-head">
              <span className="section-no" aria-hidden="true">
                03
              </span>
              <h2 id="weapon-heading">Primary</h2>
            </div>
            <div className="weapon-tabs" role="radiogroup" aria-label="Primary weapon">
              {PRIMARY_WEAPON_IDS.map((id) => {
                const def = weaponById(id);
                const selected = id === primary;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    className={`weapon-tab${selected ? " is-selected" : ""}`}
                    onPointerEnter={() => playSfx("uiHover")}
                    onClick={() => {
                      unlockAudio();
                      playSfx("uiSelect");
                      onSelectPrimary(id);
                    }}
                  >
                    {def.shortName}
                  </button>
                );
              })}
            </div>
            <div className="weapon-card" aria-labelledby="weapon-heading">
              <div className="weapon-card-head">
                <div className="weapon-copy">
                  <h3 className="weapon-name">{primaryName}</h3>
                  <p className="weapon-kicker">{primaryDef.blurb}</p>
                </div>
                {/* Run 2.8: real 3D render of the primary's GLB model replaces the line-art glyph. */}
                <WeaponPreview weaponId={primaryDef.id} team={politician.team} alt={`${primaryName} 3D render`} />
              </div>
              <StatBars stats={primaryStats} compact />
              <div className="weapon-secondary" data-secondary={secondaryId} data-testid="secondary-slot">
                <span className="slot-chip">2</span>
                <WeaponPreview
                  weaponId={secondaryId}
                  team={politician.team}
                  className="weapon-preview--secondary"
                  alt={`${secondaryName} 3D render`}
                />
                <span className="weapon-secondary-copy">
                  <strong>{secondaryName}</strong>
                  <span className="secondary-detail">
                    {secondaryId === "scattergun"
                      ? "Wave Scattergun · 9 pellets / close-range knockback"
                      : "Talking Point Rifle · full-auto backup at range"}
                  </span>
                  <span className="secondary-rule">Slot 2 always holds a different class than slot 1 · press 1 / 2 in the arena</span>
                </span>
              </div>
              <div className="melee-picker">
                <div className="melee-picker-head">
                  <span className="slot-chip slot-chip--melee">V</span>
                  <span className="melee-picker-title">Melee skin</span>
                  <span className="melee-picker-note">Same stats · blindside bonus</span>
                </div>
                <div className="melee-tabs" role="radiogroup" aria-label="Melee skin">
                  {MELEE_SKINS.map((skin) => {
                    const selected = skin.id === melee;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected ? 0 : -1}
                        className={`melee-tab${selected ? " is-selected" : ""}`}
                        title={skin.kicker}
                        onPointerEnter={() => playSfx("uiHover")}
                        onClick={() => {
                          unlockAudio();
                          playSfx("uiSelect");
                          onSelectMelee(skin.id);
                        }}
                      >
                        <span className="melee-tab-name">{skin.name}</span>
                        <span className="melee-tab-kicker">{skin.kicker}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>

        <section
          ref={stageRef}
          id="inspect-stage"
          className={`inspect-stage${dragging ? " is-dragging" : ""}`}
          aria-label={`Inspect stage for ${politician.name}. Drag or use the arrow keys to rotate the 3D figure.`}
          tabIndex={0}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={endStageDrag}
          onPointerCancel={endStageDrag}
          onKeyDown={onStageKeyDown}
          onDoubleClick={resetInspect}
        >
          <div className="stage-watermark" aria-hidden="true">
            {politician.lastName.toUpperCase()}
          </div>
          <div className="stage-disc" aria-hidden="true" />
          <div className="stage-ring" aria-hidden="true" />
          <div className="stage-topline">
            <p className="stage-class">
              <span>Class</span>
              {classDef.name}
            </p>
            <p className="stage-party">
              <span className={`party-chip party-chip--${politician.team}`}>{politician.party}</span>
              {politician.teamName} ticket
            </p>
          </div>

          <InspectStage
            politician={politician}
            primary={primary}
            melee={melee}
            cosmetics={appliedCosmetics}
            controllerRef={inspectRef}
          />

          <div className="stage-nameplate">
            <h2 className="stage-name">{politician.name}</h2>
            <p className="stage-slogan">
              &ldquo;{politician.slogan}&rdquo;
              <span className="meta-slash">/</span>
              {classDef.name}
            </p>
            <p className="stage-note">{classDef.stageNote}</p>
            <BannerChip
              bannerId={profile.equipped.banner}
              player={politician.lastName.toUpperCase()}
              title={levelFromXp(profile.xp).title}
              label="Equipped banner"
              className="stage-banner"
            />
          </div>

          <div className="stage-inspect-hint" aria-hidden="true">
            <DragIcon />
            <span>DRAG TO INSPECT</span>
            <span className="stage-keys">
              <kbd className="keycap keycap--dark">&larr;</kbd>
              <kbd className="keycap keycap--dark">&rarr;</kbd>
            </span>
          </div>
          <span className="script-note stage-joke" aria-hidden="true">
            ask me about my approval rating
          </span>
        </section>
      </main>
      )}
      {tab === "shop" && <ShopScreen politicianName={politician.lastName} candidateKey={politician.id} />}
      {tab === "pass" && <PassScreen />}
      {tab === "locker" && <LockerScreen politician={politician} primary={primary} melee={melee} />}
      </div>

      {tab === "loadout" && (
      <footer className="loadout-footer">
        <div className="footer-left">
          {/* Controls live on their own full-width row, above the disclaimer and Deploy. */}
          <ul className="control-legend" aria-label="Controls">
            {CONTROL_LEGEND.map((control) => (
              <li key={control.keys} className="legend-item">
                <kbd className="keycap">{control.keys}</kbd>
                <span>{control.action}</span>
              </li>
            ))}
          </ul>
          <div className="footer-row">
            <p className="parody-disclaimer">
              A work of parody. Any resemblance to actual presidents is purely coincidental and
              extremely funny.
            </p>
            <div className="footer-deploy">
              {deployError && (
                <p className="deploy-error" role="alert">
                  {deployError}
                </p>
              )}
              <DeployButton onClick={onDeploy} disabled={deploying} busy={deploying}>
                {deploying ? "Deploying" : "Deploy"}
              </DeployButton>
            </div>
          </div>
        </div>
      </footer>
      )}

      <ComingSoonModal open={donorOpen} onClose={() => setDonorOpen(false)} variant="donor" />

      {deploying && (
        <div className="deploy-wipe" aria-hidden="true">
          <div className="deploy-wipe-inner">
            <p className="deploy-wipe-kicker">PRESIDENTIAL ROYALE</p>
            <p className="deploy-wipe-title">{selectedMap.name}</p>
          </div>
        </div>
      )}
    </div>
  );
}

