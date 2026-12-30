import * as THREE from "three";
import type { Politician } from "../../data/roster";
import { FEEL } from "../feel";
import { OperativeRig } from "./operative";
import { preloadWeaponModels } from "./weaponModels";

/**
 * Run 2.13 face-off stage, framing pass: the four presidents stand side by side on one
 * transparent WebGL canvas, framed like the loadout inspect preview (same 26° lens, same
 * figure-to-stage height, same key / rim / fill rig). Every rig keeps uniform scale 1.
 * Each figure stands on a soft team-coloured floor pool with a dark contact shadow.
 * The DOM overlay in FaceOff.tsx draws the split red/blue backdrop, names, lines,
 * timer bar and skip button on top.
 */

export interface FaceOffSceneHandle {
  dispose(): void;
}

const DEG = Math.PI / 180;

/** Soft team-coloured floor pool: brightens the floor under a figure so the shadow reads. */
function makeTeamPoolTexture(team: "red" | "blue"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 160);
    const rgb = team === "red" ? "255, 112, 98" : "104, 156, 255";
    const pool = ctx.createRadialGradient(128, 80, 6, 128, 80, 124);
    pool.addColorStop(0, `rgba(${rgb}, 0.62)`);
    pool.addColorStop(0.42, `rgba(${rgb}, 0.36)`);
    pool.addColorStop(0.76, `rgba(${rgb}, 0.10)`);
    pool.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.save();
    ctx.translate(128, 80);
    ctx.scale(1, 0.62);
    ctx.translate(-128, -80);
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(128, 80, 124, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Dark elliptical contact shadow under the shoes (same idea as the loadout inspect disc). */
function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 160);
    const pool = ctx.createRadialGradient(128, 80, 4, 128, 80, 112);
    pool.addColorStop(0, "rgba(4, 2, 8, 0.82)");
    pool.addColorStop(0.42, "rgba(4, 2, 8, 0.50)");
    pool.addColorStop(0.76, "rgba(4, 2, 8, 0.15)");
    pool.addColorStop(1, "rgba(4, 2, 8, 0)");
    ctx.save();
    ctx.translate(128, 80);
    ctx.scale(1, 0.62);
    ctx.translate(-128, -80);
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(128, 80, 112, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Tight dark contact directly under the soles.
    const contact = ctx.createRadialGradient(128, 86, 4, 128, 86, 64);
    contact.addColorStop(0, "rgba(3, 2, 6, 0.66)");
    contact.addColorStop(1, "rgba(3, 2, 6, 0)");
    ctx.fillStyle = contact;
    ctx.beginPath();
    ctx.ellipse(128, 86, 64, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createFaceOffScene(canvas: HTMLCanvasElement, politicians: Politician[]): FaceOffSceneHandle {
  const stage = FEEL.faceOff.stage;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false;

  // The stage runs inside an arena visit, so the main Renderer already owns the shared weapon
  // environment. Do not replace or clear it here: arena rigs that finish loading their weapon
  // during the intro would clone materials with this stage's environment, which is disposed
  // when the intro ends. This stage only preloads the shared weapon GLBs.
  void preloadWeaponModels();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(stage.fov, 1, 0.1, 60);
  camera.position.set(0, stage.cameraY, stage.cameraZ);
  camera.lookAt(0, stage.lookAtY, 0);

  // Same light rig as the loadout inspect preview, so faces, suits and hair match that stage.
  const hemi = new THREE.HemisphereLight(0xdcdcf5, 0x3b2733, 1.15);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe1b8, 2.95);
  key.position.set(2.7, 3.5, 3.7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb8ff, 3.0);
  rim.position.set(-2.9, 2.6, -3.3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff0dc, 0.6);
  fill.position.set(-3.0, 1.3, 2.5);
  scene.add(fill);

  // Floor: one soft team pool plus one dark contact shadow per figure, drawn under the rigs.
  const poolGeo = new THREE.PlaneGeometry(2.05, 1.25);
  const poolTexRed = makeTeamPoolTexture("red");
  const poolTexBlue = makeTeamPoolTexture("blue");
  const poolMatRed = new THREE.MeshBasicMaterial({
    map: poolTexRed,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.95,
  });
  const poolMatBlue = new THREE.MeshBasicMaterial({
    map: poolTexBlue,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.95,
  });
  const shadowTexture = makeContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.5, 0.84);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.95,
  });
  const slotX: number[] = politicians.map(() => 0);
  const pools: THREE.Mesh[] = [];
  const shadows: THREE.Mesh[] = [];
  for (let i = 0; i < politicians.length; i++) {
    const pool = new THREE.Mesh(poolGeo, politicians[i].team === "blue" ? poolMatBlue : poolMatRed);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.002, 0.04);
    pool.renderOrder = -3;
    scene.add(pool);
    pools.push(pool);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.006, 0.05);
    shadow.renderOrder = -2;
    scene.add(shadow);
    shadows.push(shadow);
  }

  const rigs: Array<{ rig: OperativeRig; ready: boolean; slot: number }> = politicians.map((politician, slot) => {
    const rig = new OperativeRig(politician, { fallback: false, cosmetics: null });
    const entry = { rig, ready: false, slot };
    void rig.ready.then((status) => {
      if (disposed || status !== "glb") return;
      rig.setInspectArsenal("rifle", "letter-opener");
      // Uniform scale only: the stage never stretches or squashes the operatives.
      rig.root.scale.set(1, 1, 1);
      scene.add(rig.root);
      entry.ready = true;
      placeRigs();
    });
    return entry;
  });

  let disposed = false;
  let raf = 0;
  let time = 0;
  let last = performance.now();
  let aspect = 16 / 9;
  let camZ: number = stage.cameraZ;
  const reduced =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const placeRigs = (): void => {
    const halfW = Math.tan((stage.fov * DEG) / 2) * camZ * aspect;
    for (const entry of rigs) {
      const x = stage.slotFractions[entry.slot] * halfW;
      slotX[entry.slot] = x;
      const pool = pools[entry.slot];
      if (pool) pool.position.x = x;
      const shadow = shadows[entry.slot];
      if (shadow) shadow.position.x = x;
    }
  };

  const renderFrame = (): void => {
    const t = reduced ? 0.6 : time;
    const enter = Math.min(1, t / 0.42);
    const ease = 1 - Math.pow(1 - enter, 3);
    for (const entry of rigs) {
      if (!entry.ready) continue;
      const i = entry.slot;
      const side = i === 0 ? 1 : i === 1 ? 0.55 : i === 2 ? -0.55 : -1;
      const turnIn = stage.turnIn * side;
      const sway = reduced ? 0 : Math.sin(t * stage.swayRate + i * 1.7) * stage.sway;
      entry.rig.updateInspect(turnIn + sway, 0, t + i * 0.37);
      entry.rig.root.scale.set(1, 1, 1);
      const bob = reduced ? 0 : Math.sin(t * stage.bobRate + i * 0.9) * stage.bob;
      entry.rig.root.position.set(slotX[i], -stage.drop * (1 - ease) + bob, 0);
    }
    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!reduced) time += dt;
    renderFrame();
    raf = requestAnimationFrame(frame);
  };

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    aspect = width / height;
    // Landscape canvases keep the loadout-matched camera distance. Narrow (portrait) canvases
    // pull the camera straight back until the row still has stage.minHalfWidth on each side, so
    // the four figures keep their spacing instead of piling onto each other.
    const fitZ = stage.minHalfWidth / (Math.tan((stage.fov * DEG) / 2) * aspect);
    camZ = Math.max(stage.cameraZ, fitZ);
    camera.position.set(0, stage.cameraY, camZ);
    camera.lookAt(0, stage.lookAtY, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    placeRigs();
  };

  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(canvas);

  resize();
  renderFrame();
  raf = requestAnimationFrame(frame);

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver?.disconnect();
      for (const entry of rigs) {
        scene.remove(entry.rig.root);
        entry.rig.dispose();
      }
      for (const pool of pools) scene.remove(pool);
      for (const shadow of shadows) scene.remove(shadow);
      poolGeo.dispose();
      poolTexRed.dispose();
      poolTexBlue.dispose();
      poolMatRed.dispose();
      poolMatBlue.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTexture.dispose();
      renderer.dispose();
    },
  };
}
