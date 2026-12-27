import type { CampaignClass, Politician, Team } from "../data/roster";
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

export type SimEvent = TracerEvent | BurstEvent | MuzzleEvent | HitmarkerEvent;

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
  swapToSlot: 0 | 1 | null;
  swapTimer: number;
  abilityTimer: number;
  cameraDist: number;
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
  lookDX: number;
  lookDY: number;
}

export interface PoliticianLoadout {
  politician: Politician;
  classId: CampaignClass["id"];
}
