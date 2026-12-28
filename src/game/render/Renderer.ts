import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Politician, Team } from "../../data/roster";
import type { Quality } from "../../state/settings";
import { ZONES, type DistrictZone } from "../map";
import { clamp, lerp } from "../math";
import type {
  BurstEvent,
  CameraPose,
  DummyState,
  SimulationState,
  SimEvent,
  TracerEvent,
} from "../types";
import { buildArenaGeometries } from "./buildArena";
import { createArenaTextures, type ArenaTextureKey, type ArenaTextures } from "./arenaTextures";
import { MemeWorldFx } from "./memeFx";
import { OperativeRig, type CharacterDebugStats } from "./operative";

const MAX_TRACERS = 96;
const MAX_PARTICLES = 180;
const SLEEPY_TIME = 3;
const FOG_COLOR = 0xd6a084;
const SUN_DIR = new THREE.Vector3(-0.74, 0.075, 0.66).normalize();
const TEAM_HEX: Record<Team, string> = { red: "#b3232a", blue: "#1d4e9e" };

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
  quality: Quality;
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

function buildSky(): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(260, 32, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const horizon = new THREE.Color("#f4b47c");
  const rose = new THREE.Color("#c47c84");
  const top = new THREE.Color("#36345a");
  const below = new THREE.Color("#8f6b6f");
  const sunTint = new THREE.Color("#ffc98a");
  const tmp = new THREE.Color();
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
    const towardSun = Math.max(0, x * SUN_DIR.x + y * SUN_DIR.y + z * SUN_DIR.z);
    const horizonBand = Math.exp(-Math.abs(y - 0.04) * 9) * Math.max(0, x * SUN_DIR.x + z * SUN_DIR.z) * 0.2;
    const glowAmt = clamp(Math.pow(towardSun, 8) * 0.34 + Math.pow(towardSun, 40) * 0.44 + horizonBand, 0, 0.72);
    tmp.lerp(sunTint, glowAmt);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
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

  // Sun disc and soft halo, far outside the playable space.
  const discPos = SUN_DIR.clone().multiplyScalar(246);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(7, 28),
    new THREE.MeshBasicMaterial({ color: "#ffe3ad", transparent: true, opacity: 0.95, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  disc.position.copy(discPos);
  disc.lookAt(0, 0, 0);
  disc.renderOrder = -9;
  disc.frustumCulled = false;
  group.add(disc);
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(23, 28),
    new THREE.MeshBasicMaterial({ color: "#ff9d5c", transparent: true, opacity: 0.16, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  halo.position.copy(SUN_DIR.clone().multiplyScalar(244));
  halo.lookAt(0, 0, 0);
  halo.renderOrder = -9;
  halo.frustumCulled = false;
  group.add(halo);
  return group;
}

function buildDummyBaseGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(0.36, 0.43, 0.12, 12);
  base.translate(0, 0.06, 0);
  const post = new THREE.CylinderGeometry(0.055, 0.07, 1.12, 8);
  post.translate(0, 0.66, 0);
  const knob = new THREE.CylinderGeometry(0.15, 0.17, 0.16, 10);
  knob.translate(0, 2.3, 0);
  const collar = new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10);
  collar.translate(0, 0.66, 0);
  const merged = mergeGeometries([base, post, knob, collar], false);
  base.dispose();
  post.dispose();
  knob.dispose();
  collar.dispose();
  if (!merged) throw new Error("Could not build dummy base geometry.");
  return merged;
}

function buildDummyBoardGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.94, 1.52, 0.16);
  g.translate(0, 1.5, 0);
  return g;
}

function buildDummyBullseyeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const ring = new THREE.RingGeometry(0.21, 0.33, 24);
    if (side < 0) ring.rotateY(Math.PI);
    ring.translate(0, 1.5, side * 0.086);
    parts.push(ring);
    const dot = new THREE.CircleGeometry(0.115, 20);
    if (side < 0) dot.rotateY(Math.PI);
    dot.translate(0, 1.5, side * 0.088);
    parts.push(dot);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error("Could not build dummy bullseye geometry.");
  return merged;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.Fog;
  private readonly arenaTextures: ArenaTextures;
  private readonly team: Team;

  private quality: Quality = "medium";
  private reducedMotion = false;
  private resizeObserver: ResizeObserver | null = null;
  private lastStats: RenderStats = {
    calls: 0,
    triangles: 0,
    pixelRatio: 1,
    shadows: true,
    fog: false,
    quality: "medium",
  };
  private lastFov = 0;

  // Player operative.
  private readonly operative: OperativeRig;

  // Dummies.
  private readonly dummyBase: THREE.InstancedMesh;
  private readonly dummyBoard: THREE.InstancedMesh;
  private readonly dummyRings: THREE.InstancedMesh;
  private readonly dummyCount: number;

  // Ability ring.
  private readonly abilityRing: THREE.Mesh;
  private readonly abilityMaterial: THREE.MeshBasicMaterial;

  // Meme layer: pickup pads, Sleepy Grenade, Zzz clouds, Filibuster bubbles, Fact-Check Shield.
  private readonly memeFx: MemeWorldFx;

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

  // Scratch.
  private readonly dummyRoot = new THREE.Matrix4();
  private readonly dummyTiltX = new THREE.Matrix4();
  private readonly dummyTiltZ = new THREE.Matrix4();
  private readonly dummyYaw = new THREE.Matrix4();
  private readonly dummySleepTilt = new THREE.Matrix4();
  private readonly dummyScale = new THREE.Matrix4();
  private readonly dummyColor = new THREE.Color();
  private readonly dummySleepColor = new THREE.Color("#6b5c6b");

  constructor(canvas: HTMLCanvasElement, politician: Politician, quality: Quality) {
    this.canvas = canvas;
    this.team = politician.team;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color("#6b586d");
    this.fog = new THREE.Fog(FOG_COLOR, 46, 165);
    this.scene.fog = null;

    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.08, 520);
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0xc4b8e4, 0x6f5447, 1.08);
    this.scene.add(this.hemiLight);

    // Warm sunset key light (PCF soft shadows).
    this.dirLight = new THREE.DirectionalLight(0xffc48c, 2.3);
    this.dirLight.position.set(-42, 46, 30);
    this.dirLight.target.position.set(0, 0, 0);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.left = -56;
    this.dirLight.shadow.camera.right = 56;
    this.dirLight.shadow.camera.top = 44;
    this.dirLight.shadow.camera.bottom = -44;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 150;
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.05;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Cool rim light from behind Town Hall: edge-lights roofs and the operative silhouette.
    this.rimLight = new THREE.DirectionalLight(0xa9c2ff, 0.9);
    this.rimLight.position.set(34, 26, -42);
    this.rimLight.target.position.set(0, 1, 0);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Sky and static arena.
    this.scene.add(buildSky());
    this.arenaTextures = createArenaTextures();
    const arena = buildArenaGeometries();
    const arenaMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    const arenaMesh = new THREE.Mesh(arena.opaque, arenaMaterial);
    arenaMesh.castShadow = true;
    arenaMesh.receiveShadow = true;
    arenaMesh.matrixAutoUpdate = false;
    this.scene.add(arenaMesh);

    // Textured, vertex-tinted buckets: one merged mesh per surface material.
    for (const key of Object.keys(arena.textured) as ArenaTextureKey[]) {
      const geometry = arena.textured[key];
      if (!geometry) continue;
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshLambertMaterial({ map: this.arenaTextures.tiles[key], vertexColors: true }),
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
          color: 0xffb46a,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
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
          opacity: 0.085,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      coneMesh.matrixAutoUpdate = false;
      coneMesh.renderOrder = 2;
      this.scene.add(coneMesh);
    }

    const glowMesh = new THREE.Mesh(
      arena.glow,
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    );
    glowMesh.matrixAutoUpdate = false;
    this.scene.add(glowMesh);

    const ringsMesh = new THREE.Mesh(
      arena.rings,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        toneMapped: false,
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

    // Dummies.
    this.dummyCount = 10;
    this.dummyBase = new THREE.InstancedMesh(
      buildDummyBaseGeometry(),
      new THREE.MeshLambertMaterial({ color: 0x2b1b29 }),
      this.dummyCount,
    );
    this.dummyBase.castShadow = true;
    this.dummyBase.receiveShadow = true;
    this.dummyBase.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummyBase.frustumCulled = false;
    this.scene.add(this.dummyBase);

    this.dummyBoard = new THREE.InstancedMesh(
      buildDummyBoardGeometry(),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      this.dummyCount,
    );
    this.dummyBoard.castShadow = true;
    this.dummyBoard.receiveShadow = true;
    this.dummyBoard.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummyBoard.frustumCulled = false;
    this.scene.add(this.dummyBoard);

    this.dummyRings = new THREE.InstancedMesh(
      buildDummyBullseyeGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xfff3dc,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      this.dummyCount,
    );
    this.dummyRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummyRings.frustumCulled = false;
    this.scene.add(this.dummyRings);

    for (let i = 0; i < this.dummyCount; i++) {
      this.dummyBoard.setColorAt(i, this.dummyColor.set(TEAM_HEX[this.team]));
      this.dummyBase.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
      this.dummyBoard.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
      this.dummyRings.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    }
    if (this.dummyBoard.instanceColor) this.dummyBoard.instanceColor.needsUpdate = true;

    // Campaign operative: the selected president's GLB (the primitive fallback only covers the load).
    const teamColor = new THREE.Color(TEAM_HEX[this.team]);
    this.operative = new OperativeRig(politician);
    this.scene.add(this.operative.root);
    this.scene.add(this.operative.nameplate);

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
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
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

  private addZoneLabels(): void {
    // HQ names live on wall signs; floating labels mark the far landmarks only.
    const placements: Record<string, [number, number, number, number, number]> = {
      library: [-20, 3.15, 18.4, 4.0, 1.0],
      "town-hall": [0, 15.9, 0, 5.0, 1.25],
      diner: [20, 3.15, 18.4, 4.0, 1.0],
    };
    for (const zone of ZONES) {
      const place = placements[zone.id];
      if (!place) continue;
      const texture = makeZoneLabelTexture(zone);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          fog: false,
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
    const native = window.devicePixelRatio || 1;
    const pixelRatio = quality === "low" ? 1 : quality === "medium" ? Math.min(native, 1.5) : native;
    this.renderer.setPixelRatio(pixelRatio);
    const shadows = quality !== "low";
    this.renderer.shadowMap.enabled = shadows;
    this.dirLight.castShadow = shadows;
    const shadowSize = quality === "high" ? 2048 : 1024;
    if (this.dirLight.shadow.mapSize.x !== shadowSize || this.dirLight.shadow.map) {
      this.dirLight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.dirLight.shadow.map) {
        this.dirLight.shadow.map.dispose();
        this.dirLight.shadow.map = null;
      }
    }
    this.scene.fog = quality === "high" ? this.fog : null;

    // Shadow and fog changes require materials to recompile.
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        mat.needsUpdate = true;
      }
    });
    this.resize();
  }

  private readonly resize = (): void => {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  onSimEvent(event: SimEvent): void {
    if (event.type === "tracer") {
      this.addTracer(event);
    } else if (event.type === "burst") {
      this.addBurst(event);
    } else if (event.type === "muzzle") {
      this.operative.flashMuzzle(event.weapon);
    }
  }

  private addTracer(event: TracerEvent): void {
    const slot = this.tracers[this.tracerNext.index % MAX_TRACERS];
    this.tracerNext.index++;
    slot.active = true;
    slot.fx = event.fromX;
    slot.fy = event.fromY;
    slot.fz = event.fromZ;
    // Every tracer leaves the player's weapon: start it at the real barrel tip of the GLB blaster
    // (slot 1) or the attached Wave Scattergun (slot 2). The sim's own estimate covers the load.
    if (this.operative.getMuzzleWorld(this.muzzleScratch)) {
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
    const palette = [
      event.team === "red" ? "#b3232a" : "#1d4e9e",
      this.team === "red" ? "#b3232a" : "#1d4e9e",
      "#fff3dc",
      "#f3b29a",
      "#d77d71",
      "#9fbfa8",
      "#2b1b29",
      "#e8d8bd",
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

    // Cinematic push-in when the arena opens, skipped under reduced motion.
    if (!this.reducedMotion && sim.time < 0.78) {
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

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(cx + dirX * 20, cy + dirY * 20, cz + dirZ * 20);
    if (Math.abs(fov - this.lastFov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.lastFov = fov;
    }

    this.operative.update(sim, px, py, pz, renderYaw, frameDt);
    this.updateDummies(sim);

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
    if (redactedNow && !this.wasRedacted) this.addPaperBurst(px, py + 1.3, pz);
    this.wasRedacted = redactedNow;

    this.memeFx.update(sim, px, py, pz, renderYaw, frameDt, this.camera);

    this.updateTracers(frameDt);
    this.updateConfetti(frameDt);

    this.renderer.render(this.scene, this.camera);
    this.lastStats = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
      shadows: this.renderer.shadowMap.enabled,
      fog: this.scene.fog !== null,
      quality: this.quality,
    };
  }

  private updateDummies(sim: SimulationState): void {
    for (let i = 0; i < this.dummyCount; i++) {
      const d: DummyState | undefined = sim.dummies[i];
      if (!d || !d.active) {
        this.dummyScale.makeScale(0, 0, 0);
        this.dummyBase.setMatrixAt(i, this.dummyScale);
        this.dummyBoard.setMatrixAt(i, this.dummyScale);
        this.dummyRings.setMatrixAt(i, this.dummyScale);
        continue;
      }
      const spawn = d.spawnTimer > 0 ? 0.62 + 0.38 * (1 - d.spawnTimer / 0.28) : 1;
      // Sleepy Grenade: ease into a forward slump with a slow bob, then wake up.
      let sleepW = 0;
      if (d.sleepTimer > 0) {
        sleepW = clamp(d.sleepTimer / 0.25, 0, 1) * clamp((SLEEPY_TIME - d.sleepTimer) / 0.22, 0, 1);
      }
      const sleepBob = sleepW > 0 ? Math.sin(sim.time * 1.7 + i * 0.9) * 0.05 : 0;
      const sleepNod = sleepW > 0 ? Math.sin(sim.time * 1.7 + i * 1.3) * 0.06 : 0;
      this.dummyRoot.makeTranslation(
        d.anchorX + d.recoilX,
        d.anchorY - 0.12 * sleepW + sleepBob * sleepW,
        d.anchorZ + d.recoilZ,
      );
      this.dummyTiltX.makeRotationX(-d.recoilZ * 0.62);
      this.dummyTiltZ.makeRotationZ(d.recoilX * 0.62);
      this.dummyYaw.makeRotationY(d.facing);
      // Local X tilt tips the board top toward its facing (+Z local) = a forward slump.
      this.dummySleepTilt.makeRotationX(sleepW * (0.36 + sleepNod));
      this.dummyScale.makeScale(spawn, spawn, spawn);
      this.dummyRoot
        .multiply(this.dummyTiltX)
        .multiply(this.dummyTiltZ)
        .multiply(this.dummyYaw)
        .multiply(this.dummySleepTilt)
        .multiply(this.dummyScale);
      this.dummyBase.setMatrixAt(i, this.dummyRoot);
      this.dummyBoard.setMatrixAt(i, this.dummyRoot);
      this.dummyRings.setMatrixAt(i, this.dummyRoot);

      if (d.flashTimer > 0) {
        this.dummyColor.set("#fff7e8");
      } else {
        this.dummyColor.set(TEAM_HEX[d.team]);
        if (sleepW > 0) this.dummyColor.lerp(this.dummySleepColor, 0.45 * sleepW);
      }
      this.dummyBoard.setColorAt(i, this.dummyColor);
    }
    this.dummyBase.instanceMatrix.needsUpdate = true;
    this.dummyBoard.instanceMatrix.needsUpdate = true;
    this.dummyRings.instanceMatrix.needsUpdate = true;
    if (this.dummyBoard.instanceColor) this.dummyBoard.instanceColor.needsUpdate = true;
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
      col[o] = t.r * fade;
      col[o + 1] = t.g * fade;
      col[o + 2] = t.b * fade;
      col[o + 3] = t.r * fade * 0.3;
      col[o + 4] = t.g * fade * 0.3;
      col[o + 5] = t.b * fade * 0.3;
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
    this.resizeObserver?.disconnect();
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
    this.renderer.dispose();
  }
}
