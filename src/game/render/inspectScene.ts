import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Politician } from "../../data/roster";
import { DEFAULT_COSMETICS, type AppliedCosmetics } from "../cosmetics/apply";
import type { MeleeSkinId, WeaponId } from "../weapons";
import { OperativeRig } from "./operative";
import { preloadWeaponModels, setWeaponEnvironment } from "./weaponModels";

/**
 * Loadout inspect preview: renders the selected president's GLB operative into a transparent
 * canvas. Loaded lazily (dynamic import) so Three.js stays out of the entry chunk. Each
 * candidate's GLB is fetched only when that candidate is selected (the loader caches it).
 */

export interface InspectSceneHandle {
  /** Swap the figure when the player picks another candidate. */
  setPolitician(politician: Politician): void;
  /** Show the chosen primary gun (and remember the melee skin) on the turntable figure. */
  setLoadout(primary: WeaponId, melee: MeleeSkinId): void;
  /** Equipped suit, tie, hat, back bling and weapon skin from the profile (reloads the figure when they change). */
  setCosmetics(cosmetics: AppliedCosmetics): void;
  /** Target rotation in degrees. The scene eases toward it. */
  setRotation(yawDeg: number, pitchDeg: number): void;
  /** Freeze the idle loop and render only on change. */
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

const DEG = Math.PI / 180;
// Figure height and placement: the ~1.80 m GLB fills ~60% of the stage height with its
// feet on the shadow disc, above the stage nameplate.
const LOOK_AT_Y = 0.84;
const CAMERA_POS = new THREE.Vector3(-0.92, 1.34, 6.6);

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 160);
    // Wide soft pool.
    const pool = ctx.createRadialGradient(128, 80, 6, 128, 80, 124);
    pool.addColorStop(0, "rgba(8, 4, 10, 0.72)");
    pool.addColorStop(0.42, "rgba(8, 4, 10, 0.42)");
    pool.addColorStop(0.75, "rgba(8, 4, 10, 0.12)");
    pool.addColorStop(1, "rgba(8, 4, 10, 0)");
    ctx.save();
    ctx.translate(128, 80);
    ctx.scale(1, 0.625);
    ctx.translate(-128, -80);
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(128, 80, 124, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Tight contact under the shoes.
    const contact = ctx.createRadialGradient(128, 86, 4, 128, 86, 58);
    contact.addColorStop(0, "rgba(6, 3, 8, 0.66)");
    contact.addColorStop(1, "rgba(6, 3, 8, 0)");
    ctx.fillStyle = contact;
    ctx.beginPath();
    ctx.ellipse(128, 86, 58, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createInspectScene(
  canvas: HTMLCanvasElement,
  politician: Politician,
  initialCosmetics: AppliedCosmetics | null = null,
): InspectSceneHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Same ACES filmic curve as the arena so the pick screen matches in-match lighting.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false;

  // Weapon-only RoomEnvironment PMREM map so the v2 gun steel reads on the stage too.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const weaponEnv = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  setWeaponEnvironment(weaponEnv);
  void preloadWeaponModels();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  camera.position.copy(CAMERA_POS);
  camera.lookAt(0, LOOK_AT_Y, 0);

  // Warm key from the front right, cool rim from behind to lift the silhouette off
  // the dark plum stage, soft fill to keep the suit readable.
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

  // Contact shadow disc grounds the figure on the transparent stage.
  const shadowTexture = makeContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.4, 1.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.92,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.004, 0.02);
  shadow.renderOrder = -1;
  scene.add(shadow);

  let rig: OperativeRig | null = null;
  let serial = 0;
  let inspectPrimary: WeaponId = "rifle";
  let inspectMelee: MeleeSkinId = "letter-opener";
  let currentPolitician: Politician = politician;
  let cosmetics: AppliedCosmetics = { ...DEFAULT_COSMETICS, ...(initialCosmetics ?? {}) };

  let targetYaw = 0;
  let targetPitch = 0;
  let yaw = 0;
  let pitch = 0;
  let time = 0;
  let reduced = false;
  let disposed = false;
  let visible = true;
  let raf = 0;
  let last = performance.now();

  const renderFrame = (): void => {
    if (rig) rig.updateInspect(yaw, pitch, time);
    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!reduced) time += dt;
    const rate = reduced ? 60 : 13;
    const k = reduced ? 1 : 1 - Math.exp(-rate * dt);
    yaw += (targetYaw - yaw) * k;
    pitch += (targetPitch - pitch) * k;
    if (Math.abs(targetYaw - yaw) < 1e-4) yaw = targetYaw;
    if (Math.abs(targetPitch - pitch) < 1e-4) pitch = targetPitch;
    renderFrame();
    if (!reduced && visible && !document.hidden) requestFrame();
  };

  const requestFrame = (): void => {
    if (disposed || raf) return;
    if (!visible || document.hidden) return;
    raf = requestAnimationFrame(frame);
  };

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (reduced) renderFrame();
    requestFrame();
  };

  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(canvas);

  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          visible = entries.some((entry) => entry.isIntersecting);
          if (visible) requestFrame();
        })
      : null;
  intersectionObserver?.observe(canvas);

  const onVisibility = (): void => {
    if (document.hidden && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      last = performance.now();
      requestFrame();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  // GLB only on this stage: the figure is empty for the few frames a new candidate's GLB is in flight.
  const showPolitician = (next: Politician): void => {
    if (disposed) return;
    currentPolitician = next;
    const mine = ++serial;
    const candidate = new OperativeRig(next, { fallback: false, cosmetics });
    void candidate.ready.then((status) => {
      if (disposed || mine !== serial) {
        candidate.dispose();
        return;
      }
      if (status !== "glb") {
        candidate.dispose();
        return;
      }
      if (rig) {
        scene.remove(rig.root);
        rig.dispose();
      }
      rig = candidate;
      rig.setInspectArsenal(inspectPrimary, inspectMelee);
      scene.add(rig.root);
      renderFrame();
    });
  };

  const handle: InspectSceneHandle = {
    setPolitician(next: Politician): void {
      if (disposed) return;
      showPolitician(next);
    },
    setLoadout(primary: WeaponId, melee: MeleeSkinId): void {
      if (disposed) return;
      inspectPrimary = primary;
      inspectMelee = melee;
      rig?.setInspectArsenal(primary, melee);
      if (reduced) renderFrame();
      else requestFrame();
    },
    setCosmetics(next: AppliedCosmetics): void {
      if (disposed) return;
      const same =
        cosmetics.weaponSkin?.id === next.weaponSkin?.id &&
        cosmetics.suit?.id === next.suit?.id &&
        cosmetics.tie === next.tie &&
        cosmetics.tieBase === next.tieBase &&
        cosmetics.hat === next.hat &&
        cosmetics.backBling === next.backBling;
      if (same) return;
      cosmetics = next;
      // Materials are patched per rig, so a changed look rebuilds the figure on the turntable.
      showPolitician(currentPolitician);
    },
    setRotation(yawDeg: number, pitchDeg: number): void {
      targetYaw = yawDeg * DEG;
      targetPitch = pitchDeg * DEG;
      if (reduced) {
        yaw = targetYaw;
        pitch = targetPitch;
        renderFrame();
      } else {
        requestFrame();
      }
    },
    setReducedMotion(next: boolean): void {
      reduced = next;
      if (reduced) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        yaw = targetYaw;
        pitch = targetPitch;
        renderFrame();
      } else {
        last = performance.now();
        requestFrame();
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      serial++;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (rig) {
        scene.remove(rig.root);
        rig.dispose();
        rig = null;
      }
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTexture.dispose();
      setWeaponEnvironment(null);
      weaponEnv.dispose();
      renderer.dispose();
    },
  };

  showPolitician(politician);
  resize();
  renderFrame();
  requestFrame();
  return handle;
}
