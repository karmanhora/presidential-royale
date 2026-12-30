import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getPolitician, type Politician } from "../data/roster";

/**
 * Run 2.13 face-off screen: a 3-second skippable intro before every match. The four presidents
 * (both tickets) stand large on a live 3D stage, each with a name and one short line.
 */

const FACE_OFF_POLITICIANS: readonly Politician[] = [
  getPolitician("ronald-grump"),
  getPolitician("george-shrub"),
  getPolitician("joel-byden"),
  getPolitician("barry-obama"),
];

interface FaceOffStageProps {
  politicians: readonly Politician[];
}

function FaceOffStage({ politicians }: FaceOffStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let handle: { dispose(): void } | null = null;
    const boot = async (): Promise<void> => {
      try {
        const { createFaceOffScene } = await import("../game/render/faceOffScene");
        if (cancelled || !canvasRef.current) return;
        handle = createFaceOffScene(canvasRef.current, politicians as Politician[]);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void boot();
    return () => {
      cancelled = true;
      handle?.dispose();
      handle = null;
    };
  }, [politicians]);

  if (failed) return null;
  return <canvas ref={canvasRef} className="faceoff-canvas" aria-hidden="true" />;
}

interface FaceOffProps {
  /** Seconds left on the intro clock (from the HUD snapshot). */
  seconds: number;
  /** Full intro length in seconds. */
  total: number;
  onSkip?: () => void;
}

export function FaceOff({ seconds, total, onSkip }: FaceOffProps) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  return (
    <section className="faceoff" role="dialog" aria-label="Face-off intro" data-testid="faceoff">
      <FaceOffStage politicians={FACE_OFF_POLITICIANS} />
      <div className="faceoff-top">
        <span className="faceoff-kicker">Face-off</span>
        <span className="faceoff-count">Match starts in {Math.max(1, Math.ceil(seconds))}</span>
      </div>
      <div className="faceoff-teams" aria-hidden="true">
        <span className="faceoff-team faceoff-team--red">Republican Ticket</span>
        <span className="faceoff-team faceoff-team--blue">Democratic Ticket</span>
      </div>
      <div className="faceoff-cards">
        {FACE_OFF_POLITICIANS.map((p, i) => (
          <article
            key={p.id}
            className={`faceoff-card faceoff-card--${p.team}`}
            data-team={p.team}
            style={{ "--card-index": i } as CSSProperties}
          >
            <h2 className="faceoff-name">{p.name}</h2>
            <p className="faceoff-line">{p.slogan}</p>
          </article>
        ))}
      </div>
      <div className="faceoff-skip">
        <button type="button" className="faceoff-skip-btn" onClick={onSkip} data-testid="skip-intro">
          Skip intro ▸
        </button>
        <span className="faceoff-hint">Space / Enter / Esc</span>
      </div>
      <div className="faceoff-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </section>
  );
}
