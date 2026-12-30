import { useMemo, useRef, useSyncExternalStore } from "react";
import { getPolitician } from "../data/roster";
import { resolveAppliedCosmetics } from "../game/cosmetics/apply";
import { getIntroCast, subscribeIntroCast } from "../state/introCast";
import { BannerChip } from "./BannerChip";
import { InspectStage, type InspectController } from "./InspectStage";

/**
 * Run 2.14 results ticket: a small 3D stage on the Match Over card with the player's operative
 * wearing the exact equipped suit, tie, hat and back bling from the match, next to the equipped
 * banner. Same cosmetics and same banner pipeline as loadout, locker, intro and arena, so the
 * results screen can never show a different look.
 */
export function ResultsTicket() {
  const cast = useSyncExternalStore(subscribeIntroCast, getIntroCast);
  const player = cast?.members.find((m) => m.isPlayer) ?? null;
  const politician = getPolitician(player?.politicianId ?? "ronald-grump");
  const controllerRef = useRef<InspectController | null>(null);
  const equipped = player?.equipped ?? null;
  const cosmetics = useMemo(
    () => (equipped ? resolveAppliedCosmetics(equipped, politician.team) : null),
    [equipped, politician.team],
  );
  if (!cast || !player) return null;
  return (
    <div className={`results-ticket results-ticket--${politician.team}`} data-testid="results-ticket">
      <div className="results-stage">
        <InspectStage
          politician={politician}
          primary={cast.primaryWeapon}
          melee={cast.melee}
          cosmetics={cosmetics}
          controllerRef={controllerRef}
        />
      </div>
      <div className="results-copy">
        <p className="results-kicker">Your ticket</p>
        <h3 className="results-name">{politician.name}</h3>
        <p className="results-sub">
          {player.className} · {politician.slogan}
        </p>
        <BannerChip
          bannerId={equipped?.banner ?? null}
          player={politician.lastName.toUpperCase()}
          title={player.bannerTitle}
          label="Equipped banner"
          className="results-banner"
        />
      </div>
    </div>
  );
}
