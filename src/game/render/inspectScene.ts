import * as THREE from "three";
import type { Politician } from "../../data/roster";
import { OperativeRig } from "./operative";

/**
 * Loadout inspect preview: renders the real in-game operative into a transparent
 * canvas. Loaded lazily (dynamic import) so Three.js stays out of the entry chunk.
 */

export interface InspectSceneHandle {
  /** Swap the figure when the player picks another candidate. */
  setPolitician(politician: Politician): void;
  /** Target rotation in degrees. The scene eases toward it. */
  setRotation(yawDeg: number, pitchDeg: number): void;
  /** Freeze the idle breathing loop and render only on change. */
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

const DEG = Math.PI / 180;
// Figure height and placement: 1.85 m figure fills ~60% of the stage height with its
// feet on the shadow disc, above the stage nameplate.
const LOOK_AT_Y = 0.78;
const CAMERA_POS = new THREE.Vector3(-0.92, 1.3, 6.76);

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
): InspectSceneHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  camera.position.copy(CAMERA_POS);
  camera.lookAt(0, LOOK_AT_Y, 0);

  // Warm key from the front right, cool rim from behind to lift the silhouette off
  // the dark plum stage, soft fill to keep the suit readable.
  const hemi = new THREE.HemisphereLight(0xdcdcf5, 0x3b2733, 1.2);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe1b8, 2.55);
  key.position.set(2.7, 3.5, 3.7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb8ff, 2.6);
  rim.position.set(-2.9, 2.6, -3.3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff0dc, 0.55);
  fill.position.set(-3.0, 1.3, 2.5);
  scene.add(fill);

  // Contact shadow disc grounds the figure on the transparent stage.
  const shadowTexture = makeContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.5, 1.56);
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

  let rig = new OperativeRig(politician);
  rig.nameplate.visible = false;
  scene.add(rig.root);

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
    rig.updateInspect(yaw, pitch, time);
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

  const handle: InspectSceneHandle = {
    setPolitician(next: Politician): void {
      if (disposed) return;
      scene.remove(rig.root);
      rig.dispose();
      rig = new OperativeRig(next);
      rig.nameplate.visible = false;
      scene.add(rig.root);
      resize();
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
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      scene.remove(rig.root);
      rig.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTexture.dispose();
      renderer.dispose();
    },
  };

  resize();
  renderFrame();
  requestFrame();
  return handle;
}
