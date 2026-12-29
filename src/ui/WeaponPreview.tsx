import { useEffect, useState } from "react";
import type { Team } from "../data/roster";
import { getWeaponPreview } from "../game/render/shopPreview";
import type { WeaponId } from "../game/weapons";

/**
 * Run 2.8: real 3D weapon render for the loadout cards (replaces the old line-art glyph).
 * Loads a baked studio frame of the weapon's v3 GLB model; shows a quiet skeleton until ready.
 */
export function WeaponPreview({
  weaponId,
  team,
  className = "",
  alt,
}: {
  weaponId: WeaponId;
  team: Team;
  className?: string;
  alt?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    void getWeaponPreview(weaponId, team).then(
      (next) => {
        if (live) setUrl(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [weaponId, team]);

  return (
    <div
      className={`weapon-preview${url ? " is-ready" : " is-loading"}${className ? ` ${className}` : ""}`}
      data-weapon={weaponId}
      data-ready={url ? "true" : "false"}
    >
      {url ? (
        <img src={url} alt={alt ?? `${weaponId} render`} draggable={false} />
      ) : (
        <span className="weapon-preview-skeleton" aria-hidden="true" />
      )}
    </div>
  );
}
