import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CAMPAIGN_CLASSES, getPolitician, type Politician, type Team } from "../../data/roster";
import { bannerDataUrl, resolveBanner, resolveKoEffect, resolveTrail, type KoEffectKind, type TrailKind } from "../../data/shop";
import { resolveAppliedCosmetics, type AppliedCosmetics, type EquippedIds } from "../cosmetics/apply";
import { QUALITY_SPEC, type Quality } from "../../state/settings";
import { getProfile } from "../../state/profile";
import { levelFromXp } from "../../data/economy";
import { eyeY } from "../aim";
import { clampRenderCamera } from "../camera";
import type { GameMap, MapPickupKind, MapSky } from "../maps/types";
import type { DistrictZone } from "../map";
import { clamp, lerp } from "../math";
import { specialForPolitician, type SpecialKind } from "../specials";
import { mapleLightingFor, resolveMapleLightingPreset, type MapleLightingPreset } from "../maps/maple";
import type {
  BotState,
  BurstEvent,
  CameraPose,
  MeleeEvent,
  PlayerState,
  SimulationState,
  SimEvent,
  TracerEvent,
} from "../types";
import { RESPAWN_TIME } from "../simulation";
import { hasLineOfSight } from "../bot";
import { FEEL, ultimateForPolitician } from "../feel";
import { BOBBLEHEAD_POLITICIAN_ID, isBobbleheadTestActive } from "./bobbleheadGrump";
import { RIFLE } from "../weapons";
import { ArsenalWorldFx } from "./arsenalFx";
import { loadBannerProp } from "./cinematicAssets";
import { buildArenaGeometries } from "./buildArena";
import { createArenaTextures, type ArenaTextureKey, type ArenaTextures } from "./arenaTextures";
import { MemeWorldFx } from "./memeFx";
import { OperativeRig, type CharacterDebugStats } from "./operative";
import { preloadWeaponModels, setWeaponEnvironment } from "./weaponModels";
import {
  FLAG_PICKUP_SCALE,
  MAP_PICKUP_SCALES,
  PickupModel,
  loadPickupTemplate,
  pickupLoadLog,
  preloadPickupModels,
  type PickupModelName,
} from "./pickupModels";
import { FirstPersonViewModel } from "./viewmodel";

/** Equipped shop items and level title handed to the arena renderer when a match starts. */
export interface RendererCosmetics {
  equipped: EquippedIds;
  title: string;
}

const MAX_TRACERS = 96;
const MAX_PARTICLES = 180;
const BOT_KNOCKOUT_HOLD = 0.9;
const TEAM_HEX: Record<Team, string> = { red: "#b3232a", blue: "#1d4e9e" };
const EXPOSURE = 1.0;
const BLOOM_STRENGTH = 0.36;
const BLOOM_RADIUS = 0.55;
const BLOOM_THRESHOLD = 0.95;

/** Run 2.14: per-president billboard for the ultimate cinematic (original procedural art). */
function makeCinematicBillboardTexture(text: string, accent: string, badge: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 768, 320);
    // Starburst badge with a bright edge.
    g.save();
    g.translate(384, 160);
    const spikes = 18;
    g.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 150 : 114;
      const x = Math.cos(a) * r * 1.55;
      const y = Math.sin(a) * r * 0.86;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = badge;
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = accent;
    g.stroke();
    g.restore();
    // Fit the text to the badge width.
    const label = text.toUpperCase();
    let size = 148;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    do {
      g.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`;
      if (g.measureText(label).width <= 620) break;
      size -= 6;
    } while (size > 46);
    g.lineWidth = Math.max(12, size * 0.16);
    g.strokeStyle = "#241423";
    g.strokeText(label, 384, 166);
    g.lineWidth = Math.max(5, size * 0.065);
    g.strokeStyle = "#fff6e4";
    g.strokeText(label, 384, 166);
    g.fillStyle = accent;
    g.fillText(label, 384, 166);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Run 2.14: rotating sunburst behind the Orator (and any future rays effect). */
function makeSunburstTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 512, 512);
    g.translate(256, 256);
    const rays = 18;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / rays * 0.46;
      const grad = g.createRadialGradient(0, 0, 16, 0, 0, 250);
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.35, accent);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, 250, a0, a1);
      g.closePath();
      g.fill();
    }
    const core = g.createRadialGradient(0, 0, 4, 0, 0, 110);
    core.addColorStop(0, "rgba(255,255,255,0.95)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, 110, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.center.set(0.5, 0.5);
  return texture;
}

/** Run 2.14: stylized campaign locomotive that barrels behind Byden during his ultimate. */
function createCinematicTrain(): THREE.Group {
  const group = new THREE.Group();
  group.name = "CinematicTrain";
  const navy = new THREE.MeshStandardMaterial({ color: 0x1c3a7c, roughness: 0.42, metalness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xd9b13b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x4a3400,
    emissiveIntensity: 0.45,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x161b2b, roughness: 0.6, metalness: 0.45 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.55 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff1b0, toneMapped: false });
  const beam = new THREE.MeshBasicMaterial({
    color: 0xffe49a,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  // Boiler along the Z axis (nose points -Z).
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.5, 20), navy);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 1.28, 0.1);
  group.add(boiler);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.66, 0.32, 20), gold);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.28, -1.2);
  group.add(nose);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 8, 24), gold);
  band.position.set(0, 1.28, 0.55);
  group.add(band);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 8, 24), cream);
  stripe.position.set(0, 1.28, -0.55);
  group.add(stripe);
  // Cab at the back.
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.55, 1.25), navy);
  cab.position.set(0, 1.72, 1.62);
  group.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 1.45), gold);
  cabRoof.position.set(0, 2.56, 1.62);
  group.add(cabRoof);
  for (const x of [-0.76, 0.76]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.55, 0.58), lamp);
    win.position.set(x, 2.0, 1.62);
    group.add(win);
  }
  // Smokestack.
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.62, 14), dark);
  stack.position.set(0, 2.16, -0.72);
  group.add(stack);
  const stackLip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.14, 14), gold);
  stackLip.position.set(0, 2.5, -0.72);
  group.add(stackLip);
  // Cowcatcher + headlight.
  const catcher = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.2, 1.0), gold);
  catcher.position.set(0, 0.5, -1.75);
  catcher.rotation.x = 0.55;
  group.add(catcher);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 3.1), dark);
  frame.position.set(0, 0.62, 0.2);
  group.add(frame);
  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 14), lamp);
  headlamp.rotation.x = Math.PI / 2;
  headlamp.position.set(0, 1.85, -1.18);
  group.add(headlamp);
  const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1.35, 5.2, 18, 1, true), beam);
  beamCone.rotation.x = -Math.PI / 2;
  beamCone.position.set(0, 1.55, -3.95);
  group.add(beamCone);
  // Wheels.
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 18);
  for (const x of [-0.74, 0.74]) {
    for (const z of [-0.72, 0.38, 1.48]) {
      const wheel = new THREE.Mesh(wheelGeo, dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.42, z);
      group.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 12), gold);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.42, z);
      group.add(hub);
    }
  }
  return group;
}

/** Run 2.13: soft gold floor glow for the cinematic pool under the player. */
function makeGoldGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 128, 8, 128, 128, 126);
    grad.addColorStop(0, "rgba(255,224,120,0.9)");
    grad.addColorStop(0.45, "rgba(255,190,60,0.38)");
    grad.addColorStop(1, "rgba(255,170,40,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function easeOutBack(k: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = k - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function easeOutBounce(k: number): number {
  if (k < 1 / 2.75) return 7.5625 * k * k;
  if (k < 2 / 2.75) {
    const u = k - 1.5 / 2.75;
    return 7.5625 * u * u + 0.75;
  }
  if (k < 2.5 / 2.75) {
    const u = k - 2.25 / 2.75;
    return 7.5625 * u * u + 0.9375;
  }
  const u = k - 2.625 / 2.75;
  return 7.5625 * u * u + 0.984375;
}

/** Run 2.13: soft gold star-burst sprite for the knockout flash. Original procedural texture. */
function makeKnockoutFlashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.3, "rgba(255,238,176,0.92)");
    grad.addColorStop(0.62, "rgba(255,205,80,0.4)");
    grad.addColorStop(1, "rgba(255,180,40,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const inner = i % 2 ? 20 : 16;
      const outer = i % 2 ? 52 : 62;
      ctx.strokeStyle = i % 2 ? "rgba(255,240,190,0.7)" : "rgba(255,252,235,0.95)";
      ctx.lineWidth = i % 2 ? 3 : 5;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * inner, 64 + Math.sin(a) * inner);
      ctx.lineTo(64 + Math.cos(a) * outer, 64 + Math.sin(a) * outer);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Run 2.12: bright downward chevron drawn above visible rivals (never allies, never through walls). */
function createEnemyMarkerTexture(colorHex: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const color = `#${new THREE.Color(colorHex).getHexString()}`;
  const chevron = (width: number, stroke: string): void => {
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(24, 28);
    ctx.lineTo(64, 82);
    ctx.lineTo(104, 28);
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };
  chevron(42, "rgba(24, 12, 26, 0.92)");
  chevron(28, color);
  chevron(9, "rgba(255, 255, 255, 0.9)");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

interface TracerSlot {
  active: boolean;
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  r: number;
  g: number;
  b: number;
  life: number;
  maxLife: number;
}

interface ConfettiSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  size: number;
  floorY: number;
  r: number;
  g: number;
  b: number;
}

export interface RenderStats {
  calls: number;
  triangles: number;
  pixelRatio: number;
  shadows: boolean;
  fog: boolean;
  bloom: boolean;
  exposure: number;
  quality: Quality;
  /** Run 2.13: active Maple Heights lighting preset (null on other maps). */
  lightingPreset: MapleLightingPreset | null;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function makeZoneLabelTexture(zone: DistrictZone): THREE.CanvasTexture {
  return canvasTexture(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    roundedRect(ctx, 6, 8, 500, 112, 56);
    ctx.fillStyle = "#f6eee0";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = zone.team ? (zone.team === "red" ? "#b3232a" : "#1d4e9e") : "#c9b99f";
    ctx.stroke();

    if (zone.team) {
      const accent = zone.team === "red" ? "#b3232a" : "#1d4e9e";
      ctx.fillStyle = accent;
      ctx.fillRect(34, 46, 36, 36);
      ctx.fillStyle = accent;
      ctx.font = '700 46px "Instrument Sans", Arial, sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.label.toUpperCase(), 90, 66);
    } else {
      ctx.fillStyle = "#241423";
      ctx.font = 'italic 700 62px "Playfair Display", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.label, 256, 67);
    }
  });
}

interface SignStyle {
  background: string;
  color: string;
  font: string;
  italic?: boolean;
  accent?: string;
}

function makeSignTexture(text: string, style: SignStyle): THREE.CanvasTexture {
  return canvasTexture(640, 144, (ctx) => {
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, 640, 144);
    ctx.strokeStyle = "rgba(246, 238, 224, 0.32)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 620, 124);
    if (style.accent) {
      ctx.fillStyle = style.accent;
      ctx.fillRect(0, 130, 640, 14);
    }
    ctx.fillStyle = style.color;
    ctx.font = style.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 320, 76);
  });
}

function buildSky(sky: MapSky, sunDir: readonly [number, number, number]): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(260, 32, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const horizon = new THREE.Color(sky.horizon);
  const rose = new THREE.Color(sky.rose);
  const top = new THREE.Color(sky.top);
  const below = new THREE.Color(sky.below);
  const sunTint = new THREE.Color(sky.sunTint);
  const tmp = new THREE.Color();
  const skyLift = sky.skyLift;
  const sdx = sunDir[0];
  const sdy = sunDir[1];
  const sdz = sunDir[2];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / 260;
    const y = position.getY(i) / 260;
    const z = position.getZ(i) / 260;
    if (y < 0) {
      tmp.copy(horizon).lerp(below, clamp(-y * 2.4, 0, 1));
    } else if (y < 0.26) {
      tmp.copy(horizon).lerp(rose, y / 0.26);
    } else {
      const t = clamp((y - 0.26) / 0.62, 0, 1);
      tmp.copy(rose).lerp(top, Math.pow(t, 0.8));
    }
    // Warm glow around the low sun and a brighter band along the horizon beneath it.
    const towardSun = Math.max(0, x * sdx + y * sdy + z * sdz);
    const horizonBand = Math.exp(-Math.abs(y - 0.04) * 9) * Math.max(0, x * sdx + z * sdz) * 0.2;
    const glowAmt = clamp(Math.pow(towardSun, 8) * 0.34 + Math.pow(towardSun, 40) * 0.44 + horizonBand, 0, 0.72);
    tmp.lerp(sunTint, glowAmt);
    colors[i * 3] = tmp.r * skyLift;
    colors[i * 3 + 1] = tmp.g * skyLift;
    colors[i * 3 + 2] = tmp.b * skyLift;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  group.add(mesh);

  // Early stars in the upper dome, fading out toward the bright horizon.
  const STAR_COUNT = sky.stars;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  let starSeed = 4242;
  const srand = (): number => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    const az = srand() * Math.PI * 2;
    const sy = 0.2 + Math.pow(srand(), 0.7) * 0.78;
    const ring = Math.sqrt(Math.max(0.01, 1 - sy * sy));
    starPos[i * 3] = Math.cos(az) * ring * 236;
    starPos[i * 3 + 1] = sy * 236;
    starPos[i * 3 + 2] = Math.sin(az) * ring * 236;
    const warm = srand();
    const fade = Math.min(1, Math.max(0, (sy - 0.18) / 0.42));
    const b = (0.35 + Math.pow(srand(), 1.6) * 1.15) * fade;
    starCol[i * 3] = b * (0.9 + warm * 0.3);
    starCol[i * 3 + 1] = b * 0.95;
    starCol[i * 3 + 2] = b * (1.15 - warm * 0.2);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 1.8,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  group.add(stars);

  // Sun disc and soft halo, far outside the playable space. Colours exceed 1.0 so
  // the half-res bloom pass catches the disc while ACES rolls the core off to warm white.
  const discPos = new THREE.Vector3(sdx, sdy, sdz).multiplyScalar(246);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(7.5, 28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.6, 2.5, 1.45), transparent: true, opacity: 0.96, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  disc.position.copy(discPos);
  disc.lookAt(0, 0, 0);
  disc.renderOrder = -9;
  disc.frustumCulled = false;
  group.add(disc);
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(25, 28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.5, 1.15, 0.62), transparent: true, opacity: 0.26, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  halo.position.copy(new THREE.Vector3(sdx, sdy, sdz).multiplyScalar(244));
  halo.lookAt(0, 0, 0);
  halo.renderOrder = -9;
  halo.frustumCulled = false;
  group.add(halo);
  return group;
}

/* ------------------------------ Run 2.8: pickups, flags, trails, KO effects ------------------------------ */

interface PickupVisual {
  kind: MapPickupKind;
  group: THREE.Group;
  /** Procedural pad (arc ring, beam, icon): shown while the GLB loads or if it fails. */
  fallback: THREE.Group;
  /** Rotating pad arc (270 degrees, so the rotation reads clearly). */
  spin: THREE.Group;
  icon: THREE.Sprite;
  /** Run 2.9 GLB prop + pack ring + glow halo; null until loaded. */
  model: PickupModel | null;
}

interface FlagVisual {
  group: THREE.Group;
  /** Procedural pole and cloth: shown while the flag GLB loads or if it fails. */
  fallback: THREE.Group;
  cloth: THREE.Mesh;
  /** Run 2.9 flag GLB prop (no pack ring; the HQ base glow marks the home spot). */
  model: PickupModel | null;
}

const PICKUP_COLORS: Record<string, string> = {
  health: "#3ddc84",
  shield: "#49b6ff",
  ammo: "#ffc83d",
  cash: "#7dff6a",
};

/** 256 px canvas icon for a pickup: bright badge with a bold glyph, readable from across the map. */
function drawPickupIcon(kind: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return c;
  const bg: Record<string, [string, string]> = {
    health: ["#0f3d24", "#3ddc84"],
    shield: ["#0d2a52", "#49b6ff"],
    ammo: ["#4a3406", "#ffc83d"],
    cash: ["#0f3a12", "#7dff6a"],
  };
  const [fill, rim] = bg[kind] ?? ["#222222", "#ffffff"];
  g.clearRect(0, 0, 256, 256);
  g.beginPath();
  g.arc(128, 128, 110, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = rim;
  g.stroke();
  if (kind === "health") {
    g.fillStyle = "#f4fff7";
    g.fillRect(104, 50, 48, 156);
    g.fillRect(50, 104, 156, 48);
  } else if (kind === "shield") {
    g.fillStyle = "#eaf6ff";
    g.beginPath();
    g.moveTo(128, 46);
    g.lineTo(196, 72);
    g.lineTo(196, 130);
    g.quadraticCurveTo(196, 186, 128, 212);
    g.quadraticCurveTo(60, 186, 60, 130);
    g.lineTo(60, 72);
    g.closePath();
    g.fill();
    g.fillStyle = "#1d5fa8";
    g.beginPath();
    g.moveTo(128, 76);
    g.lineTo(172, 92);
    g.lineTo(172, 130);
    g.quadraticCurveTo(172, 168, 128, 186);
    g.quadraticCurveTo(84, 168, 84, 130);
    g.lineTo(84, 92);
    g.closePath();
    g.fill();
  } else if (kind === "ammo") {
    g.fillStyle = "#fff8e0";
    for (let i = 0; i < 3; i++) {
      const x = 64 + i * 46;
      g.beginPath();
      g.moveTo(x, 200);
      g.lineTo(x, 110);
      g.quadraticCurveTo(x + 14, 62, x + 28, 110);
      g.lineTo(x + 28, 200);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "#b8860b";
    g.fillRect(58, 174, 146, 28);
  } else {
    g.fillStyle = "#f4ffe9";
    g.font = "bold 172px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("$", 128, 138);
  }
  return c;
}

/** Operative view for the bot rig: the GLB and primitive rigs read sim.time and sim.player only. */
function createOperativeView(): PlayerState {
  return {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
    grounded: true, coyote: 0, jumpBuffer: 0,
    crouching: false, crouchBlend: 0, sliding: false, slideTimer: 0, slideDirX: 0, slideDirZ: 0, slideSpeed: 0,
    sprinting: false, aiming: false, speed: 0, hp: 100,
    shield: 100, shieldRegenTimer: 0, shieldCrackTimer: 0, crackSerial: 0, heartbeatTimer: 0,
    weaponSlot: 0, primaryWeapon: "rifle", slot1Weapon: "rifle", secondaryWeapon: "scattergun",
    savedPrimaryAmmo: RIFLE.magSize, savedPrimaryReserve: RIFLE.reserveStart,
    ammo: [RIFLE.magSize, 0], reserve: [0, 0],
    meleeSkin: "letter-opener", meleeTimer: 0, meleeCooldown: 0, meleeHitDone: false, meleeSerial: 0,
    fireStreak: 0, opinion: 0, specialTimer: 0, specialLoop: 0, specialSerial: 0, readyFlash: 0,
    fireCooldown: 0, muzzleKick: 0, reloading: false, reloadTimer: 0, reloadCuesSent: 0,
    swapToSlot: null, swapTimer: 0, abilityTimer: 0, cameraDist: 6,
    heldItem: null, taunt: 0, tauntTimer: 0, redactedTimer: 0, shieldTimer: 0, shieldFlash: 0, laserTimer: 0, filibusterTimer: 0, micFlash: 0,
    dead: false, respawnTimer: 0, spawnProtect: 0, hurtTimer: 0, hurtDirX: 0, hurtDirZ: 0,
    emote: null, emoteTimer: 0, emoteCooldown: 0, emoteSerial: 0,
  };
}

/** One bot operative rig + the per-bot view its GLB / fallback reads each frame. */
interface BotRigEntry {
  id: number;
  rig: OperativeRig;
  view: PlayerState;
  sim: SimulationState | null;
  wasActive: boolean;
  hidden: boolean;
  /** Run 2.12: overlay chevron for rival bots (null for allies). */
  marker: THREE.Sprite | null;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dirLight: THREE.DirectionalLight;
  /** Run 2.13: active Maple Heights lighting preset and fog density multiplier. */
  private readonly lightingPreset: MapleLightingPreset | null;
  private readonly fogScale: number;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly arenaTextures: ArenaTextures;
  private readonly team: Team;
  private readonly politicianId: string;
  private readonly map: GameMap;
  /** Capitol Hill: pickup meshes under Spinner_* that turn on Y while the match runs. */
  private readonly capitolSpinners: THREE.Object3D[] = [];

  // Post-processing: half-res bloom with an ACES output pass (Medium and High).
  private readonly composer: EffectComposer;
  private bloomActive = false;
  private fogActive = false;
  private fogActivePrev = false;
  private shadowsActive = false;
  private fxOverride: { bloom?: boolean; shadows?: boolean; fog?: boolean } = {};
  /** Maple Heights only (flickering TV windows); null on GLB arenas. */
  private tvMaterial: THREE.MeshBasicMaterial | null = null;
  private mistMesh: THREE.Mesh | null = null;
  private readonly playerShadow: THREE.Mesh;

  private quality: Quality = "medium";
  private reducedMotion = false;
  private resizeObserver: ResizeObserver | null = null;
  private lastStats: RenderStats = {
    calls: 0,
    triangles: 0,
    pixelRatio: 1,
    shadows: true,
    fog: false,
    bloom: false,
    exposure: EXPOSURE,
    quality: "medium",
    lightingPreset: null,
  };
  private lastFov = 0;

  // Run 2.13: knockout flash sprite pool and tiny camera shake (player knockouts only).
  private readonly koFlashes: { sprite: THREE.Sprite; material: THREE.SpriteMaterial; life: number }[] = [];
  private koFlashNext = 0;
  private shakeTime = 0;
  private shakeClock = 0;

  // Run 2.14 ultimate cinematics: per-president camera punch-in, billboard and world effects.
  private cinematic: SpecialKind | null = null;
  private cinematicClock = 0;
  private cinematicBurstDone = false;
  private cinematicHitDone = false;
  private cineBillboardTex: Record<string, THREE.CanvasTexture> = {};
  private cineCrown: THREE.Group | null = null;
  private cineHuge: THREE.Sprite | null = null;
  private cineGlow: THREE.Mesh | null = null;
  private cineBanner: THREE.Object3D | null = null;
  private cineBannerMixer: THREE.AnimationMixer | null = null;
  private cineBannerLoading = false;
  private cineTrain: THREE.Group | null = null;
  private cineRaysPivot: THREE.Group | null = null;
  private cineRays: THREE.Mesh | null = null;
  private cineRaysTex: THREE.CanvasTexture | null = null;
  private cineRings: THREE.Mesh[] = [];
  private cineRingMats: THREE.MeshBasicMaterial[] = [];

  // Player operative.
  private readonly operative: OperativeRig;
  // Bobblehead test mode (?bobble=1): swap the player's Grump for the test model and stand the
  // default Grump beside it for comparison. Never active in the default game.
  private bobbleTest = false;
  private bobbleCompare: OperativeRig | null = null;
  private bobbleCompareClock = 0;
  private bobbleShowcase = false;

  // First-person mode: separate viewmodel scene/camera drawn over the world pass. Toggling
  // dollies the camera between the third-person rig and the eye over 250 ms. The simulation
  // keeps the same movement, hitbox, damage and spread; it only reads sim.aimFromEye to start
  // hitscan rays at the eye (see SimulationState.aimFromEye).
  private readonly viewmodel: FirstPersonViewModel;
  private readonly fpPass: RenderPass;
  private firstPerson = false;
  private fpBlend = 0;
  private viewHold = false;
  private bodyHidden = false;
  private playerWasDead = false;
  /** Emote wheel camera: third-person pull-back weight (0..1) and last-frame emote state. */
  private emotePull = 0;
  private emoteCamOn = false;
  private disposed = false;

  // Run 2.4 5v5 squads: one rig per bot (4 allies + 5 rivals), each with its own president,
  // class, weapon and rarity-weighted cosmetics, synced from sim.bots.
  private readonly botRigs: BotRigEntry[] = [];
  // Run 2.12: shared rival marker sprite material + scratch for its viewport projection.
  private readonly enemyMarkerTex: THREE.CanvasTexture | null = null;
  private readonly enemyMarkerMat: THREE.SpriteMaterial | null = null;
  private readonly markerProj = new THREE.Vector3();

  // Ability ring.
  private readonly abilityRing: THREE.Mesh;
  private readonly abilityMaterial: THREE.MeshBasicMaterial;

  // Meme layer: pickup pads, Sleepy Grenade, Zzz clouds, Filibuster bubbles, Fact-Check Shield.
  private readonly memeFx: MemeWorldFx;
  // Arsenal layer: power pad, tape patches, projectiles, blast rings, melee slashes, specials.
  private readonly arsenalFx: ArsenalWorldFx;
  private readonly weaponEnv: THREE.Texture;
  private rainAccum = 0;

  // Run 2.8: map pickups, Capture the Flag flags, sprint trail and knockout effect.
  private readonly pickupFx: PickupVisual[] = [];
  private readonly flagFx: Partial<Record<Team, FlagVisual>> = {};
  private readonly trail: TrailKind | null;
  private readonly koEffect: KoEffectKind | null;
  private trailAccum = 0;

  // Scratch for snapping tracer starts to the barrel tip in hand.
  private readonly muzzleScratch = new THREE.Vector3();

  // Pooled tracers.
  private readonly tracers: TracerSlot[] = [];
  private readonly tracerNext = { index: 0 };
  private wasRedacted = false;
  private readonly tracerGeometry: THREE.BufferGeometry;
  private readonly tracerPositions: Float32Array;
  private readonly tracerColors: Float32Array;

  // Pooled confetti.
  private readonly particles: ConfettiSlot[] = [];
  private readonly confettiNext = { index: 0 };
  private readonly confetti: THREE.InstancedMesh;
  private readonly confettiMatrix = new THREE.Matrix4();
  private readonly confettiPos = new THREE.Vector3();
  private readonly confettiQuat = new THREE.Quaternion();
  private readonly confettiEuler = new THREE.Euler();
  private readonly confettiScale = new THREE.Vector3();
  private readonly confettiColor = new THREE.Color();

  constructor(
    canvas: HTMLCanvasElement,
    politician: Politician,
    quality: Quality,
    map: GameMap,
    cosmetics: RendererCosmetics | null = null,
    sim: SimulationState,
  ) {
    this.canvas = canvas;
    this.team = politician.team;
    this.politicianId = politician.id;
    this.map = map;
    const applied: AppliedCosmetics | null = cosmetics ? resolveAppliedCosmetics(cosmetics.equipped, this.team) : null;
    // Run 2.13: Maple Heights can swap between the day and dusk presets (config switch in feel.ts).
    const lightingPreset: MapleLightingPreset | null = map.id === "maple-heights" ? resolveMapleLightingPreset() : null;
    const lighting = lightingPreset ? mapleLightingFor(lightingPreset) : map.lighting;
    this.lightingPreset = lightingPreset;
    this.fogScale = lighting.fogDensityScale ?? 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = lighting.exposure ?? EXPOSURE;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Stats are summed across the main render and every post-processing pass.
    this.renderer.info.autoReset = false;

    // Weapon-only RoomEnvironment PMREM map: the v2 gun steel (metalness 0.62) needs
    // reflections, while the validated arena materials stay without an env map.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.weaponEnv = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    setWeaponEnvironment(this.weaponEnv);
    void preloadWeaponModels();

    this.scene.background = new THREE.Color(lighting.background);
    this.fog = new THREE.FogExp2(lighting.fogColor, 0.0062 * this.fogScale);
    this.scene.fog = null;

    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.08, 520);
    this.scene.add(this.camera);

    // Hemisphere fill per map lighting (Maple Heights: dusk lavender over warm pavement;
    // Capitol Hill: REPORT.md sky #6a66a8 over ground #6b4a3a at 0.8).
    this.hemiLight = new THREE.HemisphereLight(lighting.hemiSky, lighting.hemiGround, lighting.hemiIntensity);
    this.scene.add(this.hemiLight);

    // Key light: long shadows, PCF soft, ortho frustum fitted to the arena. Its position uses
    // the same azimuth as the visible sun disc in the sky dome.
    this.dirLight = new THREE.DirectionalLight(lighting.sunColor, lighting.sunIntensity);
    this.dirLight.position.set(lighting.sunLightPos[0], lighting.sunLightPos[1], lighting.sunLightPos[2]);
    this.dirLight.target.position.set(0, 0, 0);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.left = lighting.shadow.left;
    this.dirLight.shadow.camera.right = lighting.shadow.right;
    this.dirLight.shadow.camera.top = lighting.shadow.top;
    this.dirLight.shadow.camera.bottom = lighting.shadow.bottom;
    this.dirLight.shadow.camera.near = lighting.shadow.near;
    this.dirLight.shadow.camera.far = lighting.shadow.far;
    this.dirLight.shadow.bias = -0.00035;
    this.dirLight.shadow.normalBias = 0.045;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Cool rim light from behind the far landmark: edge-lights roofs and the operative silhouette.
    this.rimLight = new THREE.DirectionalLight(lighting.rimColor, lighting.rimIntensity);
    this.rimLight.position.set(lighting.rimPos[0], lighting.rimPos[1], lighting.rimPos[2]);
    this.rimLight.target.position.set(0, 1, 0);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Sky and static arena: the Capitol Hill visual GLB, or the Maple Heights geometry.
    this.scene.add(buildSky(lighting.sky, lighting.sunDir));
    this.arenaTextures = createArenaTextures();
    if (map.world.kind === "gltf") {
      this.addGltfWorld(map.world.scene, map.world.spinners);
    } else {
      this.addMapleArena();
    }

    // Campaign operative: the selected president's GLB (the primitive fallback only covers the load).
    const teamColor = new THREE.Color(TEAM_HEX[this.team]).multiplyScalar(1.85);
    this.bobbleTest = isBobbleheadTestActive() && politician.id === BOBBLEHEAD_POLITICIAN_ID;
    this.operative = new OperativeRig(politician, { cosmetics: applied, bobblehead: this.bobbleTest });
    this.scene.add(this.operative.root);
    this.scene.add(this.operative.nameplate);
    if (this.bobbleTest) {
      this.bobbleCompare = new OperativeRig(politician, { cosmetics: applied, fallback: false });
      this.scene.add(this.bobbleCompare.root);
    }
    // Equipped nameplate banner: the banner SVG with the player name and level title filled in.
    if (applied?.bannerId) {
      const banner = resolveBanner(applied.bannerId);
      if (banner) {
        void bannerDataUrl(banner, politician.lastName.toUpperCase(), cosmetics?.title ?? "")
          .then((url) => {
            if (!this.disposed) this.operative.setBanner(url);
          })
          .catch(() => undefined);
      }
    }

    // Run 2.12: overhead enemy chevron shares one bright marker material in the rival team colour.
    const rivalTeam: Team = this.team === "red" ? "blue" : "red";
    this.enemyMarkerTex = createEnemyMarkerTexture(FEEL.outline.colors[rivalTeam]);
    this.enemyMarkerMat = new THREE.SpriteMaterial({
      map: this.enemyMarkerTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });

    // Run 2.4 5v5 squads: build the nine bot rigs from the simulation's rolled loadouts.
    this.syncBots(sim);

    // Q ability rally ring.
    this.abilityMaterial = new THREE.MeshBasicMaterial({
      color: teamColor,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.abilityRing = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.05, 56), this.abilityMaterial);
    this.abilityRing.rotation.x = -Math.PI / 2;
    this.abilityRing.visible = false;
    this.abilityRing.renderOrder = 2;
    this.scene.add(this.abilityRing);

    // Meme layer world effects (pads, grenade, Zzz, speech bubbles, shield).
    this.memeFx = new MemeWorldFx(this.scene, this.team);
    // Arsenal world effects (power pad, tape, projectiles, blasts, melee slashes, specials).
    this.arsenalFx = new ArsenalWorldFx(this.scene, this.team, map.powerPad);

    // Run 2.8: pickup pads + icons, CTF flags (Capture the Flag only) and the equipped trail/KO style.
    this.trail = resolveTrail(cosmetics?.equipped.trail ?? null);
    this.koEffect = resolveKoEffect(cosmetics?.equipped.ko ?? null);
    this.buildPickupFx(sim);
    this.buildFlagFx(sim);

    // First-person viewmodel (v3 gun GLBs with Sight nodes, suit-sleeve arms, melee props, mic).
    this.viewmodel = new FirstPersonViewModel(politician, applied?.weaponSkin ?? null);

    // Tracer pool: one draw call for every live tracer.
    this.tracerPositions = new Float32Array(MAX_TRACERS * 6);
    this.tracerColors = new Float32Array(MAX_TRACERS * 6);
    for (let i = 0; i < MAX_TRACERS; i++) {
      this.tracers.push({
        active: false,
        fx: 0,
        fy: 0,
        fz: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        r: 1,
        g: 1,
        b: 1,
        life: 0,
        maxLife: 0.08,
      });
    }
    this.tracerGeometry = new THREE.BufferGeometry();
    this.tracerGeometry.setAttribute("position", new THREE.BufferAttribute(this.tracerPositions, 3));
    this.tracerGeometry.setAttribute("color", new THREE.BufferAttribute(this.tracerColors, 3));
    this.tracerGeometry.setDrawRange(0, 0);
    const tracerLines = new THREE.LineSegments(
      this.tracerGeometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    tracerLines.frustumCulled = false;
    tracerLines.renderOrder = 3;
    this.scene.add(tracerLines);

    // Confetti pool: one instanced draw call.
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        floorY: 0.05,
        r: 1,
        g: 1,
        b: 1,
      });
    }
    this.confetti = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.085, 0.018, 0.135),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.7, 1.64, 1.52), fog: false, toneMapped: false }),
      MAX_PARTICLES,
    );
    this.confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confetti.frustumCulled = false;
    this.confetti.renderOrder = 2;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.confetti.setMatrixAt(i, zero);
      this.confetti.setColorAt(i, this.confettiColor.set("#f6eee0"));
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
    this.scene.add(this.confetti);

    // Soft contact disc under the player operative (fake AO, follows the feet).
    this.playerShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3),
      new THREE.MeshBasicMaterial({
        map: this.arenaTextures.contactShadow,
        color: 0x120c18,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.playerShadow.renderOrder = 1;
    this.scene.add(this.playerShadow);

    // Half-res bloom chain: MSAA half-float target -> RenderPass -> UnrealBloomPass -> ACES OutputPass.
    const composerTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // First-person viewmodel pass: draws on top of the world into the same HDR target, with the
    // depth buffer cleared, so bloom picks up the muzzle puff and gold props but world geometry
    // never clips into the gun. Disabled outside first-person mode.
    const fpPass = new RenderPass(this.viewmodel.scene, this.viewmodel.camera);
    fpPass.clear = false;
    fpPass.clearDepth = true;
    fpPass.enabled = false;
    this.fpPass = fpPass;
    this.composer.addPass(fpPass);
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1280, 720), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD));
    this.composer.addPass(new OutputPass());

    this.reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
    window.addEventListener("resize", this.resize);

    this.setQuality(quality);
    this.resize();
  }

  /**
   * GLB arenas (Capitol Hill Plaza, Redacted Island): attach the visual GLB. Colours come from
   * COLOR_0; the emissive materials keep their KHR emissive strength so the half-res bloom pass
   * catches lamps and pad rings.
   */
  private addGltfWorld(root: THREE.Group, spinners: readonly THREE.Object3D[]): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const meshBase = mesh.name.split("_")[0];
      const isBackdrop = meshBase === "Backdrop";
      // The sea backdrop never takes part in shadows, and the flat text decals and the yacht
      // sit flush on sand or deck: neither casts a useful shadow.
      const isDecal = meshBase === "Decals";
      mesh.castShadow = !isBackdrop && !isDecal && meshBase !== "Yacht";
      mesh.receiveShadow = !isBackdrop && !isDecal;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        // The GLBs ship without an environment: metal, glass and water borrow the weapon-only
        // RoomEnvironment so they read as glossy materials under the sunset sky. Material names
        // differ in case between the arenas (M_metal / M_Metal), so compare lower case.
        const matName = std.name.toLowerCase();
        if (matName === "m_metal" || matName === "m_glass" || matName === "m_water") {
          std.envMap = this.weaponEnv;
          std.envMapIntensity = 0.6;
        }
        std.needsUpdate = true;
      }
    });
    this.scene.add(root);
    this.capitolSpinners.push(...spinners);
  }

  /** Maple Heights static arena (opaque, gloss, textured, signs, decals, pools, cones, glow, TV, mist, rings, labels). */
  private addMapleArena(): void {
    const arena = buildArenaGeometries();
    const arenaMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    const arenaMesh = new THREE.Mesh(arena.opaque, arenaMaterial);
    arenaMesh.castShadow = true;
    arenaMesh.receiveShadow = true;
    arenaMesh.matrixAutoUpdate = false;
    this.scene.add(arenaMesh);

    // Glossy vehicle paint, chrome bumpers and car glass.
    if (arena.gloss) {
      const glossMesh = new THREE.Mesh(
        arena.gloss,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.18 }),
      );
      glossMesh.castShadow = true;
      glossMesh.receiveShadow = true;
      glossMesh.matrixAutoUpdate = false;
      this.scene.add(glossMesh);
    }

    // Textured, vertex-tinted buckets: PBR with canvas colour, normal and roughness maps.
    for (const key of Object.keys(arena.textured) as ArenaTextureKey[]) {
      const geometry = arena.textured[key];
      if (!geometry) continue;
      const ns = this.arenaTextures.normalScale[key];
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          map: this.arenaTextures.tiles[key],
          normalMap: this.arenaTextures.normal[key],
          normalScale: new THREE.Vector2(ns, ns),
          roughnessMap: this.arenaTextures.rough[key],
          roughness: 1,
          metalness: 0,
          vertexColors: true,
        }),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }

    // Printed signs (yard signs, ballot boxes, bus and van liveries, roof access).
    if (arena.signs) {
      const signMesh = new THREE.Mesh(
        arena.signs,
        new THREE.MeshBasicMaterial({ map: this.arenaTextures.signAtlas, toneMapped: false }),
      );
      signMesh.matrixAutoUpdate = false;
      this.scene.add(signMesh);
    }

    // Soft contact shadows under vehicles and large props.
    if (arena.decals) {
      const decalMesh = new THREE.Mesh(
        arena.decals,
        new THREE.MeshBasicMaterial({
          map: this.arenaTextures.contactShadow,
          color: 0x160f1c,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      decalMesh.matrixAutoUpdate = false;
      decalMesh.renderOrder = 1;
      this.scene.add(decalMesh);
    }

    // Warm light pools on the ground beneath street lamps.
    if (arena.pools) {
      const poolMesh = new THREE.Mesh(
        arena.pools,
        new THREE.MeshBasicMaterial({
          map: this.arenaTextures.lightPool,
          color: new THREE.Color().setRGB(1.35, 0.85, 0.5),
          transparent: true,
          opacity: 0.3,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      poolMesh.matrixAutoUpdate = false;
      poolMesh.renderOrder = 1;
      this.scene.add(poolMesh);
    }

    // Translucent light cones under street lamps (one additive draw call).
    if (arena.cones) {
      const coneMesh = new THREE.Mesh(
        arena.cones,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.075,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: false,
        }),
      );
      coneMesh.matrixAutoUpdate = false;
      coneMesh.renderOrder = 2;
      this.scene.add(coneMesh);
    }

    // Lit windows, lamp heads, lanterns: warm HDR values so ACES rolls them off and
    // the bloom threshold picks them up without lighting up walls.
    const glowMesh = new THREE.Mesh(
      arena.glow,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        fog: false,
        toneMapped: false,
        color: new THREE.Color().setRGB(1.42, 1.27, 1.1),
      }),
    );
    glowMesh.matrixAutoUpdate = false;
    this.scene.add(glowMesh);

    // Flickering blue TV windows (animated colour in render()).
    this.tvMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
    if (arena.tv) {
      const tvMesh = new THREE.Mesh(arena.tv, this.tvMaterial);
      tvMesh.matrixAutoUpdate = false;
      this.scene.add(tvMesh);
    }

    // Street-level mist sheets (High preset): additive, cheap, one draw call.
    if (arena.mists) {
      const mistMesh = new THREE.Mesh(
        arena.mists,
        new THREE.MeshBasicMaterial({
          map: this.arenaTextures.mist,
          color: 0xb78ac6,
          transparent: true,
          opacity: 0.17,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      mistMesh.matrixAutoUpdate = false;
      mistMesh.renderOrder = 2;
      mistMesh.visible = false;
      this.mistMesh = mistMesh;
      this.scene.add(mistMesh);
    } else {
      this.mistMesh = null;
    }

    // District capture rings: pushed over the bloom threshold so zones glow.
    const ringsMesh = new THREE.Mesh(
      arena.rings,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        color: new THREE.Color().setRGB(1.85, 1.85, 1.85),
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    ringsMesh.matrixAutoUpdate = false;
    ringsMesh.renderOrder = 3;
    this.scene.add(ringsMesh);

    this.addSigns();
    this.addZoneLabels();
  }

  private addZoneLabels(): void {
    // HQ names live on wall signs; floating labels mark the far landmarks only.
    const placements: Record<string, [number, number, number, number, number]> = {
      library: [-20, 3.15, 18.4, 4.0, 1.0],
      "town-hall": [0, 15.9, 0, 5.0, 1.25],
      diner: [20, 3.15, 18.4, 4.0, 1.0],
    };
    for (const zone of this.map.zones) {
      const place = placements[zone.id];
      if (!place) continue;
      const texture = makeZoneLabelTexture(zone);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          fog: false,
          // Slightly below the bloom threshold so world labels stay crisp.
          color: 0xe2d8c8,
        }),
      );
      sprite.position.set(place[0], place[1], place[2]);
      sprite.scale.set(place[3], place[4], 1);
      sprite.renderOrder = 6;
      this.scene.add(sprite);
    }
  }

  private addSigns(): void {
    const library = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 0.855),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("LIBRARY", {
          background: "#241423",
          color: "#f6eee0",
          font: 'italic 700 68px "Playfair Display", Georgia, serif',
        }),
        toneMapped: false,
      }),
    );
    library.rotation.y = Math.PI;
    library.position.set(-20, 4.95, 6.755);
    this.scene.add(library);

    const diner = new THREE.Mesh(
      new THREE.PlaneGeometry(4.7, 1.06),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("DINER", {
          background: "#241423",
          color: "#f6eee0",
          font: 'italic 700 86px "Playfair Display", Georgia, serif',
          accent: "#b3232a",
        }),
        toneMapped: false,
      }),
    );
    diner.rotation.y = Math.PI;
    diner.position.set(20, 5.93, 8.19);
    this.scene.add(diner);

    const townHall = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 0.83),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture("TOWN HALL", {
          background: "#241423",
          color: "#f6eee0",
          font: 'italic 700 60px "Playfair Display", Georgia, serif',
        }),
        toneMapped: false,
      }),
    );
    townHall.position.set(0, 5.38, 7.215);
    this.scene.add(townHall);

    for (const team of ["blue", "red"] as const) {
      const side = team === "blue" ? -1 : 1;
      const faceDir = -side;
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.8, 1.3),
        new THREE.MeshBasicMaterial({
          map: makeSignTexture(team === "blue" ? "BLUE HQ" : "RED HQ", {
            background: "#241423",
            color: "#f6eee0",
            font: 'italic 700 72px "Playfair Display", Georgia, serif',
            accent: TEAM_HEX[team],
          }),
          toneMapped: false,
        }),
      );
      sign.position.set(side * 42.6 + faceDir * 0.19, 7.45, 0);
      sign.rotation.y = (faceDir * Math.PI) / 2;
      this.scene.add(sign);
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.applyQuality();
  }

  /** QA-only: hold bloom, shadows or fog off to measure each effect's cost. */
  setDebugFx(flags: { bloom?: boolean; shadows?: boolean; fog?: boolean }): void {
    this.fxOverride = { ...this.fxOverride, ...flags };
    this.applyQuality();
  }

  private applyQuality(): void {
    const spec = QUALITY_SPEC[this.quality];
    const native = window.devicePixelRatio || 1;
    // A cap of 0 means native pixel ratio.
    const pixelRatio = spec.pixelRatioCap > 0 ? Math.min(native, spec.pixelRatioCap) : native;
    this.renderer.setPixelRatio(pixelRatio);

    const shadows = spec.shadows && this.fxOverride.shadows !== false;
    this.renderer.shadowMap.enabled = shadows;
    this.dirLight.castShadow = shadows;
    if (spec.shadowMapSize > 0 && this.dirLight.shadow.mapSize.x !== spec.shadowMapSize) {
      this.dirLight.shadow.mapSize.set(spec.shadowMapSize, spec.shadowMapSize);
      if (this.dirLight.shadow.map) {
        this.dirLight.shadow.map.dispose();
        this.dirLight.shadow.map = null;
      }
    }
    // Exponential dusk fog on Medium and High (denser on High); street mist sheets are High only.
    const fogOn = spec.fogDensity !== null && this.fxOverride.fog !== false;
    this.fogActive = fogOn;
    this.fog.density = (spec.fogDensity ?? 0.0062) * this.fogScale;
    this.scene.fog = fogOn ? this.fog : null;
    if (this.mistMesh) this.mistMesh.visible = fogOn && spec.mist;
    // Half-res bloom runs on Medium and High only.
    this.bloomActive = spec.bloom && this.fxOverride.bloom !== false;

    // Only shadow or fog changes alter the shader program; bloom switches alone need no recompile.
    if (shadows !== this.shadowsActive || fogOn !== this.fogActivePrev) {
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of materials) {
          mat.needsUpdate = true;
        }
      });
    }
    this.shadowsActive = shadows;
    this.fogActivePrev = fogOn;
    this.resize();
  }

  private readonly resize = (): void => {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.viewmodel.setAspect(width / height);
  };

  /**
   * Run 2.9: every pickup spot shows its GLB prop (health / shield / ammo / cash) spinning and
   * bobbing over the pack ring, with a pulsing additive halo ring. The Run 2.8 procedural pad
   * (arc ring, beam, icon badge) stays as the fallback until the GLB is ready or if it fails.
   */
  private buildPickupFx(sim: SimulationState): void {
    preloadPickupModels(["health", "shield", "ammo", "cash"]);
    for (let i = 0; i < sim.pickups.length; i++) {
      const pk = sim.pickups[i];
      const color = PICKUP_COLORS[pk.kind] ?? "#ffffff";
      const group = new THREE.Group();
      group.position.set(pk.x, pk.y, pk.z);
      const fallback = new THREE.Group();
      const spin = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      // 270-degree arc: the gap makes the pad rotation visible from any distance.
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.9, 30, 1, 0, Math.PI * 1.5), ringMat);
      arc.rotation.x = -Math.PI / 2;
      arc.position.y = 0.035;
      spin.add(arc);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10), ringMat);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(Math.cos(a) * 0.76, 0.04, Math.sin(a) * 0.76);
        spin.add(dot);
      }
      fallback.add(spin);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.66, 2.5, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.15,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      beam.position.y = 1.28;
      fallback.add(beam);
      const tex = new THREE.CanvasTexture(drawPickupIcon(pk.kind));
      tex.colorSpace = THREE.SRGBColorSpace;
      const icon = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false }),
      );
      icon.scale.set(1.2, 1.2, 1);
      icon.position.y = 1.5;
      fallback.add(icon);
      group.add(fallback);
      this.scene.add(group);
      const fx: PickupVisual = { kind: pk.kind, group, fallback, spin, icon, model: null };
      this.pickupFx.push(fx);
      void loadPickupTemplate(pk.kind)
        .then((tpl) => {
          if (this.disposed || !group.parent) return;
          const model = new PickupModel(tpl, { scale: MAP_PICKUP_SCALES[pk.kind] });
          group.add(model.root);
          fallback.visible = false;
          fx.model = model;
        })
        .catch(() => undefined);
    }
  }

  private updatePickupFx(sim: SimulationState): void {
    for (let i = 0; i < this.pickupFx.length; i++) {
      const fx = this.pickupFx[i];
      const pk = sim.pickups[i];
      if (!pk) {
        fx.group.visible = false;
        continue;
      }
      fx.group.visible = pk.active;
      // Run 2.10: a pickup that respawns moves to a new random spot.
      fx.group.position.set(pk.x, pk.y, pk.z);
      if (!pk.active) continue;
      if (fx.model) {
        fx.fallback.visible = false;
        fx.model.update(sim.time, i * 0.9, { spin: 1.25, bob: 0.038, pulse: 1 });
      } else {
        fx.fallback.visible = true;
        fx.spin.rotation.y = sim.time * 1.5 + i * 0.9;
        fx.icon.position.y = 1.5 + Math.sin(sim.time * 2.4 + i * 1.3) * 0.11;
        fx.icon.material.rotation = Math.sin(sim.time * 1.3 + i) * 0.07;
      }
    }
  }

  /**
   * Run 2.9: Capture the Flag uses the flag GLB props at both HQs (flag_red / flag_blue), spun
   * around the pole and swaying; the HQ base glow is shown only while a flag is home. The
   * procedural pole and cloth stay as the fallback until the GLB is ready or if it fails.
   */
  private buildFlagFx(sim: SimulationState): void {
    if (!sim.ctf) return;
    preloadPickupModels(["flag_red", "flag_blue"]);
    for (const team of ["red", "blue"] as Team[]) {
      const group = new THREE.Group();
      const fallback = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.05, 2.8, 8),
        new THREE.MeshBasicMaterial({ color: 0xe8e2d2, toneMapped: false }),
      );
      pole.position.y = 1.4;
      fallback.add(pole);
      const finial = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false }),
      );
      finial.position.y = 2.86;
      fallback.add(finial);
      const cloth = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.8, 6, 2),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(TEAM_HEX[team]).multiplyScalar(1.85),
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      cloth.position.set(0.68, 2.36, 0);
      fallback.add(cloth);
      const base = new THREE.Mesh(
        new THREE.RingGeometry(0.8, 1.05, 28),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(TEAM_HEX[team]),
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = 0.045;
      fallback.add(base);
      group.add(fallback);
      this.scene.add(group);
      const fx: FlagVisual = { group, fallback, cloth, model: null };
      this.flagFx[team] = fx;
      const modelName: PickupModelName = team === "red" ? "flag_red" : "flag_blue";
      void loadPickupTemplate(modelName)
        .then((tpl) => {
          if (this.disposed || !group.parent || this.flagFx[team] !== fx) return;
          const model = new PickupModel(tpl, { scale: FLAG_PICKUP_SCALE, poleSpin: true, withRing: false });
          model.setGlowVisible(false);
          group.add(model.root);
          group.rotation.y = 0;
          fallback.visible = false;
          fx.model = model;
        })
        .catch(() => undefined);
    }
  }

  private updateFlagFx(sim: SimulationState): void {
    const ctf = sim.ctf;
    for (const team of ["red", "blue"] as Team[]) {
      const fx = this.flagFx[team];
      if (!fx) continue;
      if (!ctf) {
        fx.group.visible = false;
        continue;
      }
      const flag = ctf.flags[team];
      fx.group.visible = sim.mode === "ctf";
      // Carried flags ride above the carrier's head; dropped flags sit low on the ground.
      const lift = flag.state === "carried" ? 1.3 : flag.state === "dropped" ? 0.35 : 0;
      fx.group.position.set(flag.x, flag.y + lift, flag.z);
      const baseYaw = team === "red" ? 0 : Math.PI;
      const phase = team === "red" ? 0.3 : 1.1;
      if (fx.model) {
        fx.model.setGlowVisible(flag.state === "home");
        fx.model.update(sim.time, phase, {
          sway: flag.state === "carried" ? 0.14 : 0.24,
          swayRate: 1.7,
          yaw: baseYaw,
          bob: flag.state === "home" ? 0.012 : 0.02,
          pulse: flag.state === "home" ? 1 : 0,
        });
      } else {
        fx.group.rotation.y = baseYaw + Math.sin(sim.time * 1.7 + phase) * 0.16;
        fx.cloth.scale.x = 1 + Math.sin(sim.time * 6.2 + phase) * 0.06;
      }
    }
  }

  /** QA: live pickup visuals (GLB ready, spin angle, bob offset, glow pulse) and GLB load log. */
  getPickupProbe(): {
    mapPickups: Array<{ kind: string; glb: boolean; fallback: boolean; model: ReturnType<PickupModel["getDebug"]> | null }>;
    flags: Record<string, { glb: boolean; glow: boolean; rotY: number; bobM: number; fallback: boolean } | null>;
    meme: ReturnType<MemeWorldFx["getProbe"]>;
    loaded: string[];
    failed: string[];
  } {
    const flags: Record<string, { glb: boolean; glow: boolean; rotY: number; bobM: number; fallback: boolean } | null> = {};
    for (const team of ["red", "blue"] as const) {
      const fx = this.flagFx[team];
      if (!fx) {
        flags[team] = null;
        continue;
      }
      const d = fx.model?.getDebug() ?? null;
      flags[team] = { glb: !!fx.model, glow: d?.glowVisible ?? false, rotY: d?.rotY ?? 0, bobM: d?.bobY ?? 0, fallback: fx.fallback.visible };
    }
    return {
      mapPickups: this.pickupFx.map((fx) => ({ kind: fx.kind, glb: !!fx.model, fallback: fx.fallback.visible, x: Number(fx.group.position.x.toFixed(2)), z: Number(fx.group.position.z.toFixed(2)), model: fx.model?.getDebug() ?? null })),
      flags,
      meme: this.memeFx.getProbe(),
      loaded: pickupLoadLog.filter((r) => r.ok).map((r) => r.name),
      failed: pickupLoadLog.filter((r) => !r.ok).map((r) => r.name),
    };
  }

  /** Run 2.8: trail ribbon behind a sprinting or sliding operative (cosmetic, from the Locker). */
  private addTrail(px: number, py: number, pz: number, dt: number): void {
    const kind = this.trail;
    if (!kind) return;
    const palettes: Record<TrailKind, string[]> = {
      confetti: ["#ffd23f", "#ff2d3a", "#2f74ff", "#fff6e4", "#ff5ba6", "#36e0cf"],
      sparkler: ["#ffd76a", "#ffb52e", "#fff3c4", "#ff8a3d"],
      stardust: ["#bfe6ff", "#7fc8ff", "#ffffff", "#6f8dff"],
      "rally-ribbon": [this.team === "red" ? "#ff2d3a" : "#2f74ff", "#ffd23f", "#fff6e4"],
    };
    const palette = palettes[kind];
    const rate = kind === "rally-ribbon" ? 34 : 28;
    this.trailAccum += dt * rate;
    while (this.trailAccum >= 1) {
      this.trailAccum -= 1;
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      p.x = px + (Math.random() - 0.5) * 0.36;
      p.y = py + 0.12 + Math.random() * 0.95;
      p.z = pz + (Math.random() - 0.5) * 0.36;
      p.vx = (Math.random() - 0.5) * 0.55;
      p.vz = (Math.random() - 0.5) * 0.55;
      p.vy = 0.15 + Math.random() * 0.5;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.vrx = (Math.random() - 0.5) * 6;
      p.vry = (Math.random() - 0.5) * 6;
      p.vrz = (Math.random() - 0.5) * 6;
      p.maxLife = 0.32 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.size = kind === "rally-ribbon" ? 0.5 + Math.random() * 0.3 : 0.3 + Math.random() * 0.22;
      p.floorY = Math.max(0.05, py + 0.04);
      this.confettiColor.set(palette[Math.floor(Math.random() * palette.length)]);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  onSimEvent(event: SimEvent): void {
    if (event.type === "tracer") {
      this.addTracer(event);
    } else if (event.type === "burst") {
      this.addBurst(event);
    } else if (event.type === "knockoutFx") {
      // Run 2.13: bright flash at the knockout point plus an extra confetti burst.
      this.spawnKnockoutFlash(event.x, event.y, event.z);
      this.addBurst({
        type: "burst",
        x: event.x,
        y: event.y,
        z: event.z,
        dirX: 0,
        dirY: 1.05,
        dirZ: 0,
        count: FEEL.knockout.confetti.extraCount,
        team: event.team,
        knockout: true,
      });
    } else if (event.type === "muzzle") {
      if (event.bot) {
        this.botRigFor(event.botId)?.rig.flashMuzzle(event.weapon);
      } else {
        this.operative.flashMuzzle(event.weapon);
        this.viewmodel.flashMuzzle(event.weapon);
      }
    } else if (event.type === "explosion") {
      // Pork Barrel blast: big confetti burst plus the expanding ring and flash.
      this.addBurst({
        type: "burst",
        x: event.x,
        y: event.y + 1.5,
        z: event.z,
        dirX: 0,
        dirY: 1.2,
        dirZ: 0,
        count: 150,
        team: this.team,
        knockout: true,
      });
      this.arsenalFx.explosion(event);
    } else if (event.type === "melee") {
      this.arsenalFx.melee(event);
      if (event.skin === "golden-scissors") this.addRibbonTrail(event);
      else if (event.skin === "executive-pen") this.addInkFlecks(event);
    } else if (event.type === "special") {
      this.arsenalFx.special(event);
    } else if (event.type === "capture") {
      // District captured: a small team-colour confetti puff pops over the district sign.
      this.addBurst({
        type: "burst",
        x: event.x,
        y: 1.5,
        z: event.z,
        dirX: 0,
        dirY: 1.2,
        dirZ: 0,
        count: 40,
        team: this.team,
        knockout: false,
      });
    }
  }

  /** Run 2.13: tiny camera shake for the player's own knockouts. Skipped under reduced motion. */
  addCameraShake(): void {
    this.shakeTime = FEEL.knockout.shake.seconds;
  }

  /**
   * Run 2.14: re-render the player's nameplate banner from the live profile. Called on Play
   * Again because the match payout can change the level title that the nameplate prints.
   */
  refreshPlayerBanner(): void {
    const profile = getProfile();
    const banner = resolveBanner(profile.equipped.banner);
    if (!banner) return;
    void bannerDataUrl(banner, getPolitician(this.politicianId).lastName.toUpperCase(), levelFromXp(profile.xp).title)
      .then((url) => {
        if (!this.disposed) this.operative.setBanner(url);
      })
      .catch(() => undefined);
  }

  /** Run 2.14: the current president's ultimate config (clip, title, camera, billboard). */
  /** Run 2.14: true when the live rig carries the president's ult clip (X shot availability). */
  canPlayUltCinematic(): boolean {
    return this.operative.hasClip(ultimateForPolitician(this.politicianId).clip);
  }

  /** Bobblehead test only: hold the medium-range comparison camera (bobblehead + default Grump). */
  setBobbleShowcase(enabled: boolean): void {
    if (!this.bobbleTest) return;
    this.bobbleShowcase = enabled;
  }

  /** Run 2.14: billboard texture for one president's shot (built once per kind). */
  private billboardTexture(kind: SpecialKind, text: string, accent: string): THREE.CanvasTexture {
    let tex = this.cineBillboardTex[kind];
    if (!tex) {
      const badge =
        kind === "rally" ? "#c41e2a" : kind === "banner" ? "#9c1f28" : kind === "train" ? "#163a78" : "#1a2b63";
      tex = makeCinematicBillboardTexture(text, accent, badge);
      this.cineBillboardTex[kind] = tex;
    }
    return tex;
  }

  /** Every cinematic prop starts hidden; each kind reveals only its own. */
  private hideCinematicProps(): void {
    if (this.cineCrown) this.cineCrown.visible = false;
    if (this.cineHuge) this.cineHuge.visible = false;
    if (this.cineGlow) this.cineGlow.visible = false;
    if (this.cineBanner) this.cineBanner.visible = false;
    if (this.cineTrain) this.cineTrain.visible = false;
    if (this.cineRaysPivot) this.cineRaysPivot.visible = false;
    for (const ring of this.cineRings) ring.visible = false;
  }

  /**
   * Run 2.14 ultimate cinematic: start or stop the widescreen shot for one president.
   * null ends the shot, rebuilds the live rig's normal pose and hides every prop. A non-null
   * kind plays that president's 3 s ult clip on the live rig and arms the per-kind effects:
   *   rally  -> crown drop, HUGE! billboard, gold pool, confetti rain
   *   banner -> banner prop animated on the clip's hand track, star billboard, warm pool
   *   train  -> campaign locomotive crossing behind the player, headlight beam, ALL ABOARD!
   *   orator -> rotating sunburst, expanding sound rings, THE ORATOR billboard
   */
  setCinematic(kind: SpecialKind | null): void {
    this.cinematic = kind;
    this.cinematicClock = 0;
    this.cinematicBurstDone = false;
    this.cinematicHitDone = false;
    if (kind === null) {
      this.operative.stopUltCinematicClip();
      this.hideCinematicProps();
      return;
    }
    this.ensureCinematicFx();
    const cfg = ultimateForPolitician(this.politicianId);
    this.operative.startUltCinematicClip(cfg.clip);
    this.hideCinematicProps();
    if (this.cineHuge) {
      const mat = this.cineHuge.material as THREE.SpriteMaterial;
      mat.map = this.billboardTexture(kind, cfg.billboard, cfg.accent);
      mat.needsUpdate = true;
    }
    if (kind === "banner") this.ensureBannerProp();
  }

  /** Build the cinematic props once: crown, billboard, floor pool, banner loader, train, rays, rings. */
  private ensureCinematicFx(): void {
    if (this.cineCrown) return;
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffcf3f,
      roughness: 0.3,
      metalness: 0.6,
      emissive: 0x7a5200,
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
    });
    const gem = new THREE.MeshStandardMaterial({ color: 0xc41e2a, roughness: 0.3, emissive: 0x5a0a10, emissiveIntensity: 0.5 });
    const crown = new THREE.Group();
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.285, 0.15, 22, 1, true), gold);
    band.position.y = 0.075;
    crown.add(band);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.022, 8, 24), gold);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.15;
    crown.add(rim);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const px = Math.cos(a) * 0.255;
      const pz = Math.sin(a) * 0.255;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 8), gold);
      point.position.set(px, 0.26, pz);
      crown.add(point);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gold);
      tip.position.set(px, 0.38, pz);
      crown.add(tip);
      const ja = a + Math.PI / 5;
      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gem);
      jewel.position.set(Math.cos(ja) * 0.28, 0.085, Math.sin(ja) * 0.28);
      crown.add(jewel);
    }
    // Fit the crown to the original 1.8 m head (Run 2.13 sized it for the 1.5x head).
    crown.scale.setScalar(0.68);
    crown.visible = false;
    this.scene.add(crown);
    this.cineCrown = crown;

    const cfg = ultimateForPolitician(this.politicianId);
    const initialKind = this.cinematic ?? specialForPolitician(this.politicianId).kind;
    const hugeMat = new THREE.SpriteMaterial({
      map: this.billboardTexture(initialKind, cfg.billboard, cfg.accent),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const huge = new THREE.Sprite(hugeMat);
    huge.visible = false;
    huge.renderOrder = 8;
    this.scene.add(huge);
    this.cineHuge = huge;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({
        map: makeGoldGlowTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.06;
    glow.renderOrder = 1;
    glow.visible = false;
    this.scene.add(glow);
    this.cineGlow = glow;

    // Byden: stylized campaign locomotive (drives across behind the player).
    this.cineTrain = createCinematicTrain();
    this.cineTrain.visible = false;
    this.scene.add(this.cineTrain);

    // Orator: rotating sunburst behind the player, plus three expanding sound rings.
    this.cineRaysTex = makeSunburstTexture("rgba(255, 219, 130, 0.82)");
    this.cineRaysPivot = new THREE.Group();
    const rays = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 3.7),
      new THREE.MeshBasicMaterial({
        map: this.cineRaysTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    rays.visible = false;
    this.cineRays = rays;
    this.cineRaysPivot.add(rays);
    this.cineRaysPivot.visible = false;
    this.scene.add(this.cineRaysPivot);
    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 48);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffe08a : 0x9fc4ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.visible = false;
      this.scene.add(ring);
      this.cineRings.push(ring);
      this.cineRingMats.push(mat);
    }
  }

  /** Shrub's banner prop loads lazily on his first ultimate and stays cached on the scene. */
  private ensureBannerProp(): void {
    if (this.cineBanner || this.cineBannerLoading) return;
    this.cineBannerLoading = true;
    void loadBannerProp()
      .then(({ root, animations }) => {
        if (this.disposed) return;
        root.visible = false;
        this.scene.add(root);
        const mixer = new THREE.AnimationMixer(root);
        const clip = animations.find((c) => c.name === "ult_shrub_banner") ?? animations[0];
        if (clip) {
          const action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.play();
        }
        this.cineBannerMixer = mixer;
        this.cineBanner = root;
      })
      .catch((error) => console.warn("Ultimate banner prop failed to load.", error));
  }

  /** Animate the per-president ultimate props for the current shot clock. */
  private updateCinematicFx(kind: SpecialKind, px: number, py: number, pz: number, renderYaw: number): void {
    const t = this.cinematicClock;
    const b = FEEL.ultimate.billboard;
    if (!this.cineHuge || !this.cineGlow) return;
    const rx = Math.cos(renderYaw);
    const rz = -Math.sin(renderYaw);
    const fx = -Math.sin(renderYaw);
    const fz = -Math.cos(renderYaw);
    // Billboard placement is camera-relative (screen right of the caster, a touch behind) so it
    // stays inside the frame at every orbit angle and focal length.
    let cfx = px - this.camera.position.x;
    let cfz = pz - this.camera.position.z;
    const cfl = Math.hypot(cfx, cfz) || 1;
    cfx /= cfl;
    cfz /= cfl;
    const crx = -cfz;
    const crz = cfx;

    // Billboard pop (texture was set in setCinematic for this kind).
    const popK = clamp((t - b.delay) / b.popSeconds, 0, 1);
    this.cineHuge.visible = popK > 0 && t < FEEL.ultimate.seconds - 0.05;
    if (popK > 0) {
      const s = easeOutBack(popK);
      this.cineHuge.position.set(
        px + crx * b.sideX - cfx * b.back,
        py + b.height + Math.sin(t * 3.4) * 0.04,
        pz + crz * b.sideX - cfz * b.back,
      );
      this.cineHuge.scale.set(b.width * s, b.width * 0.42 * s, 1);
      (this.cineHuge.material as THREE.SpriteMaterial).rotation = Math.sin(t * 2.6) * 0.055;
    }

    // Floor pool under the caster, tinted per president.
    const glowColor = kind === "rally" ? 0xffcf3f : kind === "banner" ? 0xffd9a0 : kind === "train" ? 0x7fa8ff : 0xa9c8ff;
    const glowOpacity = kind === "rally" ? 0.75 : kind === "orator" ? 0.66 : 0.58;
    const glowMat = this.cineGlow.material as THREE.MeshBasicMaterial;
    glowMat.color.setHex(glowColor);
    this.cineGlow.visible = true;
    this.cineGlow.position.set(px, py + 0.06, pz);
    const pulse = 1 + Math.sin(t * 6.5) * 0.06;
    this.cineGlow.scale.set(pulse, pulse, 1);
    glowMat.opacity = glowOpacity * clamp(t / 0.3, 0, 1);

    // 1) Rally King: crown drop over the head.
    if (kind === "rally" && this.cineCrown) {
      const crownK = clamp(t / 0.85, 0, 1);
      const drop = 1 - easeOutBounce(crownK);
      this.cineCrown.visible = true;
      this.cineCrown.position.set(
        px,
        py + 1.79 + drop * 1.6 + (crownK >= 1 ? Math.sin(t * 3.1) * 0.012 : 0),
        pz,
      );
      this.cineCrown.rotation.y = renderYaw + (1 - crownK) * 2.2;
      this.cineCrown.rotation.z = (1 - crownK) * 0.35 * Math.sin(t * 7);
    } else if (this.cineCrown) {
      this.cineCrown.visible = false;
    }

    // 2) Mission Accomplished: banner prop follows the hands through its baked clip.
    if (kind === "banner" && this.cineBanner) {
      this.cineBanner.visible = t < 2.95;
      this.cineBanner.position.set(px, py, pz);
      this.cineBanner.rotation.set(0, renderYaw, 0);
      this.cineBannerMixer?.setTime(clamp(t, 0, FEEL.ultimate.seconds));
    } else if (this.cineBanner) {
      this.cineBanner.visible = false;
    }

    // 3) Amtrak Joel: locomotive crosses behind the player from right to left.
    if (kind === "train" && this.cineTrain) {
      const p = clamp(t / 2.55, 0, 1);
      const lx = lerp(9.6, -9.6, p);
      const lz = 2.3;
      const bounce = Math.abs(Math.sin(t * 11)) * 0.035;
      this.cineTrain.visible = t < 2.88;
      this.cineTrain.position.set(px + rx * lx - fx * lz, py + bounce, pz + rz * lx - fz * lz);
      this.cineTrain.rotation.set(0, renderYaw + Math.PI / 2, Math.sin(t * 8) * 0.012);
      this.cineTrain.scale.setScalar(0.84);
    } else if (this.cineTrain) {
      this.cineTrain.visible = false;
    }

    // 4) The Orator: sunburst + expanding sound rings around the speaker.
    if (kind === "orator" && this.cineRaysPivot && this.cineRays) {
      const pivot = this.cineRaysPivot;
      pivot.visible = true;
      pivot.position.set(px - fx * 1.5, py + 1.55, pz - fz * 1.5);
      pivot.lookAt(this.camera.position.x, pivot.position.y, this.camera.position.z);
      const raysMat = this.cineRays.material as THREE.MeshBasicMaterial;
      if (this.cineRaysTex) this.cineRaysTex.rotation = t * 0.32;
      raysMat.opacity = 0.8 * clamp(t / 0.25, 0, 1);
      const rs = 1 + Math.sin(t * 5.2) * 0.05;
      this.cineRays.scale.set(rs, rs, 1);
      for (let i = 0; i < this.cineRings.length; i++) {
        const ring = this.cineRings[i];
        const age = t - (0.28 + i * 0.42);
        const life = 1.15;
        if (age < 0 || age > life) {
          ring.visible = false;
          continue;
        }
        const k = age / life;
        ring.visible = true;
        const s = 0.55 + k * 5.4;
        ring.scale.set(s, s, 1);
        ring.position.set(px + fx * 0.55, py + 1.34, pz + fz * 0.55);
        ring.lookAt(this.camera.position);
        this.cineRingMats[i].opacity = 0.7 * (1 - k) * (1 - k);
      }
    } else {
      if (this.cineRaysPivot) this.cineRaysPivot.visible = false;
      for (const ring of this.cineRings) ring.visible = false;
    }
  }

  /** True when a camera point sits inside a solid or outside the map (pull the lens in). */
  private cinematicBlocked(x: number, y: number, z: number): boolean {
    const b = this.map.bounds;
    if (x < b.minX + 0.4 || x > b.maxX - 0.4 || z < b.minZ + 0.4 || z > b.maxZ - 0.4) return true;
    for (const s of this.map.solids) {
      if (
        x > s.minX - 0.35 &&
        x < s.maxX + 0.35 &&
        z > s.minZ - 0.35 &&
        z < s.maxZ + 0.35 &&
        y > s.minY - 0.2 &&
        y < s.maxY + 0.2
      ) {
        return true;
      }
    }
    return false;
  }

  /** Run 2.13: additive knockout flash sprite from a small pool (no per-knockout allocation). */
  private spawnKnockoutFlash(x: number, y: number, z: number): void {
    if (this.koFlashes.length === 0) {
      const tex = makeKnockoutFlashTexture();
      for (let i = 0; i < 3; i++) {
        const material = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          opacity: 0,
        });
        const sprite = new THREE.Sprite(material);
        sprite.visible = false;
        sprite.renderOrder = 4;
        this.scene.add(sprite);
        this.koFlashes.push({ sprite, material, life: 0 });
      }
    }
    const flash = this.koFlashes[this.koFlashNext % this.koFlashes.length];
    this.koFlashNext += 1;
    flash.life = FEEL.knockout.flash.seconds;
    flash.sprite.position.set(x, y, z);
    flash.sprite.visible = true;
  }

  /** Golden Scissors: a short gold-and-red confetti ribbon stream behind the snip. */
  private addRibbonTrail(event: MeleeEvent): void {
    const palette = ["#ffd23f", "#e7b54a", "#ff2d3a", "#fff6e4", "#ff8a3d"];
    for (let i = 0; i < 22; i++) {
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      const side = (Math.random() - 0.5) * 0.9;
      p.x = event.x + event.dirX * (1.0 + Math.random() * 0.7) + -event.dirZ * side;
      p.y = event.y + (Math.random() - 0.5) * 0.5;
      p.z = event.z + event.dirZ * (1.0 + Math.random() * 0.7) + event.dirX * side;
      const speed = 1.2 + Math.random() * 2.2;
      p.vx = event.dirX * speed + -event.dirZ * side * 2.2;
      p.vz = event.dirZ * speed + event.dirX * side * 2.2;
      p.vy = 0.7 + Math.random() * 1.8;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 10;
      p.vry = (Math.random() - 0.5) * 8;
      p.vrz = (Math.random() - 0.5) * 10;
      p.maxLife = 0.45 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.size = 0.55 + Math.random() * 0.5;
      p.floorY = Math.max(0.05, event.y - 1.2);
      this.confettiColor.set(palette[Math.floor(Math.random() * palette.length)]);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  /** Executive Pen: dark ink flecks flick off the signature slash. */
  private addInkFlecks(event: MeleeEvent): void {
    const palette = ["#1a0f22", "#2a1633", "#3a2144", "#120a18"];
    for (let i = 0; i < 12; i++) {
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      p.x = event.x + event.dirX * (1.0 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.5;
      p.y = event.y + (Math.random() - 0.5) * 0.45;
      p.z = event.z + event.dirZ * (1.0 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.5;
      const speed = 1.4 + Math.random() * 2.4;
      p.vx = event.dirX * speed + (Math.random() - 0.5) * 1.6;
      p.vz = event.dirZ * speed + (Math.random() - 0.5) * 1.6;
      p.vy = 0.4 + Math.random() * 1.7;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.vrx = (Math.random() - 0.5) * 8;
      p.vry = (Math.random() - 0.5) * 8;
      p.vrz = (Math.random() - 0.5) * 8;
      p.maxLife = 0.3 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.size = 0.42 + Math.random() * 0.35;
      p.floorY = Math.max(0.05, event.y - 1.2);
      this.confettiColor.set(palette[Math.floor(Math.random() * palette.length)]);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  /** The Rally King: slow confetti rain around the player while the rally aura runs. */
  private addConfettiRain(px: number, py: number, pz: number, dt: number): void {
    const palette = ["#ffd23f", "#ff2d3a", "#2f74ff", "#fff6e4", "#ff5ba6", "#36e0cf"];
    this.rainAccum += dt * 24;
    while (this.rainAccum >= 1) {
      this.rainAccum -= 1;
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      p.x = px + (Math.random() - 0.5) * 9;
      p.y = py + 4.2 + Math.random() * 1.6;
      p.z = pz + (Math.random() - 0.5) * 9;
      p.vx = (Math.random() - 0.5) * 0.9;
      p.vz = (Math.random() - 0.5) * 0.9;
      p.vy = -0.5 - Math.random() * 0.7;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.vrx = (Math.random() - 0.5) * 5;
      p.vry = (Math.random() - 0.5) * 5;
      p.vrz = (Math.random() - 0.5) * 5;
      p.maxLife = 1.5 + Math.random() * 0.8;
      p.life = p.maxLife;
      p.size = 0.7 + Math.random() * 0.45;
      p.floorY = Math.max(0.05, py + 0.05);
      this.confettiColor.set(palette[Math.floor(Math.random() * palette.length)]);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  private addTracer(event: TracerEvent): void {
    const slot = this.tracers[this.tracerNext.index % MAX_TRACERS];
    this.tracerNext.index++;
    slot.active = true;
    slot.fx = event.fromX;
    slot.fy = event.fromY;
    slot.fz = event.fromZ;
    // Every tracer leaves the gun that fired it: the bot's GLB barrel tip for its own shots;
    // the player's weapon in first-person from the visible viewmodel muzzle, otherwise from the
    // player operative's GLB barrel tip. The sim's own estimate covers the load.
    if (event.bot) {
      if (this.botRigFor(event.botId)?.rig.getMuzzleWorld(this.muzzleScratch)) {
        slot.fx = this.muzzleScratch.x;
        slot.fy = this.muzzleScratch.y;
        slot.fz = this.muzzleScratch.z;
      }
    } else if (this.fpBlend > 0.5) {
      if (this.viewmodel.getMuzzleWorld(this.muzzleScratch, this.camera)) {
        slot.fx = this.muzzleScratch.x;
        slot.fy = this.muzzleScratch.y;
        slot.fz = this.muzzleScratch.z;
      }
    } else if (this.operative.getMuzzleWorld(this.muzzleScratch)) {
      slot.fx = this.muzzleScratch.x;
      slot.fy = this.muzzleScratch.y;
      slot.fz = this.muzzleScratch.z;
    }
    slot.tx = event.toX;
    slot.ty = event.toY;
    slot.tz = event.toZ;
    slot.r = event.color[0];
    slot.g = event.color[1];
    slot.b = event.color[2];
    slot.maxLife = event.width > 1 ? 0.085 : 0.11;
    slot.life = slot.maxLife;
  }

  /** Redacted Files: a few paper sheets flutter off the operative when the effect starts. */
  private addPaperBurst(x: number, y: number, z: number): void {
    const sheets = ["#f7f1e3", "#ece3cf", "#fffaf0", "#241423", "#d9cfb9"];
    const floorY = y - 1.3 + 0.05;
    for (let i = 0; i < 16; i++) {
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.6;
      p.y = y + (Math.random() - 0.5) * 1.1;
      p.z = z + (Math.random() - 0.5) * 0.5;
      const ang = Math.random() * Math.PI * 2;
      const speed = 0.7 + Math.random() * 2.1;
      p.vx = Math.cos(ang) * speed;
      p.vz = Math.sin(ang) * speed;
      p.vy = 0.9 + Math.random() * 2.2;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 9;
      p.vry = (Math.random() - 0.5) * 8;
      p.vrz = (Math.random() - 0.5) * 9;
      p.maxLife = 1.05 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.size = 1.3 + Math.random() * 0.9;
      p.floorY = floorY;
      this.confettiColor.set(sheets[Math.floor(Math.random() * sheets.length)]);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  private addBurst(event: BurstEvent): void {
    // Saturated, bright palette so knockouts read from across the map. Run 2.8: knockouts use
    // the equipped KO effect palette (starburst, gavel, fireworks or gold) plus the team colour.
    const koPalettes: Record<KoEffectKind, string[]> = {
      starburst: ["#fff6e4", "#ffd23f", "#ffe9a8", "#ffffff"],
      gavel: ["#8a5a2b", "#c99355", "#ffd23f", "#3a2412", "#fff6e4"],
      fireworks: ["#ff2d3a", "#ffd23f", "#36e0cf", "#ff5ba6", "#7fc8ff", "#ffffff"],
      "gold-burst": ["#ffd23f", "#ffb52e", "#fff1a8", "#e09a12", "#ffffff"],
    };
    const palette =
      event.knockout && this.koEffect
        ? [...koPalettes[this.koEffect], event.team === "red" ? "#ff2d3a" : "#2f74ff"]
        : [
            event.team === "red" ? "#ff2d3a" : "#2f74ff",
            this.team === "red" ? "#ff2d3a" : "#2f74ff",
            "#ffd23f",
            "#fff6e4",
            "#ff8a3d",
            "#ff5ba6",
            "#36e0cf",
            "#ffb52e",
          ];
    const floorY = event.y - 1.5 + 0.05;
    for (let i = 0; i < event.count; i++) {
      const p = this.particles[this.confettiNext.index % MAX_PARTICLES];
      this.confettiNext.index++;
      p.active = true;
      p.x = event.x + (Math.random() - 0.5) * 0.45;
      p.y = event.y + (Math.random() - 0.5) * 0.9;
      p.z = event.z + (Math.random() - 0.5) * 0.3;
      const speed = 1.4 + Math.random() * 3.8;
      const spread = 0.95;
      p.vx = event.dirX * speed + (Math.random() - 0.5) * spread * 2.6;
      p.vy = event.dirY * speed + 1.4 + Math.random() * 2.9;
      p.vz = event.dirZ * speed + (Math.random() - 0.5) * spread * 2.6;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 16;
      p.vry = (Math.random() - 0.5) * 14;
      p.vrz = (Math.random() - 0.5) * 16;
      p.maxLife = 0.55 + Math.random() * 0.5 + (event.knockout ? 0.1 : 0);
      p.life = p.maxLife;
      p.size = 0.75 + Math.random() * 0.75;
      p.floorY = floorY;
      const hex = palette[Math.floor(Math.random() * palette.length)];
      this.confettiColor.set(hex);
      p.r = this.confettiColor.r;
      p.g = this.confettiColor.g;
      p.b = this.confettiColor.b;
      this.confetti.setColorAt((this.confettiNext.index - 1) % MAX_PARTICLES, this.confettiColor);
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  render(sim: SimulationState, alpha: number, dt: number): void {
    const p = sim.player;
    const cam = sim.camera;
    const prev = sim.prevCamera;
    const frameDt = clamp(dt, 0.001, 0.05);

    // Interpolated gameplay camera.
    let cx = lerp(prev.x, cam.x, alpha);
    let cy = lerp(prev.y, cam.y, alpha);
    let cz = lerp(prev.z, cam.z, alpha);
    let dirX = lerp(prev.dirX, cam.dirX, alpha);
    let dirY = lerp(prev.dirY, cam.dirY, alpha);
    let dirZ = lerp(prev.dirZ, cam.dirZ, alpha);
    let dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
    dirX /= dirLen;
    dirY /= dirLen;
    dirZ /= dirLen;
    let fov = lerp(prev.fov, cam.fov, alpha);

    const px = lerp(sim.prevX, p.x, alpha);
    const py = lerp(sim.prevY, p.y, alpha);
    const pz = lerp(sim.prevZ, p.z, alpha);
    let yawDiff = p.yaw - sim.prevYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const renderYaw = sim.prevYaw + yawDiff * alpha;

    // Cinematic push-in when the arena opens, skipped under reduced motion or first-person.
    if (!this.reducedMotion && this.fpBlend < 0.001 && sim.time < 0.78) {
      const k = clamp(sim.time / 0.78 + (alpha * 1) / 60 / 0.78, 0, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const sx = px - fx * 9.0 + rx * 2.6;
      const sy = py + 4.2;
      const sz = pz - fz * 9.0 + rz * 2.6;
      let sdx = px + fx * 7 - sx;
      let sdy = py + 1.25 - sy;
      let sdz = pz + fz * 7 - sz;
      const sLen = Math.hypot(sdx, sdy, sdz) || 1;
      sdx /= sLen;
      sdy /= sLen;
      sdz /= sLen;
      cx = lerp(sx, cx, ease);
      cy = lerp(sy, cy, ease);
      cz = lerp(sz, cz, ease);
      dirX = lerp(sdx, dirX, ease);
      dirY = lerp(sdy, dirY, ease);
      dirZ = lerp(sdz, dirZ, ease);
      dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
      dirX /= dirLen;
      dirY /= dirLen;
      dirZ /= dirLen;
      fov = lerp(cam.fov + 5, fov, ease);
    }

    // First-person: 250 ms dolly from the third-person camera to the operative's eye height.
    // FOV and view direction are unchanged, so the toggle never snaps or pops the zoom.
    // Emote Wheel: while an emote plays in first person the blend runs in reverse, dollying
    // out to the shoulder camera so the full clip shows, then back to the exact same eye view
    // (yaw and pitch are untouched) when the emote ends or input cancels it.
    const emoteOn = p.emote !== null && !p.dead && !sim.matchOver;
    this.emoteCamOn = emoteOn;
    // Run 2.13: during the Grump cinematic the lens is outside the body, so the operative is shown
    // even if the player was in first person.
    const cineOn = this.cinematic !== null;
    const fpTarget = this.firstPerson && !emoteOn && !cineOn ? 1 : 0;
    if (cineOn) {
      this.fpBlend = 0;
    } else if (this.viewHold) {
      // QA still frame: the blend stays where debugSetView() put it.
    } else if (this.reducedMotion) {
      this.fpBlend = fpTarget;
    } else if (this.fpBlend !== fpTarget) {
      const step = frameDt / 0.25;
      this.fpBlend = this.fpBlend < fpTarget ? Math.min(fpTarget, this.fpBlend + step) : Math.max(fpTarget, this.fpBlend - step);
    }
    const fpEase = this.fpBlend * this.fpBlend * (3 - 2 * this.fpBlend);
    if (fpEase > 0) {
      // Eye height of the 1.80 m operative (1.66 m standing, 1.16 m crouched/sliding), shared
      // with the simulation's first-person hitscan origin through src/game/aim.ts.
      cx = lerp(cx, px, fpEase);
      cy = lerp(cy, eyeY(py, p.crouchBlend), fpEase);
      cz = lerp(cz, pz, fpEase);
    }

    // Emote camera pull-back: a slight rise and step back from the shoulder camera while the
    // clip plays, eased in over the same 250 ms so the dolly never ends in a hard stop.
    const pullTarget = emoteOn ? 1 : 0;
    if (this.reducedMotion) this.emotePull = pullTarget;
    else if (this.emotePull !== pullTarget) {
      const step = frameDt / 0.25;
      this.emotePull = this.emotePull < pullTarget ? Math.min(pullTarget, this.emotePull + step) : Math.max(pullTarget, this.emotePull - step);
    }
    if (this.emotePull > 0.001) {
      const eased = this.emotePull * this.emotePull * (3 - 2 * this.emotePull);
      const pull = eased * 0.85 * (1 - fpEase * 0.6);
      cx -= dirX * pull;
      cy += 0.14 * eased * (1 - fpEase * 0.6);
      cz -= dirZ * pull;
    }

    // Run 2.8 wall-clip guard (all maps): after interpolation, the FP dolly mix, the emote
    // pull-back and the opening push-in, re-run the shared 0.24 m camera sphere cast from this
    // frame's shoulder pivot to the candidate lens. Anything on the line cuts the camera back
    // in front of it before it is placed. First-person frames use the eye inside the 0.38 m
    // body capsule, which always stays clear of walls with the 0.08 m near plane.
    if (fpEase < 0.999) {
      const safe = clampRenderCamera(this.map, px, py, pz, renderYaw, p.aiming, p.sprinting, p.crouchBlend, cx, cy, cz);
      if (safe.clipped) {
        cx = safe.x;
        cy = safe.y;
        cz = safe.z;
      }
    }
    // Run 2.13: tiny knockout shake (only the player's own knockouts call addCameraShake).
    const shake = FEEL.knockout.shake;
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - frameDt);
    const shaking = this.shakeTime > 0 && !this.reducedMotion;
    if (shaking) {
      const k = this.shakeTime / shake.seconds;
      const amp = shake.amplitude * k;
      this.shakeClock += frameDt;
      const ph = this.shakeClock * shake.frequency;
      cx += Math.sin(ph) * amp;
      cy += Math.cos(ph * 1.31) * amp * 0.8;
      cz += Math.sin(ph * 0.77 + 1.1) * amp * 0.6;
    }
    if (this.bobbleShowcase && this.bobbleCompare) {
      // Bobblehead test only: medium-range front camera on the bobblehead, with the default Grump
      // standing beside it. The engine drives this from the capture script, never in normal play.
      cx = px;
      cy = py + 1.12;
      cz = pz + 4.5;
      dirX = px + 0.6 - cx;
      dirY = py + 0.9 - cy;
      dirZ = pz - cz;
      const dl = Math.hypot(dirX, dirY, dirZ) || 1;
      dirX /= dl;
      dirY /= dl;
      dirZ /= dl;
      fov = 30;
    } else if (this.cinematic !== null) {
      // Run 2.14 ultimate camera: front orbit with a punch-in on the beat. The lens starts wide
      // (fovStart, far distance) and snaps in toward the caster over punchSeconds, with a small
      // handheld shake once the punch lands. Reduced motion keeps a calm mid frame.
      this.cinematicClock += frameDt;
      const c = ultimateForPolitician(this.politicianId).camera;
      const k = clamp(this.cinematicClock / FEEL.ultimate.seconds, 0, 1);
      const beat = clamp(this.cinematicClock / FEEL.ultimate.punchSeconds, 0, 1);
      const punch = this.reducedMotion ? 0.75 : 1 - Math.pow(1 - beat, 3);
      const ease = this.reducedMotion ? 0.5 : k * k * (3 - 2 * k);
      const fwdX = -Math.sin(renderYaw);
      const fwdZ = -Math.cos(renderYaw);
      const rightX = Math.cos(renderYaw);
      const rightZ = -Math.sin(renderYaw);
      const orbit = lerp(c.orbitStart, c.orbitEnd, ease);
      let dist = lerp(c.distanceStart, c.distanceEnd, punch);
      const ox = fwdX * Math.cos(orbit) + rightX * Math.sin(orbit);
      const oz = fwdZ * Math.cos(orbit) + rightZ * Math.sin(orbit);
      let tx = px + ox * dist;
      let tz = pz + oz * dist;
      let ty = py + lerp(c.heightStart, c.heightEnd, ease);
      for (let i = 0; i < 3 && this.cinematicBlocked(tx, ty, tz); i++) {
        dist *= 0.62;
        tx = px + ox * dist;
        tz = pz + oz * dist;
      }
      if (!this.reducedMotion) {
        const amp = 0.016 * punch;
        tx += rightX * Math.sin(this.cinematicClock * 23.7) * amp;
        ty += Math.cos(this.cinematicClock * 19.3) * amp * 0.7;
      }
      cx = tx;
      cy = ty;
      cz = tz;
      dirX = px - cx;
      dirY = py + c.lookAtY - cy;
      dirZ = pz - cz;
      const dl = Math.hypot(dirX, dirY, dirZ) || 1;
      dirX /= dl;
      dirY /= dl;
      dirZ /= dl;
      fov = lerp(c.fovStart, c.fovEnd, punch);
    }
    const lookX = cx + dirX * 20;
    const lookY = cy + dirY * 20;
    const lookZ = cz + dirZ * 20;

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(lookX, lookY, lookZ);
    if (shaking) {
      this.camera.rotateZ(Math.sin(this.shakeClock * shake.frequency * 0.9) * shake.roll * (this.shakeTime / shake.seconds));
    }
    if (Math.abs(fov - this.lastFov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.lastFov = fov;
    }

    // Fade the own operative out over the second half of the dolly (no midpoint pop) and hide
    // it once the camera is at the eye. The contact-shadow disc stays in the arena.
    // While a first-person emote is live the body stays visible for the whole clip.
    const fpFade = fpEase <= 0 ? 1 : clamp((0.88 - fpEase) / 0.36, 0, 1);
    this.operative.setFade(Math.round(fpFade * 100) / 100);
    const hideBody = fpEase > 0.88 && !(emoteOn && this.firstPerson);
    if (hideBody !== this.bodyHidden) {
      this.bodyHidden = hideBody;
      this.operative.setHidden(hideBody);
    }
    // Run 2.0: a knocked-out player's operative plays the knockout clip until the respawn.
    if (p.dead !== this.playerWasDead) {
      this.playerWasDead = p.dead;
      if (p.dead) this.operative.playKnockout();
      else this.operative.resetKnockout();
    }
    if (!hideBody) this.operative.update(sim, px, py, pz, renderYaw, frameDt);
    if (this.bobbleCompare) {
      this.bobbleCompareClock += frameDt;
      this.bobbleCompare.updateInspect(0, 0, 0.9 + this.bobbleCompareClock);
      this.bobbleCompare.root.position.set(px + 1.2, py, pz);
    }

    // Viewmodel rises into frame during the second half of the dolly; hidden while knocked out.
    const reveal = clamp((this.fpBlend - 0.5) / 0.5, 0, 1);
    const fpVisible = reveal > 0.001 && !p.dead;
    if (fpVisible) {
      this.viewmodel.update(sim, frameDt, reveal);
      this.viewmodel.setVisible(true);
    } else {
      this.viewmodel.setVisible(false);
    }

    this.updateBots(sim, alpha, frameDt);

    // Ability ring visual.
    if (p.abilityTimer > 0) {
      const elapsed = 4.5 - p.abilityTimer;
      const fadeIn = clamp(elapsed * 6, 0, 1);
      const fadeOut = clamp(p.abilityTimer * 1.8, 0, 1);
      const scale = 0.95 + elapsed * 0.52 + Math.sin(elapsed * 7) * 0.025;
      this.abilityRing.visible = true;
      this.abilityRing.position.set(px, py + 0.075, pz);
      this.abilityRing.scale.set(scale, scale, 1);
      this.abilityRing.rotation.z = sim.time * 0.45;
      this.abilityMaterial.opacity = 0.82 * Math.min(fadeIn, fadeOut);
    } else {
      this.abilityRing.visible = false;
    }

    // Paper sheets flutter off at the moment the Redacted Files effect starts.
    const redactedNow = p.redactedTimer > 0;
    if (redactedNow && !this.wasRedacted) {
      if (this.fpBlend > 0.5) {
        // First-person: the burst would spawn on the lens, so send it a few metres ahead.
        const fx = -Math.sin(p.yaw);
        const fz = -Math.cos(p.yaw);
        this.addPaperBurst(px + fx * 3.6, py + 0.9, pz + fz * 3.6);
      } else {
        this.addPaperBurst(px, py + 1.3, pz);
      }
    }
    this.wasRedacted = redactedNow;

    this.memeFx.update(sim, px, py, pz, renderYaw, frameDt, this.camera);
    this.arsenalFx.update(sim, px, py, pz, renderYaw, frameDt);
    if (p.specialTimer > 0 && specialForPolitician(sim.politicianId).kind === "rally") {
      this.addConfettiRain(px, py, pz, frameDt);
    }

    // Run 2.8: pickup pads/icons, CTF flags and the equipped sprint trail.
    this.updatePickupFx(sim);
    this.updateFlagFx(sim);
    if (!p.dead && (p.sprinting || p.sliding) && p.speed > 3.4) this.addTrail(px, py, pz, frameDt);

    this.updateTracers(frameDt);
    this.updateConfetti(frameDt);

    // Run 2.14: ultimate cinematic props (per-president billboard, world effects, burst, shake).
    if (this.cinematic !== null) {
      const kind = this.cinematic;
      if (!this.cinematicBurstDone) {
        this.cinematicBurstDone = true;
        this.addBurst({
          type: "burst",
          x: px,
          y: py + 1.5,
          z: pz,
          dirX: 0,
          dirY: 1.35,
          dirZ: 0,
          count: 84,
          team: this.team,
          knockout: true,
        });
      }
      // Hit beat: camera kick, a second burst of team confetti and rain for the rally.
      if (!this.cinematicHitDone && this.cinematicClock >= FEEL.ultimate.hitAt) {
        this.cinematicHitDone = true;
        this.addCameraShake();
        if (kind === "rally" || kind === "banner") {
          this.addBurst({
            type: "burst",
            x: px,
            y: py + 2.1,
            z: pz,
            dirX: 0,
            dirY: 1.1,
            dirZ: 0,
            count: 46,
            team: this.team,
            knockout: false,
          });
        }
      }
      if (kind === "rally") this.addConfettiRain(px, py, pz, frameDt * 1.6);
      this.updateCinematicFx(kind, px, py, pz, renderYaw);
    } else if (this.cineCrown && this.cineCrown.visible) {
      this.hideCinematicProps();
    }
    // Run 2.13: knockout flash sprites fade out quickly.
    for (const flash of this.koFlashes) {
      if (flash.life <= 0) continue;
      flash.life = Math.max(0, flash.life - frameDt);
      const k = flash.life / FEEL.knockout.flash.seconds;
      if (k <= 0) {
        flash.sprite.visible = false;
        flash.material.opacity = 0;
      } else {
        const size = FEEL.knockout.flash.worldSize * (0.72 + 0.5 * (1 - k));
        flash.sprite.scale.set(size, size, 1);
        flash.material.opacity = k * k;
        flash.sprite.material.rotation = (1 - k) * 0.45;
      }
    }

    // Capitol Hill: the pickup meshes under Spinner_* turn slowly on Y.
    for (const spinner of this.capitolSpinners) {
      spinner.rotation.y = sim.time * 0.8;
    }

    // Blue TV flicker (Maple Heights only): slow drifting brightness with fast noise spikes.
    if (this.tvMaterial) {
      const tvT = sim.time;
      const flick = 0.95 + 0.34 * Math.sin(tvT * 11.3) * Math.sin(tvT * 5.9 + 1.1) + 0.22 * Math.sin(tvT * 27.7 + 0.4);
      const fb = clamp(flick, 0.45, 1.7);
      this.tvMaterial.color.setRGB(1.05 * fb, 1.2 * fb, 1.85 * fb);
    }
    this.playerShadow.position.set(px, py + 0.035, pz);

    this.renderer.info.reset();
    if (this.bloomActive) {
      this.fpPass.enabled = fpVisible;
      this.composer.render(frameDt);
    } else {
      this.renderer.render(this.scene, this.camera);
      if (fpVisible) {
        const prevAutoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.viewmodel.scene, this.viewmodel.camera);
        this.renderer.autoClear = prevAutoClear;
      }
    }
    this.lastStats = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
      shadows: this.renderer.shadowMap.enabled,
      fog: this.fogActive,
      bloom: this.bloomActive,
      exposure: this.renderer.toneMappingExposure,
      quality: this.quality,
      lightingPreset: this.lightingPreset,
    };
  }

  /** The rig entry for a bot id, or null when the id is unknown (player shots have no id). */
  private botRigFor(botId: number | undefined): BotRigEntry | null {
    if (botId === undefined) return null;
    return this.botRigs.find((entry) => entry.id === botId) ?? null;
  }

  /**
   * Run 2.10: Play Again rolls fresh pickup kinds and spots for the new simulation, so the
   * pickup visuals are rebuilt from the new sim. Templates are cached, so the GLBs re-attach at once.
   */
  syncPickups(sim: SimulationState): void {
    for (const fx of this.pickupFx) this.scene.remove(fx.group);
    this.pickupFx.length = 0;
    this.buildPickupFx(sim);
  }

  /**
   * Run 2.4: (re)build the bot rigs from sim.bots. Called once at construction and again on
   * Play Again (each restart rolls fresh random bot presidents, classes, weapons and cosmetics).
   */
  syncBots(sim: SimulationState): void {
    for (const entry of this.botRigs) {
      this.scene.remove(entry.rig.root);
      this.scene.remove(entry.rig.nameplate);
      if (entry.marker) this.scene.remove(entry.marker);
      entry.rig.dispose();
    }
    this.botRigs.length = 0;
    for (const bot of sim.bots) {
      const politician = getPolitician(bot.politicianId);
      const rival = bot.team !== this.team;
      // Team-correct cosmetics: camo, tie base, hat and back bling all follow the bot's team.
      // Run 2.12: rivals get the bright outline and enemy plate; allies get the ALLY plate.
      const rig = new OperativeRig(politician, {
        cosmetics: resolveAppliedCosmetics(bot.equipped, bot.team),
        role: rival ? "enemy" : "ally",
        outline: rival,
      });
      this.scene.add(rig.root);
      this.scene.add(rig.nameplate);
      let marker: THREE.Sprite | null = null;
      if (rival && this.enemyMarkerMat) {
        marker = new THREE.Sprite(this.enemyMarkerMat);
        marker.visible = false;
        marker.renderOrder = 4;
        this.scene.add(marker);
      }
      this.botRigs.push({ id: bot.id, rig, view: createOperativeView(), sim: null, wasActive: true, hidden: false, marker });
      // Nameplate banner: the bot's equipped banner SVG with its surname and class name.
      const banner = resolveBanner(bot.equipped.banner);
      if (banner) {
        const klass = CAMPAIGN_CLASSES.find((c) => c.id === bot.classId);
        void bannerDataUrl(banner, politician.lastName.toUpperCase(), (klass?.name ?? "Candidate").toUpperCase())
          .then((url) => {
            if (!this.disposed) rig.setBanner(url);
          })
          .catch(() => undefined);
      }
    }
  }

  /** Run 2.4: drive every bot rig from sim.bots, interpolated like the player. */
  private updateBots(sim: SimulationState, alpha: number, frameDt: number): void {
    // Run 2.14: the ultimate shot is a solo close-up. Hide every bot rig and marker so no
    // squadmate or rival can block the lens, the billboard or the ult clip. The normal loop
    // restores active bots on the first frame after the shot.
    if (this.cinematic !== null) {
      for (const entry of this.botRigs) {
        entry.rig.setHidden(true);
        entry.hidden = true;
        if (entry.marker) entry.marker.visible = false;
      }
      return;
    }
    // Markers project with the gameplay camera set earlier in render().
    this.camera.updateMatrixWorld();
    for (const entry of this.botRigs) {
      const bot: BotState | undefined = sim.bots[entry.id];
      if (!bot) continue;
      const rig = entry.rig;
      const v = entry.view;
      if (!entry.sim) entry.sim = { ...sim, player: v, team: bot.team };
      entry.sim.time = sim.time;

      // Knockout edge: play the knockout clip once and hold it; hide the rig for the rest of the
      // 3 s respawn timer, then bring it back at the bot's HQ with resetKnockout().
      if (bot.active !== entry.wasActive) {
        entry.wasActive = bot.active;
        if (bot.active) {
          rig.setHitFlash(0);
          rig.resetKnockout();
        } else {
          rig.setHidden(false);
          rig.playKnockout();
          // Run 2.12: white KO flash on the falling rig so the knockout reads at once.
          rig.setHitFlash(1);
        }
      }
      const wantHidden = !bot.active && bot.respawnTimer < RESPAWN_TIME - BOT_KNOCKOUT_HOLD;
      if (wantHidden !== entry.hidden) {
        entry.hidden = wantHidden;
        rig.setHidden(wantHidden);
      }
      if (wantHidden) {
        if (entry.marker) entry.marker.visible = false;
        continue;
      }

      // The shove velocity is part of the bot's visible motion, so the rig runs while it slides.
      v.vx = bot.vx + bot.knockVX;
      v.vz = bot.vz + bot.knockVZ;
      // Run 2.12: sim damage flash timer drives the hit pulse and flinch on the rig.
      v.flashTimer = bot.flashTimer;
      v.aiming = bot.aiming;
      v.speed = bot.speed;
      v.reloading = bot.reloading;
      v.reloadTimer = bot.reloadTimer;
      v.ammo[0] = bot.ammo;
      v.muzzleKick = bot.muzzleKick;
      v.slot1Weapon = bot.weaponId;
      v.hp = bot.hp;
      // Celebration emote state: the GLB rig plays the same clip the sim times.
      v.emote = bot.emote;
      v.emoteTimer = bot.emoteTimer;
      v.emoteSerial = bot.emoteSerial;
      const bx = lerp(bot.prevX, bot.x, alpha);
      const by = lerp(bot.prevY, bot.y, alpha);
      const bz = lerp(bot.prevZ, bot.z, alpha);
      // Outline thickness follows the camera distance so rivals stay readable far away.
      const cam = this.camera.position;
      const camDist = Math.hypot(bx - cam.x, by - cam.y, bz - cam.z);
      rig.setOutlineDistance(camDist);
      rig.update(entry.sim, bx, by, bz, bot.yaw, frameDt);
      if (entry.marker) this.updateEnemyMarker(entry.marker, bot, bx, by, bz);
      // Reaction bubble: only the rival that watches the player's emote (sim.botReact.botId).
      // While the bot emotes, the rig owns the callout (♪ NAME), so leave it alone.
      if (bot.emote === null) {
        const react = sim.botReact && sim.botReact.botId === bot.id ? sim.botReact.text : null;
        rig.setCallout(react);
      }
    }
  }

  /**
   * Run 2.12 enemy marker: shown above an active rival only while it is on screen, in front of
   * the camera and in clear line of sight from the camera (never through walls).
   */
  private updateEnemyMarker(marker: THREE.Sprite, bot: BotState, bx: number, by: number, bz: number): void {
    const cfg = FEEL.outline.marker;
    const cam = this.camera.position;
    const dx = bx - cam.x;
    const dy = by + 1.3 - cam.y;
    const dz = bz - cam.z;
    const dist = Math.hypot(dx, dy, dz);
    let show = bot.active && dist > 0.6 && dist <= cfg.maxDistance;
    if (show) {
      this.markerProj.set(bx, by + cfg.height, bz).project(this.camera);
      show =
        this.markerProj.z > -1 &&
        this.markerProj.z < 1 &&
        Math.abs(this.markerProj.x) < 0.97 &&
        Math.abs(this.markerProj.y) < 0.92;
    }
    if (show) show = hasLineOfSight(this.map, cam.x, cam.y, cam.z, bx, by + 1.25, bz);
    marker.visible = show;
    if (!show) return;
    marker.position.set(bx, by + cfg.height, bz);
    const size = Math.min(cfg.maxSize, Math.max(cfg.minSize, dist * cfg.sizePerMeter));
    marker.scale.set(size, size, 1);
  }

  /** QA: per-bot rig readiness and nameplate banner state for the 5v5 squads. */
  getSquadDebug(): Array<{ id: number; loaded: boolean; banner: boolean }> {
    return this.botRigs.map((entry) => ({
      id: entry.id,
      loaded: entry.rig.isGlb,
      banner: entry.rig.hasBanner(),
    }));
  }

  private updateTracers(dt: number): void {
    let count = 0;
    const pos = this.tracerPositions;
    const col = this.tracerColors;
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      const fade = clamp(t.life / t.maxLife, 0, 1);
      const o = count * 6;
      pos[o] = t.fx;
      pos[o + 1] = t.fy;
      pos[o + 2] = t.fz;
      pos[o + 3] = t.tx;
      pos[o + 4] = t.ty;
      pos[o + 5] = t.tz;
      // Tracers are HDR so the bloom pass catches them.
      col[o] = t.r * fade * 2.4;
      col[o + 1] = t.g * fade * 2.4;
      col[o + 2] = t.b * fade * 2.4;
      col[o + 3] = t.r * fade * 0.72;
      col[o + 4] = t.g * fade * 0.72;
      col[o + 5] = t.b * fade * 0.72;
      count++;
    }
    this.tracerGeometry.setDrawRange(0, count * 2);
    const posAttr = this.tracerGeometry.getAttribute("position") as THREE.BufferAttribute;
    const colAttr = this.tracerGeometry.getAttribute("color") as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  private updateConfetti(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.active) {
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.confettiMatrix.makeScale(0, 0, 0);
          this.confetti.setMatrixAt(i, this.confettiMatrix);
          continue;
        }
        p.vy -= 9.6 * dt;
        const drag = Math.exp(-0.55 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < p.floorY && p.vy < 0) {
          p.y = p.floorY;
          p.vy *= -0.32;
          p.vx *= 0.68;
          p.vz *= 0.68;
          p.vrx *= 0.5;
          p.vrz *= 0.5;
          if (Math.abs(p.vy) < 0.35) p.vy = 0;
        }
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        const fade = clamp(p.life / 0.22, 0.25, 1);
        this.confettiPos.set(p.x, p.y, p.z);
        this.confettiEuler.set(p.rx, p.ry, p.rz);
        this.confettiQuat.setFromEuler(this.confettiEuler);
        this.confettiScale.set(p.size * fade, p.size * fade, p.size * fade);
        this.confettiMatrix.compose(this.confettiPos, this.confettiQuat, this.confettiScale);
        this.confetti.setMatrixAt(i, this.confettiMatrix);
        this.confettiColor.setRGB(p.r, p.g, p.b);
        this.confetti.setColorAt(i, this.confettiColor);
      }
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  getStats(): RenderStats {
    return { ...this.lastStats };
  }

  /** Camera mode (presentation only): "third" is the existing over-the-shoulder view. */
  isFirstPerson(): boolean {
    return this.firstPerson;
  }

  toggleView(): boolean {
    this.firstPerson = !this.firstPerson;
    this.viewHold = false;
    return this.firstPerson;
  }

  setFirstPerson(firstPerson: boolean): void {
    this.firstPerson = firstPerson;
    this.viewHold = false;
  }

  /**
   * QA hook (no gameplay effect): switch the camera mode and, when blend is given, hold the
   * transition at that point (0 = third-person camera, 0.5 = halfway dolly, 1 = eye) for a still.
   * A later toggleView() or setFirstPerson() clears the hold and resumes the 250 ms dolly.
   */
  debugSetView(firstPerson: boolean, blend?: number): void {
    this.firstPerson = firstPerson;
    if (blend !== undefined) {
      this.fpBlend = clamp(blend, 0, 1);
      this.viewHold = true;
    } else {
      this.viewHold = false;
    }
  }

  /** True while the first-person Exit Poll scope reticle should cover the screen. */
  isScoped(): boolean {
    return this.fpBlend > 0.8 && this.viewmodel.isScoped();
  }

  getViewDebug(): {
    mode: "first" | "third";
    blend: number;
    firstPerson: boolean;
    scoped: boolean;
    viewmodelVisible: boolean;
    screenBounds: ReturnType<FirstPersonViewModel["getScreenBounds"]>;
    emoteCamera: boolean;
    emotePull: number;
    bodyHidden: boolean;
  } {
    return {
      mode: this.firstPerson ? "first" : "third",
      blend: Number(this.fpBlend.toFixed(2)),
      firstPerson: this.firstPerson,
      scoped: this.isScoped(),
      viewmodelVisible: this.viewmodel.isVisible(),
      screenBounds: this.viewmodel.getScreenBounds(),
      emoteCamera: this.emoteCamOn,
      emotePull: Number(this.emotePull.toFixed(2)),
      bodyHidden: this.bodyHidden,
    };
  }

  getCharacterDebugStats(): CharacterDebugStats {
    return this.operative.getDebug(this.camera);
  }

  /** Presentation-only knockout preview for QA and the future respawn flow. No gameplay effect. */
  debugPlayKnockout(): boolean {
    return this.operative.playKnockout();
  }

  debugResetKnockout(): boolean {
    return this.operative.resetKnockout();
  }

  cameraPoseForDebug(): CameraPose {
    return {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
      dirX: 0,
      dirY: 0,
      dirZ: -1,
      fov: this.camera.fov,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.composer.dispose();
    this.arenaTextures.dispose();
    window.removeEventListener("resize", this.resize);
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) {
        const spriteMat = mat as THREE.SpriteMaterial;
        if (spriteMat.map) spriteMat.map.dispose();
        mat.dispose();
      }
    });
    this.operative.dispose();
    if (this.bobbleCompare) {
      this.scene.remove(this.bobbleCompare.root);
      this.bobbleCompare.dispose();
      this.bobbleCompare = null;
    }
    for (const entry of this.botRigs) {
      if (entry.marker) this.scene.remove(entry.marker);
      entry.rig.dispose();
    }
    this.botRigs.length = 0;
    this.enemyMarkerMat?.dispose();
    this.enemyMarkerTex?.dispose();
    this.viewmodel.dispose();
    this.arsenalFx.dispose();
    setWeaponEnvironment(null);
    this.weaponEnv.dispose();
    this.renderer.dispose();
  }
}
