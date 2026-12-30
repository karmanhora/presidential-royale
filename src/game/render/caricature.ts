import * as THREE from "three";
import type { Politician } from "../../data/roster";

/**
 * Run 2.13: original procedural caricature features for the four presidents.
 * Every piece is a scaled sphere parented to the Head bone, so it follows every animation,
 * head turn, hit flinch and emote for free and scales with the 1.5x head.
 * Coordinates are in head-bone local space (metres, before the head scale):
 *   x = left/right, y = up from the jaw, z = depth (the face points toward -z).
 * Head mesh bounds: x +-0.146, y -0.014..0.307, z -0.16..0.128; eyes sit near y 0.145, z -0.155.
 */

export interface CaricatureParts {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

interface PartSpec {
  /** Centre and half-extents of the ellipsoid. */
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

/* Skin and hair match the GLB paint; brow, mouth and teeth are neutral inks. */
const SKIN: Record<string, number> = {
  "ronald-grump": 0xecb489,
  "george-shrub": 0xe1b093,
  "joel-byden": 0xe8bea1,
  "barry-obama": 0x8a5a3d,
};
const HAIR: Record<string, number> = {
  "ronald-grump": 0xe8c258,
  "george-shrub": 0xbdb9b1,
  "joel-byden": 0xf2efe7,
  "barry-obama": 0x1c1826,
};
const BROW: Record<string, number> = {
  "ronald-grump": 0xc99a36,
  "george-shrub": 0x9d9992,
  "joel-byden": 0xdfdbd2,
  "barry-obama": 0x17141c,
};
const MOUTH = 0x4a2418;
const TEETH = 0xfff8e8;

interface FaceRecipe {
  skin: PartSpec[];
  hair: PartSpec[];
  brow: PartSpec[];
  detail: PartSpec[];
  teeth: PartSpec[];
}

function after(id: string): FaceRecipe {
  const ears = (x: number, y: number, sz = 0.045, sy = 0.062, rz = 0): PartSpec[] => [
    { x: -x, y, z: -0.008, sx: 0.036, sy, sz, rz: -rz },
    { x, y, z: -0.008, sx: 0.036, sy, sz, rz },
  ];
  const brows = (y: number, tilt: number, sx = 0.062, sy = 0.016, sz = 0.018): PartSpec[] => [
    { x: -0.062, y, z: -0.153, sx, sy, sz, rz: -tilt },
    { x: 0.062, y, z: -0.153, sx, sy, sz, rz: tilt },
  ];
  if (id === "ronald-grump") {
    // Swept golden quiff, heavy angled brows, long nose and a jutting chin.
    return {
      hair: [
        { x: -0.02, y: 0.3, z: -0.05, sx: 0.15, sy: 0.08, sz: 0.135 },
        { x: 0.012, y: 0.302, z: -0.112, sx: 0.112, sy: 0.058, sz: 0.086, rx: 0.25 },
        { x: -0.06, y: 0.262, z: -0.128, sx: 0.058, sy: 0.05, sz: 0.05 },
      ],
      skin: [
        ...ears(0.148, 0.14),
        { x: 0, y: 0.118, z: -0.172, sx: 0.036, sy: 0.046, sz: 0.05 },
        { x: 0, y: 0.012, z: -0.118, sx: 0.06, sy: 0.05, sz: 0.058 },
        { x: -0.078, y: 0.07, z: -0.118, sx: 0.036, sy: 0.042, sz: 0.042 },
        { x: 0.078, y: 0.07, z: -0.118, sx: 0.036, sy: 0.042, sz: 0.042 },
      ],
      brow: brows(0.196, 0.3, 0.064, 0.02, 0.022),
      detail: [{ x: 0, y: 0.064, z: -0.153, sx: 0.048, sy: 0.012, sz: 0.016, rz: 0.1 }],
      teeth: [],
    };
  }
  if (id === "george-shrub") {
    // Sticking-out ears, bushy gray brows, round nose and a sideways smirk.
    return {
      hair: [
        { x: 0, y: 0.268, z: 0.012, sx: 0.146, sy: 0.08, sz: 0.152 },
        { x: 0.006, y: 0.24, z: -0.116, sx: 0.072, sy: 0.036, sz: 0.05 },
      ],
      skin: [
        ...ears(0.156, 0.142, 0.048, 0.068, 0.14),
        { x: 0, y: 0.118, z: -0.17, sx: 0.04, sy: 0.04, sz: 0.046 },
        { x: -0.075, y: 0.082, z: -0.122, sx: 0.042, sy: 0.04, sz: 0.038 },
        { x: 0.075, y: 0.082, z: -0.122, sx: 0.042, sy: 0.04, sz: 0.038 },
      ],
      brow: brows(0.196, 0.08, 0.066, 0.024, 0.026),
      detail: [{ x: 0.014, y: 0.062, z: -0.152, sx: 0.05, sy: 0.012, sz: 0.016, rz: 0.2 }],
      teeth: [],
    };
  }
  if (id === "joel-byden") {
    // Big white swept-back hair, white brows, broad nose and a wide toothy grin.
    return {
      hair: [
        { x: 0, y: 0.294, z: 0.02, sx: 0.154, sy: 0.085, sz: 0.168 },
        { x: 0.01, y: 0.326, z: -0.036, sx: 0.108, sy: 0.052, sz: 0.102, rx: 0.18 },
        { x: -0.12, y: 0.238, z: -0.05, sx: 0.042, sy: 0.058, sz: 0.09 },
        { x: 0.12, y: 0.238, z: -0.05, sx: 0.042, sy: 0.058, sz: 0.09 },
      ],
      skin: [
        ...ears(0.15, 0.145, 0.04, 0.054),
        { x: 0, y: 0.116, z: -0.176, sx: 0.04, sy: 0.04, sz: 0.046 },
        { x: -0.07, y: 0.082, z: -0.122, sx: 0.04, sy: 0.036, sz: 0.036 },
        { x: 0.07, y: 0.082, z: -0.122, sx: 0.04, sy: 0.036, sz: 0.036 },
      ],
      brow: brows(0.198, 0.05, 0.06, 0.019, 0.026),
      detail: [{ x: 0, y: 0.06, z: -0.151, sx: 0.072, sy: 0.024, sz: 0.018 }],
      teeth: [{ x: 0, y: 0.061, z: -0.164, sx: 0.056, sy: 0.012, sz: 0.012 }],
    };
  }
  // barry-obama: large flared ears, tidy dark crop, strong brows, broad nose and a big grin.
  return {
    hair: [
      { x: 0, y: 0.292, z: 0.01, sx: 0.152, sy: 0.078, sz: 0.16 },
      { x: 0, y: 0.236, z: -0.124, sx: 0.108, sy: 0.024, sz: 0.036 },
    ],
    skin: [
      ...ears(0.16, 0.145, 0.052, 0.072, 0.2),
      { x: 0, y: 0.114, z: -0.17, sx: 0.04, sy: 0.036, sz: 0.04 },
      { x: 0, y: 0.004, z: -0.112, sx: 0.052, sy: 0.04, sz: 0.046 },
      { x: -0.08, y: 0.09, z: -0.114, sx: 0.04, sy: 0.042, sz: 0.04 },
      { x: 0.08, y: 0.09, z: -0.114, sx: 0.04, sy: 0.042, sz: 0.04 },
    ],
    brow: brows(0.194, 0.02, 0.058, 0.018, 0.024),
    detail: [{ x: 0, y: 0.06, z: -0.151, sx: 0.074, sy: 0.024, sz: 0.016 }],
    teeth: [{ x: 0, y: 0.061, z: -0.164, sx: 0.058, sy: 0.012, sz: 0.011 }],
  };
}

export function buildCaricature(politician: Politician): CaricatureParts {
  const id = politician.id;
  const r = after(id);
  const group = new THREE.Group();
  group.name = "Caricature";
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const geometries: THREE.BufferGeometry[] = [sphere];
  const materials: THREE.Material[] = [];
  const mat = (hex: number, rough: number, metal = 0): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: rough, metalness: metal });
    materials.push(m);
    return m;
  };
  const skinMat = mat(SKIN[id] ?? 0xe4b696, 0.72);
  const hairMat = mat(HAIR[id] ?? 0x3a2a24, 0.85);
  const browMat = mat(BROW[id] ?? 0x3a2a24, 0.85);
  const mouthMat = mat(MOUTH, 0.8);
  const teethMat = mat(TEETH, 0.35);
  const add = (material: THREE.Material, parts: PartSpec[]): void => {
    for (const p of parts) {
      const mesh = new THREE.Mesh(sphere, material);
      mesh.position.set(p.x, p.y, p.z);
      mesh.scale.set(p.sx, p.sy, p.sz);
      mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
  };
  add(skinMat, r.skin);
  add(hairMat, r.hair);
  add(browMat, r.brow);
  add(mouthMat, r.detail);
  add(teethMat, r.teeth);
  return { group, geometries, materials };
}
