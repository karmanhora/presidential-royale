import type { Team } from "../data/roster";
import type { EquippedIds } from "../game/cosmetics/apply";
import type { MatchMode } from "../game/types";
import type { MeleeSkinId, WeaponId } from "../game/weapons";

/**
 * Run 2.14 match intro cast: the exact operatives in the live simulation (player + nine bots)
 * with the same equipped cosmetics the arena uses. GameEngine writes it on every match start
 * (Deploy and Play Again); the intro overlay and the 3D intro scene read it.
 */
export interface IntroCastMember {
  /** "player" or "bot-<id>". */
  id: string;
  politicianId: string;
  team: Team;
  isPlayer: boolean;
  equipped: EquippedIds;
  /** Title line printed on the member's nameplate banner. */
  bannerTitle: string;
  className: string;
}

export interface IntroSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface IntroCast {
  mode: MatchMode;
  mapId: string;
  playerTeam: Team;
  playerId: string;
  primaryWeapon: WeaponId;
  melee: MeleeSkinId;
  playerTitle: string;
  members: IntroCastMember[];
  spawns: Record<Team, IntroSpawn>;
}

let currentCast: IntroCast | null = null;
const listeners = new Set<() => void>();

export function setIntroCast(cast: IntroCast): void {
  currentCast = cast;
  for (const listener of listeners) listener();
}

export function getIntroCast(): IntroCast | null {
  return currentCast;
}

export function subscribeIntroCast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The operative shown on the suite podium for one president: the player first, then an ally,
 * then a rival. Null when no operative in this match plays that president.
 */
export function pickFeatured(cast: IntroCast, politicianId: string): IntroCastMember | null {
  const mine = cast.members.find((m) => m.politicianId === politicianId && m.isPlayer);
  if (mine) return mine;
  const ally = cast.members.find(
    (m) => m.politicianId === politicianId && m.team === cast.playerTeam,
  );
  if (ally) return ally;
  return cast.members.find((m) => m.politicianId === politicianId) ?? null;
}

/** Team side of a member's squad for intro formations. */
export function isPlayerSide(cast: IntroCast, member: IntroCastMember): boolean {
  return member.team === cast.playerTeam;
}
