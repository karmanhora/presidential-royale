import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Politician } from "../data/roster";
import type { AppliedCosmetics } from "../game/cosmetics/apply";
import type { InspectSceneHandle } from "../game/render/inspectScene";
import type { MeleeSkinId, WeaponId } from "../game/weapons";

/** Starting rotation (degrees) and limits for the inspect turntable. */
export const INSPECT_START = { yaw: -14, pitch: 0 } as const;
export const INSPECT_LIMITS = { yaw: 64, pitch: 12 } as const;

export interface InspectController {
  setRotation(yawDeg: number, pitchDeg: number): void;
  getRotation(): { yaw: number; pitch: number };
}

interface InspectStageProps {
  politician: Politician;
  primary: WeaponId;
  melee: MeleeSkinId;
  /** Equipped shop cosmetics (suit, tie, weapon skin) for the selected candidate's team. */
  cosmetics?: AppliedCosmetics | null;
  controllerRef: MutableRefObject<InspectController | null>;
}

/**
 * 3D inspect canvas for the loadout stage. The scene module (Three.js) is loaded
 * with a dynamic import so the first paint never waits for it.
 */
export function InspectStage({ politician, primary, melee, cosmetics = null, controllerRef }: InspectStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<InspectSceneHandle | null>(null);
  const politicianRef = useRef(politician);
  politicianRef.current = politician;
  const primaryRef = useRef(primary);
  primaryRef.current = primary;
  const meleeRef = useRef(melee);
  meleeRef.current = melee;
  const cosmeticsRef = useRef(cosmetics);
  cosmeticsRef.current = cosmetics;
  const reducedRef = useRef(
    typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [failed, setFailed] = useState(false);

  // Create the scene once on mount; it survives candidate changes.
  useEffect(() => {
    let cancelled = false;
    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const onMotionChange = (event: MediaQueryListEvent): void => {
      reducedRef.current = event.matches;
      handleRef.current?.setReducedMotion(event.matches);
    };
    motionQuery?.addEventListener("change", onMotionChange);

    const boot = async (): Promise<void> => {
      try {
        const { createInspectScene } = await import("../game/render/inspectScene");
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const handle = createInspectScene(canvas, politicianRef.current, cosmeticsRef.current);
        handleRef.current = handle;
        handle.setLoadout(primaryRef.current, meleeRef.current);
        handle.setReducedMotion(reducedRef.current);
        handle.setRotation(INSPECT_START.yaw, INSPECT_START.pitch);
        controllerRef.current = {
          setRotation(yawDeg: number, pitchDeg: number) {
            handle.setRotation(yawDeg, pitchDeg);
          },
          getRotation() {
            return { yaw: INSPECT_START.yaw, pitch: INSPECT_START.pitch };
          },
        };
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void boot();

    return () => {
      cancelled = true;
      motionQuery?.removeEventListener("change", onMotionChange);
      handleRef.current?.dispose();
      handleRef.current = null;
      controllerRef.current = null;
    };
  }, [controllerRef]);

  // Swap the figure when the candidate changes (the parent resets rotation too).
  useEffect(() => {
    const handle = handleRef.current;
    if (!handle) return;
    try {
      handle.setPolitician(politician);
    } catch {
      setFailed(true);
    }
  }, [politician]);

  // Show the chosen primary gun (or the built-in rifle) on the stage figure.
  useEffect(() => {
    handleRef.current?.setLoadout(primary, melee);
  }, [primary, melee]);

  // Equipped suit, tie and weapon skin (reloads the figure when they change).
  useEffect(() => {
    if (cosmetics) handleRef.current?.setCosmetics(cosmetics);
  }, [cosmetics]);

  if (failed) {
    return (
      <div className="stage-canvas-wrap stage-canvas-wrap--fallback">
        <p className="stage-fallback" role="status">
          3D preview unavailable on this device.
        </p>
      </div>
    );
  }

  return (
    <div className="stage-canvas-wrap" aria-hidden="true">
      <canvas ref={canvasRef} className="stage-canvas" />
    </div>
  );
}
