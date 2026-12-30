import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { POLITICIANS, type Team } from "../../data/roster";
import { loadOperativeTemplate } from "./glbLoader";
import planeInteriorUrl from "../../assets/models/plane_interior.glb?url";
import planeExteriorUrl from "../../assets/models/plane_exterior.glb?url";
import propParachuteUrl from "../../assets/models/prop_parachute.glb?url";
import propBannerUrl from "../../assets/models/prop_banner.glb?url";

/**
 * Run 2.14 shared cinematic assets: the presidential plane interior / exterior, the team
 * parachute canopy and Shrub's banner prop. Loaded once, cached for the session, and shared by
 * the match intro and the ultimate cinematics. Every caller gets its own clone (materials and
 * the canopy vertex colours are safe to touch per instance).
 */

interface PropTemplate {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

let loader: GLTFLoader | null = null;
function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

const propCache = new Map<string, Promise<PropTemplate>>();

function loadProp(url: string): Promise<PropTemplate> {
  let pending = propCache.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then((buffer) => gltfLoader().parseAsync(buffer, ""))
      .then((gltf) => ({ scene: gltf.scene, animations: gltf.animations }));
    propCache.set(url, pending);
    pending.catch(() => {
      if (propCache.get(url) === pending) propCache.delete(url);
    });
  }
  return pending;
}

/** Fresh clone of a cached prop scene (geometries shared, materials cloned per clone). */
function cloneProp(template: PropTemplate): { root: THREE.Object3D; animations: THREE.AnimationClip[] } {
  const root = template.scene.clone(true);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => m.clone());
    else if (mesh.material) mesh.material = mesh.material.clone();
    mesh.frustumCulled = false;
  });
  return { root, animations: template.animations.map((clip) => clip.clone()) };
}

export async function loadPlaneInterior(): Promise<THREE.Object3D> {
  return cloneProp(await loadProp(planeInteriorUrl)).root;
}

export async function loadPlaneExterior(): Promise<THREE.Object3D> {
  return cloneProp(await loadProp(planeExteriorUrl)).root;
}

/** Shrub's banner prop with its baked hand-track animation (`ult_shrub_banner`). */
export async function loadBannerProp(): Promise<{ root: THREE.Object3D; animations: THREE.AnimationClip[] }> {
  return cloneProp(await loadProp(propBannerUrl));
}

const TEAM_CANOPY: Record<Team, THREE.Color> = {
  red: new THREE.Color("#c2262e"),
  blue: new THREE.Color("#2457c5"),
};

/**
 * Team-coloured parachute canopy. The shared prop ships with a red and a blue stripe ring;
 * each instance keeps only its team's stripe and repaints the dark navy canopy panels in the
 * team colour so the two squads are readable from the ground and from the chase camera.
 */
export async function loadParachuteProp(team: Team): Promise<THREE.Object3D> {
  const { root } = cloneProp(await loadProp(propParachuteUrl));
  const red = root.getObjectByName("Stripe_Red");
  const blue = root.getObjectByName("Stripe_Blue");
  if (red) red.visible = team === "red";
  if (blue) blue.visible = team === "blue";

  const canopy = root.getObjectByName("Canopy") as THREE.Mesh | undefined;
  if (canopy && canopy.isMesh) {
    canopy.geometry = canopy.geometry.clone();
    const colors = canopy.geometry.getAttribute("color");
    if (colors) {
      const teamColor = TEAM_CANOPY[team];
      // Vertex colours in the prop are linear: navy panels are blue-dominant and dark, while
      // cream and gold panels are warm. Repaint only the blue-dominant panels.
      for (let i = 0; i < colors.count; i++) {
        const cr = colors.getX(i);
        const cg = colors.getY(i);
        const cb = colors.getZ(i);
        if (cb > cr * 1.25 && cb > cg * 1.1 && cr + cg + cb < 0.55) {
          colors.setXYZ(i, teamColor.r, teamColor.g, teamColor.b);
        }
      }
      colors.needsUpdate = true;
    }
    const mat = canopy.material;
    if (mat && !Array.isArray(mat)) {
      (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      (mat as THREE.MeshStandardMaterial).roughness = 0.82;
    }
  }
  return root;
}

let preloadPromise: Promise<void> | null = null;
let preloadDone = false;

/**
 * Warm every asset the match intro needs: the plane interior (first frame), then the exterior,
 * parabolic canopy, banner prop and all four operative templates (which now carry the story
 * and ultimate clips). The intro clock waits for this promise, so the suite never opens empty.
 */
export function preloadCinematicAssets(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all([
      loadPlaneInterior(),
      loadPlaneExterior(),
      loadParachuteProp("red"),
      loadBannerProp(),
      ...POLITICIANS.map((politician) => loadOperativeTemplate(politician)),
    ])
      .then(() => {
        preloadDone = true;
      })
      .catch((error) => {
        console.warn("Cinematic assets failed to preload.", error);
        preloadDone = true;
      });
  }
  return preloadPromise;
}

export function cinematicAssetsReady(): boolean {
  return preloadDone;
}
