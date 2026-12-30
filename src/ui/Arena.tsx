import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GameMap } from "../game/maps/types";
import type { PoliticianLoadout } from "../game/types";
import { GameEngine } from "../game/GameEngine";
import {
  applyAudioSettings,
  getAudioDebug,
  playImpact,
  playSfx,
  playSupersonicSnap,
  playWorldSfx,
} from "../game/audio/audio";
import { getHudSnapshot, resetHits, subscribeHud } from "../state/hudStore";
import type { GameSettings } from "../state/settings";
import { Hud } from "./Hud";

interface ArenaProps {
  loadout: PoliticianLoadout;
  /** Loaded arena (Maple Heights or Capitol Hill Plaza); fixed for this arena visit. */
  map: GameMap;
  settings: GameSettings;
  paused: boolean;
  onPauseRequest: () => void;
  /** Run 2.8: Return to Lobby on the results screen. */
  onReturnToLobby: () => void;
}

export function Arena({ loadout, map, settings, paused, onPauseRequest, onReturnToLobby }: ArenaProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const onPauseRef = useRef(onPauseRequest);
  onPauseRef.current = onPauseRequest;
  const initialRef = useRef({ loadout, map, settings });
  const prevPaused = useRef(paused);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const hud = useSyncExternalStore(subscribeHud, getHudSnapshot);
  const matchOverRef = useRef(hud.matchOver);
  matchOverRef.current = hud.matchOver;

  // Create the engine once per arena visit. React state updates are the only way the shell talks to it.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    resetHits();
    const engine = new GameEngine(
      canvas,
      initialRef.current.loadout,
      initialRef.current.settings,
      {
        onPauseRequest: () => onPauseRef.current(),
        onLockChange: (nextLocked) => setLocked(nextLocked),
      },
      initialRef.current.map,
    );
    engineRef.current = engine;
    window.__RVD_DEBUG__ = {
      engine,
      // QA surface for audio probes: drive individual cues and read the mixer counters.
      audio: { applyAudioSettings, getAudioDebug, playImpact, playSfx, playSupersonicSnap, playWorldSfx },
    };
    engine.start();
    setReady(true);
    // Chrome needs a user gesture for pointer lock. The Deploy click may still count; if not, the
    // arena shows one click-to-capture prompt and never fires a shot from that click.
    engine.requestPointerLock();

    return () => {
      if (window.__RVD_DEBUG__?.engine === engine) delete window.__RVD_DEBUG__;
      engineRef.current = null;
      engine.dispose();
      resetHits();
    };
  }, []);

  // Pause/resume and the pointer-lock request on resume.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const wasPaused = prevPaused.current;
    prevPaused.current = paused;
    engine.setPaused(paused);
    // Never grab the mouse again once the match is over: the end card needs the cursor.
    if (wasPaused && !paused && !matchOverRef.current) engine.requestPointerLock();
  }, [paused]);

  // Live-apply settings changes made in the pause card.
  useEffect(() => {
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Escape should pause even when the pointer is not locked (for example after a denied lock request).
  // Run 2.13: while the face-off intro is up, Space, Enter and Esc skip it instead of pausing.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // While the pause dialog is open, its own buttons and Esc handle the keys. Never skip the
      // intro or cinematic behind the dialog.
      if (pausedRef.current || document.querySelector("dialog[open]")) return;
      const engine = engineRef.current;
      const skipKey = event.key === " " || event.key === "Enter" || event.key === "Escape";
      if (engine?.isIntroActive() && skipKey) {
        event.preventDefault();
        event.stopPropagation();
        engine.skipIntro();
        return;
      }
      if (engine?.isCinematicActive() && skipKey) {
        event.preventDefault();
        event.stopPropagation();
        engine.skipCinematic();
        return;
      }
      if (event.key !== "Escape" || matchOverRef.current) return;
      onPauseRef.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const requestLock = useCallback(() => {
    engineRef.current?.requestPointerLock();
  }, []);

  const playAgain = useCallback(() => {
    engineRef.current?.restartMatch();
  }, []);

  const skipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const skipCinematic = useCallback(() => {
    engineRef.current?.skipCinematic();
  }, []);

  return (
    <div className={`arena team-${loadout.politician.team}${locked ? " is-locked" : ""}`}>
      <canvas
        ref={canvasRef}
        className="arena-canvas"
        aria-label={`${map.name} arena`}
        tabIndex={-1}
      />
      {ready && (
        <Hud
          onPlayAgain={playAgain}
          onReturnToLobby={onReturnToLobby}
          onSkipIntro={skipIntro}
          onSkipCinematic={skipCinematic}
          paused={paused}
        />
      )}
      {ready && !locked && !paused && !hud.matchOver && !hud.introActive && !hud.cinematicActive && (
        <div className="arena-lock">
          <button type="button" className="lock-card" onClick={requestLock}>
            <span className="lock-card-title">Click to capture mouse</span>
            <span className="lock-card-sub">WASD moves. Mouse aims. B switches view. Esc pauses.</span>
          </button>
        </div>
      )}
    </div>
  );
}
