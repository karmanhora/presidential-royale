import * as THREE from "three";
import type { Team } from "../../data/roster";
import { specialForPolitician } from "../specials";
import type { MapPowerPad } from "../maps/types";
import type { ExplosionEvent, MeleeEvent, SimulationState, SpecialEvent } from "../types";

/**
 * World presentation for the arsenal update: Town Hall power pad, Red Tape patches and globs,
 * Pork Barrel projectiles / blast rings, melee slash arcs, and the four character specials
 * (rally aura, MISSION ACCOMPLISHED banner zone, Amtrak ghost-train trail, Orator shockwave and
 * fact-checked markers). Everything reads SimulationState or one-shot sim events; nothing here
 * feeds back into gameplay.
 */

const TEAM_HEX: Record<Team, number> = { red: 0xc2353a, blue: 0x2f6fe0 };
const GOLD = "#f2c14e";
const CREAM = "#fbf3e2";
const INK = "#241423";
const TAPE_RED = "#d7263d";

type Ctx = CanvasRenderingContext2D;

function makeCanvasTexture(w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeTapePatchTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Red tape strips crossing the patch, with a lighter torn edge and a faint centre crease.
    ctx.lineCap = "butt";
    const strips: Array<[number, number, number, number, number]> = [
      [20, 180, 236, 70, 26],
      [30, 80, 232, 168, 20],
      [60, 236, 186, 26, 18],
      [10, 130, 246, 120, 16],
    ];
    for (const [x0, y0, x1, y1, width] of strips) {
      ctx.strokeStyle = "rgba(20,10,16,0.35)";
      ctx.lineWidth = width + 5;
      ctx.beginPath();
      ctx.moveTo(x0 + 2, y0 + 3);
      ctx.lineTo(x1 + 2, y1 + 3);
      ctx.stroke();
      ctx.strokeStyle = TAPE_RED;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,220,220,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0 - width * 0.28);
      ctx.lineTo(x1, y1 - width * 0.28);
      ctx.stroke();
    }
  });
}

function makeBannerTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(1024, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Hanging banner: cream cloth with red and blue header stripes and navy lettering.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#fff8ea");
    grad.addColorStop(1, "#eadfc8");
    ctx.fillStyle = grad;
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#b3232a";
    ctx.fillRect(8, 8, w - 16, 30);
    ctx.fillStyle = "#1d4e9e";
    ctx.fillRect(8, 38, w - 16, 14);
    ctx.fillStyle = "#b3232a";
    ctx.fillRect(8, h - 38, w - 16, 30);
    ctx.fillStyle = "#1d4e9e";
    ctx.fillRect(8, h - 52, w - 16, 14);
    ctx.fillStyle = "#1b2238";
    ctx.font = "900 92px 'Arial Black', Impact, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MISSION ACCOMPLISHED", w / 2, h / 2 + 4, w - 70);
  });
}

function makeLabelSprite(text: string, opts: { fg?: string; bg?: string; border?: string; w?: number; h?: number; fontPx?: number } = {}): THREE.Sprite {
  const W = opts.w ?? 512;
  const H = opts.h ?? 128;
  const tex = makeCanvasTexture(W, H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    if (opts.bg) {
      ctx.fillStyle = opts.bg;
      const r = 22;
      ctx.beginPath();
      ctx.moveTo(r, 4);
      ctx.lineTo(w - r, 4);
      ctx.quadraticCurveTo(w - 4, 4, w - 4, r);
      ctx.lineTo(w - 4, h - r);
      ctx.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
      ctx.lineTo(r, h - 4);
      ctx.quadraticCurveTo(4, h - 4, 4, h - r);
      ctx.lineTo(4, r);
      ctx.quadraticCurveTo(4, 4, r, 4);
      ctx.closePath();
      ctx.fill();
    }
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
    }
    ctx.fillStyle = opts.fg ?? INK;
    ctx.font = `900 ${opts.fontPx ?? Math.round(h * 0.46)}px 'Arial Black', Impact, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 3, w - 40);
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 6;
  return sprite;
}

function makeTapeBandTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = TAPE_RED;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "900 30px 'Arial Black', Impact, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 2; i++) {
      ctx.fillText("RED TAPE", 64 + i * 128, h / 2 + 2, 118);
    }
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, 0, w, 6);
    ctx.fillRect(0, h - 6, w, 6);
  });
}

interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  r0: number;
  r1: number;
  active: boolean;
}

interface SlashSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  active: boolean;
  baseScale: number;
}

interface GhostSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  active: boolean;
}

interface MarkSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
}

const MAX_TAPE_GROUND = 10;
const MAX_TAPE_DUMMY = 6;
const MAX_PROJECTILES = 8;
const MAX_EXPLOSION_RINGS = 3;
const MAX_SLASHES = 4;
const MAX_GHOSTS = 12;
const MAX_MARKS = 10;
const MAX_SPECIAL_RINGS = 3;

export class ArsenalWorldFx {
  private readonly scene: THREE.Scene;
  private readonly team: Team;

  // Power pad.
  private readonly padRing: THREE.Mesh;
  private readonly padRingMat: THREE.MeshBasicMaterial;
  private readonly padBeam: THREE.Mesh;
  private readonly padBeamMat: THREE.MeshBasicMaterial;
  private readonly padLabel: THREE.Sprite;
  private readonly padLabelMat: THREE.SpriteMaterial;
  private readonly padActiveTex: THREE.Texture | null;
  private readonly padCountdownTex = new Map<number, THREE.CanvasTexture>();
  private padLabelSeconds = -1;

  // Tape.
  private readonly tapeGround: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly tapeDummy: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];

  // Projectiles.
  private readonly tapeGlobs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly barrels: Array<{ group: THREE.Group; mat: THREE.MeshStandardMaterial }> = [];

  // Transient pools.
  private readonly explosionRings: RingSlot[] = [];
  private readonly explosionFlashes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; active: boolean }> = [];
  private readonly slashes: SlashSlot[] = [];
  private readonly shockRings: RingSlot[] = [];
  private readonly ghosts: GhostSlot[] = [];
  private readonly marks: MarkSprite[] = [];

  // Special zones.
  private readonly zoneRing: THREE.Mesh;
  private readonly zoneRingMat: THREE.MeshBasicMaterial;
  private readonly zoneDisc: THREE.Mesh;
  private readonly zoneDiscMat: THREE.MeshBasicMaterial;
  private readonly bannerSprite: THREE.Sprite;
  private readonly bannerMat: THREE.SpriteMaterial;

  // Shared geometries / textures (disposed once).
  private readonly owned: Array<{ dispose(): void }> = [];

  constructor(scene: THREE.Scene, team: Team, powerPad: MapPowerPad) {
    this.scene = scene;
    this.team = team;
    const teamColor = new THREE.Color(TEAM_HEX[team]);
    const teamCss = team === "red" ? "#e05055" : "#5b93ff";

    // --- Power pad ---
    const ringGeo = new THREE.RingGeometry(1.1, 1.42, 48);
    this.owned.push(ringGeo);
    this.padRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(GOLD).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.owned.push(this.padRingMat);
    this.padRing = new THREE.Mesh(ringGeo, this.padRingMat);
    this.padRing.rotation.x = -Math.PI / 2;
    this.padRing.position.set(powerPad.x, powerPad.y + 0.08, powerPad.z);
    this.padRing.renderOrder = 3;
    this.scene.add(this.padRing);

    const beamGeo = new THREE.CylinderGeometry(0.62, 0.95, 1.7, 20, 1, true);
    this.owned.push(beamGeo);
    this.padBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(GOLD).multiplyScalar(0.75),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.owned.push(this.padBeamMat);
    this.padBeam = new THREE.Mesh(beamGeo, this.padBeamMat);
    this.padBeam.position.set(powerPad.x, powerPad.y + 0.9, powerPad.z);
    this.padBeam.renderOrder = 2;
    this.scene.add(this.padBeam);

    this.padLabel = makeLabelSprite("PORK BARREL LAUNCHER", { fg: "#241423", bg: "#f2c14e", fontPx: 44 });
    this.padLabelMat = this.padLabel.material as THREE.SpriteMaterial;
    this.padActiveTex = this.padLabelMat.map;
    this.owned.push(this.padLabelMat);
    this.padLabel.scale.set(3.0, 0.56, 1);
    this.padLabel.position.set(powerPad.x, powerPad.y + 1.95, powerPad.z);
    this.scene.add(this.padLabel);

    // --- Red tape ground strips and dummy bands ---
    const patchTex = makeTapePatchTexture();
    this.owned.push(patchTex);
    const patchGeo = new THREE.PlaneGeometry(3.2, 3.2);
    this.owned.push(patchGeo);
    for (let i = 0; i < MAX_TAPE_GROUND; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: patchTex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(patchGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = i * 1.7;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.tapeGround.push({ mesh, mat });
    }
    const bandTex = makeTapeBandTexture();
    this.owned.push(bandTex);
    const bandGeo = new THREE.CylinderGeometry(0.66, 0.66, 0.2, 20, 1, true);
    this.owned.push(bandGeo);
    for (let i = 0; i < MAX_TAPE_DUMMY; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: bandTex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(bandGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.tapeDummy.push({ mesh, mat });
    }

    // --- Projectiles ---
    const globGeo = new THREE.SphereGeometry(0.17, 12, 10);
    this.owned.push(globGeo);
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: TAPE_RED, toneMapped: true });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(globGeo, mat);
      mesh.visible = false;
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.tapeGlobs.push({ mesh, mat });
    }
    const barrelBody = new THREE.CylinderGeometry(0.17, 0.15, 0.46, 12);
    const barrelBand = new THREE.CylinderGeometry(0.185, 0.185, 0.07, 12);
    this.owned.push(barrelBody, barrelBand);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xb07a4a, roughness: 0.55, metalness: 0.05 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.4, metalness: 0.3 });
    this.owned.push(barrelMat, bandMat);
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = barrelMat;
      const group = new THREE.Group();
      const body = new THREE.Mesh(barrelBody, mat);
      body.castShadow = true;
      group.add(body);
      const bandA = new THREE.Mesh(barrelBand, bandMat);
      bandA.position.y = 0.12;
      const bandB = new THREE.Mesh(barrelBand, bandMat);
      bandB.position.y = -0.12;
      group.add(bandA, bandB);
      group.visible = false;
      this.scene.add(group);
      this.barrels.push({ group, mat });
    }

    // --- Explosion rings and flashes ---
    const ringRimGeo = new THREE.TorusGeometry(1, 0.075, 6, 40);
    this.owned.push(ringRimGeo);
    for (let i = 0; i < MAX_EXPLOSION_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffd98a").multiplyScalar(1.6),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(ringRimGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.scene.add(mesh);
      this.explosionRings.push({ mesh, mat, life: 0, maxLife: 0.55, r0: 1, r1: 6.5, active: false });
    }
    const flashGeo = new THREE.IcosahedronGeometry(1, 2);
    this.owned.push(flashGeo);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffe3a0").multiplyScalar(2),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(flashGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.scene.add(mesh);
      this.explosionFlashes.push({ mesh, mat, life: 0, active: false });
    }

    // --- Melee slash arcs ---
    const slashGeo = new THREE.RingGeometry(0.55, 1.05, 24, 1, -0.95, 1.9);
    this.owned.push(slashGeo);
    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe9b8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        fog: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(slashGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8;
      this.scene.add(mesh);
      this.slashes.push({ mesh, mat, life: 0, maxLife: 0.24, active: false, baseScale: 1.2 });
    }

    // --- Shockwave rings (The Orator) ---
    const shockGeo = new THREE.TorusGeometry(1, 0.06, 6, 48);
    this.owned.push(shockGeo);
    for (let i = 0; i < MAX_SPECIAL_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(teamCss).lerp(new THREE.Color("#ffffff"), 0.45).multiplyScalar(1.7),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(shockGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.shockRings.push({ mesh, mat, life: 0, maxLife: 0.62, r0: 0.6, r1: 7, active: false });
    }

    // --- Ghost train cars (Amtrak Joel) ---
    const ghostGeo = new THREE.BoxGeometry(1.5, 1.85, 2.5);
    this.owned.push(ghostGeo);
    for (let i = 0; i < MAX_GHOSTS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(teamCss).multiplyScalar(1.15),
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      this.owned.push(mat);
      const mesh = new THREE.Mesh(ghostGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.scene.add(mesh);
      this.ghosts.push({ mesh, mat, life: 0, maxLife: 0.55, active: false });
    }

    // --- Fact-checked markers (The Orator) ---
    for (let i = 0; i < MAX_MARKS; i++) {
      const sprite = makeLabelSprite("FACT-CHECKED", {
        fg: CREAM,
        bg: "#8f1f2b",
        border: CREAM,
        w: 512,
        h: 128,
        fontPx: 62,
      });
      const mat = sprite.material as THREE.SpriteMaterial;
      mat.depthTest = false;
      mat.opacity = 0.95;
      this.owned.push(mat);
      sprite.scale.set(1.75, 0.44, 1);
      sprite.visible = false;
      sprite.renderOrder = 9;
      this.scene.add(sprite);
      this.marks.push({ sprite, mat });
    }

    // --- Special zones (rally aura / Mission Accomplished banner zone) ---
    const zoneGeo = new THREE.RingGeometry(0.94, 1.0, 72);
    this.owned.push(zoneGeo);
    this.zoneRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(GOLD).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.owned.push(this.zoneRingMat);
    this.zoneRing = new THREE.Mesh(zoneGeo, this.zoneRingMat);
    this.zoneRing.rotation.x = -Math.PI / 2;
    this.zoneRing.visible = false;
    this.zoneRing.renderOrder = 3;
    this.scene.add(this.zoneRing);

    const discGeo = new THREE.CircleGeometry(1, 48);
    this.owned.push(discGeo);
    this.zoneDiscMat = new THREE.MeshBasicMaterial({
      color: teamColor,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.owned.push(this.zoneDiscMat);
    this.zoneDisc = new THREE.Mesh(discGeo, this.zoneDiscMat);
    this.zoneDisc.rotation.x = -Math.PI / 2;
    this.zoneDisc.visible = false;
    this.zoneDisc.renderOrder = 2;
    this.scene.add(this.zoneDisc);

    const bannerTex = makeBannerTexture();
    this.owned.push(bannerTex);
    this.bannerMat = new THREE.SpriteMaterial({ map: bannerTex, transparent: true, depthWrite: false, toneMapped: false });
    this.owned.push(this.bannerMat);
    this.bannerSprite = new THREE.Sprite(this.bannerMat);
    this.bannerSprite.scale.set(8.2, 2.05, 1);
    this.bannerSprite.visible = false;
    this.bannerSprite.renderOrder = 7;
    this.scene.add(this.bannerSprite);
  }

  /* ------------------------------ events ------------------------------ */

  explosion(event: ExplosionEvent): void {
    const ring = this.explosionRings.find((r) => !r.active) ?? this.explosionRings[0];
    ring.active = true;
    ring.life = ring.maxLife;
    ring.r0 = 0.8;
    ring.r1 = event.radius;
    ring.mesh.position.set(event.x, Math.max(0.25, event.y), event.z);
    ring.mesh.visible = true;
    const flash = this.explosionFlashes.find((f) => !f.active) ?? this.explosionFlashes[0];
    flash.active = true;
    flash.life = 0.2;
    flash.mesh.position.set(event.x, event.y + 0.2, event.z);
    flash.mesh.scale.setScalar(0.6);
    flash.mesh.visible = true;
  }

  melee(event: MeleeEvent): void {
    const slot = this.slashes.find((s) => !s.active) ?? this.slashes[0];
    slot.active = true;
    slot.life = slot.maxLife;
    slot.mesh.visible = true;
    const yaw = Math.atan2(-event.dirX, -event.dirZ);
    const reach = event.hit ? 1.25 : 1.05;
    slot.mesh.position.set(event.x + event.dirX * reach, event.y + 0.02, event.z + event.dirZ * reach);
    slot.mesh.rotation.set(0, yaw + Math.PI / 2 + 0.35, 0);
    if (event.skin === "executive-pen") {
      slot.baseScale = event.hit ? 1.45 : 1.2;
      slot.mat.color.set(INK);
      slot.mat.blending = THREE.NormalBlending;
      slot.mat.opacity = 0.95;
      (slot.mesh.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    } else if (event.skin === "golden-scissors") {
      slot.baseScale = event.hit ? 1.05 : 0.9;
      slot.mat.color.set(GOLD);
      slot.mat.blending = THREE.AdditiveBlending;
    } else {
      slot.baseScale = event.hit ? 1.15 : 0.95;
      slot.mat.color.set("#ffe9b8");
      slot.mat.blending = THREE.AdditiveBlending;
    }
    slot.mesh.scale.setScalar(slot.baseScale);
  }

  special(event: SpecialEvent): void {
    if (event.kind === "orator") {
      for (let i = 0; i < 2; i++) {
        const ring = this.shockRings.find((r) => !r.active) ?? this.shockRings[i];
        ring.active = true;
        ring.maxLife = i === 0 ? 0.62 : 0.48;
        ring.life = ring.maxLife;
        ring.r0 = i === 0 ? 0.6 : 0.4;
        ring.r1 = i === 0 ? 7 : 5.6;
        ring.mesh.position.set(event.x, 0.16 + i * 0.22, event.z);
        ring.mesh.visible = true;
      }
    } else if (event.kind === "train") {
      // A short burst of ghost cars is seeded by update() from the player's path.
    }
  }

  /* ------------------------------ update ------------------------------ */

  update(sim: SimulationState, px: number, py: number, pz: number, renderYaw: number, dt: number): void {
    const time = sim.time;

    // --- Power pad ---
    const pad = sim.powerPad;
    this.padRing.position.set(pad.x, pad.y + 0.08, pad.z);
    this.padBeam.position.set(pad.x, pad.y + 0.9, pad.z);
    this.padLabel.position.set(pad.x, pad.y + 1.95 + Math.sin(time * 2.1) * 0.05, pad.z);
    if (pad.active) {
      const pulse = 1 + Math.sin(time * 3.4) * 0.04;
      this.padRing.scale.set(pulse, pulse, 1);
      this.padRingMat.opacity = 0.85 + Math.sin(time * 5) * 0.1;
      this.padBeamMat.opacity = 0.15 + Math.sin(time * 3.1) * 0.05;
      this.padBeam.visible = true;
      if (this.padLabelSeconds !== -1) {
        this.padLabelSeconds = -1;
        this.padLabelMat.map = this.padActiveTex;
        this.padLabelMat.needsUpdate = true;
      }
      this.padLabel.scale.set(3.0, 0.56, 1);
    } else {
      const secs = Math.max(1, Math.ceil(pad.respawnTimer));
      this.padBeam.visible = false;
      this.padRingMat.opacity = 0.35;
      this.padRing.scale.set(0.86, 0.86, 1);
      if (secs !== this.padLabelSeconds) {
        this.padLabelSeconds = secs;
        let tex = this.padCountdownTex.get(secs);
        if (!tex) {
          tex = this.makePadLabelTexture(`PORK BARREL IN ${secs}s`, "#4a3c33");
          this.padCountdownTex.set(secs, tex);
        }
        this.padLabelMat.map = tex;
        this.padLabelMat.needsUpdate = true;
      }
      this.padLabel.scale.set(2.4, 0.46, 1);
    }

    // --- Tape patches ---
    let groundUsed = 0;
    let dummyUsed = 0;
    for (const zone of sim.tapeZones) {
      const fade = Math.min(1, Math.max(0.15, zone.timer / 0.7));
      if (zone.dummyId >= 0) {
        if (dummyUsed >= MAX_TAPE_DUMMY) continue;
        const slot = this.tapeDummy[dummyUsed++];
        const d = sim.dummies[zone.dummyId];
        slot.mesh.visible = true;
        if (d) {
          slot.mesh.position.set(d.anchorX + d.recoilX, d.anchorY + Math.min(1.95, Math.max(0.45, zone.y - d.anchorY)), d.anchorZ + d.recoilZ);
        } else {
          slot.mesh.position.set(zone.x, zone.y, zone.z);
        }
        slot.mesh.rotation.y = d ? d.facing : 0;
        slot.mat.opacity = 0.95 * fade;
      } else {
        if (groundUsed >= MAX_TAPE_GROUND) continue;
        const slot = this.tapeGround[groundUsed++];
        slot.mesh.visible = true;
        slot.mesh.position.set(zone.x, zone.y + 0.015, zone.z);
        const grow = Math.min(1, 0.55 + (zone.maxTimer - zone.timer) * 3);
        slot.mesh.scale.setScalar(grow);
        slot.mat.opacity = 0.95 * fade;
      }
    }
    for (let i = groundUsed; i < MAX_TAPE_GROUND; i++) this.tapeGround[i].mesh.visible = false;
    for (let i = dummyUsed; i < MAX_TAPE_DUMMY; i++) this.tapeDummy[i].mesh.visible = false;

    // --- Projectiles ---
    let globUsed = 0;
    let barrelUsed = 0;
    for (const pr of sim.projectiles) {
      if (pr.kind === "tape") {
        if (globUsed >= MAX_PROJECTILES) continue;
        const slot = this.tapeGlobs[globUsed++];
        slot.mesh.visible = true;
        slot.mesh.position.set(pr.x, pr.y, pr.z);
        const wob = 1 + Math.sin(pr.spin * 3) * 0.12;
        slot.mesh.scale.set(wob, 1 / wob, wob);
        // Short red tape tail: smear the glob slightly along its velocity.
        slot.mesh.rotation.set(pr.spin, pr.spin * 0.6, 0);
      } else {
        if (barrelUsed >= MAX_PROJECTILES) continue;
        const slot = this.barrels[barrelUsed++];
        slot.group.visible = true;
        slot.group.position.set(pr.x, pr.y, pr.z);
        slot.group.rotation.set(pr.spin * 1.4, pr.spin * 0.5, pr.spin);
      }
    }
    for (let i = globUsed; i < MAX_PROJECTILES; i++) this.tapeGlobs[i].mesh.visible = false;
    for (let i = barrelUsed; i < MAX_PROJECTILES; i++) this.barrels[i].group.visible = false;

    // --- Explosion rings / flashes ---
    for (const ring of this.explosionRings) {
      if (!ring.active) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.maxLife;
      const ease = 1 - Math.pow(1 - t, 2.4);
      const r = ring.r0 + (ring.r1 - ring.r0) * ease;
      ring.mesh.scale.set(r, r, 1);
      ring.mat.opacity = (1 - t) * 0.95;
    }
    for (const flash of this.explosionFlashes) {
      if (!flash.active) continue;
      flash.life -= dt;
      if (flash.life <= 0) {
        flash.active = false;
        flash.mesh.visible = false;
        continue;
      }
      const t = 1 - flash.life / 0.2;
      flash.mesh.scale.setScalar(0.6 + t * 2.4);
      flash.mat.opacity = (1 - t) * 0.75;
    }

    // --- Slash arcs ---
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(s.baseScale * (0.82 + t * 0.4));
      s.mat.opacity = (1 - t) * 0.92;
    }

    // --- Shockwave rings ---
    for (const ring of this.shockRings) {
      if (!ring.active) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.maxLife;
      const ease = 1 - Math.pow(1 - t, 2);
      const r = ring.r0 + (ring.r1 - ring.r0) * ease;
      ring.mesh.scale.set(r, r, 1);
      ring.mat.opacity = (1 - t) * 0.9;
    }

    // --- Ghost train trail ---
    for (const g of this.ghosts) {
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) {
        g.active = false;
        g.mesh.visible = false;
        continue;
      }
      const t = g.life / g.maxLife;
      g.mat.opacity = 0.22 * t * t;
      g.mesh.scale.set(1, 1, 1 + (1 - t) * 0.3);
    }

    // --- Specials ---
    const activeSpecial = sim.player.specialTimer > 0;
    const kind = activeSpecial ? specialForPolitician(sim.politicianId).kind : null;
    if (activeSpecial && kind === "rally") {
      const t = 1 - sim.player.specialTimer / 6;
      const r = 9 * (0.6 + 0.4 * Math.min(1, t * 5));
      this.zoneRing.visible = true;
      this.zoneDisc.visible = true;
      this.zoneRing.position.set(sim.specialX, 0.085, sim.specialZ);
      this.zoneDisc.position.set(sim.specialX, 0.07, sim.specialZ);
      const pulse = r * (1 + Math.sin(time * 4.2) * 0.012);
      this.zoneRing.scale.set(pulse, pulse, 1);
      this.zoneDisc.scale.set(r, r, 1);
      this.zoneRingMat.color.set(new THREE.Color(GOLD).multiplyScalar(1.45));
      this.zoneRingMat.opacity = 0.55 + Math.sin(time * 6) * 0.18;
      this.zoneDiscMat.color.set(TEAM_HEX[this.team]);
      this.zoneDiscMat.opacity = 0.06 + Math.sin(time * 3.1) * 0.02;
      this.bannerSprite.visible = false;
    } else if (activeSpecial && kind === "banner") {
      this.zoneRing.visible = true;
      this.zoneDisc.visible = true;
      this.zoneRing.position.set(sim.specialX, 0.085, sim.specialZ);
      this.zoneDisc.position.set(sim.specialX, 0.07, sim.specialZ);
      this.zoneRing.scale.set(4.5, 4.5, 1);
      this.zoneDisc.scale.set(4.5, 4.5, 1);
      this.zoneRingMat.color.set(new THREE.Color(GOLD).multiplyScalar(1.5));
      this.zoneRingMat.opacity = 0.75 + Math.sin(time * 4.8) * 0.15;
      this.zoneDiscMat.color.set(new THREE.Color(GOLD));
      this.zoneDiscMat.opacity = 0.07 + Math.sin(time * 2.6) * 0.02;
      this.bannerSprite.visible = true;
      this.bannerSprite.position.set(sim.specialX, 3.0 + Math.sin(time * 1.7) * 0.07, sim.specialZ);
    } else {
      this.zoneRing.visible = false;
      this.zoneDisc.visible = false;
      this.bannerSprite.visible = false;
    }

    // Amtrak Joel: drop a ghost car every ~0.055 s along the dash path.
    if (activeSpecial && kind === "train") {
      this.ghostTimer -= dt;
      if (this.ghostTimer <= 0) {
        this.ghostTimer = 0.055;
        const ghost = this.ghosts.find((g) => !g.active) ?? this.ghosts[this.ghostCursor % MAX_GHOSTS];
        this.ghostCursor++;
        ghost.active = true;
        ghost.life = ghost.maxLife;
        ghost.mesh.visible = true;
        ghost.mesh.position.set(px - Math.sin(renderYaw) * 0.9, py + 0.95, pz - Math.cos(renderYaw) * 0.9);
        ghost.mesh.rotation.set(0, renderYaw, 0);
        ghost.mat.opacity = 0.22;
      }
    } else {
      this.ghostTimer = 0;
    }

    // Fact-checked markers: always drawn over walls for the player's team.
    let markUsed = 0;
    for (const d of sim.dummies) {
      if (!d.active || d.markTimer <= 0) continue;
      if (markUsed >= MAX_MARKS) break;
      const slot = this.marks[markUsed++];
      slot.sprite.visible = true;
      slot.sprite.position.set(d.anchorX + d.recoilX, d.anchorY + 2.52 + Math.sin(time * 3 + d.id) * 0.04, d.anchorZ + d.recoilZ);
      slot.mat.opacity = d.markTimer < 0.8 && Math.sin(time * 22) > 0 ? 0.35 : 0.95;
    }
    for (let i = markUsed; i < MAX_MARKS; i++) this.marks[i].sprite.visible = false;
  }

  private ghostTimer = 0;
  private ghostCursor = 0;

  private makePadLabelTexture(text: string, bg: string): THREE.CanvasTexture {
    return makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const r = 22;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(r, 4);
      ctx.lineTo(w - r, 4);
      ctx.quadraticCurveTo(w - 4, 4, w - 4, r);
      ctx.lineTo(w - 4, h - r);
      ctx.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
      ctx.lineTo(r, h - 4);
      ctx.quadraticCurveTo(4, h - 4, 4, h - r);
      ctx.lineTo(4, r);
      ctx.quadraticCurveTo(4, 4, r, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bg === "#f2c14e" ? "#241423" : "#fbf3e2";
      ctx.font = "900 44px 'Arial Black', Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, w / 2, h / 2 + 3, w - 40);
    });
  }

  dispose(): void {
    for (const item of this.owned) item.dispose();
    for (const tex of this.padCountdownTex.values()) tex.dispose();
    this.padActiveTex?.dispose();
    const bannerMap = this.bannerMat.map;
    if (bannerMap && !this.owned.includes(bannerMap)) bannerMap.dispose();
    const ownedIndex = this.owned.indexOf(bannerMap as unknown as { dispose(): void });
    if (ownedIndex >= 0) this.owned.splice(ownedIndex, 1);
  }
}
