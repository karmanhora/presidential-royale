import * as THREE from "three";
import { getPolitician, type Team } from "../../data/roster";
import { FEEL } from "../feel";
import { resolveAppliedCosmetics } from "../cosmetics/apply";
import { pickFeatured, type IntroCast, type IntroCastMember } from "../../state/introCast";
import { CinematicOperative } from "./cinematicOperative";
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
 *   6.35 - 8.05  Skyfall: ten operatives in two team clusters belly-to-earth.
 *   8.05 - 10.35 Parachute: team-coloured canopies (prop_parachute.glb, red / blue panels and
 *                stripe rings) descend toward the landing zone.
 *  10.35 - 11.60 Touchdown: both squads land on the real spawn points of the map (rings, pads
 *                and spawn yaw all come from map.spawns); the live arena then takes over there.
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
  fallback: boolean;
  teamSlot: number;
  lineupSlot: number;
}

const SKY = FEEL.intro.sky;
const CAM = FEEL.intro.suiteCamera;

// Wide sky/land shots are composed for 16:9. Narrower viewports (4:3, 16:10) pull the camera
// back and raise it so both spawn rings and all ten operatives stay in frame.
function wideFitFor(aspect: number): { back: number; vert: number } {
  const back = Math.max(1, 16 / 9 / Math.max(0.1, aspect));
  return { back, vert: 0.5 + 0.5 * back };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#143f8c");
    grad.addColorStop(0.3, "#2f6fc4");
    grad.addColorStop(0.58, "#77b2e8");
    grad.addColorStop(0.78, "#f3d6ab");
    grad.addColorStop(1, "#d8b27c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

function makeCloudFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const rand = seeded(77);
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, 0, 512);
    base.addColorStop(0, "#8ebde8");
    base.addColorStop(1, "#5e9bd8");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 70; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const rx = 26 + rand() * 64;
      const ry = rx * (0.32 + rand() * 0.22);
      // Draw each puff plus its wrapped copies so the deck tiles without a seam when it repeats.
      for (const ox of [-512, 0, 512]) {
        for (const oy of [-512, 0, 512]) {
          const px = x + ox;
          const py = y + oy;
          if (px + rx < 0 || px - rx > 512 || py + rx < 0 || py - rx > 512) continue;
          const g = ctx.createRadialGradient(px, py, 2, px, py, rx);
          g.addColorStop(0, "rgba(255, 250, 240, 0.85)");
          g.addColorStop(0.55, "rgba(244, 249, 255, 0.42)");
          g.addColorStop(1, "rgba(244, 249, 255, 0)");
          ctx.save();
          ctx.translate(px, py);
          ctx.scale(1, ry / rx);
          ctx.translate(-px, -py);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const rand = seeded(2026);
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, 512, 512);
    base.addColorStop(0, "#6c8a55");
    base.addColorStop(0.5, "#587649");
    base.addColorStop(1, "#4a6a44");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    // Mowed plaza stripes.
    for (let x = 0; x < 512; x += 64) {
      ctx.fillStyle = x % 128 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.045)";
      ctx.fillRect(x, 0, 64, 512);
    }
    // Soft dirt patches and scattered highlights.
    for (let i = 0; i < 120; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 6 + rand() * 34;
      ctx.fillStyle = rand() > 0.5 ? "rgba(40, 62, 34, 0.16)" : "rgba(196, 206, 142, 0.10)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 500; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const l = 3 + rand() * 8;
      ctx.strokeStyle = rand() > 0.5 ? "rgba(220, 232, 180, 0.16)" : "rgba(24, 42, 24, 0.18)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 4, y - l);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

export function createIntroScene(canvas: HTMLCanvasElement, cast: IntroCast): IntroSceneHandle {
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
  const skyTex = makeSkyTexture();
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

  // ---------------------------------------------------------------- plane exterior + clouds + wind + ground
  const plane = new THREE.Group();
  plane.name = "IntroPlane";
  skyGroup.add(plane);
  void loadPlaneExterior()
    .then((exterior) => {
      if (disposed) return;
      plane.add(exterior);
    })
    .catch((error) => console.warn("Intro: plane exterior failed to load.", error));

  // Cloud floor far below the skyfall formation.
  const cloudFloorTex = makeCloudFloorTexture();
  const cloudFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshBasicMaterial({ map: cloudFloorTex, toneMapped: false, fog: false }),
  );
  cloudFloor.rotation.x = -Math.PI / 2;
  cloudFloor.position.set(0, -17, -12);
  skyGroup.add(cloudFloor);

  // Ground landing zone: shared by the parachute descent and the touchdown shot.
  const groundGroup = new THREE.Group();
  groundGroup.name = "IntroGround";
  skyGroup.add(groundGroup);
  const groundTex = makeGroundTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  groundGroup.add(ground);

  // Real spawn points of the map: the rings, pads and touchdown spots sit exactly here.
  const teamIds: readonly Team[] = ["red", "blue"];
  const spawnOf = (team: Team) => cast.spawns[team];
  const homeSpawn = spawnOf(cast.playerTeam);
  const rivalTeam: Team = cast.playerTeam === "red" ? "blue" : "red";
  const rivalSpawn = spawnOf(rivalTeam);
  const midSpawnX = (homeSpawn.x + rivalSpawn.x) / 2;
  const midSpawnZ = (homeSpawn.z + rivalSpawn.z) / 2;
  const spawnGap = Math.max(24, Math.hypot(homeSpawn.x - rivalSpawn.x, homeSpawn.z - rivalSpawn.z));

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
      z: 0,
      yaw: 0,
    })),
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
        op.play("story_skyfall", true, 0);
      } else if (next === "skyfall") {
        op.setVisible(true);
        op.play("story_skyfall", true, skip);
      } else if (next === "parachute") {
        op.setVisible(true);
        op.play("story_parachute", true, skip);
      } else if (next === "land") {
        op.setVisible(true);
        op.play("story_land_roll", false, 0.08, 1.2);
      }
    }
    for (const [index, chute] of chutes.entries()) {
      if (chute) chute.visible = next === "parachute" && !entries[index].fallback;
    }
    suiteGroup.visible = next === "suite";
    skyGroup.visible = next !== "suite";
    plane.visible = next === "jump";
    groundGroup.visible = next === "parachute" || next === "land";
    cloudFloor.visible = next === "skyfall";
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

  const update = (dt: number): void => {
    const t = time;
    const nextPhase: IntroPhase =
      t < FEEL.intro.jumpStart
        ? "suite"
        : t < FEEL.intro.skyfallStart
          ? "jump"
          : t < FEEL.intro.parachuteStart
            ? "skyfall"
            : t < FEEL.intro.landStart
              ? "parachute"
              : "land";
    if (nextPhase !== phase) enterPhase(nextPhase);

    // ---------- suite
    if (phase === "suite") {
      scene.background = suiteBackdrops[cast.playerTeam];
      scene.fog = null;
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
      camera.position.set(
        CAM.base.x + xShift * (pre ? 0.4 : 1) + shake,
        CAM.base.y + yShift + CAM.shake * Math.cos(t * 13.7),
        CAM.base.z + dist,
      );
      camera.lookAt(0, CAM.lookY + yShift * 0.25, CAM.speaker.z);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      if (presenterShown?.op) presenterShown.op.update(dt);
      // Gentle lamp flicker: keeps the gold/podium lighting alive in the close-up.
      suiteLamp.position.x = 0.9 + Math.sin(t * 1.4) * 0.18;
      return;
    }

    // ---------- sky phases
    scene.background = skyTex;
    scene.fog = new THREE.Fog(0xbfd8ee, 60, 220);
    hemi.color.set(0xe4f1ff);
    hemi.groundColor.set(0x7a8a6a);
    hemi.intensity = 1.35;
    sun.color.set(0xffffff);
    sun.intensity = 2.55;
    sun.position.set(8, 16, 9);
    fill.intensity = 0.35;
    suiteLamp.intensity = 0;

    if (phase === "jump") {
      const jt = t - FEEL.intro.jumpStart;
      streakMat.opacity = 0.34;
      const planeZ = 8 - jt * 27;
      const bob = Math.sin(jt * 9) * 0.08;
      plane.position.set(0, 30 + bob, planeZ);
      plane.rotation.set(Math.sin(jt * 2.2) * 0.012, 0, -0.035);
      // Camera rides behind the tail on the jump-door side.
      camera.position.set(-6.6 + jt * 0.6, 33.5 + jt * 0.2, planeZ + 13.8 - jt * 2.2);
      camera.lookAt(-1.2, 31.25, planeZ + 3.2);
      camera.fov = 44;
      camera.updateProjectionMatrix();
      entries.forEach((entry, index) => {
        const op = entry.op;
        if (!op || entry.fallback) return;
        const delay = 0.07 + entry.lineupSlot * SKY.jumpSequence;
        const et = jt - delay;
        if (et <= 0) {
          op.setVisible(false);
          return;
        }
        op.setVisible(true);
        // Stream out of the port jump door, tip into skyfall, drop and trail aft.
        const out = 1.65 * et + 2.6 * et * et;
        const drop = 0.45 * et + 3.2 * et * et;
        const aft = 0.55 * et + 1.1 * et * et;
        const dx = -2.95 - out;
        const dy = 1.15 - drop;
        const dz = 4.25 + aft;
        op.root.position.set(dx, plane.position.y + dy, planeZ + dz);
        op.root.rotation.set(0.12, 0.22 + (index % 3) * 0.12, -0.5 - et * 0.4);
        op.update(dt);
      });
      plane.visible = true;
      return;
    }

    if (phase === "skyfall") {
      const st = t - FEEL.intro.skyfallStart;
      const k = Math.min(1, Math.max(0, st / (FEEL.intro.parachuteStart - FEEL.intro.skyfallStart)));
      // Cloud deck drifts up toward the lens: reads as falling.
      cloudFloor.position.y = -18 + k * 6.5;
      cloudFloorTex.offset.set(0, k * 0.16);
      for (const s of streakData) {
        s.mesh.position.set(s.x, s.y + 0.6, (((s.z + t * s.speed) % 22) + 22) % 22 - 10);
      }
      // Wide shot: both squads fall in two clusters directly over their real spawn points.
      const bobT = reduced ? 0 : st;
      const fit = wideFitFor(camera.aspect);
      const skyBack = (spawnGap * 0.58 + 4) * fit.back;
      camera.position.set(midSpawnX + Math.sin(bobT * 0.9) * 0.9, 2.9 * fit.vert + Math.cos(bobT * 1.3) * 0.12, midSpawnZ + skyBack - k * 1.6);
      camera.lookAt(midSpawnX, 0.8, midSpawnZ - 1.5);
      camera.fov = 56 - k * 2;
      camera.updateProjectionMatrix();
      entries.forEach((entry, index) => {
        const op = entry.op;
        if (!op || entry.fallback) return;
        const [ox, oz] = FORMATION[Math.min(entry.teamSlot, 4)];
        const spawn = spawnOf(entry.team);
        const side = spawn.x <= midSpawnX ? -1 : 1;
        const x = spawn.x + ox * 1.35;
        const z = spawn.z + oz * 1.5;
        const wobble = Math.sin(st * 2.1 + index * 1.3) * 0.06;
        op.root.position.set(x + (reduced ? 0 : wobble), 0.55 + oz * 0.16 + (reduced ? 0 : Math.cos(st * 1.8 + index) * 0.05), z);
        op.root.rotation.set(0.04, side * 0.16 + entry.teamSlot * 0.05, side * -0.24 + (reduced ? 0 : Math.sin(st * 1.7 + index) * 0.05));
        op.root.visible = true;
        op.update(dt);
      });
      return;
    }

    if (phase === "parachute") {
      const pt = t - FEEL.intro.parachuteStart;
      const span = FEEL.intro.landStart - FEEL.intro.parachuteStart;
      const k = Math.min(1, Math.max(0, pt / span));
      const descent = k * k * (3 - 2 * k);
      const baseY = SKY.chuteStartY + (SKY.chuteEndY - SKY.chuteStartY) * descent;
      groundGroup.visible = true;
      cloudFloor.visible = false;
      for (const s of streakData) {
        s.mesh.position.set(s.x, s.y + 0.6, (((s.z + t * s.speed * 0.55) % 22) + 22) % 22 - 10);
      }
      // Wide camera above and behind the canopies: both squads descend onto their real spawn points.
      streakMat.opacity = 0.16;
      const fit = wideFitFor(camera.aspect);
      const chuteBack = (spawnGap * 0.61 + 6.5) * fit.back;
      const camX = midSpawnX + ((reduced ? 0 : Math.sin(pt * 0.75) * 1.4) + 0.4) * fit.back;
      camera.position.set(camX, baseY + 4.2 * fit.vert, midSpawnZ + chuteBack - k * 1.6);
      camera.lookAt(midSpawnX, baseY + 1.15, midSpawnZ - 1.0);
      camera.fov = 52;
      camera.updateProjectionMatrix();
      entries.forEach((entry, index) => {
        const op = entry.op;
        if (!op || entry.fallback) return;
        const [ox, oz] = FORMATION[Math.min(entry.teamSlot, 4)];
        const spawn = spawnOf(entry.team);
        const side = spawn.x <= midSpawnX ? -1 : 1;
        const sway = reduced ? 0 : Math.sin(pt * 1.6 + index * 0.9);
        const x = spawn.x + ox * 1.52 + sway * 0.16;
        const z = spawn.z + oz * 1.8;
        const y = baseY + (4 - entry.teamSlot) * 0.14 + (reduced ? 0 : Math.cos(pt * 1.4 + index) * 0.05);
        op.root.position.set(x, y, z);
        op.root.rotation.set(0.02, side * -0.06, sway * 0.035 + side * 0.02);
        op.setVisible(true);
        op.update(dt);
        const chute = chutes[index];
        if (chute) {
          chute.visible = true;
          chute.position.set(x, y, z);
          chute.rotation.set(0.02, side * -0.06 + sway * 0.03, sway * 0.045);
        }
      });
      return;
    }

    // ---------- touchdown
    const lt = t - FEEL.intro.landStart;
    const lk = Math.min(1, Math.max(0, lt / (FEEL.intro.seconds - FEEL.intro.landStart)));
    const le = 1 - Math.pow(1 - lk, 3);
    // Wide touchdown: both rings sit on the real spawn points with the title card between them.
    const fit = wideFitFor(camera.aspect);
    const landBack = (spawnGap * 0.58 + 6.5) * fit.back;
    const landCamY = (8.5 + spawnGap * 0.02) * fit.vert;
    camera.position.set(midSpawnX + 1.4 - le * 1.0, landCamY - le * 1.5, midSpawnZ + landBack - le * 2.2 * fit.back);
    camera.lookAt(midSpawnX, 1.2, midSpawnZ - 2.2);
    camera.fov = 54 - le * 1;
    camera.updateProjectionMatrix();
    entries.forEach((entry, index) => {
      const op = entry.op;
      if (!op || entry.fallback) return;
      const spot = landSpot(entry);
      op.root.position.set(spot.x, spawnOf(entry.team).y, spot.z);
      op.root.rotation.set(0, spot.yaw, 0);
      op.setVisible(true);
      op.update(dt);
      const chute = chutes[index];
      if (chute) chute.visible = false;
      // Dust puff under each boot for the first 0.5 s.
      const dust = dustSprites[index];
      if (dust) {
        const dk = Math.min(1, lt / 0.75);
        dust.visible = dk < 1;
        if (dk < 1) {
          const size = 1.1 + dk * 3.0;
          dust.scale.set(size, size * 0.8, 1);
          dust.position.set(spot.x, 0.5 + dk * 0.25, spot.z);
          (dust.material as THREE.SpriteMaterial).opacity = 0.85 * (1 - dk) * (1 - dk);
        }
      }
    });
  };

  const render = (): void => {
    // Publish live debug state for QA probes.
    debug.time = Number(time.toFixed(3));
    debug.presenterId = presenterShown?.memberId ?? null;
    debug.interiorReady = interiorReady;
    debug.ready = interiorReady && entries.every((e) => e.fallback || e.op?.hasClip("story_parachute"));
    debug.ops.forEach((slot, index) => {
      const entry = entries[index];
      slot.clip = entry?.op?.clipName ?? null;
      slot.visible = entry?.op?.root.visible ?? false;
      slot.t = Number((entry?.op?.currentTime ?? 0).toFixed(2));
      slot.x = Number((entry?.op?.root.position.x ?? 0).toFixed(2));
      slot.z = Number((entry?.op?.root.position.z ?? 0).toFixed(2));
      slot.yaw = Number((entry?.op?.root.rotation.y ?? 0).toFixed(3));
    });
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

  enterPhase("suite");
  update(0);
  render();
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
      scene.remove(suiteGroup);
      scene.remove(skyGroup);
      skyTex.dispose();
      suiteBackdrops.red.dispose();
      suiteBackdrops.blue.dispose();
      speakerGlowTex.dispose();
      cloudFloorTex.dispose();
      groundTex.dispose();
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
      renderer.dispose();
    },
  };
}
