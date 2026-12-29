import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Politician, Team } from "../../data/roster";
import { resolveWeaponSkin, type ShopItem } from "../../data/shop";
import { applyOperativeCosmetics, skinGunRig } from "../cosmetics/apply";
import { weaponById, type WeaponId } from "../weapons";
import { attachEmoteProps, loadEmoteAssets } from "./emoteClips";
import { instantiateOperative, loadOperativeTemplate } from "./glbLoader";
import { buildGunRigFromTemplate, loadGunTemplate } from "./weaponModels";

/**
 * Baked turntable frames for the item shop. One hidden WebGL renderer draws each item from 8
 * angles (a 360° turn) into a horizontal sprite sheet; item cards show the sheet through a CSS
 * background-position animation, so the whole shop scrolls at 60 fps with no live WebGL canvases.
 * Operatives, emotes (with hand props), suits, ties and weapon skins all come from the real GLBs.
 */

const FRAME = 180;
const FRAMES = 8;

interface PreviewRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

let rig: PreviewRig | null = null;
let chain: Promise<unknown> = Promise.resolve();

export const shopPreviewDebug = {
  started: 0,
  done: 0,
  failed: 0,
  lastError: "",
};

function getRig(): PreviewRig {
  if (rig) return rig;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(FRAME, FRAME, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  // Studio PMREM so weapon metal and painted suit cloth read on the cream merch table.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x4a3644, 1.1));
  const key = new THREE.DirectionalLight(0xffe8c8, 2.6);
  key.position.set(2.4, 3.4, 3.8);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa9c2ff, 2.3);
  rim.position.set(-2.8, 2.4, -3.2);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff2e0, 0.7);
  fill.position.set(-2.6, 1.1, 2.6);
  scene.add(fill);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 80);
  rig = { renderer, scene, camera };
  return rig;
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

interface Stage {
  object: THREE.Object3D;
  dispose: () => void;
  /** Portion of the model height to frame: 0 = feet, 1 = top of head. */
  crop?: [number, number];
  /** Extra pitch applied to the turntable (weapons tilt toward the viewer). */
  tiltX?: number;
}

function renderSheet(stage: Stage, dispose: () => void): string {
  const { renderer, scene, camera } = getRig();
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(stage.object);
  const full = new THREE.Vector3();
  box.getSize(full);
  const center = box.getCenter(new THREE.Vector3());
  const [lo, hi] = stage.crop ?? [0, 1];
  const frameCenter = new THREE.Vector3(center.x, box.min.y + full.y * ((lo + hi) / 2), center.z);
  const frameHeight = Math.max(0.05, full.y * (hi - lo));
  const frameWidth = Math.max(0.05, full.x, full.z);
  const radius = Math.max(frameHeight, frameWidth) * 0.5;

  const spin = new THREE.Group();
  spin.position.copy(frameCenter);
  spin.rotation.x = stage.tiltX ?? 0;
  const inner = new THREE.Group();
  inner.position.copy(frameCenter).multiplyScalar(-1);
  inner.add(stage.object);
  spin.add(inner);
  scene.add(spin);

  const dist = (radius / Math.sin(((camera.fov * 0.5) * Math.PI) / 180)) * 1.04;
  camera.position.set(frameCenter.x, frameCenter.y + radius * 0.16, frameCenter.z + dist);
  camera.lookAt(frameCenter.x, frameCenter.y, frameCenter.z);
  camera.updateProjectionMatrix();

  const sheet = document.createElement("canvas");
  sheet.width = FRAME * FRAMES;
  sheet.height = FRAME;
  const ctx = sheet.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  const start = -0.5;
  for (let i = 0; i < FRAMES; i++) {
    spin.rotation.y = start + (i / FRAMES) * Math.PI * 2;
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0, FRAME, FRAME, i * FRAME, 0, FRAME, FRAME);
  }
  scene.remove(spin);
  dispose();
  const url = sheet.toDataURL("image/webp", 0.86);
  return url.startsWith("data:image/webp") ? url : sheet.toDataURL("image/png");
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else if (material) material.dispose();
  });
}

async function operativeObject(politician: Politician, item: ShopItem, crop: [number, number] | undefined): Promise<Stage> {
  const template = await loadOperativeTemplate(politician);
  const { scene, animations } = instantiateOperative(template);
  scene.updateMatrixWorld(true);
  applyOperativeCosmetics(
    scene,
    {
      weaponSkin: null,
      suit: item.suit ?? null,
      tie: item.tie ?? null,
      tieBase: item.suit?.tieBase?.[politician.team] ?? null,
      hat: item.hat ?? null,
      backBling: item.backBling ?? null,
      bannerId: null,
    },
    politician.team,
  );
  const mixer = new THREE.AnimationMixer(scene);
  let usedClip = false;
  const emote = item.emote;
  if (emote) {
    try {
      const assets = await loadEmoteAssets();
      const clip = assets.clips.get(emote.clip);
      if (clip) {
        const handR = scene.getObjectByName("RightHand");
        const handL = scene.getObjectByName("LeftHand");
        attachEmoteProps(assets, handR, handL);
        const action = mixer.clipAction(clip);
        action.play();
        mixer.setTime(Math.max(0.2, emote.duration * 0.45));
        usedClip = true;
      }
    } catch {
      // fall through to the idle clip
    }
  }
  if (!usedClip) {
    const idle =
      animations.find((clip) => /(^|_)idle$/i.test(clip.name)) ??
      animations.find((clip) => /idle/i.test(clip.name) && !/aim/i.test(clip.name)) ??
      animations[0];
    if (idle) {
      const action = mixer.clipAction(idle);
      action.play();
      mixer.setTime(0.25);
    }
  }
  // Pose the skeleton before the bounding box measurement: evaluate the mixer once.
  mixer.update(0);
  scene.updateMatrixWorld(true);
  return {
    object: scene,
    crop,
    dispose: () => {
      mixer.stopAllAction();
      disposeTree(scene);
    },
  };
}

async function weaponObject(item: ShopItem, politician: Politician): Promise<Stage> {
  const template = await loadGunTemplate("talking-point");
  const gunRig = buildGunRigFromTemplate(template, politician.team, 1.0);
  const skin = resolveWeaponSkin(item.id, politician.team);
  skinGunRig(gunRig, skin);
  return {
    object: gunRig.root,
    tiltX: 0.16,
    dispose: () => disposeTree(gunRig.root),
  };
}

async function buildSheet(item: ShopItem, politician: Politician): Promise<string | null> {
  if (item.banner) return null;
  let stage: Stage;
  if (item.category === "weapon-skins") stage = await weaponObject(item, politician);
  else if (item.category === "ties") stage = await operativeObject(politician, item, [0.58, 0.9]);
  else if (item.category === "hats") stage = await operativeObject(politician, item, [0.7, 1.0]);
  else if (item.category === "back-bling") stage = await operativeObject(politician, item, [0.38, 0.86]);
  else if (item.category === "emotes") stage = await operativeObject(politician, item, [0.02, 0.99]);
  else stage = await operativeObject(politician, item, [0.02, 0.99]);
  // Measure after the pose is applied (bounding box of a posed skinned mesh uses the bones).
  return renderSheet(stage, stage.dispose);
}

const cache = new Map<string, Promise<string | null>>();

/** Sprite sheet (8 turntable frames, 180 px each) for one shop item, cached per candidate + team. */
export function getShopPreview(item: ShopItem, politician: Politician): Promise<string | null> {
  const key = `${item.id}|${politician.id}|${politician.team}`;
  let pending = cache.get(key);
  if (!pending) {
    shopPreviewDebug.started += 1;
    pending = enqueue(async () => {
      try {
        const url = await buildSheet(item, politician);
        shopPreviewDebug.done += 1;
        return url;
      } catch (error) {
        shopPreviewDebug.failed += 1;
        shopPreviewDebug.lastError = String(error);
        return null;
      }
    });
    cache.set(key, pending);
  }
  return pending;
}

// ---------------------------------------------------------------------------
// Run 2.8: loadout weapon previews (single-frame studio render of the real gun GLB)
// ---------------------------------------------------------------------------

const CARD_W = 520;
const CARD_H = 260;
const weaponCache = new Map<string, Promise<string | null>>();

function renderWeaponCard(stage: Stage): string {
  const { renderer, scene, camera } = getRig();
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(stage.object);
  const center = box.getCenter(new THREE.Vector3());
  // The gun rig's barrel runs along Y in rig-root space (the hand socket re-orients it in the
  // arena), so lay it down with a -90 deg roll, then add a three-quarter yaw for depth.
  const yaw = 0.46;
  const tilt = 0.1;
  const spin = new THREE.Group();
  spin.position.copy(center);
  spin.rotation.set(tilt, yaw, -Math.PI / 2);
  const inner = new THREE.Group();
  inner.position.copy(center).multiplyScalar(-1);
  inner.add(stage.object);
  spin.add(inner);
  scene.add(spin);

  // Fit the rotated model inside the 2:1 card using its real world-aligned extents.
  spin.updateMatrixWorld(true);
  const rBox = new THREE.Box3().setFromObject(spin);
  const rCenter = rBox.getCenter(new THREE.Vector3());
  const rSize = rBox.getSize(new THREE.Vector3());
  const halfW = rSize.x * 0.5;
  const halfH = rSize.y * 0.5;
  const aspect = CARD_W / CARD_H;
  const vFov = (camera.fov * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const dist = Math.max(halfW / Math.tan(hFov / 2), halfH / Math.tan(vFov / 2)) * 1.03;
  renderer.setSize(CARD_W, CARD_H, false);
  camera.aspect = aspect;
  camera.position.set(rCenter.x, rCenter.y + halfH * 0.08, rCenter.z + dist);
  camera.lookAt(rCenter.x, rCenter.y, rCenter.z);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.drawImage(renderer.domElement, 0, 0, CARD_W, CARD_H);
  scene.remove(spin);
  // Restore the shared shop-sheet rig for the next queued job.
  renderer.setSize(FRAME, FRAME, false);
  camera.aspect = 1;
  camera.updateProjectionMatrix();
  const url = canvas.toDataURL("image/webp", 0.9);
  return url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/png");
}

/**
 * Run 2.8: transparent 520x260 render of a primary/secondary weapon's real 3D model (v3 GLB),
 * cached per weapon + team. Used by the loadout weapon cards instead of line art.
 */
export function getWeaponPreview(weaponId: WeaponId, team: Team): Promise<string | null> {
  const key = `weapon|${weaponId}|${team}`;
  let pending = weaponCache.get(key);
  if (!pending) {
    pending = enqueue(async () => {
      let stage: Stage | null = null;
      try {
        const def = weaponById(weaponId);
        const template = await loadGunTemplate(def.model);
        const gunRig = buildGunRigFromTemplate(template, team, 1.0);
        stage = { object: gunRig.root, dispose: () => disposeTree(gunRig.root) };
        return renderWeaponCard(stage);
      } catch (error) {
        shopPreviewDebug.failed += 1;
        shopPreviewDebug.lastError = String(error);
        return null;
      } finally {
        stage?.dispose();
      }
    });
    weaponCache.set(key, pending);
  }
  return pending;
}
