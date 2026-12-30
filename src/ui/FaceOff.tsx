import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { getPolitician } from "../data/roster";
import { FEEL } from "../game/feel";
import {
  getIntroCast,
  pickFeatured,
  subscribeIntroCast,
  type IntroCast,
} from "../state/introCast";
import { BannerChip } from "./BannerChip";

/**
 * Run 2.14 match intro overlay (11.6 s, skippable, every mode, bots included):
 * a live 3D cinematic canvas (introScene) behind a broadcast-style overlay. The suite phase
 * shows each president's original line with synth voice blips and the speaker's equipped
 * banner; the jump, skyfall, parachute and touchdown phases show phase titles over the 3D
 * shot. Space / Enter / Esc, the Skip button or losing the pointer lock ends it at once.
 */

type IntroPhase = "suite" | "jump" | "skyfall" | "parachute" | "land";

const PHASE_COPY: Record<Exclude<IntroPhase, "suite">, { kicker: string; title: string; sub: string }> = {
  jump: { kicker: "Campaign plane · Jump door", title: "Jump!", sub: "The whole lobby hits the door." },
  skyfall: { kicker: "Free fall", title: "Skyfall", sub: "Ten operatives. Two tickets. One landing zone." },
  parachute: { kicker: "Canopies open", title: "Parachute", sub: "Red stripes and blue stripes, straight to spawn." },
  land: { kicker: "Touchdown", title: "Boots on the ground", sub: "Both squads touch down. Match start." },
};

function phaseAt(elapsed: number): IntroPhase {
  if (elapsed < FEEL.intro.jumpStart) return "suite";
  if (elapsed < FEEL.intro.skyfallStart) return "jump";
  if (elapsed < FEEL.intro.parachuteStart) return "skyfall";
  if (elapsed < FEEL.intro.landStart) return "parachute";
  return "land";
}

interface IntroCanvasProps {
  cast: IntroCast | null;
  elapsed: number;
  holding: boolean;
  paused: boolean;
}

function IntroCanvas({ cast, elapsed, holding, paused }: IntroCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<{ setPaused(p: boolean): void; syncTo(e: number): void; dispose(): void } | null>(null);
  const [failed, setFailed] = useState(false);
  // Rebuild the 3D scene whenever the roster or any equipped look changes (Play Again rerolls
  // bots and can raise the level title), not only when the member ids change.
  const castKey = cast
    ? `${cast.playerTeam}|${cast.playerId}|${cast.spawns.red.x},${cast.spawns.red.z}|${cast.spawns.blue.x},${cast.spawns.blue.z}|` +
      cast.members
        .map((m) => {
          const e = m.equipped;
          return `${m.id}:${m.politicianId}:${m.team}:${m.isPlayer ? 1 : 0}:${m.bannerTitle}:${e.weaponSkin}:${e.suit}:${e.tie}:${e.hat}:${e.backBling}:${e.banner}`;
        })
        .join(",")
    : "none";

  useEffect(() => {
    let cancelled = false;
    let handle: { setPaused(p: boolean): void; syncTo(e: number): void; dispose(): void } | null = null;
    const activeCast = getIntroCast();
    if (!activeCast) return;
    const boot = async (): Promise<void> => {
      try {
        const { createIntroScene } = await import("../game/render/introScene");
        if (cancelled || !canvasRef.current) return;
        handle = createIntroScene(canvasRef.current, activeCast);
        handleRef.current = handle;
        handle.setPaused(true);
      } catch (error) {
        console.warn("Match intro scene failed to start.", error);
        if (!cancelled) setFailed(true);
      }
    };
    void boot();
    return () => {
      cancelled = true;
      handleRef.current = null;
      handle?.dispose();
      handle = null;
    };
  }, [castKey]);

  useEffect(() => {
    handleRef.current?.setPaused(holding || paused);
  }, [holding, paused]);

  useEffect(() => {
    handleRef.current?.syncTo(elapsed);
  }, [elapsed]);

  if (failed) return <div className="intro-canvas-fallback" aria-hidden="true" />;
  return <canvas ref={canvasRef} className="intro-canvas" data-testid="intro-canvas" aria-hidden="true" />;
}

interface FaceOffProps {
  /** Seconds left on the intro clock (from the HUD snapshot). */
  seconds: number;
  /** Full intro length in seconds. */
  total: number;
  onSkip?: () => void;
  paused?: boolean;
  /** Seconds already shown (unrounded), used only for still-frame QA probes. */
  clockOffset?: number;
}

export function FaceOff({ seconds, total, onSkip, paused = false, clockOffset = 0 }: FaceOffProps) {
  const cast = useSyncExternalStore(subscribeIntroCast, getIntroCast);
  const totalSeconds = total > 0 ? total : FEEL.intro.seconds;
  const elapsed = Math.max(0, Math.min(totalSeconds, totalSeconds - seconds + clockOffset));
  // The engine holds the intro clock at full length until the cinematic GLBs are ready;
  // treat that hold as paused so the 3D clock starts on the same frame as the countdown.
  const holding = seconds >= totalSeconds - 0.001;
  const phase = phaseAt(elapsed);
  const fadeIn = elapsed < 0.28 ? 1 - elapsed / 0.28 : 0;
  const fadeOut = seconds < FEEL.intro.endFadeSeconds ? 1 - Math.max(0, seconds) / FEEL.intro.endFadeSeconds : 0;

  // Suite line: which president speaks, and how far the typewriter has run.
  const raw = (elapsed - FEEL.intro.lineStart) / FEEL.intro.lineSeconds;
  const lineIndex = raw < 0 ? 0 : Math.min(FEEL.intro.order.length - 1, Math.floor(raw));
  const politicianId = FEEL.intro.order[lineIndex] ?? FEEL.intro.order[0];
  const politician = getPolitician(politicianId);
  const featured = cast ? pickFeatured(cast, politicianId) : null;
  const speakerName = featured
    ? getPolitician(featured.politicianId).lastName.toUpperCase()
    : politician.lastName.toUpperCase();
  const speakerTitle = featured?.bannerTitle ?? "";
  const line = FEEL.intro.lines[politicianId] ?? "";
  const local = raw < 0 ? 0 : Math.min(1, Math.max(0, raw - lineIndex));
  const reveal = raw < 0 ? 0 : Math.max(0, Math.min(line.length, Math.round(local * (line.length + 5))));
  const shownLine = line.slice(0, reveal);
  const typing = reveal > 0 && reveal < line.length;
  const isYourPresident = cast ? featured?.isPlayer === true : politicianId === "ronald-grump";
  const phaseCopy = phase === "suite" ? null : PHASE_COPY[phase];
  const ratio = Math.max(0, Math.min(1, elapsed / totalSeconds));
  const overlayStyle = {
    "--intro-fade-in": fadeIn.toFixed(3),
    "--intro-fade-out": fadeOut.toFixed(3),
  } as CSSProperties;

  return (
    <section
      className={`match-intro phase-${phase}${paused ? " is-paused" : ""}`}
      role="dialog"
      aria-label="Match intro"
      data-testid="faceoff"
      data-phase={phase}
      data-line={phase === "suite" ? lineIndex : -1}
      data-president={phase === "suite" ? politicianId : undefined}
      style={overlayStyle}
    >
      <IntroCanvas cast={cast} elapsed={elapsed} holding={holding} paused={paused} />
      <div className="intro-shade" aria-hidden="true" />
      <div className="intro-bar intro-bar--top" aria-hidden="true" />

      <div className="intro-top">
        <span className="intro-kicker">
          <span className="intro-live-dot" aria-hidden="true" />
          Presidential Royale · Match Intro
        </span>
        <span className="intro-phase-pill" data-testid="intro-phase">
          {phase === "suite"
            ? `Presidential Suite · ${lineIndex + 1}/${FEEL.intro.order.length}`
            : PHASE_COPY[phase].title}
        </span>
        <span className="intro-skip">
          <button type="button" className="intro-skip-btn" onClick={onSkip} data-testid="skip-intro">
            Skip intro ▸
          </button>
          <span className="intro-hint">Space / Enter / Esc</span>
        </span>
      </div>

      {phase === "suite" && (
        <div className="intro-line-wrap" key={politicianId}>
          <article className={`intro-line-card team-${politician.team}`} data-testid="intro-line-card">
            <div className="intro-line-head">
              <div className="intro-line-who">
                <span className="intro-line-kicker">
                  {isYourPresident ? "Your candidate · Live from the suite" : "Live from the Presidential Suite"}
                </span>
                <h2 className="intro-line-name">{politician.name}</h2>
              </div>
              <span className={`intro-ticket intro-ticket--${politician.team}`}>
                {politician.team === "red" ? "Republican Ticket" : "Democratic Ticket"}
              </span>
            </div>
            <div className="intro-line-body">
              <p className="intro-line-text" data-testid="intro-line-text">
                “{shownLine}
                {typing || reveal < line.length ? <span className="intro-caret" aria-hidden="true" /> : null}
                {reveal >= line.length ? "”" : ""}
              </p>
              <span className={`intro-voice${typing ? " is-voicing" : ""}`} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="intro-line-foot">
              <span className="intro-line-tag">
                {featured?.isPlayer ? "Your loadout" : featured ? "Squad loadout" : "Official ticket"} ·{" "}
                {politician.slogan}
              </span>
              <BannerChip
                bannerId={featured?.equipped.banner ?? null}
                player={speakerName}
                title={speakerTitle}
                label="Equipped banner"
                className="intro-line-banner"
              />
            </div>
          </article>
        </div>
      )}

      {phaseCopy && (
        <div className="intro-phase-card" key={phase} data-testid="intro-phase-card">
          <p className="intro-phase-kicker">{phaseCopy.kicker}</p>
          <h2 className="intro-phase-title">{phaseCopy.title}</h2>
          <p className="intro-phase-sub">{phaseCopy.sub}</p>
        </div>
      )}

      {phase !== "suite" && cast && (
        <div className="intro-teams" aria-hidden="true">
          <span className={`intro-team-chip intro-team-chip--${cast.playerTeam}`}>
            {cast.playerTeam === "red" ? "Republican Ticket" : "Democratic Ticket"} · your squad
          </span>
          <span className={`intro-team-chip intro-team-chip--${cast.playerTeam === "red" ? "blue" : "red"}`}>
            {cast.playerTeam === "red" ? "Democratic Ticket" : "Republican Ticket"} · rivals
          </span>
        </div>
      )}

      <div className="intro-fade" aria-hidden="true" />
      <div className="intro-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </section>
  );
}
