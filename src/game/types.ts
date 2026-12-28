import type { CampaignClass, Politician, Team } from "../data/roster";
import type { SfxName } from "./audio/synth";
import type { BannerKind, MemeItemId, PadId, TauntId } from "./meme";
import type { WeaponId } from "./weapons";

export type Vec3 = { x: number; y: number; z: number };

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  fov: number;
}

export interface TracerEvent {
  type: "tracer";
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  color: [number, number, number];
  width: number;
}

export interface BurstEvent {
  type: "burst";
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  count: number;
  team: Team;
  knockout: boolean;
}

export interface MuzzleEvent {
  type: "muzzle";
  x: number;
  y: number;
  z: number;
  weapon: WeaponId;
}

export interface HitmarkerEvent {
  type: "hitmarker";
  kind: "hit" | "knockout";
}

/** Sound cue published by the simulation. The audio layer alone decides how it sounds. */
export interface SfxEvent {
  type: "sfx";
  name: SfxName;
  /** World position for attenuation (optional). */
  x?: number;
  z?: number;
  /** Generic magnitude, e.g. landing speed. */
  value?: number;
}

export type SimEvent = TracerEvent | BurstEvent | MuzzleEvent | HitmarkerEvent | SfxEvent;

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyote: number;
  jumpBuffer: number;
  crouching: boolean;
  crouchBlend: number;
  sliding: boolean;
  slideTimer: number;
  slideDirX: number;
  slideDirZ: number;
  slideSpeed: number;
  sprinting: boolean;
  aiming: boolean;
  speed: number;
  weaponSlot: 0 | 1;
  ammo: [number, number];
  reserve: [number, number];
  fireCooldown: number;
  muzzleKick: number;
  reloading: boolean;
  reloadTimer: number;
  reloadOutSent: boolean;
  reloadInSent: boolean;
  swapToSlot: 0 | 1 | null;
  swapTimer: number;
  abilityTimer: number;
  cameraDist: number;
  /** Meme layer. */
  heldItem: MemeItemId | null;
  taunt: TauntId;
  tauntTimer: number;
  redactedTimer: number;
  shieldTimer: number;
  laserTimer: number;
  filibusterTimer: number;
  micFlash: number;
}

export interface DummyState {
  id: number;
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  team: Team;
  facing: number;
  active: boolean;
  hp: number;
  maxHp: number;
  flashTimer: number;
  respawnTimer: number;
  spawnTimer: number;
  recoilX: number;
  recoilZ: number;
  recoilVX: number;
  recoilVZ: number;
  /** Sleepy Grenade nap timer. */
  sleepTimer: number;
}

export interface MemePadState {
  id: PadId;
  label: string;
  x: number;
  z: number;
  item: MemeItemId | null;
  /** Index in PAD_ROTATION for the next item this pad will show. */
  nextIndex: number;
  respawnTimer: number;
  itemTimer: number;
}

export interface FeedEntry {
  id: number;
  line: string;
  team: Team;
}

export interface KnockoutBanner {
  serial: number;
  kind: BannerKind;
  timer: number;
  maxTimer: number;
}

export interface GrenadeState {
  active: boolean;
  flying: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  cloudTimer: number;
  cloudX: number;
  cloudZ: number;
}

export interface SimulationState {
  time: number;
  matchTimer: number;
  team: Team;
  politicianId: string;
  classId: CampaignClass["id"];
  baseFov: number;
  player: PlayerState;
  dummies: DummyState[];
  camera: CameraPose;
  prevCamera: CameraPose;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevYaw: number;
  abilitySerial: number;
  rng: number;
  events: SimEvent[];
  steps: number;
  /** Meme layer. */
  pads: MemePadState[];
  feed: FeedEntry[];
  banner: KnockoutBanner | null;
  bannerSerial: number;
  knockoutCount: number;
  grenade: GrenadeState;
  stepAccum: number;
  stepFoot: 0 | 1;
}

export interface SimulationInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jumpHeld: boolean;
  crouchHeld: boolean;
  aimHeld: boolean;
  fireHeld: boolean;
  jumpPressed: boolean;
  crouchPressed: boolean;
  reloadPressed: boolean;
  firePressed: boolean;
  slotPressed: 0 | 1 | null;
  abilityPressed: boolean;
  useItemPressed: boolean;
  tauntPressed: boolean;
  lookDX: number;
  lookDY: number;
}

export interface PoliticianLoadout {
  politician: Politician;
  classId: CampaignClass["id"];
}
