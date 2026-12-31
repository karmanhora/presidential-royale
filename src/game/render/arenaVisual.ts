import * as THREE from "three";
import type { GameMap } from "../maps/types";
import { buildArenaGeometries } from "./buildArena";
import { MAPLE_PACK_BUCKETS } from "./arenaPack";
import { createArenaTextures, type ArenaTextureKey, type ArenaTextures } from "./arenaTextures";
import { packMaterial, type PackSet } from "./packTextures";

/**
 * Maple Heights static arena visual: one group of merged meshes (opaque, gloss, textured,
 * signs, decals, light pools and cones, glow, TV screens, mist, rings). Shared by the live
 * arena renderer and the match intro.
 */
interface MapleArenaVisual {
  group: THREE.Group;
  tvMaterial: THREE.MeshBasicMaterial;
  mistMesh: THREE.Mesh | null;
}

/** A detached arena visual for the match intro's sky and landing shots. */
export interface ArenaVisual {
  group: THREE.Group;
  /** Free what this visual owns. A cloned GLB world borrows everything from the live map. */
  dispose(): void;
}

/**
 * Build the selected map's static arena for the intro. A GLB world (Capitol Hill Plaza,
 * Redacted Island) is cloned from the loaded map and shares its geometry and materials, which
 * the live arena keeps using; a Maple Heights arena is built fresh and owns its resources.
 */
export function createArenaVisual(map: GameMap): ArenaVisual {
  const group = new THREE.Group();
  group.name = "IntroArena";
  if (map.world.kind === "gltf") {
    group.add(map.world.scene.clone(true));
    return { group, dispose: () => undefined };
  }
  const textures = createArenaTextures();
  const maple = buildMapleArenaVisual(textures, map.pack);
  group.add(maple.group);
  return {
    group,
    dispose: () => {
      maple.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      });
      textures.dispose();
    },
  };
}

export function buildMapleArenaVisual(textures: ArenaTextures, pack?: PackSet): MapleArenaVisual {
  const arena = buildArenaGeometries(pack);
  const group = new THREE.Group();
  group.name = "MapleHeightsArena";

  const arenaMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const arenaMesh = new THREE.Mesh(arena.opaque, arenaMaterial);
  arenaMesh.castShadow = true;
  arenaMesh.receiveShadow = true;
  arenaMesh.matrixAutoUpdate = false;
  group.add(arenaMesh);

  // Glossy vehicle paint, chrome bumpers and car glass.
  if (arena.gloss) {
    const glossMesh = new THREE.Mesh(
      arena.gloss,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.18 }),
    );
    glossMesh.castShadow = true;
    glossMesh.receiveShadow = true;
    glossMesh.matrixAutoUpdate = false;
    group.add(glossMesh);
  }

  // Textured, vertex-tinted buckets: PBR with canvas colour, normal and roughness maps. Buckets
  // with a loaded Fab pack surface use its basecolor, normal, roughness and AO maps instead.
  for (const key of Object.keys(arena.textured) as ArenaTextureKey[]) {
    const geometry = arena.textured[key];
    if (!geometry) continue;
    const bucket = MAPLE_PACK_BUCKETS[key];
    const surface = bucket ? pack?.[bucket.pack] : undefined;
    const material = surface
      ? packMaterial(surface, { vertexColors: true })
      : new THREE.MeshStandardMaterial({
          map: textures.tiles[key],
          normalMap: textures.normal[key],
          normalScale: new THREE.Vector2(textures.normalScale[key], textures.normalScale[key]),
          roughnessMap: textures.rough[key],
          roughness: 1,
          metalness: 0,
          vertexColors: true,
        });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // Printed signs (yard signs, ballot boxes, bus and van liveries, roof access).
  if (arena.signs) {
    const signMesh = new THREE.Mesh(
      arena.signs,
      new THREE.MeshBasicMaterial({ map: textures.signAtlas, toneMapped: false }),
    );
    signMesh.matrixAutoUpdate = false;
    group.add(signMesh);
  }

  // Soft contact shadows under vehicles and large props.
  if (arena.decals) {
    const decalMesh = new THREE.Mesh(
      arena.decals,
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        color: 0x160f1c,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    decalMesh.matrixAutoUpdate = false;
    decalMesh.renderOrder = 1;
    group.add(decalMesh);
  }

  // Warm light pools on the ground beneath street lamps.
  if (arena.pools) {
    const poolMesh = new THREE.Mesh(
      arena.pools,
      new THREE.MeshBasicMaterial({
        map: textures.lightPool,
        color: new THREE.Color().setRGB(1.35, 0.85, 0.5),
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    poolMesh.matrixAutoUpdate = false;
    poolMesh.renderOrder = 1;
    group.add(poolMesh);
  }

  // Translucent light cones under street lamps (one additive draw call).
  if (arena.cones) {
    const coneMesh = new THREE.Mesh(
      arena.cones,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.075,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    );
    coneMesh.matrixAutoUpdate = false;
    coneMesh.renderOrder = 2;
    group.add(coneMesh);
  }

  // Lit windows, lamp heads, lanterns: warm HDR values so ACES rolls them off and
  // the bloom threshold picks them up without lighting up walls.
  const glowMesh = new THREE.Mesh(
    arena.glow,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: false,
      toneMapped: false,
      color: new THREE.Color().setRGB(1.42, 1.27, 1.1),
    }),
  );
  glowMesh.matrixAutoUpdate = false;
  group.add(glowMesh);

  // Flickering blue TV windows (animated colour in the live renderer).
  const tvMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  if (arena.tv) {
    const tvMesh = new THREE.Mesh(arena.tv, tvMaterial);
    tvMesh.matrixAutoUpdate = false;
    group.add(tvMesh);
  }

  // Street-level mist sheets (High preset): additive, cheap, one draw call.
  let mistMesh: THREE.Mesh | null = null;
  if (arena.mists) {
    mistMesh = new THREE.Mesh(
      arena.mists,
      new THREE.MeshBasicMaterial({
        map: textures.mist,
        color: 0xb78ac6,
        transparent: true,
        opacity: 0.17,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    mistMesh.matrixAutoUpdate = false;
    mistMesh.renderOrder = 2;
    mistMesh.visible = false;
    group.add(mistMesh);
  }

  // District capture rings: pushed over the bloom threshold so zones glow.
  const ringsMesh = new THREE.Mesh(
    arena.rings,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      color: new THREE.Color().setRGB(1.85, 1.85, 1.85),
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  ringsMesh.matrixAutoUpdate = false;
  ringsMesh.renderOrder = 3;
  group.add(ringsMesh);

  return { group, tvMaterial, mistMesh };
}
