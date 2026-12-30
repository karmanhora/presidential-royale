import * as THREE from "three";
import { getPolitician } from "../../data/roster";
import { instantiateOperative, loadOperativeTemplate } from "./glbLoader";
import { installBobbleheadGrump } from "./bobbleheadGrump";

/**
 * Studio stage for the Ronald Grump bobblehead test model. Used only by `bobblehead.html`.
 * Front, side and three-quarter views are rendered from the same scene by turning the model.
 */

export type StudioView = "front" | "side" | "threequarter" | "back";

export interface StudioMetrics {
  totalHeight: number;
  headHeight: number;
  headFraction: number;
  headOnlyFraction: number;
  width: number;
  footY: number;
}

export interface ClipDiagnostic {
  name: string;
  duration: number;
  minY: number;
  maxY: number;
  worstTime: number;
}

export interface StudioHandle {
  ready: Promise<StudioMetrics>;
  setView(view: StudioView): void;
  setPose(name: string): void;
  setTime(seconds: number): void;
  getMetrics(): StudioMetrics | null;
  diagnose(): ClipDiagnostic[];
  dispose(): void;
}

const VIEW_YAW: Record<StudioView, number> = {
  front: 0,
  side: Math.PI / 2,
  threequarter: -0.62,
  back: Math.PI,
};

export function createBobbleStudioScene(canvas: HTMLCanvasElement): StudioHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0xefe5d5, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xefe5d5);
  scene.fog = new THREE.Fog(0xefe5d5, 8.5, 16);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 40);

  // Soft studio light: warm key from front-left, cool rim from back-right, gentle fill.
  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x8a7466, 1.05);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dd, 2.5);
  key.position.set(-2.6, 4.2, 4.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -1.8;
  key.shadow.camera.right = 1.8;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -0.6;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 1.9);
  rim.position.set(2.8, 3.2, -3.4);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe9d2, 0.55);
  fill.position.set(3.0, 1.4, 3.0);
  scene.add(fill);

  // Studio floor and a soft round plinth.
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 48),
    new THREE.MeshStandardMaterial({ color: 0xe9dfcf, roughness: 0.96, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.02, 1.06, 0.07, 64),
    new THREE.MeshStandardMaterial({ color: 0xd9c9b1, roughness: 0.88, metalness: 0 }),
  );
  plinth.position.y = -0.035;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  scene.add(plinth);
  // Thin accent ring on the plinth edge in the game's red.
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.03, 0.014, 10, 80),
    new THREE.MeshStandardMaterial({ color: 0xb3232a, roughness: 0.7, metalness: 0 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.004;
  scene.add(ring);

  const model = new THREE.Group();
  scene.add(model);

  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let currentAction: THREE.AnimationAction | null = null;
  let currentPose = "rest";
  const restPose: Array<{ bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }> = [];
  const bobbleMeshes: THREE.Mesh[] = [];
  let frozenTime = 0.9;
  let view: StudioView = "threequarter";
  let yaw = VIEW_YAW.threequarter;
  let targetYaw = yaw;
  let metrics: StudioMetrics | null = null;
  let disposed = false;
  let raf = 0;
  let last = performance.now();

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(canvas);

  const renderFrame = (): void => {
    if (!mixer) return;
    if (currentPose === "rest") {
      // Collectible display stance: the bobblehead rest pose, with no clip applied.
      if (currentAction) {
        currentAction.stop();
        currentAction = null;
      }
      mixer.stopAllAction();
      for (const entry of restPose) {
        entry.bone.position.copy(entry.position);
        entry.bone.quaternion.copy(entry.quaternion);
        entry.bone.scale.copy(entry.scale);
      }
    } else {
      const clip = actions.get(currentPose) ?? actions.get("idle");
      if (clip) {
        if (currentAction && currentAction !== clip) currentAction.stop();
        currentAction = clip;
        clip.enabled = true;
        clip.setEffectiveWeight(1);
        clip.play();
        mixer.setTime(frozenTime);
      }
    }
    model.rotation.y = Math.PI + yaw;
    // Three-quarter sits slightly higher; the front and side stay at eye level.
    const elev = view === "threequarter" ? 0.17 : 0.02;
    camera.position.set(0, 0.96 + elev, 4.72);
    camera.lookAt(0, 0.83 + elev * 0.3, 0);
    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    yaw += (targetYaw - yaw) * (1 - Math.exp(-12 * dt));
    renderFrame();
    raf = requestAnimationFrame(frame);
  };

  const ready = (async (): Promise<StudioMetrics> => {
    const politician = getPolitician("ronald-grump");
    const template = await loadOperativeTemplate(politician);
    const { scene: gltfScene, animations } = instantiateOperative(template);
    const installed = installBobbleheadGrump(gltfScene, animations);
    metrics = installed.metrics;
    gltfScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      if (mesh.name.startsWith("Bobble")) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bobbleMeshes.push(mesh);
      }
    });
    gltfScene.traverse((obj) => {
      if (!(obj as THREE.Bone).isBone) return;
      const bone = obj as THREE.Bone;
      restPose.push({
        bone,
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      });
    });
    model.add(gltfScene);
    mixer = new THREE.AnimationMixer(gltfScene);
    for (const clip of installed.animations) {
      const action = mixer.clipAction(clip);
      action.enabled = true;
      actions.set(clip.name, action);
    }
    const idle = actions.get("idle");
    if (idle) {
      currentAction = idle;
      currentAction.play();
      mixer.setTime(frozenTime);
    }
    renderFrame();
    if (typeof window !== "undefined") {
      (window as unknown as { __BOBBLE_STUDIO_READY__?: boolean }).__BOBBLE_STUDIO_READY__ = true;
    }
    return installed.metrics;
  })();

  resize();
  raf = requestAnimationFrame(frame);

  return {
    ready,
    setView(next: StudioView): void {
      view = next;
      targetYaw = VIEW_YAW[next];
      yaw = targetYaw;
      renderFrame();
    },
    setPose(name: string): void {
      if (name !== "rest" && !actions.has(name)) return;
      currentPose = name;
      renderFrame();
    },
    setTime(seconds: number): void {
      frozenTime = seconds;
      renderFrame();
    },
    getMetrics(): StudioMetrics | null {
      return metrics;
    },
    diagnose(): ClipDiagnostic[] {
      if (!mixer || bobbleMeshes.length === 0) return [];
      const savePose = currentPose;
      const saveTime = frozenTime;
      const results: ClipDiagnostic[] = [];
      const box = new THREE.Box3();
      mixer.stopAllAction();
      for (const [name, action] of actions) {
        const dur = Math.max(0.05, action.getClip().duration);
        const frames = 16;
        let minY = Infinity;
        let maxY = -Infinity;
        let worstTime = 0;
        action.reset();
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.play();
        for (let i = 0; i <= frames; i++) {
          const tt = (dur * i) / frames;
          mixer.setTime(tt);
          model.updateMatrixWorld(true);
          let frameMin = Infinity;
          let frameMax = -Infinity;
          for (const mesh of bobbleMeshes) {
            const skinned = mesh as THREE.SkinnedMesh;
            if (skinned.skeleton) skinned.skeleton.update();
            box.setFromObject(mesh, true);
            frameMin = Math.min(frameMin, box.min.y);
            frameMax = Math.max(frameMax, box.max.y);
          }
          if (frameMin < minY) {
            minY = frameMin;
            worstTime = tt;
          }
          if (frameMax > maxY) maxY = frameMax;
        }
        action.stop();
        results.push({
          name,
          duration: +dur.toFixed(2),
          minY: +minY.toFixed(3),
          maxY: +maxY.toFixed(3),
          worstTime: +worstTime.toFixed(2),
        });
      }
      currentPose = savePose;
      frozenTime = saveTime;
      renderFrame();
      return results;
    },
    dispose(): void {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      renderer.dispose();
    },
  };
}
