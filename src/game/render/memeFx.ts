import * as THREE from "three";
import type { Team } from "../../data/roster";
import { ITEM_TIMERS, MEME_ITEMS, PAD_ROTATION, type MemeItemId } from "../meme";
import { FEEL } from "../feel";
import { clamp } from "../math";
import type { SimulationState } from "../types";
import {
  MEME_PAD_SCALE,
  MEME_PICKUP_MODEL,
  MEME_PICKUP_MODELS,
  PickupModel,
  loadPickupTemplate,
  preloadPickupModels,
  type PickupModelDebug,
} from "./pickupModels";

/**
 * World-side visuals for the meme layer: pickup pads (Run 2.9 power-up GLB props; the
 * procedural ring + label sprite stay as the load/failure fallback and the restock marker),
 * the Sleepy Grenade, Zzz clouds and
 * sleep markers, the Filibuster speech-bubble stream and the Fact-Check Shield bubble.
 * Player-side gags (laser eyes, redaction bars, book, mic prop) live in the operative rig.
 */

const PAD_RING_Y = 0.06;
const PAD_COUNT = 3;
const MAX_BUBBLES = 56;
const BUBBLE_SPAWN_RATE = 44;
const SLEEPY_TIME = 3;
const ZED_POOL = 4;

const INK = "#241423";
const CREAM = "#f6eee0";
const GOLD = "#e7b54a";
const PAD_ACTIVE = "#f0c25a";
const PAD_RESTOCK = "#6b5a4a";

interface BubbleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  phase: number;
}

function rr(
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

function makeTexture(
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

function drawPictogram(ctx: CanvasRenderingContext2D, item: MemeItemId, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (item) {
    case "debate-mic": {
      ctx.fillStyle = CREAM;
      rr(ctx, -11, -31, 22, 32, 11);
      ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.fillRect(-11, -17, 22, 4);
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -10, 18, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(0, 24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-12, 26);
      ctx.lineTo(12, 26);
      ctx.stroke();
      break;
    }
    case "redacted-files": {
      ctx.fillStyle = CREAM;
      rr(ctx, -20, -27, 40, 52, 5);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillRect(-13, -17, 26, 6);
      ctx.fillRect(-13, -5, 26, 6);
      ctx.fillRect(-13, 7, 17, 6);
      ctx.fillStyle = GOLD;
      ctx.fillRect(-13, 19, 26, 4);
      break;
    }
    case "sleepy-grenade": {
      ctx.fillStyle = CREAM;
      ctx.font = 'italic 700 44px "Playfair Display", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Z", -11, -8);
      ctx.fillStyle = GOLD;
      ctx.font = 'italic 700 30px "Playfair Display", Georgia, serif';
      ctx.fillText("z", 11, 8);
      ctx.font = 'italic 700 22px "Playfair Display", Georgia, serif';
      ctx.fillText("z", 25, 17);
      break;
    }
    case "fact-check-shield": {
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-13, 1);
      ctx.lineTo(-3, 11);
      ctx.lineTo(14, -10);
      ctx.stroke();
      break;
    }
    case "filibuster-beam": {
      ctx.fillStyle = CREAM;
      ctx.beginPath();
      ctx.moveTo(-7, 12);
      ctx.lineTo(-15, 26);
      ctx.lineTo(5, 13);
      ctx.closePath();
      ctx.fill();
      rr(ctx, -25, -21, 50, 33, 13);
      ctx.fill();
      ctx.fillStyle = INK;
      for (const dx of [-12, 0, 12]) {
        ctx.beginPath();
        ctx.arc(dx, -4, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "laser-eyes": {
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(-26, -5);
      ctx.lineTo(-7, -12);
      ctx.lineTo(-7, 3);
      ctx.lineTo(-19, 9);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(7, -12);
      ctx.lineTo(26, -5);
      ctx.lineTo(19, 9);
      ctx.lineTo(7, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-28, -14);
      ctx.lineTo(-36, -18);
      ctx.moveTo(28, -14);
      ctx.lineTo(36, -18);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function wrapLabel(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function makePadIconTexture(item: MemeItemId): THREE.CanvasTexture {
  return makeTexture(384, 160, (ctx) => {
    ctx.clearRect(0, 0, 384, 160);
    rr(ctx, 6, 10, 372, 140, 70);
    ctx.fillStyle = "rgba(246, 238, 224, 0.96)";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(36, 20, 35, 0.42)";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(70, 80, 46, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    drawPictogram(ctx, item, 70, 80);

    const label = MEME_ITEMS[item].name;
    const family = '"Instrument Sans", Arial, sans-serif';
    const maxWidth = 384 - 132 - 20;
    let size = 34;
    let lines: string[] = [];
    for (; size >= 24; size -= 2) {
      ctx.font = `700 ${size}px ${family}`;
      lines = wrapLabel(ctx, label, maxWidth);
      if (lines.length <= 2 && lines.every((line) => ctx.measureText(line).width <= maxWidth)) {
        break;
      }
    }
    ctx.font = `700 ${size}px ${family}`;
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const lineH = size * 1.08;
    const top = 80 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, index) => {
      ctx.fillText(line, 130, top + index * lineH);
    });
  });
}

function makeBubbleTexture(): THREE.CanvasTexture {
  return makeTexture(256, 208, (ctx) => {
    ctx.clearRect(0, 0, 256, 208);
    // Tail first, then the bubble body over its base.
    ctx.beginPath();
    ctx.moveTo(64, 148);
    ctx.lineTo(44, 196);
    ctx.lineTo(108, 150);
    ctx.closePath();
    ctx.fillStyle = CREAM;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = INK;
    ctx.lineJoin = "round";
    ctx.stroke();
    rr(ctx, 10, 8, 236, 148, 48);
    ctx.fillStyle = CREAM;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = INK;
    for (const dx of [-38, 0, 38]) {
      ctx.beginPath();
      ctx.arc(128 + dx, 82, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeZzzTexture(): THREE.CanvasTexture {
  return makeTexture(192, 128, (ctx) => {
    ctx.clearRect(0, 0, 192, 128);
    ctx.font = 'italic 700 88px "Playfair Display", Georgia, serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 16;
    ctx.strokeStyle = INK;
    ctx.strokeText("Zzz", 96, 66);
    ctx.fillStyle = CREAM;
    ctx.fillText("Zzz", 96, 66);
  });
}

function makeCloudTexture(): THREE.CanvasTexture {
  return makeTexture(256, 160, (ctx) => {
    ctx.clearRect(0, 0, 256, 160);
    const puffs: Array<[number, number, number]> = [
      [128, 96, 76],
      [76, 106, 50],
      [182, 104, 54],
      [100, 70, 44],
      [158, 72, 48],
    ];
    for (const [x, y, r] of puffs) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255, 248, 232, 0.92)");
      g.addColorStop(0.55, "rgba(255, 244, 222, 0.42)");
      g.addColorStop(1, "rgba(255, 244, 222, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeStampTexture(teamColor: string): THREE.CanvasTexture {
  return makeTexture(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.15);
    ctx.beginPath();
    ctx.arc(0, 0, 100, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(246, 238, 224, 0.94)";
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = teamColor;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 82, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = 24;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(-48, -12);
    ctx.lineTo(-12, 24);
    ctx.lineTo(50, -42);
    ctx.stroke();
    ctx.fillStyle = teamColor;
    ctx.font = '800 42px "Instrument Sans", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRUE", 0, 58);
    ctx.restore();
  });
}

export class MemeWorldFx {
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringColor = new THREE.Color();
  private readonly ringMatrix = new THREE.Matrix4();
  private readonly padIconTex: Record<MemeItemId, THREE.CanvasTexture>;
  private readonly padIcons: THREE.Sprite[] = [];
  private readonly padIconKeys: Array<MemeItemId | null> = [null, null, null];
  /** Run 2.9: one PickupModel per meme item per pad, attached as each power-up GLB loads. */
  private readonly padModels: Array<Partial<Record<MemeItemId, PickupModel>>> = [{}, {}, {}];
  /** The GLB item currently shown on each pad (null while the procedural pad or restock ring shows). */
  private readonly padShown: Array<MemeItemId | null> = [null, null, null];
  /** Last simulation handed to update(); getProbe() reads pad state from it on demand. */
  private lastSim: SimulationState | null = null;

  private readonly grenadeGroup = new THREE.Group();
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudPuffs: THREE.Sprite[] = [];
  private readonly cloudPuffsMat: THREE.SpriteMaterial[] = [];
  private readonly cloudZeds: THREE.Sprite[] = [];
  private readonly cloudZedMat: THREE.SpriteMaterial[] = [];
  private readonly sleepZeds: THREE.Sprite[] = [];

  private readonly bubbleMesh: THREE.InstancedMesh;
  private readonly bubbles: BubbleSlot[] = [];
  private bubbleAccum = 0;
  private readonly bubbleMatrix = new THREE.Matrix4();
  private readonly bubblePos = new THREE.Vector3();
  private readonly bubbleProj = new THREE.Vector3();
  private readonly bubbleEdge = new THREE.Vector3();
  private readonly bubbleScale = new THREE.Vector3();
  private bubbleLive = 0;

  private readonly shieldMesh: THREE.Mesh;
  private readonly shieldRim: THREE.Mesh;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private readonly shieldRimMat: THREE.MeshBasicMaterial;
  private readonly stampSprite: THREE.Sprite;
  private readonly stampMat: THREE.SpriteMaterial;

  constructor(scene: THREE.Scene, team: Team) {
    const teamHex = team === "red" ? "#b3232a" : "#1d4e9e";
    const teamGlow = new THREE.Color(teamHex).lerp(new THREE.Color("#ffffff"), 0.18);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);

    // ---- Pickup pad rings (one instanced draw call for all three pads). ----
    const ringGeo = new THREE.RingGeometry(0.86, 1.3, 44);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.ringMesh = new THREE.InstancedMesh(ringGeo, this.ringMat, PAD_COUNT);
    this.ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.renderOrder = 2;
    for (let i = 0; i < PAD_COUNT; i++) {
      this.ringMesh.setMatrixAt(i, zero);
      this.ringMesh.setColorAt(i, this.ringColor.set(PAD_ACTIVE));
    }
    if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
    scene.add(this.ringMesh);

    // ---- Pickup pad item icons (three billboards). ----
    this.padIconTex = {
      "debate-mic": makePadIconTexture("debate-mic"),
      "redacted-files": makePadIconTexture("redacted-files"),
      "sleepy-grenade": makePadIconTexture("sleepy-grenade"),
      "fact-check-shield": makePadIconTexture("fact-check-shield"),
      "filibuster-beam": makePadIconTexture("filibuster-beam"),
      "laser-eyes": makePadIconTexture("laser-eyes"),
    };
    for (let i = 0; i < PAD_COUNT; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.padIconTex["debate-mic"],
        transparent: true,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(2.4, 1.0, 1);
      sprite.position.set(0, 1.7, 0);
      sprite.renderOrder = 7;
      sprite.visible = false;
      scene.add(sprite);
      this.padIcons.push(sprite);
    }

    // ---- Run 2.9: GLB pad props. Each power-up GLB becomes one spinning/bobbing prop per pad. ----
    preloadPickupModels(MEME_PICKUP_MODELS);
    for (const item of PAD_ROTATION) {
      const name = MEME_PICKUP_MODEL[item];
      void loadPickupTemplate(name)
        .then((tpl) => {
          for (let i = 0; i < PAD_COUNT; i++) {
            const model = new PickupModel(tpl, { scale: MEME_PAD_SCALE[item] });
            model.root.visible = false;
            scene.add(model.root);
            this.padModels[i][item] = model;
          }
        })
        .catch(() => undefined);
    }

    // ---- Sleepy Grenade projectile. ----
    const bomb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 14, 10),
      new THREE.MeshStandardMaterial({
        color: 0xf3ead7,
        roughness: 0.42,
        metalness: 0.0,
        emissive: 0x2a2418,
        emissiveIntensity: 0.25,
      }),
    );
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.03, 8, 20),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(teamHex),
        roughness: 0.45,
        metalness: 0.0,
        emissive: new THREE.Color(teamHex),
        emissiveIntensity: 0.2,
      }),
    );
    band.rotation.x = Math.PI / 2;
    this.grenadeGroup.add(bomb, band);
    this.grenadeGroup.visible = false;
    scene.add(this.grenadeGroup);

    // ---- Zzz cloud after landing. ----
    const cloudTex = makeCloudTexture();
    const zzzTex = makeZzzTexture();
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTex,
        color: 0xfff1d6,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 5;
      this.cloudPuffs.push(sprite);
      this.cloudPuffsMat.push(mat);
      this.cloudGroup.add(sprite);
    }
    for (let i = 0; i < 1; i++) {
      const mat = new THREE.SpriteMaterial({
        map: zzzTex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 6;
      this.cloudZeds.push(sprite);
      this.cloudZedMat.push(mat);
      this.cloudGroup.add(sprite);
    }
    this.cloudGroup.visible = false;
    scene.add(this.cloudGroup);

    // ---- Zzz markers over sleeping dummies (pool of four billboards). ----
    for (let i = 0; i < ZED_POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: zzzTex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 6;
      this.sleepZeds.push(sprite);
      scene.add(sprite);
    }

    // ---- Filibuster speech-bubble stream (one instanced draw call). ----
    for (let i = 0; i < MAX_BUBBLES; i++) {
      this.bubbles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        phase: 0,
      });
    }
    const bubbleMat = new THREE.MeshBasicMaterial({
      map: makeBubbleTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.bubbleMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.56, 0.455),
      bubbleMat,
      MAX_BUBBLES,
    );
    this.bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bubbleMesh.frustumCulled = false;
    this.bubbleMesh.renderOrder = 5;
    this.bubbleMesh.visible = false;
    for (let i = 0; i < MAX_BUBBLES; i++) this.bubbleMesh.setMatrixAt(i, zero);
    scene.add(this.bubbleMesh);

    // ---- Fact-Check Shield bubble, rim and TRUE stamp. ----
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: teamGlow,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1.4, 22, 14), this.shieldMat);
    this.shieldMesh.renderOrder = 4;
    this.shieldMesh.visible = false;
    scene.add(this.shieldMesh);

    this.shieldRimMat = new THREE.MeshBasicMaterial({
      color: teamGlow,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.shieldRim = new THREE.Mesh(new THREE.SphereGeometry(1.43, 20, 12), this.shieldRimMat);
    this.shieldRim.renderOrder = 4;
    this.shieldRim.visible = false;
    scene.add(this.shieldRim);

    this.stampMat = new THREE.SpriteMaterial({
      map: makeStampTexture(teamHex),
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.stampSprite = new THREE.Sprite(this.stampMat);
    this.stampSprite.scale.set(1.42, 1.42, 1);
    this.stampSprite.renderOrder = 7;
    this.stampSprite.visible = false;
    scene.add(this.stampSprite);
  }

  update(
    sim: SimulationState,
    px: number,
    py: number,
    pz: number,
    yaw: number,
    dt: number,
    camera: THREE.Camera,
  ): void {
    this.lastSim = sim;
    const time = sim.time;
    this.updatePads(sim, time);
    this.updateGrenade(sim, time);
    this.updateSleepZeds(sim, time);
    this.updateBubbles(sim, px, py, pz, yaw, dt, time, camera);
    this.updateShield(sim, px, py, pz, yaw);
  }

  private updatePads(sim: SimulationState, time: number): void {
    this.ringMat.opacity = 0.62 + 0.18 * Math.sin(time * 2.4);
    const breathe = 1 + 0.025 * Math.sin(time * 2.4);
    let colorDirty = false;
    for (let i = 0; i < PAD_COUNT; i++) {
      const pad = sim.pads[i];
      if (!pad) continue;
      const models = this.padModels[i];
      const icon = this.padIcons[i];
      // Drop any prop that no longer matches this pad's current item.
      if (this.padShown[i] !== null && this.padShown[i] !== pad.item) {
        for (const item of PAD_ROTATION) {
          const shown = models[item];
          if (shown) shown.root.visible = false;
        }
        this.padShown[i] = null;
      }
      const model = pad.item ? models[pad.item] ?? null : null;
      if (pad.item && model) {
        // GLB prop mode: the pack prop, pack ring and halo pulse replace the procedural ring and label.
        model.root.visible = true;
        model.root.position.set(pad.x, pad.y, pad.z);
        model.setPropVisible(true);
        model.setGlowVisible(true);
        model.update(time, i * 1.1, { spin: 1.15, bob: 0.042, pulse: 1 });
        this.padShown[i] = pad.item;
        // Hide the procedural instanced ring for this pad (zero scale) and its fallback label.
        this.ringMatrix.makeScale(0, 0, 0);
        this.ringMatrix.setPosition(pad.x, pad.y + PAD_RING_Y, pad.z);
        this.ringMesh.setMatrixAt(i, this.ringMatrix);
        colorDirty = true;
        if (icon) {
          icon.visible = false;
          this.padIconKeys[i] = null;
        }
        continue;
      }
      // Procedural fallback (GLB still loading or failed): ring + label icon; an empty pad shows the restock ring only.
      this.ringMatrix.makeScale(breathe, 1, breathe);
      this.ringMatrix.setPosition(pad.x, pad.y + PAD_RING_Y, pad.z);
      this.ringMesh.setMatrixAt(i, this.ringMatrix);
      this.ringColor.set(pad.item ? PAD_ACTIVE : PAD_RESTOCK);
      this.ringMesh.setColorAt(i, this.ringColor);
      colorDirty = true;
      if (icon) {
        if (pad.item) {
          if (this.padIconKeys[i] !== pad.item) {
            this.padIconKeys[i] = pad.item;
            const mat = icon.material as THREE.SpriteMaterial;
            mat.map = this.padIconTex[pad.item];
          }
          icon.visible = true;
          icon.position.set(pad.x, pad.y + 2.26 + Math.sin(time * 2 + i * 1.7) * 0.07, pad.z);
        } else {
          this.padIconKeys[i] = null;
          icon.visible = false;
        }
      }
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
  }

  private updateGrenade(sim: SimulationState, time: number): void {
    const g = sim.grenade;
    if (g.flying) {
      this.grenadeGroup.visible = true;
      this.grenadeGroup.position.set(g.x, g.y, g.z);
      this.grenadeGroup.rotation.set(time * 7, time * 3, time * 4.5);
    } else {
      this.grenadeGroup.visible = false;
    }

    if (g.active && !g.flying && g.cloudTimer > 0) {
      const elapsed = SLEEPY_TIME - g.cloudTimer;
      const pop = clamp(elapsed / 0.22, 0, 1);
      const fade = clamp(g.cloudTimer / 0.45, 0, 1);
      this.cloudGroup.visible = true;
      for (let i = 0; i < this.cloudPuffs.length; i++) {
        const sprite = this.cloudPuffs[i];
        const drift = Math.sin(time * 0.7 + i * 2.1) * 0.2;
        if (i === 0) {
          sprite.position.set(drift, 1.62 + pop * 0.08, 0);
          sprite.scale.set(3.0 * pop, 1.9 * pop, 1);
        } else if (i === 1) {
          sprite.position.set(-0.82 + drift, 2.0, 0.16);
          sprite.scale.set(2.05 * pop, 1.35 * pop, 1);
        } else {
          sprite.position.set(0.86 + drift, 1.8, -0.14);
          sprite.scale.set(2.0 * pop, 1.3 * pop, 1);
        }
        this.cloudPuffsMat[i].opacity = 0.88 * pop * fade;
      }
      for (let i = 0; i < this.cloudZeds.length; i++) {
        const frac = (time * 0.45 + i * 0.5) % 1;
        const sprite = this.cloudZeds[i];
        sprite.position.set(1.6 + Math.sin(time * 1.3 + i * 2) * 0.1, 3.05 + frac * 0.5, 0.2);
        const s = 0.62 + frac * 0.4;
        sprite.scale.set(s * 1.5, s, 1);
        this.cloudZedMat[i].opacity = 0.95 * fade * (1 - frac * 0.3) * pop;
      }
      this.cloudGroup.position.set(g.cloudX, 0, g.cloudZ);
    } else {
      this.cloudGroup.visible = false;
    }
  }

  private updateSleepZeds(sim: SimulationState, time: number): void {
    let k = 0;
    for (const d of sim.bots) {
      if (k >= ZED_POOL) break;
      if (!d.active || d.sleepTimer <= 0) continue;
      const sprite = this.sleepZeds[k];
      const frac = (time * 0.55 + k * 0.37) % 1;
      const sw = clamp(d.sleepTimer / 0.25, 0, 1) * clamp((SLEEPY_TIME - d.sleepTimer) / 0.2, 0, 1);
      const wake = d.sleepTimer > SLEEPY_TIME - 0.2 ? clamp((SLEEPY_TIME - d.sleepTimer) / 0.2, 0, 1) : 1;
      sprite.visible = true;
      sprite.position.set(
        d.anchorX + 0.4 + Math.sin(time * 1.1 + k * 1.9) * 0.07,
        d.anchorY + 2.02 + frac * 0.62,
        d.anchorZ + d.recoilZ + 0.1,
      );
      const s = (0.66 + frac * 0.36) * (0.6 + 0.4 * wake);
      sprite.scale.set(s * 1.5, s, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = 0.95 * sw * (1 - frac * 0.3);
      k++;
    }
    for (let i = k; i < ZED_POOL; i++) this.sleepZeds[i].visible = false;
  }

  private updateBubbles(
    sim: SimulationState,
    px: number,
    py: number,
    pz: number,
    yaw: number,
    dt: number,
    time: number,
    camera: THREE.Camera,
  ): void {
    const p = sim.player;
    const firing = p.filibusterTimer > 0;
    if (firing) {
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const bubbleCfg = FEEL.effects.bubble;
      this.bubbleAccum += dt * BUBBLE_SPAWN_RATE;
      let spawns = Math.min(6, Math.floor(this.bubbleAccum));
      if (spawns < 1 && this.bubbleAccum >= 1) spawns = 1;
      for (let n = 0; n < spawns; n++) {
        const slot = this.bubbles.find((b) => !b.active);
        if (!slot) break;
        this.bubbleAccum -= 1;
        const speed = 6.8 + Math.random() * 4.4;
        // Run 2.12: bubbles leave from either side of the weapon and drift outwards, so the
        // swarm frames the view instead of covering the crosshair.
        const sideSign = Math.random() < 0.5 ? -1 : 1;
        const side = sideSign * bubbleCfg.sideSpread * (0.35 + Math.random() * 0.9);
        const up = 0.05 + Math.random() * 1.3;
        const ox = px + fx * 0.8 + rx * 0.38 + rx * sideSign * 0.5;
        const oy = py + 1.28 - 0.46 * p.crouchBlend + 0.05;
        const oz = pz + fz * 0.8 + rz * 0.38 + rz * sideSign * 0.5;
        slot.active = true;
        slot.x = ox + (Math.random() - 0.5) * 0.12;
        slot.y = oy + (Math.random() - 0.5) * 0.1;
        slot.z = oz + (Math.random() - 0.5) * 0.12;
        slot.vx = fx * speed + rx * side;
        slot.vy = up;
        slot.vz = fz * speed + rz * side;
        slot.maxLife = 1.05 + Math.random() * 0.35;
        slot.life = slot.maxLife;
        slot.size = 0.95 + Math.random() * 0.55;
        slot.phase = Math.random() * Math.PI * 2;
      }
      if (this.bubbleAccum < 0) this.bubbleAccum = 0;
    } else {
      this.bubbleAccum = 0;
    }

    let live = 0;
    let anyActive = false;
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const b = this.bubbles[i];
      if (!b.active) continue;
      anyActive = true;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        this.bubbleMatrix.makeScale(0, 0, 0);
        this.bubbleMesh.setMatrixAt(i, this.bubbleMatrix);
        continue;
      }
      b.vy += 0.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const tail = clamp(b.life / 0.2, 0, 1);
      const wobble = 0.86 + 0.14 * Math.sin(b.phase + time * 16);
      let s = b.size * 0.68 * wobble * tail;
      // Screen-space keep-out: test the bubble's whole camera-facing quad (half-size 0.28 x
      // 0.2275 times s, matching PlaneGeometry(0.56, 0.455)), not only its centre. Any overlap
      // with the keep-out box collapses it to zero size (it keeps flying and pops back out
      // once the quad leaves the box).
      this.bubbleProj.set(b.x, b.y, b.z).project(camera);
      const inFront = this.bubbleProj.z > -1 && this.bubbleProj.z < 1;
      let blocked = !inFront;
      if (inFront && s > 0) {
        const m = camera.matrixWorld.elements;
        this.bubbleEdge.set(b.x + m[0] * 0.28 * s, b.y + m[1] * 0.28 * s, b.z + m[2] * 0.28 * s).project(camera);
        const halfX = Math.abs(this.bubbleEdge.x - this.bubbleProj.x);
        this.bubbleEdge.set(b.x + m[4] * 0.2275 * s, b.y + m[5] * 0.2275 * s, b.z + m[6] * 0.2275 * s).project(camera);
        const halfY = Math.abs(this.bubbleEdge.y - this.bubbleProj.y);
        const kx = FEEL.effects.bubble.keepOutX;
        const ky = FEEL.effects.bubble.keepOutY;
        blocked = Math.abs(this.bubbleProj.x) - halfX < kx && Math.abs(this.bubbleProj.y) - halfY < ky;
      }
      if (blocked) s = 0;
      this.bubblePos.set(b.x, b.y, b.z);
      this.bubbleScale.set(s, s, s);
      this.bubbleMatrix.compose(this.bubblePos, camera.quaternion, this.bubbleScale);
      this.bubbleMesh.setMatrixAt(i, this.bubbleMatrix);
      live++;
    }
    this.bubbleLive = live;
    if (anyActive) {
      this.bubbleMesh.visible = true;
      this.bubbleMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.bubbleMesh.visible = false;
    }
  }

  private updateShield(sim: SimulationState, px: number, py: number, pz: number, yaw: number): void {
    const p = sim.player;
    if (p.shieldTimer > 0) {
      const elapsed = ITEM_TIMERS.shield - p.shieldTimer;
      const fadeIn = clamp(elapsed / 0.12, 0, 1);
      const fadeOut = clamp(p.shieldTimer / 0.35, 0, 1);
      const fade = fadeIn * fadeOut;
      // A blocked hit pulses the bubble and its rim for a few frames.
      const flash = clamp(p.shieldFlash / ITEM_TIMERS.shieldFlash, 0, 1);
      const scale = (0.62 + 0.38 * clamp(elapsed / 0.16, 0, 1)) * (1 + 0.05 * flash);
      this.shieldMesh.visible = true;
      this.shieldMesh.position.set(px, py + 1.0, pz);
      this.shieldMesh.scale.setScalar(scale);
      this.shieldMat.opacity = (0.19 + 0.24 * flash) * fade;
      this.shieldRim.visible = true;
      this.shieldRim.position.set(px, py + 1.0, pz);
      this.shieldRim.scale.setScalar(scale);
      this.shieldRim.rotation.y = elapsed * 0.6;
      this.shieldRimMat.opacity = (0.13 + 0.5 * flash) * fade;

      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const k = clamp(elapsed / 0.22, 0, 1);
      const pop = (1 - Math.pow(1 - k, 3)) * (1 + 0.36 * Math.sin(Math.PI * k));
      this.stampSprite.visible = true;
      this.stampSprite.position.set(
        px + rx * 0.9 + fx * 0.3,
        py + 1.68 + Math.sin(elapsed * 2.4) * 0.03,
        pz + rz * 0.9 + fz * 0.3,
      );
      this.stampSprite.scale.set(1.42 * pop, 1.42 * pop, 1);
      this.stampMat.opacity = clamp(fadeOut * 1.15, 0, 1) * clamp(elapsed / 0.06, 0, 1);
      this.stampMat.rotation = -0.06 + Math.sin(elapsed * 2.6) * 0.05;
    } else {
      this.shieldMesh.visible = false;
      this.shieldRim.visible = false;
      this.stampSprite.visible = false;
    }
  }

  /** QA: meme pad state (current item, GLB shown, loaded GLBs, live pulse/bob numbers). */
  getProbe(): Array<{ id: string; item: string | null; glb: boolean; shown: string | null; loaded: string[]; model: PickupModelDebug | null }> {
    const pads = this.lastSim?.pads ?? [];
    return pads.map((pad, i) => {
      const models = this.padModels[i];
      const loaded = PAD_ROTATION.flatMap((item) => (models[item] ? [MEME_PICKUP_MODEL[item] as string] : []));
      const model = pad.item ? models[pad.item] ?? null : null;
      return { id: pad.id, item: pad.item, glb: !!model, shown: model ? pad.item : null, loaded, model: model ? model.getDebug() : null };
    });
  }

  /** Debug helper: number of live speech bubbles. */
  getBubbleCount(): number {
    return this.bubbleLive;
  }
}
