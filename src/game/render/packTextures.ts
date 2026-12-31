import * as THREE from "three";

/**
 * Web-ready Fab texture pack loader (public/textures/, see public/textures/README.md).
 *
 * Four materials only: asphalt, concrete, red_brick, sand. Basecolor is sRGB; normal, roughness
 * and ambient occlusion are linear. Textures are shared per material and never cloned: every
 * surface generates its UVs already scaled to metres, so no texture repeat is changed at runtime.
 * Each material is fetched once per page load; arenaPack.ts decides which maps load which.
 */

export type PackMaterial = "asphalt" | "concrete" | "red_brick" | "sand";

/** One loaded pack material: sRGB basecolor plus linear normal, roughness and AO maps. */
export interface PackSurface {
  material: PackMaterial;
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
  /** Normal map strength (pack guidance: 0.5–0.8, stays gentle for the cartoon look). */
  normalScale: number;
}

/** What a map loaded from the pack (empty when the files are missing, so the game falls back). */
export type PackSet = Partial<Record<PackMaterial, PackSurface>>;

/** Metres covered by one repeat of each tile (pack README: asphalt 6–8 m, concrete 4–6 m, sand 8–10 m, brick course ≈ 8 cm). */
export const PACK_TILE_METRES: Record<PackMaterial, number> = {
  asphalt: 7,
  concrete: 5,
  red_brick: 1.05,
  sand: 9,
};

/** Normal map strength per material (all within the pack's 0.5–0.8 band). */
export const PACK_NORMAL_SCALE: Record<PackMaterial, number> = {
  asphalt: 0.7,
  concrete: 0.6,
  red_brick: 0.75,
  sand: 0.5,
};

const PACK_ROOT = "textures";
const FILES = { map: "basecolor.webp", normalMap: "normal.webp", roughnessMap: "roughness.webp", aoMap: "ao.webp" } as const;

const loaded: THREE.Texture[] = [];
let maxAnisotropy = 8;
let loader: THREE.TextureLoader | null = null;

function loadTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  loader ??= new THREE.TextureLoader();
  return new Promise((resolve, reject) => {
    loader!.load(
      url,
      (texture) => {
        texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = maxAnisotropy;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        loaded.push(texture);
        resolve(texture);
      },
      undefined,
      () => reject(new Error(`Could not load pack texture ${url}`)),
    );
  });
}

async function loadSurface(material: PackMaterial): Promise<PackSurface | null> {
  try {
    const base = `${PACK_ROOT}/${material}/`;
    const [map, normalMap, roughnessMap, aoMap] = await Promise.all([
      loadTexture(base + FILES.map, true),
      loadTexture(base + FILES.normalMap, false),
      loadTexture(base + FILES.roughnessMap, false),
      loadTexture(base + FILES.aoMap, false),
    ]);
    // aoMap reads UV channel 0 explicitly (the same world-space UVs as every other map).
    aoMap.channel = 0;
    return { material, map, normalMap, roughnessMap, aoMap, normalScale: PACK_NORMAL_SCALE[material] };
  } catch {
    // A missing or broken file leaves this material out; callers keep the canvas or flat look.
    return null;
  }
}

const byMaterial = new Map<PackMaterial, Promise<PackSurface | null>>();

function surfaceFor(material: PackMaterial): Promise<PackSurface | null> {
  let pending = byMaterial.get(material);
  if (!pending) {
    pending = loadSurface(material);
    byMaterial.set(material, pending);
  }
  return pending;
}

/** Load (or reuse) the given pack materials: each material is fetched once. Never rejects. */
export async function loadPackFor(materials: readonly PackMaterial[]): Promise<PackSet> {
  const surfaces = await Promise.all(materials.map((material) => surfaceFor(material)));
  const set: PackSet = {};
  for (const surface of surfaces) {
    if (surface) set[surface.material] = surface;
  }
  return set;
}

/** Give every loaded pack texture the renderer's maximum anisotropy. Call once the renderer exists. */
export function setPackMaxAnisotropy(value: number): void {
  maxAnisotropy = Math.max(1, value);
  for (const texture of loaded) texture.anisotropy = maxAnisotropy;
}

/** A standard material wired to one pack surface: texture colour from the pack, vertex colour as warm tint. */
export function packMaterial(surface: PackSurface, options: { vertexColors?: boolean; color?: THREE.ColorRepresentation; aoIntensity?: number } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: `Pack_${surface.material}`,
    map: surface.map,
    normalMap: surface.normalMap,
    normalScale: new THREE.Vector2(surface.normalScale, surface.normalScale),
    roughnessMap: surface.roughnessMap,
    // Roughness maps of the pack sit at 0.79–0.88; multiplying by 1 keeps the matte look.
    roughness: 1,
    metalness: 0,
    aoMap: surface.aoMap,
    aoMapIntensity: options.aoIntensity ?? 0.8,
    vertexColors: options.vertexColors ?? false,
    color: options.color ?? 0xffffff,
  });
}
