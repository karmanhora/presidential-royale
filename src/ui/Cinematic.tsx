import { useSyncExternalStore, type CSSProperties } from "react";
import { getPolitician } from "../data/roster";
import { shopItem } from "../data/shop";
import { FEEL } from "../game/feel";
import type { SpecialKind } from "../game/specials";
import { getIntroCast, subscribeIntroCast } from "../state/introCast";
import { BannerChip } from "./BannerChip";

/**
 * Run 2.14 ultimate cinematic overlay: every president gets the widescreen letterbox moment
 * on X when the Public Opinion meter is full. The live canvas behind plays the president's
 * 3.0 s ult clip with the camera punch-in, world effects and per-president billboard; this
 * overlay adds the title card, the skip control, the timer bar and a compact strip of the
 * player's equipped skin / suit / hat / back / banner (same look as loadout, locker and arena).
 * Skip with the button or with Space / Enter / Esc.
 */

const KIND_BY_POLITICIAN: Record<string, SpecialKind> = {
  "ronald-grump": "rally",
  "george-shrub": "banner",
  "joel-byden": "train",
  "barry-obama": "orator",
};

function configFor(kind: SpecialKind) {
  const entry = Object.entries(FEEL.ultimate.byPolitician).find(([, value]) => value.kind === kind);
  return (entry?.[1] ?? FEEL.ultimate.byPolitician["ronald-grump"]);
}

function itemName(id: string | null | undefined, fallback: string): string {
  if (!id) return fallback;
  return shopItem(id)?.name ?? id;
}

interface CinematicProps {
  /** Seconds left on the cinematic clock (from the HUD snapshot). */
  seconds: number;
  /** Full cinematic length in seconds. */
  total: number;
  /** Which president's ultimate is playing. */
  kind?: SpecialKind;
  onSkip?: () => void;
}

export function Cinematic({ seconds, total, kind = "rally", onSkip }: CinematicProps) {
  const c = configFor(kind);
  const cast = useSyncExternalStore(subscribeIntroCast, getIntroCast);
  const player = cast?.members.find((m) => m.isPlayer) ?? null;
  const politician = getPolitician(player?.politicianId ?? "ronald-grump");
  const equipped = player?.equipped ?? null;
  const ratio = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  const elapsed = Math.max(0, total - seconds);
  const punch = Math.max(0, Math.min(1, elapsed / FEEL.ultimate.punchSeconds));
  const style = {
    "--cine-bar": `${FEEL.ultimate.letterboxPct}vh`,
    "--cine-accent": c.accent,
    "--cine-punch": punch.toFixed(3),
  } as CSSProperties;
  const kindKey = Object.keys(KIND_BY_POLITICIAN).find((id) => KIND_BY_POLITICIAN[id] === kind) ?? "ronald-grump";
  return (
    <section
      className={`cinematic cinematic--${c.kind}`}
      role="dialog"
      aria-label={`Ultimate cinematic: ${c.title}`}
      data-testid="cinematic"
      data-kind={c.kind}
      data-president={kindKey}
      style={style}
    >
      <div className="cinematic-bar cinematic-bar--top">
        <span className="cinematic-live">
          <span className="cinematic-live-dot" aria-hidden="true" />
          Live · Public Opinion Ultimate
        </span>
        <span className="cinematic-skip">
          <button type="button" className="cinematic-skip-btn" onClick={onSkip} data-testid="skip-cinematic">
            Skip ▸
          </button>
          <span className="cinematic-hint">Space / Enter / Esc cancels · special still fires</span>
        </span>
      </div>
      <div className="cinematic-frame" aria-hidden="true" />
      <div className="cinematic-bar cinematic-bar--bottom">
        <div className="cinematic-caption">
          <span className="cinematic-kicker">{c.kicker}</span>
          <h2 className="cinematic-title">{c.title}</h2>
          <p className="cinematic-sub">{c.subtitle}</p>
        </div>
        <div className="cinematic-loadout" aria-label="Equipped look in the ultimate">
          <BannerChip
            bannerId={equipped?.banner ?? null}
            player={politician.lastName.toUpperCase()}
            title={player?.bannerTitle ?? cast?.playerTitle ?? ""}
            label="Equipped banner"
            className="cinematic-banner"
          />
          <ul className="cinematic-look-list">
            <li>
              <span>Skin</span>
              <strong>{itemName(equipped?.weaponSkin, "Standard issue")}</strong>
            </li>
            <li>
              <span>Suit</span>
              <strong>{itemName(equipped?.suit, "Campaign suit")}</strong>
            </li>
            <li>
              <span>Hat</span>
              <strong>{itemName(equipped?.hat, "None")}</strong>
            </li>
            <li>
              <span>Back</span>
              <strong>{itemName(equipped?.backBling, "None")}</strong>
            </li>
          </ul>
        </div>
        <div className="cinematic-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
      </div>
    </section>
  );
}
