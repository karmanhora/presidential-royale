import * as THREE from "three";
import { FEEL, ultimateForPolitician } from "../feel";
import { clamp, lerp } from "../math";
import { specialForPolitician, type SpecialKind } from "../specials";
import { loadBannerProp } from "./cinematicAssets";

/**
 * Run 2.16: ultimate cinematic world effects (moved out of Renderer.ts).
 *
 * Owns every prop and texture the per-president ultimate shot shows in the scene: the
 * billboard sprite (one canvas texture per kind), the rally crown, the gold floor pool, the
 * Shrub banner prop (loaded lazily and animated on its baked hand track), the Byden campaign
 * locomotive, and the Orator sunburst with its expanding sound rings. The renderer keeps the
 * shot clock and camera; this class only reacts to `set(kind)`, `update(...)` and `hide()`.
 *
 *   rally  -> crown drop, HUGE! billboard, gold pool, confetti rain
 *   banner -> banner prop, star billboard, warm pool
 *   train  -> campaign locomotive crossing behind the player, headlight beam, ALL ABOARD!
 *   orator -> rotating sunburst, expanding sound rings, THE ORATOR billboard
 */

/** Generic effects the shot fires back through the renderer (confetti burst, shake, rain). */
export interface UltimateFxHooks {
  burst(x: number, y: number, z: number, dirY: number, count: number, knockout: boolean): void;
  shake(): void;
  rain(x: number, y: number, z: number, dt: number): void;
}

/** Per-president billboard for the ultimate cinematic (original procedural art). */
function makeCinematicBillboardTexture(text: string, accent: string, badge: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 768, 320);
    // Starburst badge with a bright edge.
    g.save();
    g.translate(384, 160);
    const spikes = 18;
    g.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 150 : 114;
      const x = Math.cos(a) * r * 1.55;
      const y = Math.sin(a) * r * 0.86;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = badge;
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = accent;
    g.stroke();
    g.restore();
    // Fit the text to the badge width.
    const label = text.toUpperCase();
    let size = 148;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    do {
      g.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`;
      if (g.measureText(label).width <= 620) break;
      size -= 6;
    } while (size > 46);
    g.lineWidth = Math.max(12, size * 0.16);
    g.strokeStyle = "#241423";
    g.strokeText(label, 384, 166);
    g.lineWidth = Math.max(5, size * 0.065);
    g.strokeStyle = "#fff6e4";
    g.strokeText(label, 384, 166);
    g.fillStyle = accent;
    g.fillText(label, 384, 166);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Rotating sunburst behind the Orator (and any future rays effect). */
function makeSunburstTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 512, 512);
    g.translate(256, 256);
    const rays = 18;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / rays * 0.46;
      const grad = g.createRadialGradient(0, 0, 16, 0, 0, 250);
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.35, accent);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, 250, a0, a1);
      g.closePath();
      g.fill();
    }
    const core = g.createRadialGradient(0, 0, 4, 0, 0, 110);
    core.addColorStop(0, "rgba(255,255,255,0.95)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, 110, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.center.set(0.5, 0.5);
  return texture;
}

/** Stylized campaign locomotive that barrels behind Byden during his ultimate. */
function createCinematicTrain(): THREE.Group {
  const group = new THREE.Group();
  group.name = "CinematicTrain";
  const navy = new THREE.MeshStandardMaterial({ color: 0x1c3a7c, roughness: 0.42, metalness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xd9b13b,
    roughness: 0.3,
    metalness: 0.7,
    emissive: 0x4a3400,
    emissiveIntensity: 0.45,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x161b2b, roughness: 0.6, metalness: 0.45 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.55 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff1b0, toneMapped: false });
  const beam = new THREE.MeshBasicMaterial({
    color: 0xffe49a,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  // Boiler along the Z axis (nose points -Z).
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.5, 20), navy);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 1.28, 0.1);
  group.add(boiler);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.66, 0.32, 20), gold);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.28, -1.2);
  group.add(nose);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 8, 24), gold);
  band.position.set(0, 1.28, 0.55);
  group.add(band);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 8, 24), cream);
  stripe.position.set(0, 1.28, -0.55);
  group.add(stripe);
  // Cab at the back.
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.55, 1.25), navy);
  cab.position.set(0, 1.72, 1.62);
  group.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 1.45), gold);
  cabRoof.position.set(0, 2.56, 1.62);
  group.add(cabRoof);
  for (const x of [-0.76, 0.76]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.55, 0.58), lamp);
    win.position.set(x, 2.0, 1.62);
    group.add(win);
  }
  // Smokestack.
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.62, 14), dark);
  stack.position.set(0, 2.16, -0.72);
  group.add(stack);
  const stackLip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.14, 14), gold);
  stackLip.position.set(0, 2.5, -0.72);
  group.add(stackLip);
  // Cowcatcher + headlight.
  const catcher = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.2, 1.0), gold);
  catcher.position.set(0, 0.5, -1.75);
  catcher.rotation.x = 0.55;
  group.add(catcher);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 3.1), dark);
  frame.position.set(0, 0.62, 0.2);
  group.add(frame);
  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 14), lamp);
  headlamp.rotation.x = Math.PI / 2;
  headlamp.position.set(0, 1.85, -1.18);
  group.add(headlamp);
  const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1.35, 5.2, 18, 1, true), beam);
  beamCone.rotation.x = -Math.PI / 2;
  beamCone.position.set(0, 1.55, -3.95);
  group.add(beamCone);
  // Wheels.
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 18);
  for (const x of [-0.74, 0.74]) {
    for (const z of [-0.72, 0.38, 1.48]) {
      const wheel = new THREE.Mesh(wheelGeo, dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.42, z);
      group.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 12), gold);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.42, z);
      group.add(hub);
    }
  }
  return group;
}

/** Soft gold floor glow for the cinematic pool under the player. */
function makeGoldGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 128, 8, 128, 128, 126);
    grad.addColorStop(0, "rgba(255,224,120,0.9)");
    grad.addColorStop(0.45, "rgba(255,190,60,0.38)");
    grad.addColorStop(1, "rgba(255,170,40,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function easeOutBack(k: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = k - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function easeOutBounce(k: number): number {
  if (k < 1 / 2.75) return 7.5625 * k * k;
  if (k < 2 / 2.75) {
    const u = k - 1.5 / 2.75;
    return 7.5625 * u * u + 0.75;
  }
  if (k < 2.5 / 2.75) {
    const u = k - 2.25 / 2.75;
    return 7.5625 * u * u + 0.9375;
  }
  const u = k - 2.625 / 2.75;
  return 7.5625 * u * u + 0.984375;
}

export class UltimateFx {
  private readonly scene: THREE.Scene;
  private readonly politicianId: string;
  private readonly camera: THREE.Camera;
  private readonly hooks: UltimateFxHooks;

  private readonly billboardTex: Record<string, THREE.CanvasTexture> = {};
  private crown: THREE.Group | null = null;
  private huge: THREE.Sprite | null = null;
  private glow: THREE.Mesh | null = null;
  private banner: THREE.Object3D | null = null;
  private bannerMixer: THREE.AnimationMixer | null = null;
  private bannerLoading = false;
  private train: THREE.Group | null = null;
  private raysPivot: THREE.Group | null = null;
  private rays: THREE.Mesh | null = null;
  private raysTex: THREE.CanvasTexture | null = null;
  private readonly rings: THREE.Mesh[] = [];
  private readonly ringMats: THREE.MeshBasicMaterial[] = [];

  private burstDone = false;
  private hitDone = false;
  /** True while a kind is set and any of its props have been shown. */
  private shown = false;
  private disposed = false;

  constructor(scene: THREE.Scene, politicianId: string, camera: THREE.Camera, hooks: UltimateFxHooks) {
    this.scene = scene;
    this.politicianId = politicianId;
    this.camera = camera;
    this.hooks = hooks;
  }

  /** Billboard texture for one president's shot (built once per kind). */
  private billboardTexture(kind: SpecialKind, text: string, accent: string): THREE.CanvasTexture {
    let tex = this.billboardTex[kind];
    if (!tex) {
      const badge =
        kind === "rally" ? "#c41e2a" : kind === "banner" ? "#9c1f28" : kind === "train" ? "#163a78" : "#1a2b63";
      tex = makeCinematicBillboardTexture(text, accent, badge);
      this.billboardTex[kind] = tex;
    }
    return tex;
  }

  /** Start (kind) or stop (null) the props for one president's shot. */
  set(kind: SpecialKind | null): void {
    this.burstDone = false;
    this.hitDone = false;
    if (kind === null) {
      this.hide();
      return;
    }
    this.ensureFx();
    this.hide();
    const cfg = ultimateForPolitician(this.politicianId);
    if (this.huge) {
      const mat = this.huge.material as THREE.SpriteMaterial;
      mat.map = this.billboardTexture(kind, cfg.billboard, cfg.accent);
      mat.needsUpdate = true;
    }
    if (kind === "banner") this.ensureBannerProp();
    this.shown = true;
  }

  /** Every prop starts hidden; each kind reveals only its own. Cheap when nothing is shown. */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    if (this.crown) this.crown.visible = false;
    if (this.huge) this.huge.visible = false;
    if (this.glow) this.glow.visible = false;
    if (this.banner) this.banner.visible = false;
    if (this.train) this.train.visible = false;
    if (this.raysPivot) this.raysPivot.visible = false;
    for (const ring of this.rings) ring.visible = false;
  }

  /** Build the cinematic props once: crown, billboard, floor pool, banner loader, train, rays, rings. */
  private ensureFx(): void {
    if (this.crown) return;
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffcf3f,
      roughness: 0.3,
      metalness: 0.6,
      emissive: 0x7a5200,
      emissiveIntensity: 0.4,
      side: THREE.DoubleSide,
    });
    const gem = new THREE.MeshStandardMaterial({ color: 0xc41e2a, roughness: 0.3, emissive: 0x5a0a10, emissiveIntensity: 0.5 });
    const crown = new THREE.Group();
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.285, 0.15, 22, 1, true), gold);
    band.position.y = 0.075;
    crown.add(band);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.022, 8, 24), gold);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.15;
    crown.add(rim);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const px = Math.cos(a) * 0.255;
      const pz = Math.sin(a) * 0.255;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 8), gold);
      point.position.set(px, 0.26, pz);
      crown.add(point);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gold);
      tip.position.set(px, 0.38, pz);
      crown.add(tip);
      const ja = a + Math.PI / 5;
      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gem);
      jewel.position.set(Math.cos(ja) * 0.28, 0.085, Math.sin(ja) * 0.28);
      crown.add(jewel);
    }
    // Fit the crown to the original 1.8 m head (Run 2.13 sized it for the 1.5x head).
    crown.scale.setScalar(0.68);
    crown.visible = false;
    this.scene.add(crown);
    this.crown = crown;

    const cfg = ultimateForPolitician(this.politicianId);
    const initialKind = specialForPolitician(this.politicianId).kind;
    const hugeMat = new THREE.SpriteMaterial({
      map: this.billboardTexture(initialKind, cfg.billboard, cfg.accent),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });

    const huge = new THREE.Sprite(hugeMat);
    huge.visible = false;
    huge.renderOrder = 8;
    this.scene.add(huge);
    this.huge = huge;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({
        map: makeGoldGlowTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.06;
    glow.renderOrder = 1;
    glow.visible = false;
    this.scene.add(glow);
    this.glow = glow;

    // Byden: stylized campaign locomotive (drives across behind the player).
    this.train = createCinematicTrain();
    this.train.visible = false;
    this.scene.add(this.train);

    // Orator: rotating sunburst behind the player, plus three expanding sound rings.
    this.raysTex = makeSunburstTexture("rgba(255, 219, 130, 0.82)");
    this.raysPivot = new THREE.Group();
    const rays = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 3.7),
      new THREE.MeshBasicMaterial({
        map: this.raysTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    rays.visible = false;
    this.rays = rays;
    this.raysPivot.add(rays);
    this.raysPivot.visible = false;
    this.scene.add(this.raysPivot);
    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 48);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffe08a : 0x9fc4ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.visible = false;
      this.scene.add(ring);
      this.rings.push(ring);
      this.ringMats.push(mat);
    }
  }

  /** Shrub's banner prop loads lazily on his first ultimate and stays cached on the scene. */
  private ensureBannerProp(): void {
    if (this.banner || this.bannerLoading) return;
    this.bannerLoading = true;
    void loadBannerProp()
      .then(({ root, animations }) => {
        if (this.disposed) return;
        root.visible = false;
        this.scene.add(root);
        const mixer = new THREE.AnimationMixer(root);
        const clip = animations.find((c) => c.name === "ult_shrub_banner") ?? animations[0];
        if (clip) {
          const action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.play();
        }
        this.bannerMixer = mixer;
        this.banner = root;
      })
      .catch((error) => console.warn("Ultimate banner prop failed to load.", error));
  }

  /**
   * One frame of the ultimate shot: fires the opening burst and the hit beat once, adds the
   * rally confetti rain, and animates the props for the shot clock `clock` (seconds since
   * set(kind)).
   */
  update(kind: SpecialKind, clock: number, px: number, py: number, pz: number, renderYaw: number, frameDt: number): void {
    // Opening burst as the shot cuts in.
    if (!this.burstDone) {
      this.burstDone = true;
      this.hooks.burst(px, py + 1.5, pz, 1.35, 84, true);
    }
    // Hit beat: camera kick, a second burst of team confetti and rain for the rally.
    if (!this.hitDone && clock >= FEEL.ultimate.hitAt) {
      this.hitDone = true;
      this.hooks.shake();
      if (kind === "rally" || kind === "banner") this.hooks.burst(px, py + 2.1, pz, 1.1, 46, false);
    }
    if (kind === "rally") this.hooks.rain(px, py, pz, frameDt * 1.6);

    const t = clock;
    const b = FEEL.ultimate.billboard;
    if (!this.huge || !this.glow) return;
    const rx = Math.cos(renderYaw);
    const rz = -Math.sin(renderYaw);
    const fx = -Math.sin(renderYaw);
    const fz = -Math.cos(renderYaw);
    // Billboard placement is camera-relative (screen right of the caster, a touch behind) so it
    // stays inside the frame at every orbit angle and focal length.
    let cfx = px - this.camera.position.x;
    let cfz = pz - this.camera.position.z;
    const cfl = Math.hypot(cfx, cfz) || 1;
    cfx /= cfl;
    cfz /= cfl;
    const crx = -cfz;
    const crz = cfx;

    // Billboard pop (texture was set in set() for this kind).
    const popK = clamp((t - b.delay) / b.popSeconds, 0, 1);
    this.huge.visible = popK > 0 && t < FEEL.ultimate.seconds - 0.05;
    if (popK > 0) {
      const s = easeOutBack(popK);
      this.huge.position.set(
        px + crx * b.sideX - cfx * b.back,
        py + b.height + Math.sin(t * 3.4) * 0.04,
        pz + crz * b.sideX - cfz * b.back,
      );
      this.huge.scale.set(b.width * s, b.width * 0.42 * s, 1);
      (this.huge.material as THREE.SpriteMaterial).rotation = Math.sin(t * 2.6) * 0.055;
    }

    // Floor pool under the caster, tinted per president.
    const glowColor = kind === "rally" ? 0xffcf3f : kind === "banner" ? 0xffd9a0 : kind === "train" ? 0x7fa8ff : 0xa9c8ff;
    const glowOpacity = kind === "rally" ? 0.75 : kind === "orator" ? 0.66 : 0.58;
    const glowMat = this.glow.material as THREE.MeshBasicMaterial;
    glowMat.color.setHex(glowColor);
    this.glow.visible = true;
    this.glow.position.set(px, py + 0.06, pz);
    const pulse = 1 + Math.sin(t * 6.5) * 0.06;
    this.glow.scale.set(pulse, pulse, 1);
    glowMat.opacity = glowOpacity * clamp(t / 0.3, 0, 1);

    // 1) Rally King: crown drop over the head.
    if (kind === "rally" && this.crown) {
      const crownK = clamp(t / 0.85, 0, 1);
      const drop = 1 - easeOutBounce(crownK);
      this.crown.visible = true;
      this.crown.position.set(
        px,
        py + 1.79 + drop * 1.6 + (crownK >= 1 ? Math.sin(t * 3.1) * 0.012 : 0),
        pz,
      );
      this.crown.rotation.y = renderYaw + (1 - crownK) * 2.2;
      this.crown.rotation.z = (1 - crownK) * 0.35 * Math.sin(t * 7);
    } else if (this.crown) {
      this.crown.visible = false;
    }

    // 2) Mission Accomplished: banner prop follows the hands through its baked clip.
    if (kind === "banner" && this.banner) {
      this.banner.visible = t < 2.95;
      this.banner.position.set(px, py, pz);
      this.banner.rotation.set(0, renderYaw, 0);
      this.bannerMixer?.setTime(clamp(t, 0, FEEL.ultimate.seconds));
    } else if (this.banner) {
      this.banner.visible = false;
    }

    // 3) Amtrak Joel: locomotive crosses behind the player from right to left.
    if (kind === "train" && this.train) {
      const p = clamp(t / 2.55, 0, 1);
      const lx = lerp(9.6, -9.6, p);
      const lz = 2.3;
      const bounce = Math.abs(Math.sin(t * 11)) * 0.035;
      this.train.visible = t < 2.88;
      this.train.position.set(px + rx * lx - fx * lz, py + bounce, pz + rz * lx - fz * lz);
      this.train.rotation.set(0, renderYaw + Math.PI / 2, Math.sin(t * 8) * 0.012);
      this.train.scale.setScalar(0.84);
    } else if (this.train) {
      this.train.visible = false;
    }

    // 4) The Orator: sunburst + expanding sound rings around the speaker.
    if (kind === "orator" && this.raysPivot && this.rays) {
      const pivot = this.raysPivot;
      pivot.visible = true;
      pivot.position.set(px - fx * 1.5, py + 1.55, pz - fz * 1.5);
      pivot.lookAt(this.camera.position.x, pivot.position.y, this.camera.position.z);
      const raysMat = this.rays.material as THREE.MeshBasicMaterial;
      if (this.raysTex) this.raysTex.rotation = t * 0.32;
      raysMat.opacity = 0.8 * clamp(t / 0.25, 0, 1);
      const rs = 1 + Math.sin(t * 5.2) * 0.05;
      this.rays.scale.set(rs, rs, 1);
      for (let i = 0; i < this.rings.length; i++) {
        const ring = this.rings[i];
        const age = t - (0.28 + i * 0.42);
        const life = 1.15;
        if (age < 0 || age > life) {
          ring.visible = false;
          continue;
        }
        const k = age / life;
        ring.visible = true;
        const s = 0.55 + k * 5.4;
        ring.scale.set(s, s, 1);
        ring.position.set(px + fx * 0.55, py + 1.34, pz + fz * 0.55);
        ring.lookAt(this.camera.position);
        this.ringMats[i].opacity = 0.7 * (1 - k) * (1 - k);
      }
    } else {
      if (this.raysPivot) this.raysPivot.visible = false;
      for (const ring of this.rings) ring.visible = false;
    }
  }

  /** The renderer is disposing: stop the lazy banner prop from touching the scene. */
  dispose(): void {
    this.disposed = true;
  }
}
