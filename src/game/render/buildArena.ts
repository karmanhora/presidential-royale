import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CANOPY_COLUMNS, CANOPY_HEIGHT, DECK, RAMPS, ZONES, type DistrictZone } from "../map";

type ColorInput = THREE.ColorRepresentation;
type Bucket = THREE.BufferGeometry[];

const C = {
  lawn: "#566b58",
  lawnDark: "#4b6052",
  asphalt: "#45444d",
  asphaltDark: "#3b3a43",
  sidewalk: "#a89c8b",
  sidewalkDark: "#8c8173",
  concrete: "#bfb19d",
  concreteDark: "#978d80",
  cream: "#e6d8bf",
  creamBright: "#f1e5d0",
  townHall: "#d4c3a6",
  townHallDark: "#b3a28a",
  brick: "#8a5144",
  brickDark: "#6b403b",
  library: "#cfb98c",
  libraryBase: "#855a4b",
  diner: "#e4d2b3",
  dinerRed: "#a94334",
  slate: "#3f4050",
  roofTeal: "#385657",
  roofBrown: "#59423d",
  roofMauve: "#4c3c4d",
  blue: "#1d4e9e",
  blueDark: "#183c78",
  red: "#b3232a",
  redDark: "#87232a",
  window: "#f2cd87",
  windowSoft: "#e8b670",
  windowDim: "#32435b",
  wood: "#5b4437",
  woodLight: "#7b5b45",
  hedge: "#405f47",
  hedgeLight: "#4c7154",
  pine: "#335044",
  pineDark: "#294238",
  trunk: "#4b3a31",
  pole: "#2d2330",
  ink: "#241423",
  stone: "#8e8578",
  door: "#2f2a3a",
  trim: "#efe2ca",
  roadLine: "#d8c9a8",
  signCream: "#f6eee0",
};

function paint(geom: THREE.BufferGeometry, color: ColorInput, bucket: Bucket): void {
  const g = geom.index ? geom.toNonIndexed() : geom;
  if (g !== geom) geom.dispose();
  if (g.getAttribute("color")) g.deleteAttribute("color");
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (g.getAttribute("uv1")) g.deleteAttribute("uv1");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const c = new THREE.Color(color);
  const count = g.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  bucket.push(g);
}

interface BoxOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  bucket?: Bucket;
}

function box(
  bucket: Bucket,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  options: BoxOptions = {},
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  g.translate(x, y, z);
  paint(g, color, options.bucket ?? bucket);
}

function cyl(
  bucket: Bucket,
  rTop: number,
  rBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  options: BoxOptions = {},
): void {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
  if (options.rx) g.rotateX(options.rx);
  if (options.ry) g.rotateY(options.ry);
  if (options.rz) g.rotateZ(options.rz);
  g.translate(x, y, z);
  paint(g, color, options.bucket ?? bucket);
}

function cone(
  bucket: Bucket,
  radius: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
): void {
  const g = new THREE.ConeGeometry(radius, height, segments);
  g.translate(x, y, z);
  paint(g, color, bucket);
}

function flatBox(
  bucket: Bucket,
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: ColorInput,
  h = 0.02,
): void {
  box(bucket, w, h, d, x, y + h / 2, z, color);
}

function addRampGeometry(bucket: Bucket, ramp: (typeof RAMPS)[number], color: ColorInput): void {
  const { minZ, maxZ, lowX, highX, yHigh } = ramp;
  const lowAtMin = lowX < highX;
  const xl = Math.min(lowX, highX);
  const xh = Math.max(lowX, highX);
  const yL = lowAtMin ? 0 : yHigh;
  const yH = lowAtMin ? yHigh : 0;

  const a = [xl, yL, minZ];
  const b = [xh, yH, minZ];
  const c = [xh, yH, maxZ];
  const d = [xl, yL, maxZ];
  const e = [xh, 0, minZ];
  const f = [xh, 0, maxZ];
  const p: number[] = [];

  const tri = (v1: number[], v2: number[], v3: number[]) => {
    p.push(...v1, ...v2, ...v3);
  };
  const quad = (v1: number[], v2: number[], v3: number[], v4: number[]) => {
    tri(v1, v2, v3);
    tri(v1, v3, v4);
  };

  // Top slope, side triangles, high vertical face, bottom.
  quad(a, d, c, b);
  tri(a, b, e);
  tri(d, f, c);
  quad(b, c, f, e);
  quad(a, e, f, d);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  paint(g, color, bucket);
}

function buildGround(opaque: Bucket, glow: Bucket, rings: Bucket): void {
  // Base lawn.
  box(opaque, 132, 0.4, 104, 0, -0.2, 0, C.lawn);

  // Three lanes and two cross streets.
  flatBox(opaque, 98, 8.0, 0, 0, 0, C.asphalt);
  flatBox(opaque, 98, 6.2, 0, 0, -19, C.asphalt);
  flatBox(opaque, 98, 6.2, 0, 0, 19, C.asphalt);
  flatBox(opaque, 5.6, 60, -31.8, 0.004, 0, C.asphaltDark);
  flatBox(opaque, 5.6, 60, 31.8, 0.004, 0, C.asphaltDark);

  // Sidewalk bands.
  for (const z of [-4.75, 4.75]) {
    flatBox(opaque, 98, 0.95, 0, 0.012, z, C.sidewalk);
  }
  for (const z of [-22.75, -15.25, 15.25, 22.75]) {
    flatBox(opaque, 98, 0.95, 0, 0.012, z, C.sidewalk);
  }
  for (const x of [-28.4, -35.2, 28.4, 35.2]) {
    flatBox(opaque, 0.9, 60, x, 0.016, 0, C.sidewalk);
  }

  // Lane dashes.
  for (const z of [0, -19, 19]) {
    for (let x = -45; x <= 45; x += 6) {
      if (z === 0 && Math.abs(x) < 10) continue;
      flatBox(opaque, 1.9, 0.15, x, 0.036, z, C.roadLine, 0.012);
    }
  }

  // Crosswalks at the HQ ends of each lane.
  for (const zCenter of [0, -19, 19]) {
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        flatBox(opaque, 2.3, 0.42, side * 30.6, 0.038, zCenter + i * 0.82, C.roadLine, 0.012);
      }
    }
  }

  // HQ plazas with paver seams.
  for (const side of [-1, 1]) {
    const x0 = side * 42.4;
    const x1 = side * 30.8;
    const cx = (x0 + x1) / 2;
    const w = Math.abs(x1 - x0);
    flatBox(opaque, w, 18.2, cx, 0.02, 0, C.concrete, 0.04);
    flatBox(opaque, 0.28, 18.2, side * 41.2, 0.024, 0, side < 0 ? C.blueDark : C.redDark, 0.05);
    for (let x = 32.6; x < 42; x += 3.1) {
      flatBox(opaque, 0.07, 17.4, side * x, 0.06, 0, C.concreteDark, 0.01);
    }
    for (let z = -7.5; z <= 7.5; z += 3.0) {
      flatBox(opaque, w - 0.5, 0.07, cx, 0.06, z, C.concreteDark, 0.01);
    }
  }

  // District rings.
  for (const zone of ZONES) {
    addDistrictRing(rings, zone);
  }

  // Small green front yards for the mid blocks.
  flatBox(opaque, 12.5, 1.4, -20, 0.022, 7.15, C.lawnDark);
  flatBox(opaque, 12.5, 1.4, 20, 0.022, 7.15, C.lawnDark);

  // Decorative round paving around the town hall steps.
  flatBox(opaque, 13.5, 2.4, 0, 0.024, 6.5, C.sidewalk);
  void glow;
}

function addDistrictRing(rings: Bucket, zone: DistrictZone): void {
  const color = zone.team ? (zone.team === "red" ? C.red : C.blue) : C.cream;
  const dashes = 20;
  const radius = zone.radius;
  const thickness = zone.team ? 0.19 : 0.16;
  const y = 0.075;
  for (let i = 0; i < dashes; i++) {
    const arc = (Math.PI * 2) / dashes;
    const start = i * arc + arc * 0.16;
    const g = new THREE.RingGeometry(radius - thickness, radius + thickness, 5, 1, start, arc * 0.68);
    g.rotateX(-Math.PI / 2);
    g.translate(zone.x, y, zone.z);
    paint(g, color, rings);
  }
  const inner = new THREE.RingGeometry(radius - 0.5, radius - 0.44, 48);
  inner.rotateX(-Math.PI / 2);
  inner.translate(zone.x, y, zone.z);
  paint(inner, color, rings);
  const dot = new THREE.CircleGeometry(0.22, 16);
  dot.rotateX(-Math.PI / 2);
  dot.translate(zone.x, y, zone.z);
  paint(dot, color, rings);
}

function buildTownHall(opaque: Bucket, glow: Bucket): void {
  // Main block.
  box(opaque, 15, 8.2, 10, 0, 4.1, 0, C.townHall);
  box(opaque, 15.5, 1.1, 10.5, 0, 0.55, 0, C.stone);
  box(opaque, 15.1, 2.0, 10.1, 0, 2.1, 0, "#cbbba0");
  box(opaque, 15.8, 0.38, 10.8, 0, 8.32, 0, C.trim);
  box(opaque, 15.3, 0.32, 10.3, 0, 8.67, 0, C.roofTeal);

  // Tower and pyramid roof.
  box(opaque, 4.6, 3.5, 4.6, 0, 9.8, 0, C.townHall);
  box(opaque, 5.1, 0.32, 5.1, 0, 11.62, 0, C.trim);
  const py = new THREE.ConeGeometry(3.65, 2.7, 4);
  py.rotateY(Math.PI / 4);
  py.translate(0, 13.12, 0);
  paint(py, C.roofMauve, opaque);
  cyl(opaque, 0.05, 0.07, 1.3, 6, 0, 14.85, 0, C.pole);
  box(opaque, 0.55, 0.32, 0.04, 0.2, 15.3, 0, C.creamBright);

  // Clock faces on four sides.
  for (const z of [-2.33, 2.33]) {
    cyl(glow, 0.92, 0.92, 0.05, 24, 0, 10.02, z, "#f4e7cd", { rx: Math.PI / 2 });
    box(glow, 0.07, 0.6, 0.04, 0, 10.26, z + Math.sign(z) * 0.05, C.ink);
    box(glow, 0.44, 0.07, 0.04, 0.18, 10.02, z + Math.sign(z) * 0.05, C.ink, {
      rz: 0.2,
    });
  }
  for (const x of [-2.33, 2.33]) {
    cyl(glow, 0.92, 0.92, 0.05, 24, x, 10.02, 0, "#f4e7cd", { rz: Math.PI / 2 });
    box(glow, 0.04, 0.6, 0.07, x + Math.sign(x) * 0.05, 10.26, 0, C.ink);
    box(glow, 0.04, 0.07, 0.44, x + Math.sign(x) * 0.05, 10.02, 0.18, C.ink, {
      rx: 0.2,
    });
  }

  // Portico, steps and columns on the south face.
  box(opaque, 9.2, 0.55, 1.25, 0, 0.275, 5.55, C.stone);
  box(opaque, 8.4, 0.46, 1.0, 0, 0.23, 6.35, C.concreteDark);
  box(opaque, 7.6, 0.38, 0.9, 0, 0.19, 7.05, C.sidewalk);
  for (const x of [-5.1, -3.1, -1.05, 1.05, 3.1, 5.1]) {
    cyl(opaque, 0.23, 0.28, 4.45, 12, x, 2.78, 6.05, C.creamBright);
    box(opaque, 0.7, 0.2, 0.7, x, 0.65, 6.05, C.trim);
    box(opaque, 0.68, 0.22, 0.68, x, 5.02, 6.05, C.trim);
  }
  box(opaque, 12.0, 0.36, 2.5, 0, 5.36, 5.95, C.trim);
  box(opaque, 11.4, 0.3, 1.9, 0, 5.68, 5.95, C.roofTeal);
  // Pediment suggestion: two slanted slabs.
  box(opaque, 5.8, 0.25, 2.3, 0, 6.25, 5.9, C.trim, { rz: 0.19 });
  box(opaque, 5.8, 0.25, 2.3, 0, 6.25, 5.9, C.trim, { rz: -0.19 });

  // Front door and flanking windows.
  box(opaque, 2.0, 3.0, 0.14, 0, 2.0, 5.04, C.door);
  box(glow, 0.72, 1.0, 0.06, 0, 3.15, 5.12, C.window);
  box(opaque, 2.4, 0.22, 0.2, 0, 3.62, 5.08, C.ink);
  for (const x of [-6.55, 6.55]) {
    box(opaque, 0.14, 2.9, 1.15, x, 3.3, 3.0, C.townHallDark);
    box(glow, 0.08, 2.35, 0.72, x + Math.sign(x) * 0.08, 3.3, 3.0, C.window);
    box(opaque, 0.14, 1.25, 1.2, x, 6.65, 2.4, C.trim);
    box(glow, 0.08, 0.8, 0.72, x + Math.sign(x) * 0.08, 6.65, 2.4, C.windowSoft);
  }
  // Side windows on the east and west faces.
  for (const side of [-1, 1]) {
    for (const z of [-3.3, -1.1, 1.1, 3.3]) {
      box(opaque, 0.12, 2.7, 1.05, side * 7.53, 4.55, z, C.townHallDark);
      box(glow, 0.07, 2.2, 0.68, side * 7.6, 4.55, z, z === 1.1 ? C.window : C.windowSoft);
    }
    for (const z of [-2.9, 0, 2.9]) {
      box(opaque, 0.12, 1.3, 1.3, side * 7.53, 1.8, z, C.townHallDark);
      box(glow, 0.07, 0.85, 0.88, side * 7.6, 1.8, z, C.window);
    }
  }
}

function buildAnnex(opaque: Bucket, glow: Bucket): void {
  // Arcade under the rooftop lane.
  box(opaque, 32, 4.42, 6, 0, 2.21, -10, "#b7a58e");
  box(opaque, 32.2, 1.5, 6.2, 0, 0.75, -10, C.brickDark);
  box(opaque, 32.5, 0.22, 6.5, 0, 4.55, -10, C.concreteDark);
  flatBox(opaque, 31.9, 6.0, 0, 4.66, -10, "#8c7f76", 0.02);
  // Rooftop lane center stripe.
  flatBox(opaque, 29.0, 0.16, 0, 4.69, -10, C.roadLine, 0.012);
  for (const x of [-12, -4, 4, 12]) {
    flatBox(opaque, 1.6, 0.18, x, 4.69, -10, C.cream, 0.012);
  }

  // Parapets, with a gap on each side of the center.
  for (const side of [-1, 1]) {
    for (const x of [-10.5, 10.5]) {
      box(opaque, 11, 0.85, 0.25, x, 4.93, side < 0 ? -13.08 : -6.92, C.brickDark);
      box(opaque, 11.1, 0.12, 0.34, x, 5.4, side < 0 ? -13.08 : -6.92, C.trim);
    }
  }

  // Rooftop air handlers, matching the collision blocks.
  for (const side of [-1, 1]) {
    box(opaque, 2.0, 0.65, 1.4, side * 8.6, DECK.y + 0.325, -10.2, C.concrete);
    box(opaque, 2.1, 0.1, 1.5, side * 8.6, DECK.y + 0.7, -10.2, C.ink);
    cyl(opaque, 0.42, 0.42, 0.06, 12, side * 8.6, DECK.y + 0.76, -10.2, C.concreteDark);
  }

  // Storefronts on the north and south faces.
  for (const side of [-1, 1]) {
    const z = side < 0 ? -13.05 : -6.95;
    const rot = side < 0 ? Math.PI : 0;
    for (let i = 0; i < 6; i++) {
      const x = -13.2 + i * 4.9;
      // Window.
      box(opaque, 2.8, 1.8, 0.1, x, 1.95, z, C.wood);
      box(glow, 2.42, 1.42, 0.07, x, 1.95, z + (side < 0 ? -0.06 : 0.06), C.windowSoft);
      // Door on alternating bays.
      if (i % 2 === 0) {
        box(opaque, 1.05, 2.35, 0.11, x + 1.3, 1.25, z + (side < 0 ? -0.02 : 0.02), C.door);
      }
      // Striped awning.
      const stripeColor = side < 0 ? (i % 2 === 0 ? C.blueDark : C.trim) : i % 2 === 0 ? C.redDark : C.trim;
      box(opaque, 3.4, 0.15, 1.05, x, 3.25, z + (side < 0 ? -0.5 : 0.5), stripeColor, {
        rx: rot ? -0.22 : 0.22,
      });
      box(opaque, 3.5, 0.18, 0.22, x, 3.64, z + (side < 0 ? -0.06 : 0.06), C.trim);
    }
  }

  // Ramp wedges and side rails.
  for (const ramp of RAMPS) {
    addRampGeometry(opaque, ramp, C.concrete);
    const midX = (ramp.minX + ramp.maxX) / 2;
    const midZ = (ramp.minZ + ramp.maxZ) / 2;
    const slope = ramp.yHigh / (ramp.maxX - ramp.minX);
    const angle = Math.atan(slope);
    const lowAtMin = ramp.lowX < ramp.highX;
    const length = Math.hypot(ramp.maxX - ramp.minX, ramp.yHigh);
    for (const edge of [ramp.minZ + 0.13, ramp.maxZ - 0.13]) {
      box(opaque, length, 0.1, 0.16, midX, ramp.yHigh / 2 + 0.44, edge, C.pole, {
        rz: lowAtMin ? angle : -angle,
      });
      for (const f of [0.05, 0.5, 0.95]) {
        const px = ramp.minX + (ramp.maxX - ramp.minX) * (lowAtMin ? f : 1 - f);
        const py = ramp.yHigh * (lowAtMin ? f : 1 - f);
        box(opaque, 0.12, 0.92, 0.12, px, py + 0.48, edge, C.pole);
        void midZ;
      }
    }
    // Dashed lane marks up the ramp.
    for (let i = 0; i < 5; i++) {
      const f = (i + 0.5) / 5;
      const x = lowAtMin ? ramp.minX + (ramp.maxX - ramp.minX) * f : ramp.maxX - (ramp.maxX - ramp.minX) * f;
      const y = ramp.yHigh * f;
      box(opaque, 0.72, 0.05, 0.16, x, y + 0.06, midZ, C.roadLine, {
        rz: lowAtMin ? angle : -angle,
      });
    }
  }
}

function buildLibrary(opaque: Bucket, glow: Bucket): void {
  const cx = -20;
  const cz = 11.5;
  box(opaque, 12, 6.2, 7, cx, 3.1, cz, C.library);
  box(opaque, 12.2, 1.1, 7.2, cx, 0.55, cz, C.libraryBase);
  box(opaque, 12.25, 0.3, 7.25, cx, 3.65, cz, C.trim);
  box(opaque, 12.6, 0.34, 7.6, cx, 6.25, cz, C.trim);
  // Gable roof with ridge along X.
  const roofColor = C.roofTeal;
  box(opaque, 13.0, 0.26, 4.25, cx, 7.2, cz - 1.85, roofColor, { rx: -0.4 });
  box(opaque, 13.0, 0.26, 4.25, cx, 7.2, cz + 1.85, roofColor, { rx: 0.4 });
  box(opaque, 13.1, 0.22, 0.34, cx, 8.07, cz, C.trim);
  // Front portico.
  box(opaque, 6.8, 0.34, 1.3, cx, 4.55, 7.55, C.trim);
  box(opaque, 7.0, 0.22, 1.4, cx, 4.82, 7.55, C.roofTeal);
  box(opaque, 7.2, 0.22, 0.8, cx, 0.5, 7.45, C.stone);
  for (const x of [-22.8, -21.2, -18.8, -17.2]) {
    cyl(opaque, 0.2, 0.24, 3.85, 10, x, 2.55, 7.5, C.creamBright);
    box(opaque, 0.58, 0.2, 0.58, x, 4.45, 7.5, C.trim);
    box(opaque, 0.58, 0.2, 0.58, x, 0.7, 7.5, C.trim);
  }
  box(opaque, 1.8, 2.6, 0.12, cx, 1.7, 7.98, C.door);
  box(glow, 0.9, 1.15, 0.06, cx, 2.45, 8.06, C.window);
  // Tall windows and upper windows.
  for (const x of [-24.4, -15.6]) {
    box(opaque, 1.5, 2.9, 0.12, x, 3.0, 7.97, C.wood);
    box(glow, 1.14, 2.5, 0.08, x, 3.0, 8.05, C.window);
    box(opaque, 0.09, 2.55, 0.1, x, 3.0, 8.1, C.wood);
  }
  for (const x of [-23.8, -20, -16.2]) {
    box(opaque, 1.35, 1.25, 0.12, x, 5.3, 7.97, C.wood);
    box(glow, 1.02, 0.9, 0.08, x, 5.3, 8.05, C.windowSoft);
  }
  // Side windows.
  for (const z of [10.1, 12.9]) {
    for (const y of [2.1, 5.0]) {
      box(opaque, 0.1, 1.5, 1.4, -26.04, y, z, C.wood);
      box(glow, 0.07, 1.16, 1.04, -26.1, y, z, y > 3 ? C.windowSoft : C.window);
      box(opaque, 0.1, 1.5, 1.4, -13.96, y, z, C.wood);
      box(glow, 0.07, 1.16, 1.04, -13.9, y, z, C.window);
    }
  }
  // Low hedges along the front.
  for (const x of [-24.4, -15.6]) {
    box(opaque, 2.6, 0.7, 0.8, x, 0.37, 7.5, C.hedge);
  }
}

function buildDiner(opaque: Bucket, glow: Bucket): void {
  const cx = 20;
  const cz = 11.5;
  box(opaque, 12, 4.95, 7, cx, 2.475, cz, C.diner);
  box(opaque, 12.25, 1.85, 7.25, cx, 0.93, cz, C.dinerRed);
  box(opaque, 12.4, 0.26, 7.4, cx, 2.02, cz, C.trim);
  box(opaque, 12.8, 0.34, 7.7, cx, 5.08, cz, C.roofTeal);
  box(opaque, 12.9, 0.18, 7.8, cx, 5.28, cz, C.trim);

  // Front wrap-around windows and door.
  for (const x of [16.5, 20, 23.5]) {
    box(opaque, 2.65, 1.85, 0.12, x, 2.95, 7.97, C.ink);
    box(glow, 2.3, 1.5, 0.08, x, 2.95, 8.05, C.window);
    box(opaque, 0.09, 1.52, 0.1, x, 2.95, 8.1, C.ink);
  }
  box(opaque, 1.25, 2.55, 0.12, 20, 1.55, 8.0, C.door);
  box(glow, 0.8, 1.3, 0.07, 20, 1.9, 8.07, C.windowSoft);
  // Striped awning across the front.
  for (let i = 0; i < 16; i++) {
    const x = 14.35 + i * 0.75 + 0.375;
    box(opaque, 0.75, 0.14, 1.4, x, 3.95, 7.45, i % 2 === 0 ? C.dinerRed : C.trim, {
      rx: 0.22,
    });
  }
  box(opaque, 12.2, 0.2, 0.2, cx, 4.26, 7.05, C.ink);
  // Retro roof sign board.
  box(opaque, 6.4, 1.35, 0.28, cx, 5.95, 8.35, C.ink);
  box(opaque, 6.7, 0.14, 0.42, cx, 6.68, 8.35, C.dinerRed);
  box(opaque, 6.7, 0.14, 0.42, cx, 5.22, 8.35, C.dinerRed);
  for (const x of [17.6, 22.4]) {
    box(opaque, 0.16, 1.25, 0.16, x, 4.7, 8.35, C.pole);
  }
  // Side windows.
  for (const z of [10.2, 12.8]) {
    box(opaque, 0.1, 1.5, 1.55, 13.96, 2.95, z, C.ink);
    box(glow, 0.07, 1.18, 1.2, 13.9, 2.95, z, C.windowSoft);
    box(opaque, 0.1, 1.5, 1.55, 26.04, 2.95, z, C.ink);
    box(glow, 0.07, 1.18, 1.2, 26.1, 2.95, z, C.window);
  }
  // Rooftop vent.
  box(opaque, 1.7, 0.7, 1.3, 23.6, 5.78, 11.4, C.concrete);
  box(opaque, 1.9, 0.12, 1.5, 23.6, 6.18, 11.4, C.concreteDark);
}

function buildHQ(opaque: Bucket, glow: Bucket, team: "blue" | "red"): void {
  const side = team === "blue" ? -1 : 1;
  const frontX = side * 42.6;
  const faceDir = -side; // +1 for blue (faces +X), -1 for red (faces -X).
  const color = team === "blue" ? C.blue : C.red;
  const dark = team === "blue" ? C.blueDark : C.redDark;
  box(opaque, 5.6, 8.4, 17, side * 45.4, 4.2, 0, dark);
  box(opaque, 5.9, 1.05, 17.3, side * 45.4, 0.525, 0, C.stone);
  box(opaque, 6.0, 0.38, 17.5, side * 45.4, 8.55, 0, C.trim);
  box(opaque, 5.2, 0.35, 16.5, side * 45.4, 8.9, 0, C.roofMauve);

  // Pilasters and windows on the plaza face.
  for (const z of [-8.2, -4.1, 4.1, 8.2]) {
    box(opaque, 0.32, 7.5, 0.55, frontX + faceDir * 0.12, 4.25, z, C.cream);
  }
  for (const z of [-6.15, -2.05, 2.05, 6.15]) {
    for (const y of [2.7, 5.45]) {
      box(opaque, 0.12, 2.0, 1.65, frontX + faceDir * 0.03, y, z, C.ink);
      box(glow, 0.08, 1.62, 1.28, frontX + faceDir * 0.09, y, z, y > 4 ? C.windowSoft : C.window);
      box(opaque, 0.14, 0.08, 1.3, frontX + faceDir * 0.07, y, z, C.ink);
    }
  }
  // Entrance canopy with slim columns.
  box(opaque, 2.8, 0.26, 8.6, frontX + faceDir * 1.3, 4.45, 0, color);
  box(opaque, 2.86, 0.16, 8.66, frontX + faceDir * 1.3, 4.28, 0, C.trim);
  for (const column of CANOPY_COLUMNS) {
    if (Math.sign(column.x) !== side) continue;
    cyl(opaque, 0.16, 0.2, CANOPY_HEIGHT, 10, column.x, CANOPY_HEIGHT / 2, column.z, C.creamBright);
  }
  // Central doors.
  box(opaque, 0.12, 3.25, 2.8, frontX + faceDir * 0.05, 1.85, 0, C.ink);
  box(glow, 0.07, 2.7, 2.15, frontX + faceDir * 0.11, 1.9, 0, color === C.red ? "#ffd9a6" : C.window);

  // Flagpoles at plaza corners.
  for (const z of [-8.1, 8.1]) {
    cyl(opaque, 0.07, 0.1, 7.2, 8, side * 41.6, 3.6, z, C.pole);
    box(opaque, 1.8, 1.05, 0.08, side * 40.65, 6.55, z, color);
    box(opaque, 0.45, 1.05, 0.09, side * 40.0, 6.55, z, C.cream);
    cyl(opaque, 0.14, 0.14, 0.2, 8, side * 41.6, 7.25, z, C.cream);
  }
  // Team band at the base of the plaza.
  box(opaque, 0.35, 0.5, 17.0, side * 41.55, 0.27, 0, color);
}

function buildHouse(
  opaque: Bucket,
  glow: Bucket,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  height: number,
  body: string,
  roof: string,
  front: 1 | -1,
  variant: number,
): void {
  box(opaque, width, height, depth, cx, height / 2, cz, body);
  box(opaque, width + 0.16, 0.6, depth + 0.16, cx, 0.3, cz, C.stone);
  box(opaque, width + 0.24, 0.22, depth + 0.24, cx, height - 0.1, cz, C.trim);

  // Gable roof, ridge along X.
  const half = depth / 2 + 0.45;
  const rise = 1.45 + (variant % 2) * 0.22;
  const slopeLen = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const roofY = height + rise / 2 - 0.05;
  box(opaque, width + 0.8, 0.24, slopeLen, cx, roofY, cz - half / 2, roof, { rx: -angle });
  box(opaque, width + 0.8, 0.24, slopeLen, cx, roofY, cz + half / 2, roof, { rx: angle });
  box(opaque, width + 0.9, 0.18, 0.3, cx, height + rise - 0.02, cz, C.trim);

  // Gable end triangles (thin boxes rotated around X are enough at house scale).
  for (const side of [-1, 1]) {
    box(opaque, 0.12, rise * 0.72, depth * 0.62, cx + side * (width / 2 + 0.02), height + rise * 0.3, cz, body);
  }

  // Chimney.
  const chX = cx + (variant % 2 === 0 ? width * 0.28 : -width * 0.26);
  box(opaque, 0.72, 1.9, 0.72, chX, height + rise * 0.7, cz + (front > 0 ? 0.7 : -0.7), C.brick);
  box(opaque, 0.86, 0.16, 0.86, chX, height + rise * 0.7 + 1.02, cz + (front > 0 ? 0.7 : -0.7), C.ink);

  // Front face.
  const fz = cz + front * (depth / 2 + 0.03);
  const doorX = cx - width * 0.18;
  const doorY = 1.1;
  box(opaque, 1.05, 2.2, 0.12, doorX, doorY, fz, variant % 3 === 0 ? C.dinerRed : C.diner);
  box(opaque, 1.24, 0.16, 0.2, doorX, 2.3, fz + front * 0.04, C.trim);
  box(opaque, 1.5, 0.2, 1.15, doorX, 2.56, cz + front * (depth / 2 + 0.5), C.trim);
  for (const x of [cx + width * 0.18, cx + width * 0.34]) {
    if (x > cx + width / 2 - 0.5) continue;
    box(opaque, 1.3, 1.25, 0.11, x, 1.95, fz, C.trim);
    box(glow, 1.0, 0.94, 0.07, x, 1.95, fz + front * 0.07, variant % 2 === 0 ? C.window : C.windowSoft);
    box(opaque, 0.08, 0.96, 0.09, x, 1.95, fz + front * 0.1, C.wood);
  }
  // Upper window on the front gable.
  box(opaque, 0.95, 0.95, 0.1, cx + width * 0.04, height + 0.42, fz - front * 0.1, C.trim);
  box(glow, 0.7, 0.68, 0.07, cx + width * 0.04, height + 0.42, fz - front * 0.03, C.windowSoft);

  // Side windows.
  for (const side of [-1, 1]) {
    const sx = cx + side * (width / 2 + 0.03);
    for (const zz of [-depth * 0.24, depth * 0.24]) {
      box(opaque, 0.11, 1.15, 1.1, sx, 1.85, cz + zz, C.trim);
      box(glow, 0.07, 0.85, 0.82, sx + side * 0.06, 1.85, cz + zz, C.window);
    }
  }

  // Driveway from the house to the lane.
  const driveEnd = front > 0 ? cz - front * (depth / 2 + 3.4) : cz - front * (depth / 2 + 3.4);
  void driveEnd;
  const yardDepth = 3.3;
  flatBox(opaque, 2.7, yardDepth, cx + width * 0.24, 0.06, cz + front * (depth / 2 + yardDepth / 2 + 0.1), C.concreteDark, 0.015);
  // Front yard strip.
  flatBox(opaque, width + 0.5, 1.0, cx, 0.022, cz + front * (depth / 2 + 0.55), C.lawnDark);
}

function buildHouses(opaque: Bucket, glow: Bucket): void {
  const houses: Array<[number, number, number, number, number, string, string, 1 | -1, number]> = [
    // North row, fronts face +Z.
    [-35, -25.5, 6, 5, 4.5, "#c9b58f", C.roofBrown, 1, 0],
    [-25, -25.35, 6, 4.3, 3.9, "#8fa0a0", C.roofMauve, 1, 1],
    [-7, -25.75, 6, 4.5, 4.2, "#b98d7d", C.roofTeal, 1, 2],
    [7, -25.75, 6, 4.5, 4.2, "#d2bd98", C.roofBrown, 1, 3],
    [25, -25.35, 6, 4.3, 3.9, "#9b8e9f", C.roofTeal, 1, 4],
    [35, -25.5, 6, 5, 4.5, "#c2a278", C.roofMauve, 1, 5],
    // South row, fronts face -Z.
    [-35, 25, 6, 5, 4.3, "#b8a07f", C.roofTeal, -1, 6],
    [-24.75, 25.25, 4.5, 4.5, 3.8, "#c28f7d", C.roofBrown, -1, 7],
    [24.75, 25.25, 4.5, 4.5, 3.8, "#8d9fa4", C.roofMauve, -1, 8],
    [35, 25, 6, 5, 4.3, "#cdb48c", C.roofBrown, -1, 9],
  ];
  for (const h of houses) {
    buildHouse(opaque, glow, h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], h[8]);
  }
}

function buildCover(opaque: Bucket, glow: Bucket): void {
  void glow;
  const planter = (minX: number, maxX: number, minZ: number, maxZ: number, h: number) => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX;
    const d = maxZ - minZ;
    box(opaque, w, h * 0.58, d, cx, h * 0.29, cz, C.concrete);
    box(opaque, w - 0.14, h * 0.42, d - 0.14, cx, h * 0.79, cz, C.hedge);
    box(opaque, w + 0.1, 0.12, d + 0.1, cx, h * 0.58, cz, C.concreteDark);
  };
  const barrier = (minX: number, maxX: number, minZ: number, maxZ: number, h: number) => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    box(opaque, maxX - minX, h * 0.65, maxZ - minZ, cx, h * 0.325, cz, C.concrete);
    box(opaque, maxX - minX - 0.2, h * 0.35, maxZ - minZ - 0.16, cx, h * 0.825, cz, C.sidewalk);
    box(opaque, 0.5, h * 0.2, maxZ - minZ + 0.06, cx, h * 0.38, cz, C.dinerRed);
  };
  const crates = (minX: number, maxX: number, minZ: number, maxZ: number, h: number) => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX;
    const d = maxZ - minZ;
    box(opaque, w * 0.62, h, d * 0.9, cx - w * 0.18, h / 2, cz, C.woodLight);
    box(opaque, w * 0.52, h * 0.76, d * 0.82, cx + w * 0.25, h * 0.38, cz + 0.06, C.wood);
    box(opaque, w * 0.63, 0.12, d * 0.92, cx - w * 0.18, h * 0.84, cz, C.trim);
    box(opaque, w * 0.54, 0.1, d * 0.84, cx + w * 0.25, h * 0.66, cz + 0.06, C.trim);
    box(opaque, 0.12, h * 0.5, 0.1, cx - w * 0.32, h * 0.35, cz + d * 0.46, C.ink);
  };

  for (const side of [-1, 1]) {
    const sx = (a: number, b: number): [number, number] =>
      side < 0 ? [a, b] : [-b, -a];
    let r = sx(33.0, 35.2);
    planter(r[0], r[1], 5.8, 7.0, 1.05);
    planter(r[0], r[1], -7.0, -5.8, 1.05);
    r = sx(9.7, 11.3);
    planter(r[0], r[1], -1.3, 1.3, 1.05);
    r = sx(26.4, 28.0);
    planter(r[0], r[1], -1.5, 1.5, 1.05);
    r = sx(18.2, 21.8);
    planter(r[0], r[1], 5.6, 6.6, 0.95);
    r = sx(8.6, 10.6);
    barrier(r[0], r[1], -20.0, -18.3, 1.1);
    r = sx(28.5, 30.7);
    crates(r[0], r[1], -20.5, -18.5, 1.35);
    r = sx(9.8, 12.0);
    planter(r[0], r[1], 18.4, 19.6, 1.05);
    r = sx(29.0, 31.0);
    crates(r[0], r[1], 17.4, 19.4, 1.25);
  }
}

function buildPerimeter(opaque: Bucket, glow: Bucket): void {
  // Boundary wall.
  for (const z of [-30.2, 30.2]) {
    box(opaque, 104, 2.2, 0.6, 0, 1.1, z, C.brickDark);
    box(opaque, 104.2, 0.22, 0.78, 0, 2.3, z, C.trim);
  }
  for (const x of [-51.6, 51.6]) {
    box(opaque, 0.6, 2.2, 60.8, x, 1.1, 0, C.brickDark);
    box(opaque, 0.78, 0.22, 61, x, 2.3, 0, C.trim);
  }

  // Distant skyline blocks, mostly softened by dusk and fog.
  const skyline: Array<[number, number, number, number, number, string]> = [
    [-58, -38, 10, 8, 12, "#4b4356"],
    [-38, -42, 12, 7, 8, "#5a4a58"],
    [-16, -43, 10, 8, 15, "#433e52"],
    [8, -42, 14, 8, 9, "#5c4a57"],
    [30, -43, 11, 8, 13, "#484054"],
    [52, -39, 10, 8, 7, "#514859"],
    [-56, 41, 11, 8, 9, "#4a4255"],
    [-30, 42, 12, 8, 13, "#564757"],
    [-4, 43, 14, 9, 8, "#433d51"],
    [24, 42, 10, 8, 14, "#554758"],
    [50, 41, 12, 8, 9, "#473f52"],
  ];
  for (const [x, z, w, d, h, c] of skyline) {
    box(opaque, w, h, d, x, h / 2, z, c);
    box(opaque, w * 0.72, 0.4, d * 0.72, x, h + 0.2, z, "#3a3446");
  }

  // Trees around the perimeter and in the gaps between houses.
  const trees: Array<[number, number, number, "pine" | "round"]> = [
    [-47, -28.5, 7.2, "pine"],
    [-42, 28.7, 6.4, "round"],
    [-20.5, -29.1, 7.8, "pine"],
    [-15.5, 29.2, 6.8, "pine"],
    [-1.5, -29.4, 7.0, "round"],
    [1.5, 29.3, 7.6, "pine"],
    [15.5, -29.2, 6.9, "round"],
    [20.5, 29.0, 7.5, "pine"],
    [42, -28.6, 6.4, "round"],
    [47, 28.7, 7.3, "pine"],
    [-49.2, -14, 7.0, "pine"],
    [-49.3, 15, 6.2, "round"],
    [49.2, -15, 6.8, "pine"],
    [49.2, 14, 7.2, "pine"],
    [-49.2, 25.5, 6.6, "pine"],
    [49.2, -25.5, 7.0, "round"],
  ];
  for (const [x, z, h, type] of trees) {
    cyl(opaque, 0.18, 0.28, h * 0.5, 7, x, h * 0.25, z, C.trunk);
    if (type === "pine") {
      cone(opaque, 2.1, 3.2, 7, x, h * 0.54, z, C.pineDark);
      cone(opaque, 1.65, 2.8, 7, x, h * 0.7, z, C.pine);
      cone(opaque, 1.15, 2.3, 7, x, h * 0.86, z, C.pine);
    } else {
      const g = new THREE.IcosahedronGeometry(2.2, 0);
      g.scale(1, 0.82, 1);
      g.translate(x, h * 0.68, z);
      paint(g, C.pine, opaque);
      const g2 = new THREE.IcosahedronGeometry(1.5, 0);
      g2.translate(x + 1.15, h * 0.6, z - 0.5);
      paint(g2, C.hedgeLight, opaque);
    }
  }

  // Street lamps along the lanes.
  const lampPositions: Array<[number, number]> = [
    [-25, -4.9],
    [-9, 4.9],
    [9, -4.9],
    [25, 4.9],
    [-34, -14.7],
    [-14, -23.1],
    [14, -14.8],
    [34, -23.1],
    [-10, 23.1],
    [10, 14.9],
    [34, 14.9],
    [40, -23.1],
  ];
  for (const [x, z] of lampPositions) {
    cyl(opaque, 0.075, 0.11, 4.3, 7, x, 2.15, z, C.pole);
    box(opaque, 0.08, 0.08, 0.9, x, 4.28, z + (z < 0 ? 0.38 : -0.38), C.pole);
    box(glow, 0.35, 0.16, 0.52, x, 4.17, z + (z < 0 ? 0.72 : -0.72), "#ffe0a6");
    cyl(opaque, 0.16, 0.22, 0.45, 8, x, 0.225, z, C.pole);
  }

  // Bushes and mailboxes near the town hall and houses.
  for (const [x, z] of [
    [-9.5, 7.6],
    [9.5, 7.6],
    [-9.8, -7.5],
    [9.8, -7.5],
    [-29.5, 21.8],
    [29.5, 21.8],
    [-29.5, -22.1],
    [29.5, -22.1],
  ]) {
    const g = new THREE.IcosahedronGeometry(0.62, 0);
    g.scale(1.25, 0.82, 0.9);
    g.translate(x, 0.48, z);
    paint(g, C.hedge, opaque);
  }
}

export interface ArenaGeometrySet {
  opaque: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  rings: THREE.BufferGeometry;
}

export function buildArenaGeometries(): ArenaGeometrySet {
  const opaque: Bucket = [];
  const glow: Bucket = [];
  const rings: Bucket = [];

  buildGround(opaque, glow, rings);
  buildTownHall(opaque, glow);
  buildAnnex(opaque, glow);
  buildLibrary(opaque, glow);
  buildDiner(opaque, glow);
  buildHQ(opaque, glow, "blue");
  buildHQ(opaque, glow, "red");
  buildHouses(opaque, glow);
  buildCover(opaque, glow);
  buildPerimeter(opaque, glow);
  // Decorative round paving at the Town Hall entry.
  void C.roadLine;
  void glow;

  const mergedOpaque = mergeGeometries(opaque, false);
  const mergedGlow = mergeGeometries(glow, false);
  const mergedRings = mergeGeometries(rings, false);
  if (!mergedOpaque || !mergedGlow || !mergedRings) {
    throw new Error("Could not merge Maple Heights arena geometry.");
  }
  for (const g of opaque) g.dispose();
  for (const g of glow) g.dispose();
  for (const g of rings) g.dispose();
  mergedOpaque.computeBoundingSphere();
  mergedGlow.computeBoundingSphere();
  mergedRings.computeBoundingSphere();
  return { opaque: mergedOpaque, glow: mergedGlow, rings: mergedRings };
}
