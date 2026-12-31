import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MAPLE_PACK_BUCKETS, applyGltfPack, boxProject, packTintFor, retintVertexColours, splitWallGeometry } from "../render/arenaPack";
import { PACK_NORMAL_SCALE, PACK_TILE_METRES, type PackMaterial, type PackSet, type PackSurface } from "../render/packTextures";
// Node built-in used by the test runner only (the project ships no @types/node).
// @ts-expect-error TS2307
import fs from "node:fs";

/**
 * Run 2.18: unit tests for the GLB side of the Fab pack: the world-space box projection, the
 * vertex-colour retint, the wall split and the warnings. The last two tests parse the shipped
 * GLBs themselves, so a re-export that renames a primitive or material, drops a colour attribute
 * or moves a building wall fails here instead of silently shipping a flat surface.
 */

const RED: readonly [number, number, number] = [0.58, 0.03, 0.04];
const BLUE: readonly [number, number, number] = [0.03, 0.11, 0.55];

function surface(material: PackMaterial): PackSurface {
  const tex = new THREE.Texture();
  return { material, map: tex, normalMap: tex, roughnessMap: tex, aoMap: tex, normalScale: PACK_NORMAL_SCALE[material] };
}

const PACK: PackSet = {
  asphalt: surface("asphalt"),
  concrete: surface("concrete"),
  red_brick: surface("red_brick"),
  sand: surface("sand"),
};

function expectRgb(actual: THREE.Color, expected: readonly [number, number, number], digits = 4): void {
  expect(actual.r).toBeCloseTo(expected[0], digits);
  expect(actual.g).toBeCloseTo(expected[1], digits);
  expect(actual.b).toBeCloseTo(expected[2], digits);
}

interface Tri {
  rgb: [number, number, number];
  /** First vertex x; the triangle is a vertical face at z = 0 with normal +z, or a floor patch when up. */
  x: number;
  /** Horizontal patch (normal +y), like a carpet or a roof top. */
  up?: boolean;
}

/** Indexed geometry of flat-coloured triangles: vertical faces (normal +z) or floor patches (normal +y). */
function wallGeometry(tris: Tri[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let t = 0; t < tris.length; t++) {
    const { rgb, x, up } = tris[t];
    if (up) {
      pos.push(x, 0, 0, x + 1, 0, 0, x + 1, 0, 1);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    } else {
      pos.push(x, 0, 0, x + 1, 0, 0, x + 1, 1, 0);
      nor.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
    }
    for (let k = 0; k < 3; k++) col.push(rgb[0], rgb[1], rgb[2]);
    idx.push(t * 3, t * 3 + 1, t * 3 + 2);
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

function plainMesh(name: string, materialName: string, geometry: THREE.BufferGeometry, vertexColors: boolean): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ name: materialName, vertexColors });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = name;
  return mesh;
}

describe("GLB UV projection", () => {
  it("box-projects each face to metres over the tile size (top, side x, side z)", () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([1, 2, 3, 4, 5, 6, 7, 8, 9], 3));
    // +y (top), +x (side), +z (side) normals.
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 1, 0, 0, 0, 0, 1], 3));
    boxProject(geo, 2);
    const uv = geo.getAttribute("uv");
    expect(uv.itemSize).toBe(2);
    expect(uv.count).toBe(3);
    // Top: u = x, v = z. Side x: u = z, v = y. Side z: u = x, v = y. All divided by the 2 m tile.
    const expected = [
      [1 / 2, 3 / 2],
      [6 / 2, 5 / 2],
      [7 / 2, 8 / 2],
    ];
    for (let i = 0; i < expected.length; i++) {
      expect(uv.getX(i)).toBeCloseTo(expected[i][0], 6);
      expect(uv.getY(i)).toBeCloseTo(expected[i][1], 6);
    }
  });

  it("computes normals first when a re-export ships a primitive without them", () => {
    const geo = new THREE.PlaneGeometry(4, 2, 1, 1);
    geo.deleteAttribute("normal");
    boxProject(geo, 4);
    const uv = geo.getAttribute("uv");
    // A flat plane has one axis-dominant normal; every UV is finite and inside one tile.
    for (let i = 0; i < uv.count; i++) {
      expect(Number.isFinite(uv.getX(i))).toBe(true);
      expect(Math.abs(uv.getX(i))).toBeLessThanOrEqual(1);
      expect(Math.abs(uv.getY(i))).toBeLessThanOrEqual(1);
    }
  });
});

describe("GLB colour retint", () => {
  it("keeps the old colour relative to the pack mean and clamps at white", () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("color", new THREE.Float32BufferAttribute([0.1, 0.05, 0.02, 1, 1, 1], 3));
    const attr = retintVertexColours(geo, "red_brick");
    expect(attr).toBe(geo.getAttribute("color"));
    expect(attr?.array).toBeInstanceOf(Float32Array);
    const expected = packTintFor("red_brick", [0.1, 0.05, 0.02]);
    expect(attr?.getX(0)).toBeCloseTo(expected[0], 6);
    expect(attr?.getY(0)).toBeCloseTo(expected[1], 6);
    expect(attr?.getZ(0)).toBeCloseTo(expected[2], 6);
    // A white old colour would over-drive the basecolor: every channel stops at 1.
    expect(attr?.getX(1)).toBe(1);
    expect(attr?.getY(1)).toBe(1);
    expect(attr?.getZ(1)).toBe(1);
  });

  it("reads normalised 8-bit vertex colours correctly (any component type)", () => {
    // Packed COLOR_0 as unsigned bytes, normalised: 255 -> 1, 0 -> 0, 128 -> 128/255.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("color", new THREE.Uint8BufferAttribute(new Uint8Array([255, 0, 128]), 3, true));
    const attr = retintVertexColours(geo, "concrete");
    // R: 1 / 0.36 * 1.06 -> clamped to 1. G: 0. B: (128/255) / 0.273 * 0.88 -> clamped to 1.
    expect(attr?.getX(0)).toBe(1);
    expect(attr?.getY(0)).toBe(0);
    expect(attr?.getZ(0)).toBe(1);
    const mid = new THREE.BufferGeometry();
    mid.setAttribute("color", new THREE.Uint8BufferAttribute(new Uint8Array([26, 26, 26]), 3, true));
    const out = retintVertexColours(mid, "concrete");
    const old = 26 / 255;
    expect(out?.getX(0)).toBeCloseTo((old / 0.36) * 1.06, 5);
    expect(out?.getY(0)).toBeCloseTo((old / 0.325) * 1.0, 5);
    expect(out?.getZ(0)).toBeCloseTo((old / 0.273) * 0.88, 5);
  });

  it("returns null and leaves the geometry alone when there is no colour attribute", () => {
    const geo = new THREE.BufferGeometry();
    expect(retintVertexColours(geo, "sand")).toBeNull();
    expect(geo.getAttribute("color")).toBeUndefined();
  });
});

describe("wall split", () => {
  it("moves only the sideways triangles of the named colour into the new geometry", () => {
    const geo = wallGeometry([
      { rgb: [0.58, 0.03, 0.04], x: 0 },
      { rgb: [0.85, 0.8, 0.69], x: 10 },
      { rgb: [0.58, 0.03, 0.04], x: 20 },
      { rgb: [0.49, 0.45, 0.55], x: 30 },
      { rgb: [0.58, 0.03, 0.04], x: 40, up: true }, // same red, but a floor carpet: stays flat
    ]);
    expect(geo.getIndex()?.count).toBe(15);
    const sub = splitWallGeometry(geo, RED);
    expect(sub).not.toBeNull();
    expect(sub?.getIndex()?.count).toBe(6); // two red wall triangles
    expect(geo.getIndex()?.count).toBe(9); // cream, star and the red carpet stay behind
    // The two geometries share the vertex data; the split only changes the index.
    expect(sub?.getAttribute("position")).toBe(geo.getAttribute("position"));
    expect(sub?.getAttribute("color")).toBe(geo.getAttribute("color"));
    // The split does not invent UVs by itself: boxProject runs on the sub-geometry in the pack step.
    expect(sub?.getAttribute("uv")).toBeUndefined();
  });

  it("returns null when only a floor patch carries the colour, or the geometry is not indexed", () => {
    const carpet = wallGeometry([{ rgb: [0.58, 0.03, 0.04], x: 0, up: true }]);
    expect(splitWallGeometry(carpet, RED)).toBeNull();
    expect(carpet.getIndex()?.count).toBe(3);
    const geo = wallGeometry([{ rgb: [0.85, 0.8, 0.69], x: 0 }]);
    expect(splitWallGeometry(geo, RED)).toBeNull();
    expect(geo.getIndex()?.count).toBe(3);
    const flat = new THREE.BufferGeometry();
    flat.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    flat.setAttribute("color", new THREE.Float32BufferAttribute([0.58, 0.03, 0.04, 0.58, 0.03, 0.04, 0.58, 0.03, 0.04], 3));
    expect(splitWallGeometry(flat, RED)).toBeNull();
  });
});

describe("applyGltfPack on synthetic scenes", () => {
  it("flat-colour primitives get the pack tint: Redacted sand lift and stone from the old colour", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const scene = new THREE.Group();
    const sand = plainMesh("Arena_1", "M_Sand", wallGeometry([{ rgb: [1, 1, 1], x: 0 }]), false);
    const stone = plainMesh("Arena_2", "M_Stone", wallGeometry([{ rgb: [1, 1, 1], x: 0 }]), false);
    (stone.material as THREE.MeshStandardMaterial).color.setRGB(0.5, 0.45, 0.38);
    const backdrop = plainMesh("Backdrop_2", "M_Sand", wallGeometry([{ rgb: [1, 1, 1], x: 0 }]), false);
    scene.add(sand, stone, backdrop);

    applyGltfPack("redacted-island", scene, PACK);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    const sandMat = sand.material as THREE.MeshStandardMaterial;
    expect(sandMat.name).toBe("Pack_sand_M_Sand");
    expectRgb(sandMat.color, [1.7, 1.5, 1.25]);
    expect(sandMat.map).toBe(PACK.sand?.map);
    expect(sandMat.normalMap).toBe(PACK.sand?.normalMap);
    expect(sandMat.roughnessMap).toBe(PACK.sand?.roughnessMap);
    expect(sandMat.aoMap).toBe(PACK.sand?.aoMap);
    expect(sandMat.normalScale.x).toBeCloseTo(0.5, 6);
    expect(sandMat.roughness).toBe(1);
    expect(sandMat.metalness).toBe(0);
    expect(sandMat.vertexColors).toBe(false);
    // No UVs in the shipped GLB: the pack adds a world-space UV set in metres (sand tile 9 m).
    const uv = sand.geometry.getAttribute("uv");
    expect(uv).toBeDefined();
    expect(uv.getX(0)).toBeCloseTo(0, 6);
    expect(uv.getX(1)).toBeCloseTo(1 / PACK_TILE_METRES.sand, 6);
    expect(uv.getY(2)).toBeCloseTo(1 / PACK_TILE_METRES.sand, 6);

    const stoneMat = stone.material as THREE.MeshStandardMaterial;
    expect(stoneMat.name).toBe("Pack_concrete_M_Stone");
    expectRgb(stoneMat.color, packTintFor("concrete", [0.5, 0.45, 0.38]));
    expect(stone.geometry.getAttribute("uv")).toBeDefined();
    expect((backdrop.material as THREE.MeshStandardMaterial).name).toBe("Pack_sand_M_Sand");
  });

  it("vertex-colour primitives are retinted and non-target meshes keep their flat material", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const scene = new THREE.Group();
    const ground = plainMesh("Arena_Ground", "M_matte", wallGeometry([{ rgb: [0.18, 0.16, 0.13], x: 0 }]), true);
    const other = plainMesh("Arena_Center_1", "M_marble", wallGeometry([{ rgb: [0.69, 0.63, 0.51], x: 0 }]), true);
    scene.add(ground, other);

    applyGltfPack("capitol-hill", scene, PACK);
    warn.mockRestore();

    const mat = ground.material as THREE.MeshStandardMaterial;
    expect(mat.name).toBe("Pack_concrete_M_matte");
    expect(mat.vertexColors).toBe(true);
    expect(mat.color.r).toBe(1);
    expect(mat.color.g).toBe(1);
    expect(mat.color.b).toBe(1);
    const col = ground.geometry.getAttribute("color");
    expect(col.array).toBeInstanceOf(Float32Array);
    const expected = packTintFor("concrete", [0.18, 0.16, 0.13]);
    expect(col.getX(0)).toBeCloseTo(expected[0], 6);
    expect(col.getY(0)).toBeCloseTo(expected[1], 6);
    expect(col.getZ(0)).toBeCloseTo(expected[2], 6);
    expect(ground.geometry.getAttribute("uv")).toBeDefined();
    // The untouched primitive keeps its material, its colours and has no UVs added.
    expect((other.material as THREE.MeshStandardMaterial).name).toBe("M_marble");
    expect(other.geometry.getAttribute("uv")).toBeUndefined();
    expect(other.geometry.getAttribute("color").getX(0)).toBeCloseTo(0.69, 5);
  });

  it("splits only the named wall colour into a brick mesh and leaves the rest on the old material", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const scene = new THREE.Group();
    const redGeo = wallGeometry([
      { rgb: [0.58, 0.03, 0.04], x: 0 },
      { rgb: [0.85, 0.8, 0.69], x: 10 },
      { rgb: [0.58, 0.03, 0.04], x: 20 },
      { rgb: [0.49, 0.45, 0.55], x: 30 },
      { rgb: [0.58, 0.03, 0.04], x: 40, up: true }, // team-red carpet: must stay flat
    ]);
    const redColoursBefore = redGeo.getAttribute("color");
    const red = plainMesh("Arena_RedHQ_1", "M_matte", redGeo, true);
    // A non-identity node transform: the brick mesh must sit exactly where the source mesh sits.
    red.position.set(3, 1.5, -2);
    red.rotation.y = 0.7;
    const blue = plainMesh("Arena_BlueHQ_1", "M_matte", wallGeometry([{ rgb: [0.03, 0.11, 0.55], x: 0 }, { rgb: [0.85, 0.8, 0.69], x: 10 }]), true);
    const ground = plainMesh("Arena_Ground", "M_matte", wallGeometry([{ rgb: [0.59, 0.55, 0.5], x: 0 }]), true);
    scene.add(red, blue, ground);

    applyGltfPack("capitol-hill", scene, PACK);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    // Red HQ: the two red triangles are now a brick mesh under the same parent transform.
    const redWall = scene.getObjectByName("Arena_RedHQ_1_red_brick") as THREE.Mesh | undefined;
    expect(redWall).toBeDefined();
    expect(redWall?.isMesh).toBe(true);
    const redMat = redWall?.material as THREE.MeshStandardMaterial;
    expect(redMat.name).toBe("Pack_red_brick_M_matte");
    expect(redMat.vertexColors).toBe(false);
    expectRgb(redMat.color, packTintFor("red_brick", RED));
    expect(redMat.map).toBe(PACK.red_brick?.map);
    expect(redMat.normalScale.x).toBeCloseTo(PACK_NORMAL_SCALE.red_brick, 6);
    expect(redWall?.geometry.getIndex()?.count).toBe(6);
    expect(redWall?.geometry.getAttribute("position")).toBe(redGeo.getAttribute("position"));
    expect(redWall?.parent).toBe(red.parent);
    expect(redWall?.position.toArray()).toEqual(red.position.toArray());
    expect(redWall?.quaternion.toArray()).toEqual(red.quaternion.toArray());
    expect(redWall?.scale.toArray()).toEqual(red.scale.toArray());
    // UVs are metres over the brick tile (1.05 m): vertical +z face -> u = x / tile, v = y / tile.
    const uv = redWall?.geometry.getAttribute("uv");
    expect(uv).toBeDefined();
    const tile = PACK_TILE_METRES.red_brick;
    expect(uv?.getX(0)).toBeCloseTo(0, 6);
    expect(uv?.getX(1)).toBeCloseTo(1 / tile, 6);
    expect(uv?.getY(2)).toBeCloseTo(1 / tile, 6);
    // The second brick triangle starts at vertex 6 of the shared position buffer (x = 20).
    expect(uv?.getX(6)).toBeCloseTo(20 / tile, 6);

    // The rest of the red HQ stays flat on its old material, colours and no UVs.
    expect((red.material as THREE.MeshStandardMaterial).name).toBe("M_matte");
    expect((red.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(red.geometry.getIndex()?.count).toBe(9); // cream, star and the carpet
    expect(red.geometry.getAttribute("color")).toBe(redColoursBefore);
    expect(red.geometry.getAttribute("uv")).toBeUndefined();

    // Blue HQ: the same brick, tinted to the blue wall colour (navy-painted brick).
    const blueWall = scene.getObjectByName("Arena_BlueHQ_1_red_brick") as THREE.Mesh | undefined;
    expect(blueWall).toBeDefined();
    const blueMat = blueWall?.material as THREE.MeshStandardMaterial;
    expect(blueMat.name).toBe("Pack_red_brick_M_matte");
    expectRgb(blueMat.color, packTintFor("red_brick", BLUE));
    expect(blueWall?.geometry.getIndex()?.count).toBe(3);
    // The ground still gets its own full-primitive pack material and retinted colours.
    expect((ground.material as THREE.MeshStandardMaterial).name).toBe("Pack_concrete_M_matte");
    expect(ground.geometry.getAttribute("uv")).toBeDefined();
  });

  it("warns when a primitive, material or wall colour is missing after a re-export", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const build = (redName: string, matName: string, redRgb: [number, number, number]): THREE.Group => {
      const scene = new THREE.Group();
      scene.add(plainMesh("Arena_Ground", "M_matte", wallGeometry([{ rgb: [0.59, 0.55, 0.5], x: 0 }]), true));
      scene.add(plainMesh(redName, matName, wallGeometry([{ rgb: redRgb, x: 0 }]), true));
      scene.add(plainMesh("Arena_BlueHQ_1", "M_matte", wallGeometry([{ rgb: [0.03, 0.11, 0.55], x: 0 }]), true));
      return scene;
    };
    applyGltfPack("capitol-hill", build("Arena_RedHQ_1", "M_matte", [0.58, 0.03, 0.04]), PACK);
    expect(warn).not.toHaveBeenCalled();

    // Renamed primitive.
    applyGltfPack("capitol-hill", build("Arena_RedHQ_9", "M_matte", [0.58, 0.03, 0.04]), PACK);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Arena_RedHQ_1"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("not found for red_brick"));
    warn.mockClear();

    // Renamed material.
    applyGltfPack("capitol-hill", build("Arena_RedHQ_1", "M_Matte", [0.58, 0.03, 0.04]), PACK);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Arena_RedHQ_1"));
    warn.mockClear();

    // Wall colour moved outside the match tolerance: the primitive is there, the triangles are not.
    // The warning names the colour that was looked for, so a re-export is diagnosable.
    applyGltfPack("capitol-hill", build("Arena_RedHQ_1", "M_matte", [0.7, 0.03, 0.04]), PACK);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Arena_RedHQ_1 (M_matte) with wall colour 0.58/0.03/0.04 not found for red_brick"));
    warn.mockRestore();
  });
});

/* ------------------------------ shipped GLBs ------------------------------ */

function shippedGlb(name: string): ArrayBuffer {
  const buf = fs.readFileSync(new URL(`../../../public/models/${name}`, import.meta.url));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function loadShipped(name: string): Promise<THREE.Group> {
  const data = shippedGlb(name);
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    new GLTFLoader().parse(data, "", resolve as never, reject);
  });
  return gltf.scene;
}

function meshes(scene: THREE.Object3D): THREE.Mesh[] {
  const list: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh);
  });
  return list;
}

/**
 * Every vertex of the mesh must carry the world-space box projection in metres over `tile`:
 * top faces u = x, v = z; x-facing sides u = z, v = y; z-facing sides u = x, v = y.
 * Returns the largest |u|, |v| and the largest world coordinate so the caller can pair the
 * projection with the mesh extent (a box-projected UV can never exceed extent / tile).
 */
function expectBoxProjected(mesh: THREE.Mesh, tile: number): { maxU: number; maxV: number; extent: number } {
  const geo = mesh.geometry;
  const uv = geo.getAttribute("uv");
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  expect(uv, `${mesh.name} uv`).toBeDefined();
  expect(uv.count).toBe(pos.count);
  let maxU = 0;
  let maxV = 0;
  let extent = 0;
  // Check the vertices the mesh really draws: a split wall shares the whole position buffer with
  // the rest of its building primitive, so the unreferenced vertices are not part of the wall.
  const index = geo.getIndex();
  const count = index ? index.count : pos.count;
  const seen = new Uint8Array(pos.count);
  for (let k = 0; k < count; k++) {
    const i = index ? index.getX(k) : k;
    if (seen[i]) continue;
    seen[i] = 1;
    extent = Math.max(extent, Math.abs(pos.getX(i)), Math.abs(pos.getY(i)), Math.abs(pos.getZ(i)));
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (nx >= nz) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    expect(uv.getX(i), `${mesh.name} u[${i}]`).toBeCloseTo(u / tile, 4);
    expect(uv.getY(i), `${mesh.name} v[${i}]`).toBeCloseTo(v / tile, 4);
    maxU = Math.max(maxU, Math.abs(uv.getX(i)));
    maxV = Math.max(maxV, Math.abs(uv.getY(i)));
  }
  return { maxU, maxV, extent };
}

describe("shipped GLB arenas", () => {
  it("Capitol Hill: ground and both HQ walls take the pack; every other primitive stays flat", async () => {
    const scene = await loadShipped("arena-capitol.glb");
    // Old ground colours, read before the pack rewrites the attribute.
    const groundGeo = (scene.getObjectByName("Arena_Ground") as THREE.Mesh).geometry;
    const oldCol = groundGeo.getAttribute("color");
    const oldGround: number[][] = [];
    for (let i = 0; i < oldCol.count; i += 53) oldGround.push([i, oldCol.getX(i), oldCol.getY(i), oldCol.getZ(i)]);
    expect(oldCol.array).toBeInstanceOf(Float32Array);
    // The HQ primitives keep their vertex colours untouched: the wall split only changes an index.
    const redBeforeMesh = scene.getObjectByName("Arena_RedHQ_1") as THREE.Mesh;
    const blueBeforeMesh = scene.getObjectByName("Arena_BlueHQ_1") as THREE.Mesh;
    const redColBefore = redBeforeMesh.geometry.getAttribute("color");
    const redNorBefore = redBeforeMesh.geometry.getAttribute("normal");
    const redPosBefore = redBeforeMesh.geometry.getAttribute("position");
    const blueColBefore = blueBeforeMesh.geometry.getAttribute("color");

    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    applyGltfPack("capitol-hill", scene, PACK);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    // Every target in the table exists in this GLB with the expected material and was applied.
    const packed = meshes(scene).filter((m) => (m.material as THREE.Material).name.startsWith("Pack_"));
    expect(packed.map((m) => m.name).sort()).toEqual(["Arena_BlueHQ_1_red_brick", "Arena_Ground", "Arena_RedHQ_1_red_brick"]);
    // The GLB has no TEXCOORD_0 anywhere: exactly the three packed meshes gain UVs, nothing else.
    const withUv = meshes(scene).filter((m) => !!m.geometry.getAttribute("uv"));
    expect(withUv.map((m) => m.name).sort()).toEqual(["Arena_BlueHQ_1_red_brick", "Arena_Ground", "Arena_RedHQ_1_red_brick"]);

    // Ground: full primitive, world box projection over the 5 m concrete tile, extent x ±46, z ±31.
    const ground = scene.getObjectByName("Arena_Ground") as THREE.Mesh;
    expect((ground.material as THREE.MeshStandardMaterial).name).toBe("Pack_concrete_M_matte");
    expect((ground.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    const groundUv = expectBoxProjected(ground, PACK_TILE_METRES.concrete);
    expect(groundUv.extent).toBeCloseTo(46, 0);
    expect(groundUv.maxU).toBeCloseTo(46 / 5, 1);
    expect(groundUv.maxV).toBeCloseTo(31 / 5, 1);
    expect(groundUv.maxU).toBeLessThanOrEqual(groundUv.extent / 5 + 0.01);
    // Vertex colours were rewritten to a float attribute: new = min(1, old / mean × warm).
    const gcol = ground.geometry.getAttribute("color");
    expect(gcol.array).toBeInstanceOf(Float32Array);
    expect(gcol).not.toBe(oldCol);
    for (const [i, r, g, b] of oldGround) {
      const want = packTintFor("concrete", [r, g, b]);
      expect(gcol.getX(i)).toBeCloseTo(Math.min(1, want[0]), 5);
      expect(gcol.getY(i)).toBeCloseTo(Math.min(1, want[1]), 5);
      expect(gcol.getZ(i)).toBeCloseTo(Math.min(1, want[2]), 5);
    }

    // Red HQ wall: only the team-red triangles, brick tinted to the old red, UVs in brick tiles.
    const redWall = scene.getObjectByName("Arena_RedHQ_1_red_brick") as THREE.Mesh;
    const redMat = redWall.material as THREE.MeshStandardMaterial;
    expect(redMat.name).toBe("Pack_red_brick_M_matte");
    expect(redMat.vertexColors).toBe(false);
    expectRgb(redMat.color, packTintFor("red_brick", RED), 3);
    // Exactly the 916 team-red wall triangles of this GLB: a re-export that drops any of them fails.
    expect(redWall.geometry.getIndex()?.count).toBe(916 * 3);
    expect(redWall.geometry.getAttribute("color")).toBe(redColBefore);
    expect(redWall.geometry.getAttribute("position")).toBe(redPosBefore);
    expect(redWall.geometry.getAttribute("normal")).toBe(redNorBefore);
    const redUv = expectBoxProjected(redWall, PACK_TILE_METRES.red_brick);
    // Only sideways faces take brick (the red carpet and the wall tops stay flat), so u comes from
    // x (up to 44 m) or z (±27.2 m) and v is height: the wall top is 7.8 m -> 7.4 brick tiles.
    expect(redUv.maxU).toBeGreaterThan(20);
    expect(redUv.maxU).toBeLessThanOrEqual(redUv.extent / 1.05 + 0.01);
    expect(redUv.maxV).toBeGreaterThan(7);
    expect(redUv.maxV).toBeLessThanOrEqual(7.86 / 1.05 + 0.01);
    // The rest of the HQ primitive keeps its old flat material, colours and no UVs.
    const redOld = scene.getObjectByName("Arena_RedHQ_1") as THREE.Mesh;
    expect((redOld.material as THREE.MeshStandardMaterial).name).toBe("M_matte");
    expect((redOld.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(redOld.geometry.getAttribute("uv")).toBeUndefined();
    // 5608 triangles in the source primitive minus the 916 wall triangles, with the same attribute objects.
    expect(redOld.geometry.getIndex()!.count / 3).toBe(5608 - 916);
    expect(redOld.geometry.getAttribute("color")).toBe(redColBefore);
    // The brick mesh copies the node transform of its building primitive.
    expect(redWall.parent).toBe(redOld.parent);
    expect(redWall.position.toArray()).toEqual(redOld.position.toArray());
    expect(redWall.quaternion.toArray()).toEqual(redOld.quaternion.toArray());
    expect(redWall.scale.toArray()).toEqual(redOld.scale.toArray());

    // Blue HQ wall: same brick, tinted to the team blue.
    const blueWall = scene.getObjectByName("Arena_BlueHQ_1_red_brick") as THREE.Mesh;
    const blueMat = blueWall.material as THREE.MeshStandardMaterial;
    expect(blueMat.name).toBe("Pack_red_brick_M_matte");
    expectRgb(blueMat.color, packTintFor("red_brick", BLUE), 3);
    expect(blueWall.geometry.getIndex()?.count).toBe(916 * 3);
    expect(blueWall.geometry.getIndex()?.count).toBe(redWall.geometry.getIndex()?.count);
    const blueUv = expectBoxProjected(blueWall, PACK_TILE_METRES.red_brick);
    expect(blueUv.maxU).toBeGreaterThan(20);
    expect(blueUv.maxV).toBeGreaterThan(7);
    expect(blueUv.maxV).toBeLessThanOrEqual(7.86 / 1.05 + 0.01);
    const blueOld = scene.getObjectByName("Arena_BlueHQ_1") as THREE.Mesh;
    expect((blueOld.material as THREE.MeshStandardMaterial).name).toBe("M_matte");
    expect(blueOld.geometry.getAttribute("uv")).toBeUndefined();
    expect(blueOld.geometry.getAttribute("color")).toBe(blueColBefore);
    expect(blueWall.position.toArray()).toEqual(blueOld.position.toArray());
    expect(blueWall.quaternion.toArray()).toEqual(blueOld.quaternion.toArray());
  });

  it("Redacted Island: sand and stone primitives take the pack; every other primitive stays flat", async () => {
    const scene = await loadShipped("arena-redacted.glb");
    const stoneOld = (scene.getObjectByName("Arena_2") as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const stoneColour: [number, number, number] = [stoneOld.color.r, stoneOld.color.g, stoneOld.color.b];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    applyGltfPack("redacted-island", scene, PACK);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    const packed = meshes(scene).filter((m) => (m.material as THREE.Material).name.startsWith("Pack_"));
    expect(packed.map((m) => m.name).sort()).toEqual(["Arena_1", "Arena_2", "Backdrop_2"]);
    const withUv = meshes(scene).filter((m) => !!m.geometry.getAttribute("uv"));
    expect(withUv.map((m) => m.name).sort()).toEqual(["Arena_1", "Arena_2", "Backdrop_2"]);

    const sand = scene.getObjectByName("Arena_1") as THREE.Mesh;
    const sandMat = sand.material as THREE.MeshStandardMaterial;
    expect(sandMat.name).toBe("Pack_sand_M_Sand");
    expect(sandMat.vertexColors).toBe(false);
    expectRgb(sandMat.color, [1.7, 1.5, 1.25], 3);
    const sandUv = expectBoxProjected(sand, PACK_TILE_METRES.sand);
    expect(sandUv.maxU).toBeGreaterThan(2);
    const backdrop = scene.getObjectByName("Backdrop_2") as THREE.Mesh;
    expect((backdrop.material as THREE.MeshStandardMaterial).name).toBe("Pack_sand_M_Sand");
    expectRgb((backdrop.material as THREE.MeshStandardMaterial).color, [1.7, 1.5, 1.25], 3);
    expectBoxProjected(backdrop, PACK_TILE_METRES.sand);

    const stone = scene.getObjectByName("Arena_2") as THREE.Mesh;
    const stoneMat = stone.material as THREE.MeshStandardMaterial;
    expect(stoneMat.name).toBe("Pack_concrete_M_Stone");
    expect(stoneMat.vertexColors).toBe(false);
    expectRgb(stoneMat.color, packTintFor("concrete", stoneColour), 3);
    const stoneUv = expectBoxProjected(stone, PACK_TILE_METRES.concrete);
    expect(stoneUv.maxU).toBeGreaterThan(2);
  });
});

describe("pack tables stay in step with the maps", () => {
  it("Maple Heights buckets name only real pack materials", () => {
    for (const bucket of Object.values(MAPLE_PACK_BUCKETS)) expect(Object.keys(PACK)).toContain(bucket?.pack);
  });
});
