import * as THREE from "three";
import { getPolitician, type Team } from "../../data/roster";
import { FEEL } from "../feel";
import { resolveAppliedCosmetics } from "../cosmetics/apply";
import { pickFeatured, type IntroCast, type IntroCastMember } from "../../state/introCast";
import { loadSettings } from "../../state/settings";
import type { GameMap } from "../maps/types";
import { createArenaVisual, type ArenaVisual } from "./arenaVisual";
import { mapFogDensity, resolveMapLook } from "./mapLook";
import { buildSky } from "./sky";
import { CinematicOperative } from "./cinematicOperative";
import { OperativeCraft, smooth01 } from "./introAnim";
import {
  loadParachuteProp,
  loadPlaneExterior,
  loadPlaneInterior,
} from "./cinematicAssets";

/**
 * Run 2.14 match intro scene (11.6 s, skippable, every mode, bots included):
 *   0.00 - 5.15  Presidential suite: each president delivers one original line at the podium
 *                inside the campaign plane's briefing room (plane_interior.glb). The player's
 *                president is always on the podium; every operative wears its equipped look.
 *   5.15 - 6.35  Jump: the whole lobby (player + 4 allies + 5 rivals) streams out of the open
 *                jump door of the plane exterior (plane_exterior.glb) in skyfall pose.
 *   6.35 - 8.05  Skyfall: ten operatives in two team clusters fall toward the real map below.
 *   8.05 - 10.35 Parachute: team-coloured canopies (prop_parachute.glb, red / blue panels and
 *                stripe rings) descend onto the map's real spawn points.
 *  10.35 - 11.60 Touchdown: both squads land on the real spawn points of the selected map
 *                (rings, pads and spawn yaw all come from map.spawns); the live arena then
 *                takes over there.
 * The jump, skyfall, parachute and touchdown shots render the selected map's own arena under
 * the same sky, light and fog as gameplay (Maple Heights town, Capitol Hill Plaza, Redacted
 * Island), so the aerial view stays recognizable from free fall to touchdown.
 * The DOM overlay (FaceOff.tsx) draws the lines, timer, banners and Skip control on top.
 * The scene owns its clock so it stays smooth at 60 fps; FaceOff feeds paused/sync hints.
 */

export interface IntroSceneHandle {
  setPaused(paused: boolean): void;
  /** Keep the scene clock close to the engine intro clock (seconds elapsed). */
  syncTo(elapsed: number): void;
  dispose(): void;
}

type IntroPhase = "suite" | "jump" | "skyfall" | "parachute" | "land";

interface OpEntry {
  memberId: string;
  politicianId: string;
  team: Team;
  isPlayer: boolean;
  suit: string | null;
  hat: string | null;
  backBling: string | null;
  weaponSkin: string | null;
  bannerId: string | null;
  op: CinematicOperative | null;
  craft: OperativeCraft | null;
  fallback: boolean;
  teamSlot: number;
  lineupSlot: number;
}

const SKY = FEEL.intro.sky;
const CAM = FEEL.intro.suiteCamera;

// Jump-door choreography: each operative crouches at the real door opening of the plane
// exterior, hands IK-braced on the two jambs, for DOOR_WINDOW seconds, then launches. The
// stream is spaced by DOOR_GAP. The opening itself comes from the model's JumpPoint and
// JumpDoor nodes (readDoorFrame); the values below only place the operative relative to it.
const DOOR_WINDOW = 0.17;
const DOOR_FIRST_LAUNCH = 0.2;
const DOOR_GAP = 0.055;
const DOOR_STAND = -0.04; // body centre at the threshold, a hair inside the opening (m)
const DOOR_HAND_OUT = 0.05; // wrists grip the jambs this far outside the wall (m)
const DOOR_GRIP_INSET = 0.26; // hands sit this far in from each jamb (m)
const DOOR_GRIP_HEIGHT = 0.56; // grip height as a fraction of the door height
const DOOR_CAM_OUT = 4.4; // close-up camera: metres outside the door
const DOOR_CAM_LATERAL = 2.6; // close-up camera: metres along the doorway toward the tail
const DOOR_CAM_UP = 1.75; // close-up camera height above the sill

interface DoorFrame {
  source: "nodes" | "fallback";
  /** Sill centre of the doorway (plane-local). */
  center: THREE.Vector3;
  /** Outward normal of the doorway (plane-local). */
  outward: THREE.Vector3;
  /** Where the operative crouches, feet on the sill (plane-local). */
  root: THREE.Vector3;
  /** Wrist targets on the two jambs (plane-local). */
  gripLeft: THREE.Vector3;
  gripRight: THREE.Vector3;
  /** Close-up camera pose (plane-local). */
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
}

function buildDoorFrame(
  source: DoorFrame["source"],
  center: THREE.Vector3,
  hinge: THREE.Vector3,
  outward: THREE.Vector3,
  halfWidth: number,
  doorHeight: number,
): DoorFrame {
  const out = outward.clone().normalize();
  const lateral = center.clone().sub(hinge);
  lateral.addScaledVector(out, -lateral.dot(out));
  if (lateral.lengthSq() < 1e-6) lateral.set(0, 0, 1);
  lateral.normalize();
  const sill = center.y;
  const root = center.clone().addScaledVector(out, DOOR_STAND);
  const gripY = sill + doorHeight * DOOR_GRIP_HEIGHT;
  const inset = Math.min(DOOR_GRIP_INSET, halfWidth * 0.5);
  // The operative faces out of the door, so its left hand is on the +lateral jamb.
  const gripLeft = center
    .clone()
    .addScaledVector(out, DOOR_HAND_OUT)
    .addScaledVector(lateral, halfWidth - inset);
  gripLeft.y = gripY;
  const gripRight = center
    .clone()
    .addScaledVector(out, DOOR_HAND_OUT)
    .addScaledVector(lateral, -(halfWidth - inset));
  gripRight.y = gripY;
  const camPos = center.clone().addScaledVector(out, DOOR_CAM_OUT).addScaledVector(lateral, DOOR_CAM_LATERAL);
  camPos.y = sill + DOOR_CAM_UP;
  const camLook = center.clone().addScaledVector(out, 0.3);
  camLook.y = sill + doorHeight * 0.48;
  return { source, center: center.clone(), outward: out, root, gripLeft, gripRight, camPos, camLook };
}

// Used until the exterior loads, or if the model loses its nodes: the shipped JumpPoint
// (-3.10, 0, 4.30, facing -X), JumpDoor hinge (-2.86, 0, 3.60) and 1.4 m x 2.2 m panel.
const FALLBACK_DOOR_FRAME = buildDoorFrame(
  "fallback",
  new THREE.Vector3(-3.1, 0, 4.3),
  new THREE.Vector3(-2.86, 0, 3.6),
  new THREE.Vector3(-1, 0, 0),
  0.7,
  2.2,
);

/**
 * Read the jump-door opening from the loaded plane exterior: JumpPoint marks the centre of the
 * opening and faces out of the plane (local -Z), JumpDoor is the hinge of the open panel and
 * its mesh gives the door width and height. Returned in plane-local space.
 */
function readDoorFrame(exterior: THREE.Object3D, plane: THREE.Object3D): DoorFrame | null {
  const jumpPoint = exterior.getObjectByName("JumpPoint");
  const jumpDoor = exterior.getObjectByName("JumpDoor");
  if (!jumpPoint || !jumpDoor) return null;
  exterior.updateMatrixWorld(true);
  plane.updateMatrixWorld(true);
  const intoPlane = (obj: THREE.Object3D): THREE.Vector3 => {
    const p = new THREE.Vector3();
    obj.getWorldPosition(p);
    return plane.worldToLocal(p);
  };
  const center = intoPlane(jumpPoint);
  const hinge = intoPlane(jumpDoor);
  const q = new THREE.Quaternion();
  jumpPoint.getWorldQuaternion(q);
  const outward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  plane.getWorldQuaternion(q);
  outward.applyQuaternion(q.invert());
  // Panel size in the JumpDoor node's own space: local Z runs across the panel, local Y up.
  const box = new THREE.Box3();
  jumpDoor.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) box.union(mesh.geometry.boundingBox);
  });
  const width = box.isEmpty() ? 1.4 : box.max.z - box.min.z;
  const height = box.isEmpty() ? 2.2 : box.max.y - box.min.y;
  const halfWidth = Math.max(0.35, Math.min(1.2, width * 0.5));
  return buildDoorFrame("nodes", center, hinge, outward, halfWidth, Math.max(1.2, Math.min(2.8, height)));
}
// The touchdown roll (story_land_roll, 1.8 s) plays at 1.4x so roll, rise and settle finish
// inside the 1.25 s land shot, before the live match takes over on the same spot.
const LAND_SPEED = 1.4;
const LAND_CLIP_END = 1.8;
// When the roll clip has the operative back on its feet, hand off to the live-game idle clip so
// the spring settle blends into the exact pose gameplay starts from.
const LAND_HANDOFF = 1.18;
// The land shot has two beats: a close insert on the player's squad at its real spawn ring
// (touchdown, roll, boot plants and rise read at 200-300 px) and, from LAND_INSERT_END, the
// wide both-squads crane frame that hands off to the live match.
const LAND_INSERT_END = 0.84;
// Camera inertialization: slightly under-damped spring that decays the carried pose after the
// skyfall -> parachute cut (the only inertialized cut; the others are hard scene cuts).
const CAM_OMEGA = 8.5;

const _doorPos = new THREE.Vector3();
const _gripL = new THREE.Vector3();
const _gripR = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _camWidePos = new THREE.Vector3();
const _camWideLook = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _qYaw = new THREE.Quaternion();
const _qAlign = new THREE.Quaternion();
const _proj = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _ray = new THREE.Raycaster();
// Azimuth offsets (rad from outward) tried for the touchdown insert camera; the first one whose
// sightlines (ring centre and both flanks of the squad) are clear of the map's buildings wins.
const INSERT_ANGLES: ReadonlyArray<number> = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.0, -2.0, 2.4, -2.4, 2.8, -2.8, 3.14];

// Wide sky/land shots are composed for 16:9. On narrower viewports (4:3, 16:10) widen the
// vertical lens by the same factor, so the horizontal framing and both squads stay in frame.
function wideFov(fov: number, aspect: number): number {
  const widen = Math.max(1, 16 / 9 / Math.max(0.1, aspect));
  if (widen === 1) return fov;
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) * 0.5) * widen));
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSuiteBackdrop(team: Team): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#0b1430");
    grad.addColorStop(0.6, team === "red" ? "#2a1720" : "#111f3d");
    grad.addColorStop(1, "#080b17");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialTexture(inner: string, mid: string, size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.5, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIntroScene(canvas: HTMLCanvasElement, cast: IntroCast, map: GameMap): IntroSceneHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x0b1430, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 420);
  const reduced =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The sky and landing shots use the selected map's own arena, sky, light and fog, so the
  // aerial view is the real battlefield and gameplay takes over on the same picture.
  const lighting = resolveMapLook(map).lighting;
  const fogDensity = mapFogDensity(lighting, loadSettings().quality);
  const mapBackdrop = new THREE.Color(lighting.background);
  const mapFog = fogDensity > 0 ? new THREE.FogExp2(lighting.fogColor, fogDensity) : null;
  const skyDome = buildSky(lighting.sky, lighting.sunDir);
  skyDome.visible = false;
  scene.add(skyDome);
  const mapGroup = new THREE.Group();
  mapGroup.name = "IntroMapArena";
  mapGroup.visible = false;
  scene.add(mapGroup);

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x2b2233, 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2da, 2.3);
  sun.position.set(5, 9, 7);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb8ff, 0.7);
  fill.position.set(-5, 3, -6);
  scene.add(fill);
  const suiteLamp = new THREE.PointLight(0xffd9a0, 16, 8.5, 1.7);
  suiteLamp.position.set(0.9, 1.9, -4.4);
  scene.add(suiteLamp);

  // ---------------------------------------------------------------- backgrounds
  const suiteBackdrops: Record<Team, THREE.CanvasTexture> = {
    red: makeSuiteBackdrop("red"),
    blue: makeSuiteBackdrop("blue"),
  };

  // ---------------------------------------------------------------- groups
  const suiteGroup = new THREE.Group();
  suiteGroup.name = "IntroSuite";
  scene.add(suiteGroup);
  const skyGroup = new THREE.Group();
  skyGroup.name = "IntroSky";
  scene.add(skyGroup);

  // Warm floor pool under the podium speaker.
  const speakerGlowTex = makeRadialTexture("rgba(255, 214, 130, 0.55)", "rgba(255, 190, 90, 0.18)");
  const speakerGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: speakerGlowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.85,
    }),
  );
  speakerGlow.rotation.x = -Math.PI / 2;
  speakerGlow.position.set(CAM.speaker.x, 0.02, CAM.speaker.z);
  speakerGlow.renderOrder = 2;
  suiteGroup.add(speakerGlow);

  // ---------------------------------------------------------------- cast operatives
  const sortMembers = (list: IntroCastMember[]): IntroCastMember[] => {
    const player = list.find((m) => m.isPlayer);
    const team = list.filter((m) => m.team === cast.playerTeam && !m.isPlayer);
    const rivals = list.filter((m) => m.team !== cast.playerTeam);
    const home = player ? [player, ...team] : team;
    return [...home, ...rivals];
  };
  const members = sortMembers(cast.members);
  const entries: OpEntry[] = [];
  members.forEach((member, index) => {
    const teamIndex = members.slice(0, index).filter((m) => m.team === member.team).length;
    entries.push({
      memberId: member.id,
      politicianId: member.politicianId,
      team: member.team,
      isPlayer: member.isPlayer,
      suit: member.equipped.suit,
      hat: member.equipped.hat,
      backBling: member.equipped.backBling,
      weaponSkin: member.equipped.weaponSkin,
      bannerId: member.equipped.banner,
      op: null,
      craft: null,
      fallback: false,
      teamSlot: teamIndex,
      lineupSlot: index,
    });
  });

  // Four suite presenters (the player's president always uses the player's own operative).
  const presenters: OpEntry[] = FEEL.intro.order.map((politicianId) => {
    const member = pickFeatured(cast, politicianId);
    if (member) {
      const entry = entries.find((e) => e.memberId === member.id);
      if (entry) return entry;
    }
    // Rare case: nobody in this match plays that president. Add a default-look presenter.
    const fallback: OpEntry = {
      memberId: `fallback-${politicianId}`,
      politicianId,
      team: getPolitician(politicianId).team,
      isPlayer: false,
      suit: null,
      hat: null,
      backBling: null,
      weaponSkin: null,
      bannerId: null,
      op: null,
      craft: null,
      fallback: true,
      teamSlot: 9,
      lineupSlot: 99,
    };
    entries.push(fallback);
    return fallback;
  });

  const allOps: CinematicOperative[] = [];
  for (const entry of entries) {
    const politician = getPolitician(entry.politicianId);
    const equips = members.find((m) => m.id === entry.memberId)?.equipped ?? null;
    const cosmetics = entry.fallback
      ? null
      : resolveAppliedCosmetics(equips, entry.team);
    const op = new CinematicOperative(politician, cosmetics);
    entry.op = op;
    entry.craft = new OperativeCraft(op, entry.lineupSlot);
    allOps.push(op);
    scene.add(op.root);
    op.setVisible(false);
  }

  // Parachutes: one team-coloured canopy per operative.
  const chutes: Array<THREE.Object3D | null> = entries.map(() => null);
  entries.forEach((entry, index) => {
    void loadParachuteProp(entry.team).then((canopy) => {
      if (disposed) return;
      canopy.visible = false;
      skyGroup.add(canopy);
      chutes[index] = canopy;
    });
  });

  // ---------------------------------------------------------------- suite interior
  let interiorReady = false;
  void loadPlaneInterior()
    .then((interior) => {
      if (disposed) return;
      suiteGroup.add(interior);
      interiorReady = true;
      debug.readyCount += 1;
    })
    .catch((error) => console.warn("Intro: plane interior failed to load.", error));

  // ---------------------------------------------------------------- plane exterior + wind streaks + landing markers
  const plane = new THREE.Group();
  plane.name = "IntroPlane";
  skyGroup.add(plane);
  let doorFrame: DoorFrame = FALLBACK_DOOR_FRAME;
  void loadPlaneExterior()
    .then((exterior) => {
      if (disposed) return;
      plane.add(exterior);
      const frame = readDoorFrame(exterior, plane);
      if (frame) doorFrame = frame;
      else console.warn("Intro: plane exterior is missing JumpPoint / JumpDoor; using the fallback door frame.");
    })
    .catch((error) => console.warn("Intro: plane exterior failed to load.", error));

  // Landing markers (spawn rings, pads, dust) sit on the real map instead of a staging floor.
  const groundGroup = new THREE.Group();
  groundGroup.name = "IntroGround";
  skyGroup.add(groundGroup);

  // Real spawn points of the map: the rings, pads and touchdown spots sit exactly here.
  const teamIds: readonly Team[] = ["red", "blue"];
  const spawnOf = (team: Team) => map.spawns[team];
  const homeSpawn = spawnOf(cast.playerTeam);
  const rivalTeam: Team = cast.playerTeam === "red" ? "blue" : "red";
  const rivalSpawn = spawnOf(rivalTeam);
  const midSpawnX = (homeSpawn.x + rivalSpawn.x) / 2;
  const midSpawnZ = (homeSpawn.z + rivalSpawn.z) / 2;
  const spawnGap = Math.max(24, Math.hypot(homeSpawn.x - rivalSpawn.x, homeSpawn.z - rivalSpawn.z));

  // Ground height and surface normal under each spawn, sampled from the live map's support
  // height, so the landing aligns the boots to the real ground plane instead of a fixed Y-up.
  const spawnGround = new Map<Team, { y: number; normal: THREE.Vector3 }>();
  for (const team of teamIds) {
    const spawn = spawnOf(team);
    const h = (x: number, z: number): number => map.supportHeightAt(x, z, spawn.y);
    const e = 0.6;
    const tx = new THREE.Vector3(2 * e, h(spawn.x + e, spawn.z) - h(spawn.x - e, spawn.z), 0);
    const tz = new THREE.Vector3(0, h(spawn.x, spawn.z + e) - h(spawn.x, spawn.z - e), 2 * e);
    const normal = new THREE.Vector3().crossVectors(tz, tx).normalize();
    if (normal.y < 0) normal.negate();
    spawnGround.set(team, { y: h(spawn.x, spawn.z), normal });
  }

  // Landing rings on the real spawn points, in team colours.
  const ringGeo = new THREE.RingGeometry(2.75, 3.05, 64);
  const ringMat: Record<Team, THREE.MeshBasicMaterial> = {
    red: new THREE.MeshBasicMaterial({ color: 0xc2262e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }),
    blue: new THREE.MeshBasicMaterial({ color: 0x2457c5, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }),
  };
  const padGlowTex = makeRadialTexture("rgba(255, 245, 220, 0.28)", "rgba(255, 245, 220, 0.06)");
  for (const team of teamIds) {
    const spawn = spawnOf(team);
    const ring = new THREE.Mesh(ringGeo, ringMat[team]);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(spawn.x, spawn.y + 0.03, spawn.z);
    groundGroup.add(ring);
    // Soft landing pad (lighter ground glow) inside the ring.
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 6.4),
      new THREE.MeshBasicMaterial({
        map: padGlowTex,
        color: team === "red" ? 0xff8a7e : 0x8ab4ff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.7,
        toneMapped: false,
      }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(spawn.x, spawn.y + 0.02, spawn.z);
    groundGroup.add(pad);
  }

  // Wind streaks for skyfall / descent.
  const streaks = new THREE.Group();
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    toneMapped: false,
  });
  const streakGeo = new THREE.PlaneGeometry(0.035, 2.8);
  const streakData: Array<{ mesh: THREE.Mesh; x: number; y: number; z: number; speed: number }> = [];
  const streakRand = seeded(404);
  for (let i = 0; i < 26; i++) {
    const mesh = new THREE.Mesh(streakGeo, streakMat);
    const data = {
      mesh,
      x: (streakRand() - 0.5) * 110,
      y: -1 + streakRand() * 8,
      z: streakRand() * 18,
      speed: 16 + streakRand() * 16,
    };
    mesh.position.set(data.x, data.y, data.z - 8);
    mesh.rotation.x = 0.12;
    streaks.add(mesh);
    streakData.push(data);
  }
  skyGroup.add(streaks);

  // Landing dust puffs (10 sprites, one per operative).
  const dustTex = makeRadialTexture("rgba(255, 245, 224, 0.75)", "rgba(220, 205, 175, 0.28)");
  const dustSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 10; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: dustTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    sprite.visible = false;
    groundGroup.add(sprite);
    dustSprites.push(sprite);
  }

  // ---------------------------------------------------------------- state
  let disposed = false;
  let paused = false;
  let time = 0;
  let phase: IntroPhase = "suite";
  let lineIndex = 0;
  let presenterShown: OpEntry | null = null;
  let last = performance.now();
  let raf = 0;

  // The map arena is assembled just after the first suite frame and warmed offscreen, so the
  // jump cut reveals it without a shader compile; it then stays under the sky and landing shots.
  let arena: ArenaVisual | null = null;
  let arenaTimer = 0;

  const debug = {
    readyCount: 0,
    ready: false,
    time: 0,
    phase: "suite" as IntroPhase,
    lineIndex: 0,
    presenterId: null as string | null,
    interiorReady: false,
    ops: entries.map((entry) => ({
      memberId: entry.memberId,
      politicianId: entry.politicianId,
      team: entry.team,
      isPlayer: entry.isPlayer,
      suit: entry.suit,
      hat: entry.hat,
      backBling: entry.backBling,
      weaponSkin: entry.weaponSkin,
      bannerId: entry.bannerId,
      fallback: entry.fallback,
      t: 0,
      clip: null as string | null,
      visible: false,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      grip: 0,
      gripErr: 0,
      grounded: 0,
      footDrift: 0,
      lag: 0,
      sway: 0,
      squash: 0,
      chain: 0,
      rise: 0,
      prep: 0,
      footY: 0,
      footZ: 0,
      sx: 0,
      sy: 0,
      normalY: 0,
    })),
    camera: { x: 0, y: 0, z: 0, blend: 0, rot: 0, fov: 0 },
    door: {
      source: "fallback" as DoorFrame["source"],
      jp: [0, 0, 0],
      root: [0, 0, 0],
      gripLeft: [0, 0, 0],
      gripRight: [0, 0, 0],
    },
  };
  const debugHost = window as unknown as { __RVD_INTRO_DEBUG__?: unknown };
  debugHost.__RVD_INTRO_DEBUG__ = debug;

  // Team formations: 5 slots per squad (leader, two wings, two rear).
  const FORMATION: ReadonlyArray<[number, number]> = [
    [0, 0],
    [-1.15, 0.55],
    [1.15, 0.55],
    [-0.72, -0.4],
    [0.72, -0.4],
  ];
  // Each operative lands on its team's real spawn point: the leader stands on the spawn itself
  // and the squad fans out across the spawn's facing, all turned to the map's spawn yaw.
  const landSpot = (entry: OpEntry): { x: number; z: number; yaw: number } => {
    const [ox, oz] = FORMATION[Math.min(entry.teamSlot, 4)];
    const spawn = spawnOf(entry.team);
    const fx = -Math.sin(spawn.yaw);
    const fz = -Math.cos(spawn.yaw);
    const rx = Math.cos(spawn.yaw);
    const rz = -Math.sin(spawn.yaw);
    return {
      x: spawn.x + rx * ox * 1.15 - fx * oz * 1.05,
      z: spawn.z + rz * ox * 1.15 - fz * oz * 1.05,
      yaw: spawn.yaw,
    };
  };

  // ---------------------------------------------------------------- camera inertialization
  // Each phase sets a base lens pose. After a phase cut, the previous camera pose is kept as
  // an offset over the new base (plus the camera velocity it had at the cut) and decayed by a
  // spring, so the camera carries momentum through the cut instead of snapping.
  const camBasePos = new THREE.Vector3();
  const camBaseQuat = new THREE.Quaternion();
  let camBaseFov = 38;
  const camLookTarget = new THREE.Vector3();
  const camLookMat = new THREE.Matrix4();
  const camUp = new THREE.Vector3(0, 1, 0);
  const camPosOff = new THREE.Vector3();
  const camPosVel = new THREE.Vector3();
  const camRotVec = new THREE.Vector3();
  const camRotVel = new THREE.Vector3();
  let camFovOff = 0;
  let camFovVel = 0;
  let camCut = false;
  let camBlendNext = false;
  let camHasPose = false;
  let landWide = false;
  let landInsertAngle = 0;
  let landInsertPicked = false;
  const camLastPos = new THREE.Vector3();
  const camLastQuat = new THREE.Quaternion();
  let camLastFov = 38;
  const camVelEst = new THREE.Vector3();
  const camAngEst = new THREE.Vector3();
  let camFovEst = 0;
  const _qOff = new THREE.Quaternion();
  const _qInv = new THREE.Quaternion();
  const _axis = new THREE.Vector3();

  const setCamBase = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number): void => {
    camBasePos.set(px, py, pz);
    camLookTarget.set(tx, ty, tz);
    camLookMat.lookAt(camBasePos, camLookTarget, camUp);
    camBaseQuat.setFromRotationMatrix(camLookMat);
    camBaseFov = fov;
  };

  const quatToRotVec = (q: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 => {
    let w = q.w;
    let x = q.x;
    let y = q.y;
    let z = q.z;
    if (w < 0) {
      w = -w;
      x = -x;
      y = -y;
      z = -z;
    }
    const s = Math.sqrt(Math.max(0, 1 - w * w));
    const angle = 2 * Math.acos(Math.min(1, Math.max(-1, w)));
    if (s < 1e-5) return out.set(x * 2, y * 2, z * 2);
    return out.set((x / s) * angle, (y / s) * angle, (z / s) * angle);
  };

  const springVec = (pos: THREE.Vector3, vel: THREE.Vector3, omega: number, zeta: number, dt: number): void => {
    if (dt <= 0) return;
    const steps = dt > 0.02 ? Math.ceil(dt / 0.01) : 1;
    const h = dt / steps;
    const k = omega * omega;
    const c = 2 * zeta * omega;
    for (let s = 0; s < steps; s++) {
      vel.x += (-k * pos.x - c * vel.x) * h;
      vel.y += (-k * pos.y - c * vel.y) * h;
      vel.z += (-k * pos.z - c * vel.z) * h;
      pos.addScaledVector(vel, h);
    }
  };

  const resolveCamera = (dt: number): void => {
    // Paused (dt = 0): hold the resolved pose, do not advance the springs.
    const stepDt = dt > 0 ? dt : 0;
    if (camCut) {
      camCut = false;
      // Only the skyfall -> parachute cut carries momentum; the other cuts (suite -> plane,
      // plane -> map, canopy -> touchdown insert, insert -> wide) are hard scene cuts.
      if (reduced || !camHasPose || !camBlendNext) {
        camPosOff.set(0, 0, 0);
        camPosVel.set(0, 0, 0);
        camRotVec.set(0, 0, 0);
        camRotVel.set(0, 0, 0);
        camFovOff = 0;
        camFovVel = 0;
      } else {
        camPosOff.copy(camLastPos).sub(camBasePos);
        _qOff.copy(camLastQuat).multiply(_qInv.copy(camBaseQuat).invert());
        quatToRotVec(_qOff, camRotVec);
        camFovOff = camLastFov - camBaseFov;
        // Carry the velocity the camera had before the cut into the decay.
        camPosVel.copy(camVelEst).clampLength(0, 24);
        camRotVel.copy(camAngEst).clampLength(0, 14);
        camFovVel = Math.min(30, Math.max(-30, camFovEst));
      }
      camBlendNext = false;
    }
    springVec(camPosOff, camPosVel, CAM_OMEGA, 0.9, stepDt);
    springVec(camRotVec, camRotVel, CAM_OMEGA * 1.15, 0.9, stepDt);
    if (stepDt > 0) {
      const steps = stepDt > 0.02 ? 2 : 1;
      const h = stepDt / steps;
      for (let s = 0; s < steps; s++) {
        const a = -CAM_OMEGA * CAM_OMEGA * camFovOff - 2 * 0.9 * CAM_OMEGA * camFovVel;
        camFovVel += a * h;
        camFovOff += camFovVel * h;
      }
    }
    const angle = camRotVec.length();
    if (angle > 1e-6) _qOff.setFromAxisAngle(_axis.copy(camRotVec).multiplyScalar(1 / angle), angle);
    else _qOff.identity();
    camera.position.copy(camBasePos).add(camPosOff);
    camera.quaternion.copy(_qOff).multiply(camBaseQuat);
    camera.fov = camBaseFov + camFovOff;
    camera.updateProjectionMatrix();
    // Keep the camera's real velocity so the next cut can carry it across.
    if (camHasPose && stepDt > 0) {
      camVelEst.copy(camera.position).sub(camLastPos).multiplyScalar(1 / stepDt);
      _qInv.copy(camLastQuat).invert();
      _qOff.copy(camera.quaternion).multiply(_qInv);
      quatToRotVec(_qOff, camAngEst).multiplyScalar(1 / stepDt);
      camFovEst = (camera.fov - camLastFov) / stepDt;
    }
    camLastPos.copy(camera.position);
    camLastQuat.copy(camera.quaternion);
    camLastFov = camera.fov;
    camHasPose = true;
  };

  const setPresenter = (index: number): void => {
    const entry = presenters[index] ?? presenters[0];
    if (!entry || !entry.op) return;
    if (presenterShown && presenterShown !== entry) presenterShown.op?.setVisible(false);
    presenterShown = entry;
    entry.op.root.position.set(CAM.speaker.x, CAM.speaker.y, CAM.speaker.z);
    entry.op.root.rotation.set(0, Math.PI, 0);
    entry.op.setVisible(true);
    entry.op.play("story_plane_talk", true, 0.01);
  };

  const enterPhase = (next: IntroPhase): void => {
    phase = next;
    debug.phase = next;
    const skip = reduced ? 0 : 0.01;
    for (const entry of entries) {
      entry.craft?.reset();
      const op = entry.op;
      if (!op) continue;
      // Fallback presenters exist only for a missing president's suite line. They stay hidden
      // for every other phase so an 11th operative never appears in the jump or on the ground.
      if (next === "suite" || entry.fallback) {
        op.setVisible(false);
        continue;
      }
      if (next === "jump") {
        op.setVisible(false);
        // Door anticipation clip: each operative crouches at the sill before its launch.
        op.play("crouch", true, 0.01, 0, 1);
      } else if (next === "skyfall") {
        op.setVisible(true);
        op.play("story_skyfall", true, skip);
      } else if (next === "parachute") {
        op.setVisible(true);
        op.play("story_parachute", true, skip);
      } else if (next === "land") {
        op.setVisible(true);
        // Play the roll from the top (touchdown, roll, rise, settle) at LAND_SPEED.
        op.play("story_land_roll", false, 0.07, 0, LAND_SPEED);
      }
    }
    for (const [index, chute] of chutes.entries()) {
      if (chute) chute.visible = next === "parachute" && !entries[index].fallback;
    }
    suiteGroup.visible = next === "suite";
    skyGroup.visible = next !== "suite";
    skyDome.visible = next !== "suite";
    mapGroup.visible = next !== "suite";
    plane.visible = next === "jump";
    groundGroup.visible = next !== "suite";
    streaks.visible = next === "skyfall" || next === "parachute";
    speakerGlow.visible = next === "suite";
    for (const sprite of dustSprites) sprite.visible = false;
    if (next === "suite") {
      presenterShown = null;
      setPresenter(lineIndex);
    } else if (presenterShown) {
      presenterShown.op?.setVisible(false);
      presenterShown = null;
    }
  };

  const updateScene = (dt: number, t: number): void => {
    // ---------- suite
    if (phase === "suite") {
      scene.background = suiteBackdrops[cast.playerTeam];
      scene.fog = null;
      renderer.toneMappingExposure = 1.08;
      hemi.color.set(0xfff1dc);
      hemi.groundColor.set(0x2b2233);
      hemi.intensity = 1.25;
      sun.color.set(0xffe6c4);
      sun.intensity = 2.25;
      sun.position.set(3.2, 4.2, 4.6);
      fill.intensity = 0.85;
      suiteLamp.intensity = 16;
      const raw = (t - FEEL.intro.lineStart) / FEEL.intro.lineSeconds;
      const idx = raw < 0 ? 0 : Math.min(3, Math.max(0, Math.floor(raw)));
      if (idx !== lineIndex || !presenterShown) {
        lineIndex = idx;
        setPresenter(idx);
      }
      debug.lineIndex = lineIndex;
      // Camera: cuts per president, punches in over each line. Pre-line (0..0.35 s) is a wider
      // establishing frame from the same doorway.
      const local = raw < 0 ? 0 : Math.min(1, Math.max(0, raw - idx));
      const pre = raw < 0;
      const ease = 1 - Math.pow(1 - local, 3);
      const xShift = [-0.3, 0.26, -0.12, 0.24][idx] ?? 0;
      const yShift = [0.02, -0.06, 0.07, 0.0][idx] ?? 0;
      const dist = pre ? 0.42 : 0.34 - CAM.punchIn * ease;
      const fov = pre ? 42 : 39.5 - 4.5 * ease;
      const shake = reduced ? 0 : CAM.shake * Math.sin(t * 17 + idx) * (1 - ease * 0.6);
      setCamBase(
        CAM.base.x + xShift * (pre ? 0.4 : 1) + shake,
        CAM.base.y + yShift + CAM.shake * Math.cos(t * 13.7),
        CAM.base.z + dist,
        0,
        CAM.lookY + yShift * 0.25,
        CAM.speaker.z,
        fov,
      );
      if (presenterShown?.op) presenterShown.op.update(dt);
      // Gentle lamp flicker: keeps the gold/podium lighting alive in the close-up.
      suiteLamp.position.x = 0.9 + Math.sin(t * 1.4) * 0.18;
      return;
    }

    // ---------- sky phases: the selected map's own light, sky and fog
    scene.background = mapBackdrop;
    scene.fog = mapFog;
    renderer.toneMappingExposure = lighting.exposure ?? 1.0;
    hemi.color.set(lighting.hemiSky);
    hemi.groundColor.set(lighting.hemiGround);
    hemi.intensity = lighting.hemiIntensity;
    sun.color.set(lighting.sunColor);
    sun.intensity = lighting.sunIntensity;
    sun.position.set(lighting.sunLightPos[0], lighting.sunLightPos[1], lighting.sunLightPos[2]);
    fill.color.set(lighting.rimColor);
    fill.intensity = lighting.rimIntensity;
    fill.position.set(lighting.rimPos[0], lighting.rimPos[1], lighting.rimPos[2]);
    suiteLamp.intensity = 0;

    if (phase === "jump") {
      const jt = t - FEEL.intro.jumpStart;
      streakMat.opacity = 0.34;
      const planeZ = 8 - jt * 27;
      const bob = Math.sin(jt * 9) * 0.08;
      plane.position.set(0, 30 + bob, planeZ);
      plane.rotation.set(Math.sin(jt * 2.2) * 0.012, 0, -0.035);
      plane.updateMatrixWorld(true);
      // Camera opens on the real jump opening so the crouch and the hand grip read, then pulls
      // back to the high tail shot (behind and above the plane, map below) as the stream leaps.
      const door = doorFrame;
      const pull = smooth01(0.24, 0.68, jt);
      // Both poses are plane-local, blended there and then carried into the world with the
      // plane so the close-up stays locked to the opening while the plane flies.
      _camPos.copy(door.camPos).lerp(_camWidePos.set(-6.6 + jt * 0.6, 7.5 + jt * 0.2, 18.5 - jt * 2.2), pull);
      plane.localToWorld(_camPos);
      _camLook.copy(door.camLook).lerp(_camWideLook.set(-1.2, 0.6, 3.2), pull);
      plane.localToWorld(_camLook);
      setCamBase(_camPos.x, _camPos.y, _camPos.z, _camLook.x, _camLook.y, _camLook.z, 42 + 4 * pull);
      entries.forEach((entry, index) => {
        const op = entry.op;
        const craft = entry.craft;
        if (!op || entry.fallback) return;
        const slot = entry.lineupSlot;
        const zWobble = (slot % 3 - 1) * 0.055;
        const launch = DOOR_FIRST_LAUNCH + slot * DOOR_GAP;
        const doorStart = launch - DOOR_WINDOW;
        if (jt <= doorStart) {
          op.setVisible(false);
          return;
        }
        if (jt < launch) {
          // Anticipation at the door: crouch on the sill facing out, both hands locked to the
          // two jambs, loading the knees and rocking out of the opening just before the leap.
          const u = (jt - doorStart) / DOOR_WINDOW;
          if (op.clipName !== "crouch") op.play("crouch", true, 0.02, 0, 1.15);
          op.setVisible(true);
          const coil = Math.sin(Math.PI * Math.min(1, u * 1.08));
          const lean = smooth01(0.12, 0.88, u);
          const tremble = reduced ? 0 : Math.sin(jt * 34 + slot * 2.1) * 0.012 * (0.35 + u);
          _doorPos.copy(door.root);
          // Lean and coil go along the door's own outward axis, not a fixed world axis. The
          // lean stays small enough that both hands keep their grip on the jambs (the arms
          // reach the frame through the whole window; measured residual stays under 0.09 m).
          _doorPos.addScaledVector(door.outward, 0.02 * lean);
          _doorPos.y += -0.05 * coil + 0.07 * lean * lean;
          _doorPos.z += zWobble;
          plane.localToWorld(_doorPos);
          op.root.position.copy(_doorPos);
          op.root.rotation.set(
            -0.11 * lean + tremble,
            Math.PI / 2 + (slot % 3 - 1) * 0.05,
            0.05 * Math.sin(u * 5.2 + slot) + tremble,
          );
          op.update(dt);
          const grip = smooth01(0, 0.28, u) * (1 - smooth01(0.9, 1.0, u));
          _gripL.copy(door.gripLeft);
          _gripL.z += zWobble;
          plane.localToWorld(_gripL);
          _gripR.copy(door.gripRight);
          _gripR.z += zWobble;
          plane.localToWorld(_gripR);
          craft?.doorGrip(grip, _gripL, _gripR);
          return;
        }
        // Launch: spring off the sill, turn into skyfall pose, drop and trail aft.
        if (op.clipName !== "story_skyfall") op.play("story_skyfall", true, 0.07, 0, 1);
        op.setVisible(true);
        const et = jt - launch;
        const out = 2.0 * et + 3.1 * et * et;
        const drop = 0.3 * et + 3.4 * et * et;
        const aft = 0.45 * et + 1.05 * et * et;
        _doorPos.copy(door.root);
        _doorPos.addScaledVector(door.outward, out);
        _doorPos.y += 0.04 - drop;
        _doorPos.z += zWobble + aft;
        plane.localToWorld(_doorPos);
        op.root.position.copy(_doorPos);
        const turn = smooth01(0, 0.26, et);
        const yaw0 = Math.PI / 2 + (slot % 3 - 1) * 0.05;
        const yaw1 = 0.22 + (index % 3) * 0.12;
        op.root.rotation.set(
          -0.28 * (1 - turn) + 0.12 * turn - 0.1 * Math.min(1, et * 1.4),
          yaw0 + (yaw1 - yaw0) * turn,
          -(0.5 + Math.min(0.9, et * 0.55)) * (0.85 + (slot % 3) * 0.08) * turn,
        );
        op.update(dt);
        craft?.jumpFlight(dt, et, reduced);
      });
      plane.visible = true;
      return;
    }

    if (phase === "skyfall") {
      const st = t - FEEL.intro.skyfallStart;
      const span = FEEL.intro.parachuteStart - FEEL.intro.skyfallStart;
      const k = Math.min(1, Math.max(0, st / span));
      for (const s of streakData) {
        s.mesh.position.set(s.x, s.y + 0.6, (((s.z + t * s.speed) % 22) + 22) % 22 - 10);
      }
      // Aerial shot: both squads fall in two clusters over their real spawn points while the
      // selected map (streets, houses, steps, pool, vault) fills the view below.
      const bobT = reduced ? 0 : st;
      setCamBase(
        midSpawnX + Math.sin(bobT * 0.9) * 0.9,
        26 + Math.cos(bobT * 1.3) * 0.12 - k * 1.2,
        midSpawnZ + spawnGap * 0.55 + 11 - k * 1.8,
        midSpawnX,
        9.5,
        midSpawnZ - 6,
        wideFov(58 - k * 2, camera.aspect),
      );
      entries.forEach((entry, index) => {
        const op = entry.op;
        if (!op || entry.fallback) return;
        const [ox, oz] = FORMATION[Math.min(entry.teamSlot, 4)];
        const spawn = spawnOf(entry.team);
        const side = spawn.x <= midSpawnX ? -1 : 1;
        const x = spawn.x + ox * 1.35;
        const z = spawn.z + oz * 1.5;
        // Hang time: each operative lags the phase a little and the fall eases in (k^1.55) with
        // a short hover beat, then accelerates into the canopy opening.
        const lag = entry.teamSlot * 0.035 + (entry.lineupSlot % 2) * 0.02;
        const ki = Math.min(1, Math.max(0, (st - lag) / span));
        const fall = Math.pow(ki, 1.55);
        const hover = reduced ? 0 : Math.sin(Math.PI * Math.min(1, ki / 0.62)) * 0.28;
        const y = SKY.skyfallStartY + (SKY.skyfallEndY - SKY.skyfallStartY) * fall + hover + oz * 0.16;
        const speed = Math.min(1, Math.pow(ki, 0.55));
        const wobble = Math.sin(st * 2.1 + index * 1.3) * 0.06;
        op.root.position.set(x + (reduced ? 0 : wobble), y + (reduced ? 0 : Math.cos(st * 1.8 + index) * 0.05), z);
        op.root.rotation.set(
          0.04 - 0.12 * speed, // additive lean into the wind as the fall builds speed
          side * 0.16 + entry.teamSlot * 0.05 + (reduced ? 0 : Math.sin(st * 1.1 + index) * 0.06),
          side * -0.24 + (reduced ? 0 : Math.sin(st * 1.7 + index) * 0.06),
        );
        op.root.visible = true;
        op.update(dt);
        entry.craft?.skyfall(dt, st, ki, reduced);
      });
      return;
    }

    if (phase === "parachute") {
      const pt = t - FEEL.intro.parachuteStart;
      const span = FEEL.intro.landStart - FEEL.intro.parachuteStart;
      const k = Math.min(1, Math.max(0, pt / span));
      const descent = k * k * (3 - 2 * k);
      const baseY = SKY.chuteStartY + (SKY.chuteEndY - SKY.chuteStartY) * descent;
      const prep = smooth01(0.78, 1.0, k);
      for (const s of streakData) {
        s.mesh.position.set(s.x, s.y + 0.6, (((s.z + t * s.speed * 0.55) % 22) + 22) % 22 - 10);
      }
      // Camera above and behind the canopies: both squads glide down onto their real spawn
      // points while the map's landmarks stay in view beneath the teams.
      streakMat.opacity = 0.16;
      const camX = midSpawnX + (reduced ? 0 : Math.sin(pt * 0.75) * 1.4) + 0.4;
      setCamBase(
        camX,
        baseY + 9 + k * 5.5,
        midSpawnZ + spawnGap * 0.55 + 15 - k * 2.0,
        midSpawnX,
        baseY * 0.35 + 8.3,
        midSpawnZ - 6,
        wideFov(62, camera.aspect),
      );
      entries.forEach((entry, index) => {
        const op = entry.op;
        if (!op || entry.fallback) return;
        const [ox, oz] = FORMATION[Math.min(entry.teamSlot, 4)];
        const spawn = spawnOf(entry.team);
        const side = spawn.x <= midSpawnX ? -1 : 1;
        // The canopy leads the sway and the body trails it (swayLag), leaning into the drift.
        const phase0 = index * 0.9;
        const swayChute = reduced ? 0 : Math.sin(pt * 1.6 + phase0);
        const swayLag = reduced ? 0 : Math.sin(pt * 1.6 + phase0 - 0.45);
        const swayVel = reduced ? 0 : Math.cos(pt * 1.6 + phase0 - 0.45);
        const settle = 1 - 0.6 * prep;
        const x = spawn.x + ox * 1.52 + swayLag * settle * 0.17 + swayVel * settle * 0.05 * (0.4 + k * 0.6);
        const z = spawn.z + oz * 1.8;
        const y = baseY + (4 - entry.teamSlot) * 0.14 + (reduced ? 0 : Math.cos(pt * 1.4 + index) * 0.05) - 0.1 * prep;
        op.root.position.set(x, y, z);
        op.root.rotation.set(
          0.02 - 0.1 * prep + (reduced ? 0 : Math.cos(pt * 0.9 + index * 0.7) * 0.03),
          side * -0.06 + (reduced ? 0 : swayLag * 0.04),
          (reduced ? 0 : swayLag * 0.07) + side * 0.02 - swayVel * 0.05,
        );
        op.setVisible(true);
        op.update(dt);
        entry.craft?.parachute(dt, pt, swayLag, prep, reduced);
        const chute = chutes[index];
        if (chute) {
          chute.visible = true;
          chute.position.set(x + swayChute * 0.06, y + 0.02 * Math.sin(pt * 1.6 + phase0 + 1.2), z);
          chute.rotation.set(0.02, side * -0.06 + swayChute * 0.04, swayChute * 0.06);
        }
      });
      return;
    }

    // ---------- touchdown
    const lt = t - FEEL.intro.landStart;
    if (!landWide && lt >= LAND_INSERT_END) {
      // Insert -> wide: a hard cut to the both-squads crane frame for the handoff.
      landWide = true;
      camCut = true;
      camBlendNext = false;
    }
    const home = spawnOf(cast.playerTeam);
    const homeGround = spawnGround.get(cast.playerTeam);
    const hgy = homeGround ? homeGround.y : home.y;
    if (!landWide) {
      // Beat 1, touchdown insert: close on the player's squad at its real spawn ring. The
      // azimuth starts outside the spawn looking back across the squad onto the map; if the
      // map's buildings block that sightline (Redacted Island's villas, the Maple street wall),
      // the next clear azimuth around the ring is used. A slow push-in keeps the touchdown,
      // the roll, the boot plants and the rise large in frame.
      if (!landInsertPicked) {
        landInsertPicked = true;
        landInsertAngle = 0;
        if (arena) {
          let bestScore = 6;
          for (const a of INSERT_ANGLES) {
            const ang = home.yaw + a;
            const sx = Math.cos(ang);
            const sz = -Math.sin(ang);
            const px = home.x + Math.sin(ang) * 4.9 + sx * 1.2;
            const pz = home.z + Math.cos(ang) * 4.9 + sz * 1.2;
            let score = 0;
            for (const off of [-2.0, -1.0, 0, 1.0, 2.0]) {
              _rayOrigin.set(home.x + sx * off, hgy + 1.0, home.z + sz * off);
              _rayDir.set(px - _rayOrigin.x, hgy + 1.35 - (hgy + 1.0), pz - _rayOrigin.z);
              const len = _rayDir.length();
              _rayDir.multiplyScalar(1 / len);
              _ray.set(_rayOrigin, _rayDir);
              _ray.near = 0.1;
              _ray.far = len - 0.6;
              if (_ray.intersectObject(arena.group, true).length > 0) score++;
            }
            if (score < bestScore) {
              bestScore = score;
              landInsertAngle = a;
              if (score === 0) break;
            }
          }
        }
      }
      const u = Math.min(1, Math.max(0, lt / LAND_INSERT_END));
      const ang = home.yaw + landInsertAngle;
      const dirX = Math.sin(ang);
      const dirZ = Math.cos(ang);
      const dist = 4.9 - 1.0 * u;
      const lat = 1.2 - 0.3 * u;
      setCamBase(
        home.x + dirX * dist + Math.cos(ang) * lat,
        hgy + 1.35 - 0.3 * u,
        home.z + dirZ * dist - Math.sin(ang) * lat,
        home.x - dirX * 0.4,
        hgy + 1.45 - 0.15 * u,
        home.z - dirZ * 0.4,
        wideFov(44, camera.aspect),
      );
    } else {
      // Beat 2, wide touchdown: both squads stand on their real spawn points on the live map
      // below the title, craning up to the high frame that hands off to gameplay.
      const lk = Math.min(1, Math.max(0, lt / (FEEL.intro.seconds - FEEL.intro.landStart)));
      const le = 1 - Math.pow(1 - lk, 3);
      setCamBase(
        midSpawnX + 1.4 - le * 1.0,
        16.6 + le * 6.0,
        midSpawnZ + spawnGap * 0.55 + 15.4 - le * 3.2,
        midSpawnX,
        8.5 - le * 0.8,
        midSpawnZ - 6,
        wideFov(64 - le * 1.5, camera.aspect),
      );
    }
    entries.forEach((entry, index) => {
      const op = entry.op;
      if (!op || entry.fallback) return;
      const spot = landSpot(entry);
      const spawn = spawnOf(entry.team);
      const ground = spawnGround.get(entry.team);
      const gy = ground ? ground.y : spawn.y;
      const clipT = Math.min(LAND_CLIP_END, lt * LAND_SPEED);
      // Surface normal alignment: yaw to the map's spawn facing, then tilt the whole body so
      // its up axis matches the ground normal sampled under the spawn.
      op.root.position.set(spot.x, gy, spot.z);
      _qYaw.setFromAxisAngle(_upAxis, spot.yaw);
      _qAlign.setFromUnitVectors(_upAxis, ground ? ground.normal : _upAxis);
      op.root.quaternion.copy(_qAlign).multiply(_qYaw);
      op.setVisible(true);
      op.update(dt);
      // Once the roll clip has the operative back on its feet, cross-fade to the idle clip the
      // live match starts from; the craft settle (spring rise, breathing, foot lock) rides on top.
      if (clipT >= LAND_HANDOFF && op.clipName === "story_land_roll") op.play("idle", true, 0.13, 0, 1);
      entry.craft?.land(dt, clipT, lt, gy, reduced);
      const chute = chutes[index];
      if (chute) chute.visible = false;
      // Dust puff under each boot, a beat after the boots hit, for the first 0.8 s.
      const dust = dustSprites[index];
      if (dust) {
        const dk = Math.min(1, Math.max(0, (lt - 0.04) / 0.8));
        dust.visible = lt >= 0.04 && dk < 1;
        if (dk < 1 && lt >= 0.04) {
          const size = 1.1 + dk * 3.0;
          dust.scale.set(size, size * 0.8, 1);
          dust.position.set(spot.x, 0.5 + dk * 0.25, spot.z);
          (dust.material as THREE.SpriteMaterial).opacity = 0.85 * (1 - dk) * (1 - dk);
        }
      }
    });
  };

  const update = (dt: number): void => {
    const nextPhase: IntroPhase =
      time < FEEL.intro.jumpStart
        ? "suite"
        : time < FEEL.intro.skyfallStart
          ? "jump"
          : time < FEEL.intro.parachuteStart
            ? "skyfall"
            : time < FEEL.intro.landStart
              ? "parachute"
              : "land";
    if (nextPhase !== phase) {
      // Blend across the skyfall -> parachute cut only; every other phase cut snaps.
      camBlendNext = nextPhase === "parachute" && phase === "skyfall";
      if (nextPhase === "land") {
        landWide = false;
        landInsertPicked = false;
      }
      enterPhase(nextPhase);
      camCut = true;
    }
    updateScene(dt, time);
    resolveCamera(dt);
  };

  const render = (): void => {
    // Publish live debug state for QA probes.
    debug.time = Number(time.toFixed(3));
    debug.presenterId = presenterShown?.memberId ?? null;
    debug.interiorReady = interiorReady;
    debug.ready = interiorReady && entries.every((e) => e.fallback || e.op?.hasClip("story_parachute"));
    debug.ops.forEach((slot, index) => {
      const entry = entries[index];
      const craft = entry?.craft?.debug;
      slot.clip = entry?.op?.clipName ?? null;
      slot.visible = entry?.op?.root.visible ?? false;
      slot.t = Number((entry?.op?.currentTime ?? 0).toFixed(2));
      slot.x = Number((entry?.op?.root.position.x ?? 0).toFixed(2));
      slot.y = Number((entry?.op?.root.position.y ?? 0).toFixed(2));
      slot.z = Number((entry?.op?.root.position.z ?? 0).toFixed(2));
      slot.yaw = Number((entry?.op?.root.rotation.y ?? 0).toFixed(3));
      slot.grip = Number((craft?.grip ?? 0).toFixed(2));
      slot.gripErr = Number((craft?.gripErr ?? 0).toFixed(3));
      slot.grounded = craft?.grounded ?? 0;
      slot.footDrift = Number((craft?.footDrift ?? 0).toFixed(3));
      slot.lag = Number((craft?.lag ?? 0).toFixed(3));
      slot.sway = Number((craft?.sway ?? 0).toFixed(3));
      slot.squash = Number((craft?.squash ?? 0).toFixed(3));
      slot.chain = Number((craft?.chain ?? 0).toFixed(3));
      slot.rise = Number((craft?.rise ?? 0).toFixed(3));
      slot.prep = Number((craft?.prep ?? 0).toFixed(2));
      slot.footY = Number((craft?.footY ?? 0).toFixed(3));
      slot.footZ = Number((craft?.footZ ?? 0).toFixed(2));
      if (entry?.op?.root.visible) {
        _proj.set(entry.op.root.position.x, entry.op.root.position.y + 1.0, entry.op.root.position.z).project(camera);
        slot.sx = Math.round((_proj.x * 0.5 + 0.5) * canvas.clientWidth);
        slot.sy = Math.round((-_proj.y * 0.5 + 0.5) * canvas.clientHeight);
      }
      slot.normalY = Number((entry ? (spawnGround.get(entry.team)?.normal.y ?? 1) : 1).toFixed(3));
    });
    debug.camera.x = Number(camera.position.x.toFixed(2));
    debug.camera.y = Number(camera.position.y.toFixed(2));
    debug.camera.z = Number(camera.position.z.toFixed(2));
    debug.camera.blend = Number(camPosOff.length().toFixed(3));
    debug.camera.rot = Number(camRotVec.length().toFixed(4));
    debug.camera.fov = Number(camera.fov.toFixed(2));
    debug.door.source = doorFrame.source;
    debug.door.jp[0] = Number(doorFrame.center.x.toFixed(2));
    debug.door.jp[1] = Number(doorFrame.center.y.toFixed(2));
    debug.door.jp[2] = Number(doorFrame.center.z.toFixed(2));
    debug.door.root[0] = Number(doorFrame.root.x.toFixed(2));
    debug.door.root[1] = Number(doorFrame.root.y.toFixed(2));
    debug.door.root[2] = Number(doorFrame.root.z.toFixed(2));
    debug.door.gripLeft[0] = Number(doorFrame.gripLeft.x.toFixed(2));
    debug.door.gripLeft[1] = Number(doorFrame.gripLeft.y.toFixed(2));
    debug.door.gripLeft[2] = Number(doorFrame.gripLeft.z.toFixed(2));
    debug.door.gripRight[0] = Number(doorFrame.gripRight.x.toFixed(2));
    debug.door.gripRight[1] = Number(doorFrame.gripRight.y.toFixed(2));
    debug.door.gripRight[2] = Number(doorFrame.gripRight.z.toFixed(2));
    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (disposed) return;
    const rawDt = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    if (!paused) time = Math.min(FEEL.intro.seconds + 0.5, time + dt);
    update(paused ? 0 : dt);
    render();
    raf = requestAnimationFrame(frame);
  };

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(canvas);
  resize();

  const loadArena = (): void => {
    arenaTimer = 0;
    if (disposed) return;
    arena = createArenaVisual(map);
    mapGroup.add(arena.group);
    // Warm the map now, during the suite: compile its shaders and upload its textures in a tiny
    // offscreen pass so the jump cut reveals the arena without a dropped frame.
    const warmTarget = new THREE.WebGLRenderTarget(32, 32);
    const warmCamera = new THREE.PerspectiveCamera(60, 1, 0.05, 420);
    warmCamera.position.set(midSpawnX, 26, midSpawnZ + spawnGap * 0.55 + 11);
    warmCamera.lookAt(midSpawnX, 9.5, midSpawnZ - 6);
    scene.background = mapBackdrop;
    scene.fog = mapFog;
    renderer.toneMappingExposure = lighting.exposure ?? 1.0;
    skyGroup.visible = true;
    plane.visible = true;
    streaks.visible = true;
    groundGroup.visible = true;
    skyDome.visible = true;
    mapGroup.visible = true;
    for (const chute of chutes) if (chute) chute.visible = true;
    renderer.setRenderTarget(warmTarget);
    renderer.render(scene, warmCamera);
    renderer.setRenderTarget(null);
    warmTarget.dispose();
    // enterPhase owns visibility and the update loop re-applies background, fog, exposure and
    // lights every frame, so only the phase visibility is restored here.
    const skyPhase = phase !== "suite";
    skyGroup.visible = skyPhase;
    skyDome.visible = skyPhase;
    mapGroup.visible = skyPhase;
    groundGroup.visible = skyPhase;
    plane.visible = phase === "jump";
    streaks.visible = phase === "skyfall" || phase === "parachute";
    chutes.forEach((chute, index) => {
      if (chute) chute.visible = phase === "parachute" && !entries[index].fallback;
    });
  };

  enterPhase("suite");
  update(0);
  render();
  arenaTimer = window.setTimeout(loadArena, 0);
  raf = requestAnimationFrame(frame);

  return {
    setPaused(next: boolean): void {
      if (paused === next) return;
      paused = next;
      last = performance.now();
    },
    syncTo(elapsed: number): void {
      if (!Number.isFinite(elapsed)) return;
      const target = Math.max(0, Math.min(FEEL.intro.seconds, elapsed));
      if (Math.abs(target - time) > 0.16) {
        time = target;
        last = performance.now();
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver?.disconnect();
      if (debugHost.__RVD_INTRO_DEBUG__ === debug) delete debugHost.__RVD_INTRO_DEBUG__;
      for (const op of allOps) {
        scene.remove(op.root);
        op.dispose();
      }
      if (arenaTimer) window.clearTimeout(arenaTimer);
      scene.remove(suiteGroup);
      scene.remove(skyGroup);
      scene.remove(skyDome);
      scene.remove(mapGroup);
      suiteBackdrops.red.dispose();
      suiteBackdrops.blue.dispose();
      speakerGlowTex.dispose();
      dustTex.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      ringGeo.dispose();
      ringMat.red.dispose();
      ringMat.blue.dispose();
      // Prop geometries stay shared with the cached templates: dispose cloned materials only.
      suiteGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      });
      skyGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Keep shared geometries that are reused across meshes safe: dispose only materials here.
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      });
      skyDome.traverse((obj) => {
        const node = obj as THREE.Mesh;
        node.geometry?.dispose();
        const mat = node.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      arena?.dispose();
      arena = null;
      renderer.dispose();
    },
  };
}
