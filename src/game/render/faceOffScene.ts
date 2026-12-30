import * as THREE from "three";
import type { Politician } from "../../data/roster";
import { FEEL } from "../feel";
import { OperativeRig } from "./operative";
import { preloadWeaponModels } from "./weaponModels";

/**
 * Run 2.13 face-off stage: the four presidents stand side by side on one transparent WebGL
 * canvas and play their idle clips (breathing, sway, a gentle turn toward centre). The DOM
 * overlay in FaceOff.tsx draws the names, lines, timer bar and skip button on top.
 */

export interface FaceOffSceneHandle {
  dispose(): void;
}

const DEG = Math.PI / 180;

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 160);
    const pool = ctx.createRadialGradient(128, 80, 6, 128, 80, 120);
    pool.addColorStop(0, "rgba(6, 3, 10, 0.66)");
    pool.addColorStop(0.45, "rgba(6, 3, 10, 0.36)");
    pool.addColorStop(1, "rgba(6, 3, 10, 0)");
    ctx.save();
    ctx.translate(128, 80);
    ctx.scale(1, 0.62);
    ctx.translate(-128, -80);
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(128, 80, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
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

  // Bright, even light so all four faces read at once: warm key, cool rim, soft fill.
  const hemi = new THREE.HemisphereLight(0xfff3e2, 0x2c2030, 1.3);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe8c8, 2.7);
  key.position.set(3.2, 4.2, 5.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa9c2ff, 2.2);
  rim.position.set(-3.4, 3.0, -4.0);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff2e0, 0.8);
  fill.position.set(0, 1.6, 4.0);
  scene.add(fill);

  const shadowTexture = makeContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.2, 1.4);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.85,
  });
  const shadowX: number[] = politicians.map(() => 0);
  const shadows: THREE.Mesh[] = [];
  for (let i = 0; i < politicians.length; i++) {
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.004, 0.02);
    shadow.renderOrder = -1;
    scene.add(shadow);
    shadows.push(shadow);
  }

  const rigs: Array<{ rig: OperativeRig; ready: boolean; slot: number }> = politicians.map((politician, slot) => {
    const rig = new OperativeRig(politician, { fallback: false, cosmetics: null });
    const entry = { rig, ready: false, slot };
    void rig.ready.then((status) => {
      if (disposed || status !== "glb") return;
      rig.setInspectArsenal("rifle", "letter-opener");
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
  const reduced =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const placeRigs = (): void => {
    const halfW = Math.tan((stage.fov * DEG) / 2) * stage.cameraZ * aspect;
    for (const entry of rigs) {
      const x = stage.slotFractions[entry.slot] * halfW;
      shadowX[entry.slot] = x;
      const shadow = shadows[entry.slot];
      if (shadow) shadow.position.x = x;
    }
  };

  const renderFrame = (): void => {
    const t = reduced ? 0.6 : time;
    const enter = Math.min(1, t / 0.45);
    const ease = 1 - Math.pow(1 - enter, 3);
    for (const entry of rigs) {
      if (!entry.ready) continue;
      const i = entry.slot;
      const turnIn = stage.turnIn * (i === 0 ? 1 : i === 1 ? 0.55 : i === 2 ? -0.55 : -1);
      const sway = reduced ? 0 : Math.sin(t * stage.swayRate + i * 1.7) * stage.sway;
      entry.rig.updateInspect(turnIn + sway, 0, t + i * 0.37);
      const bob = reduced ? 0 : Math.sin(t * stage.bobRate + i * 0.9) * stage.bob;
      entry.rig.root.position.set(shadowX[i], -0.25 * (1 - ease) + bob, 0);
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
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTexture.dispose();
      renderer.dispose();
    },
  };
}
