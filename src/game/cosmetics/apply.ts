import type * as THREE from "three";
import type { Team } from "../../data/roster";
import type { SuitDef, WeaponSkinDef } from "./cosmetics";
import { applySuit, applyTie, type TiePattern } from "./cosmetics";
import {
  COSMETICS,
  resolveBackBling,
  resolveHat,
  resolveSuit,
  resolveTie,
  resolveWeaponSkin,
  tieBaseFor,
  type BackBlingKind,
  type HatKind,
} from "../../data/shop";
import type { GunRig } from "../render/weaponModels";
import { applyWeaponSkin } from "./cosmetics";
import { attachAccessories } from "./accessories";

/** What the player currently wears, resolved for one team (camo follows the team). */
export interface AppliedCosmetics {
  weaponSkin: WeaponSkinDef | null;
  suit: SuitDef | null;
  tie: TiePattern | null;
  /** Centre-line tie base override for dark suits (Velvet Rally contrast fix). */
  tieBase: string | null;
  /** Equipped hat model, painted in team colours. */
  hat: HatKind | null;
  /** Equipped back-bling model, painted in team colours. */
  backBling: BackBlingKind | null;
  /** Equipped nameplate banner id, or null for the classic plate. */
  bannerId: string | null;
}

export const DEFAULT_COSMETICS: AppliedCosmetics = {
  weaponSkin: null,
  suit: null,
  tie: null,
  tieBase: null,
  hat: null,
  backBling: null,
  bannerId: null,
};

/**
 * Apply suit and tie to a cloned operative scene. Safe to call once per rig: every patched
 * material is derived from the mesh's original material (userData.prOriginal).
 */
export function applyOperativeCosmetics(
  root: THREE.Object3D,
  cosmetics: AppliedCosmetics | null | undefined,
  team: Team,
): void {
  if (!cosmetics) return;
  if (cosmetics.suit) applySuit(root, cosmetics.suit, team, COSMETICS);
  if (cosmetics.suit || cosmetics.tie || cosmetics.tieBase) {
    applyTie(root, cosmetics.tie, COSMETICS, cosmetics.tieBase);
  }
  if (cosmetics.hat || cosmetics.backBling) {
    attachAccessories(root, cosmetics.hat, cosmetics.backBling, team);
  }
}

/**
 * Re-skin a built gun rig in place. applyWeaponSkin swaps each mesh material for a patched clone
 * (originals stay in userData.prOriginal), so the rig's material list is rebuilt to match: the
 * Redacted Files ghost pass and dispose both follow the live materials.
 */
export function skinGunRig(rig: GunRig, skin: WeaponSkinDef | null): void {
  if (!skin || rig.root.userData.prSkinned === skin.id) return;
  // A second skin on the same rig re-skins from the saved originals inside applyWeaponSkin.
  applyWeaponSkin(rig.root, skin);
  rig.root.userData.prSkinned = skin.id;
  const live: THREE.Material[] = [];
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material;
    const list = Array.isArray(material) ? material : material ? [material] : [];
    for (const entry of list) {
      if (!live.includes(entry)) live.push(entry);
      const original = (mesh.userData as { prOriginal?: THREE.Material }).prOriginal;
      if (original && !live.includes(original)) live.push(original);
    }
  });
  rig.materials.length = 0;
  rig.materials.push(...live);
}

/** Equipped item ids as stored in the profile. */
export interface EquippedIds {
  emote: string;
  weaponSkin: string | null;
  suit: string | null;
  tie: string | null;
  hat: string | null;
  backBling: string | null;
  banner: string | null;
  /** Run 2.8 trail and knockout-effect ids (read by the arena renderer, not the operative). */
  trail?: string | null;
  ko?: string | null;
}

/** Resolve the profile's equipped ids for one team: camo follows the team, tie base follows the suit. */
export function resolveAppliedCosmetics(
  equipped: EquippedIds | null | undefined,
  team: Team,
): AppliedCosmetics {
  if (!equipped) return { ...DEFAULT_COSMETICS };
  const suit = resolveSuit(equipped.suit);
  return {
    weaponSkin: resolveWeaponSkin(equipped.weaponSkin, team),
    suit,
    tie: resolveTie(equipped.tie),
    tieBase: tieBaseFor(suit, team),
    hat: resolveHat(equipped.hat),
    backBling: resolveBackBling(equipped.backBling),
    bannerId: equipped.banner,
  };
}
