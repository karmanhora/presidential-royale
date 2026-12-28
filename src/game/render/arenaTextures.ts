import * as THREE from "three";

/**
 * Procedural canvas textures for Maple Heights. Everything is generated in code at
 * startup from a seeded random source so the arena looks the same on every run.
 * Tiles are authored near-neutral and tinted by geometry vertex colours, so one
 * texture can serve several materials (for example brick walls and chimneys).
 */

export type ArenaTextureKey =
  | "grass"
  | "asphalt"
  | "sidewalk"
  | "pavers"
  | "brick"
  | "stucco"
  | "roof"
  | "wood"
  | "stone"
  | "concrete";

export const SIGN_ATLAS_COLS = 4;
export const SIGN_ATLAS_ROWS = 6;

export interface ArenaTextures {
  tiles: Record<ArenaTextureKey, THREE.CanvasTexture>;
  signAtlas: THREE.CanvasTexture;
  lightPool: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type C2D = CanvasRenderingContext2D;

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: C2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create a 2D canvas for arena textures.");
  return { canvas, ctx };
}

function finishTexture(canvas: HTMLCanvasElement, repeat = true, anisotropy = 8): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Draws at (x, y) and the wrapped copies needed for a seamless tile. */
function wrapped(size: number, x: number, y: number, radius: number, draw: (dx: number, dy: number) => void): void {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const px = x + ox;
      const py = y + oy;
      if (px + radius < 0 || px - radius > size || py + radius < 0 || py - radius > size) continue;
      draw(ox, oy);
    }
  }
}

function rect(ctx: C2D, x: number, y: number, w: number, h: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function softBlob(ctx: C2D, x: number, y: number, r: number, color: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function speckle(ctx: C2D, size: number, count: number, rand: () => number, dark: number, light: number, min = 100, max = 255): void {
  for (let i = 0; i < count; i++) {
    const v = Math.round(min + rand() * (max - min));
    ctx.fillStyle = rand() < 0.5 ? `rgba(${v},${v},${v},${dark})` : `rgba(${v},${v},${v},${light})`;
    const s = rand() < 0.85 ? 1 : 2;
    ctx.fillRect(rand() * size, rand() * size, s, s);
  }
}

function crack(ctx: C2D, size: number, rand: () => number, x: number, y: number, steps: number, alpha: number): void {
  let px = x;
  let py = y;
  let ang = rand() * Math.PI * 2;
  ctx.save();
  ctx.strokeStyle = `rgba(34,32,38,${alpha})`;
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(px, py);
  for (let i = 0; i < steps; i++) {
    ang += (rand() - 0.5) * 1.1;
    const len = 6 + rand() * 14;
    const nx = px + Math.cos(ang) * len;
    const ny = py + Math.sin(ang) * len;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const sx = Math.cos(ang) * len;
        const sy = Math.sin(ang) * len;
        ctx.moveTo(px + ox, py + oy);
        ctx.lineTo(px + ox + sx, py + oy + sy);
      }
    }
    px = nx;
    py = ny;
  }
  ctx.stroke();
  ctx.restore();
}

function makeGrass(): HTMLCanvasElement {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(1101);
  rect(ctx, 0, 0, size, size, "#98a385");
  for (let i = 0; i < 26; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 26 + rand() * 46;
    const col = rand() < 0.5 ? "#7a8b6c" : "#aab391";
    const a = 0.16 + rand() * 0.14;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, col, a));
  }
  // Dry / worn patches.
  for (let i = 0; i < 6; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 12 + rand() * 18;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, "#b9b48f", 0.22));
  }
  const blades = ["#6f8162", "#87987a", "#a8b494", "#73855f", "#9aa886", "#647658"];
  ctx.lineCap = "round";
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2 + rand() * 4.5;
    const tilt = (rand() - 0.5) * 2.2;
    ctx.strokeStyle = blades[Math.floor(rand() * blades.length)];
    ctx.globalAlpha = 0.32 + rand() * 0.36;
    ctx.lineWidth = rand() < 0.8 ? 1 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tilt, y - len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  speckle(ctx, size, 1200, rand, 0.1, 0.12, 90, 220);
  return canvas;
}

function makeAsphalt(): HTMLCanvasElement {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(2202);
  rect(ctx, 0, 0, size, size, "#8d8d94");
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 45 + rand() * 110;
    const col = rand() < 0.5 ? "#a2a2a8" : "#7d7d85";
    const a = 0.12 + rand() * 0.14;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, col, a));
  }
  // Faint tyre wear bands and oil stains.
  for (let i = 0; i < 2; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 34 + rand() * 26;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, "#4a4a52", 0.16));
  }
  speckle(ctx, size, 13000, rand, 0.3, 0.28, 96, 190);
  // Small aggregate chips.
  for (let i = 0; i < 520; i++) {
    const v = 130 + Math.floor(rand() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v + 4},0.42)`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 0.8 + rand() * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tar seams and cracks.
  ctx.save();
  ctx.strokeStyle = "rgba(52,50,58,0.34)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  const seamY = 86 + rand() * 40;
  for (let x = -16; x <= size + 16; x += 16) {
    if (x === -16) ctx.moveTo(x, seamY);
    else ctx.lineTo(x, seamY + (rand() - 0.5) * 5);
  }
  ctx.stroke();
  ctx.restore();
  crack(ctx, size, rand, rand() * size, rand() * size, 26, 0.34);
  crack(ctx, size, rand, rand() * size, rand() * size, 20, 0.28);
  crack(ctx, size, rand, rand() * size, rand() * size, 16, 0.22);
  return canvas;
}

function makeSidewalk(): HTMLCanvasElement {
  const size = 512;
  const half = size / 2;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(3303);
  rect(ctx, 0, 0, size, size, "#aeaca6");
  for (let sy = 0; sy < 2; sy++) {
    for (let sx = 0; sx < 2; sx++) {
      const v = 168 + Math.floor(rand() * 14);
      rect(ctx, sx * half, sy * half, half, half, `rgb(${v},${v - 2},${v - 7})`);
      for (let i = 0; i < 7; i++) {
        const x = sx * half + rand() * half;
        const y = sy * half + rand() * half;
        const r = 20 + rand() * 46;
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx * half, sy * half, half, half);
        ctx.clip();
        softBlob(ctx, x, y, r, rand() < 0.5 ? "#d3d0c8" : "#8f8c85", 0.14 + rand() * 0.12);
        ctx.restore();
      }
    }
  }
  speckle(ctx, size, 7000, rand, 0.14, 0.16, 110, 230);
  // Joints on both axes (drawn at the edges so the tile repeats cleanly).
  const joint = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.save();
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(86,82,76,0.72)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(226,222,212,0.34)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0 + (y0 === y1 ? 0 : 4));
    ctx.lineTo(x1 + 4, y1 + (y0 === y1 ? 0 : 4));
    ctx.stroke();
    ctx.restore();
  };
  for (const v of [0, half, size]) {
    joint(v, 0, v, size);
    joint(0, v, size, v);
  }
  crack(ctx, size, rand, 120 + rand() * 260, 80 + rand() * 120, 14, 0.3);
  crack(ctx, size, rand, 300 + rand() * 160, 300 + rand() * 120, 10, 0.22);
  return canvas;
}

function makePavers(): HTMLCanvasElement {
  const size = 512;
  const rowH = 64;
  const brickW = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(4404);
  rect(ctx, 0, 0, size, size, "#5d5751");
  for (let row = 0; row < size / rowH; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < size / brickW + 1; col++) {
      const x = col * brickW + offset;
      const y = row * rowH;
      const v = 168 + Math.floor((rand() - 0.5) * 26);
      const r = v + 6;
      const g = v;
      const b = v - 7;
      rect(ctx, x + 2, y + 2, brickW - 4, rowH - 4, `rgb(${r},${g},${b})`);
      // Bevel light and shade.
      rect(ctx, x + 2, y + 2, brickW - 4, 3, "rgba(255,255,255,0.12)");
      rect(ctx, x + 2, y + rowH - 6, brickW - 4, 4, "rgba(0,0,0,0.16)");
      // Per-paver mottling.
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 2, brickW - 4, rowH - 4);
        ctx.clip();
        softBlob(ctx, x + rand() * brickW, y + rand() * rowH, 18 + rand() * 26, rand() < 0.5 ? "#e0d6c8" : "#8c8478", 0.14);
        ctx.restore();
      }
    }
  }
  speckle(ctx, size, 6500, rand, 0.13, 0.12, 100, 220);
  return canvas;
}

function makeBrick(): HTMLCanvasElement {
  const size = 512;
  const rowH = 32;
  const brickW = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(5505);
  rect(ctx, 0, 0, size, size, "#cfc7ba");
  for (let row = 0; row < size / rowH; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < size / brickW + 1; col++) {
      const x = col * brickW + offset;
      const y = row * rowH;
      const v = 172 + Math.floor((rand() - 0.5) * 40);
      rect(ctx, x + 2.5, y + 2.5, brickW - 5, rowH - 5, `rgb(${v + 4},${v - 2},${v - 8})`);
      rect(ctx, x + 2.5, y + 2.5, brickW - 5, 2.5, "rgba(255,255,255,0.1)");
      rect(ctx, x + 2.5, y + rowH - 5.5, brickW - 5, 3, "rgba(0,0,0,0.18)");
      if (rand() < 0.3) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2.5, y + 2.5, brickW - 5, rowH - 5);
        ctx.clip();
        softBlob(ctx, x + rand() * brickW, y + rowH * 0.5, 20, rand() < 0.5 ? "#e4d8cb" : "#7a6f66", 0.2);
        ctx.restore();
      }
    }
  }
  speckle(ctx, size, 5200, rand, 0.16, 0.1, 90, 220);
  return canvas;
}

function makeStucco(): HTMLCanvasElement {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(6606);
  rect(ctx, 0, 0, size, size, "#c1beb8");
  for (let i = 0; i < 16; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 42;
    const col = rand() < 0.5 ? "#d7d4cd" : "#a29f99";
    const a = 0.1 + rand() * 0.12;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, col, a));
  }
  // Trowel sweeps.
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 12 + rand() * 26;
    const ang = -0.5 + rand() * 1.0;
    ctx.strokeStyle = rand() < 0.5 ? "rgba(255,255,255,0.09)" : "rgba(70,66,60,0.08)";
    ctx.lineWidth = 2 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
  speckle(ctx, size, 5500, rand, 0.1, 0.12, 100, 235);
  return canvas;
}

function makeRoof(): HTMLCanvasElement {
  const size = 512;
  const rowH = 64;
  const tabW = 56;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(7707);
  rect(ctx, 0, 0, size, size, "#5a5a5f");
  for (let row = 0; row < size / rowH; row++) {
    const y = row * rowH;
    const offset = (row % 2) * (tabW / 2);
    // Shadow under the course above.
    rect(ctx, 0, y, size, 9, "#4c4c51");
    for (let col = -1; col < size / tabW + 1; col++) {
      const x = col * tabW + offset;
      const v = 170 + Math.floor((rand() - 0.5) * 24);
      rect(ctx, x + 1.5, y + 8, tabW - 3, rowH - 8, `rgb(${v},${v - 1},${v - 3})`);
      rect(ctx, x + 1.5, y + 8, tabW - 3, 3, "rgba(255,255,255,0.14)");
      // Grit / granule texture per tab.
      for (let i = 0; i < 26; i++) {
        const g = 130 + Math.floor(rand() * 70);
        ctx.fillStyle = `rgba(${g},${g},${g},0.2)`;
        ctx.fillRect(x + 3 + rand() * (tabW - 8), y + 12 + rand() * (rowH - 16), 1.5, 1.5);
      }
    }
    rect(ctx, 0, y, size, 3, "rgba(30,28,34,0.35)");
  }
  return canvas;
}

function makeWood(): HTMLCanvasElement {
  const size = 256;
  const plankH = size / 6;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(8808);
  rect(ctx, 0, 0, size, size, "#b8b2a9");
  for (let i = 0; i < 6; i++) {
    const y = i * plankH;
    const v = 174 + Math.floor((rand() - 0.5) * 18);
    rect(ctx, 0, y, size, plankH, `rgb(${v},${v - 4},${v - 10})`);
    // Grain streaks.
    for (let g = 0; g < 9; g++) {
      const gy = y + 4 + rand() * (plankH - 8);
      ctx.strokeStyle = rand() < 0.5 ? "rgba(255,255,255,0.1)" : "rgba(60,50,44,0.13)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x <= size; x += 32) {
        ctx.lineTo(x, gy + Math.sin((x + i * 40) * 0.05) * 1.4);
      }
      ctx.stroke();
    }
    // Clapboard shadow under each plank.
    rect(ctx, 0, y + plankH - 5, size, 5, "rgba(38,30,28,0.4)");
    rect(ctx, 0, y, size, 2, "rgba(255,255,255,0.16)");
  }
  speckle(ctx, size, 1800, rand, 0.08, 0.08, 100, 220);
  return canvas;
}

function makeStone(): HTMLCanvasElement {
  const size = 512;
  const rowH = 128;
  const blockW = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(9909);
  rect(ctx, 0, 0, size, size, "#8e8a83");
  for (let row = 0; row < size / rowH; row++) {
    const offset = (row % 2) * (blockW / 2);
    for (let col = -1; col < size / blockW + 1; col++) {
      const x = col * blockW + offset;
      const y = row * rowH;
      const v = 190 + Math.floor((rand() - 0.5) * 22);
      rect(ctx, x + 4, y + 4, blockW - 8, rowH - 8, `rgb(${v + 2},${v - 1},${v - 6})`);
      rect(ctx, x + 4, y + 4, blockW - 8, 5, "rgba(255,255,255,0.16)");
      rect(ctx, x + 4, y + rowH - 10, blockW - 8, 6, "rgba(0,0,0,0.18)");
      rect(ctx, x + 4, y + 4, 4, rowH - 8, "rgba(255,255,255,0.08)");
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 4, y + 4, blockW - 8, rowH - 8);
        ctx.clip();
        softBlob(ctx, x + rand() * blockW, y + rand() * rowH, 30 + rand() * 50, rand() < 0.5 ? "#e8e4dc" : "#9a958d", 0.14);
        ctx.restore();
      }
    }
  }
  speckle(ctx, size, 5200, rand, 0.13, 0.12, 100, 230);
  return canvas;
}

function makeConcrete(): HTMLCanvasElement {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = rng(1212);
  rect(ctx, 0, 0, size, size, "#b7b2a9");
  for (let i = 0; i < 14; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 22 + rand() * 44;
    const col = rand() < 0.5 ? "#d0ccc2" : "#98938a";
    const a = 0.1 + rand() * 0.12;
    wrapped(size, x, y, r, (ox, oy) => softBlob(ctx, x + ox, y + oy, r, col, a));
  }
  speckle(ctx, size, 4200, rand, 0.12, 0.12, 100, 225);
  return canvas;
}

interface SignCell {
  lines: string[];
  background: string;
  color: string;
  accent?: string;
  serif?: boolean;
  small?: boolean;
}

const SIGN_CELLS: SignCell[] = [
  { lines: ["GRUMP 270"], background: "#f6eee0", color: "#b3232a", accent: "#b3232a", serif: true },
  { lines: ["SHRUB", "ON MAIN STREET"], background: "#f6eee0", color: "#b3232a", accent: "#b3232a" },
  { lines: ["BYDEN FOR", "MAPLE HEIGHTS"], background: "#f6eee0", color: "#1d4e9e", accent: "#1d4e9e" },
  { lines: ["O'BAMA", "THE ORATOR"], background: "#f6eee0", color: "#1d4e9e", accent: "#1d4e9e", serif: true },
  { lines: ["POLLING PLACE \u2192"], background: "#f6eee0", color: "#3d2c4a", accent: "#3d2c4a" },
  { lines: ["BALLOT", "BOX"], background: "#241423", color: "#f6eee0", accent: "#e7b54a" },
  { lines: ["MAPLE HEIGHTS", "NEWS"], background: "#3d2c4a", color: "#f6eee0", accent: "#e7b54a", small: true },
  { lines: ["ROOF ACCESS \u2191"], background: "#241423", color: "#f6eee0", accent: "#e7b54a" },
  { lines: ["TURN OUT", "RED HQ"], background: "#b3232a", color: "#f6eee0", accent: "#f6eee0" },
  { lines: ["TURN OUT", "BLUE HQ"], background: "#1d4e9e", color: "#f6eee0", accent: "#f6eee0" },
  { lines: ["GRUMP"], background: "#f6eee0", color: "#b3232a", accent: "#b3232a", serif: true },
  { lines: ["BYDEN"], background: "#f6eee0", color: "#1d4e9e", accent: "#1d4e9e", serif: true },
  { lines: ["O'BAMA"], background: "#f6eee0", color: "#1d4e9e", accent: "#1d4e9e", serif: true },
  { lines: ["SHRUB"], background: "#f6eee0", color: "#b3232a", accent: "#b3232a", serif: true },
  { lines: ["VOTE HERE \u2192"], background: "#f6eee0", color: "#3d2c4a", accent: "#e7b54a" },
  { lines: ["MAPLE HEIGHTS"], background: "#3d2c4a", color: "#f6eee0", accent: "#e7b54a", small: true },
  // Meme-format signs and posters (original text only).
  { lines: ["POV: THE DISTRICT", "IS SWINGING"], background: "#f6eee0", color: "#241423", accent: "#c9a227", small: true },
  { lines: ["270 OR BUST"], background: "#241423", color: "#f6eee0", accent: "#c9a227" },
  { lines: ["THIS TOWN HALL", "COULD HAVE BEEN", "AN EMAIL"], background: "#f6eee0", color: "#3d2c4a", accent: "#c9a227", small: true },
  { lines: ["PROVE ME", "WRONG-ISH"], background: "#f6eee0", color: "#241423", accent: "#b3232a" },
  { lines: ["THE FILES", "(REDACTED)"], background: "#241423", color: "#f6eee0", accent: "#f6eee0", small: true },
];

function makeSignAtlas(): HTMLCanvasElement {
  const cellW = 256;
  const cellH = 128;
  const { canvas, ctx } = makeCanvas(cellW * SIGN_ATLAS_COLS, cellH * SIGN_ATLAS_ROWS);
  for (let i = 0; i < SIGN_ATLAS_COLS * SIGN_ATLAS_ROWS; i++) {
    const col = i % SIGN_ATLAS_COLS;
    const row = Math.floor(i / SIGN_ATLAS_COLS);
    const cx = col * cellW;
    const cy = row * cellH;
    const cell = SIGN_CELLS[i] ?? SIGN_CELLS[0];
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cellW, cellH);
    ctx.clip();
    ctx.fillStyle = cell.background;
    ctx.fillRect(cx, cy, cellW, cellH);
    // Inset border.
    ctx.strokeStyle = cell.accent ?? cell.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.strokeRect(cx + 8, cy + 8, cellW - 16, cellH - 16);
    ctx.globalAlpha = 1;
    ctx.fillStyle = cell.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const family = cell.serif
      ? '"Playfair Display", Georgia, "Times New Roman", serif'
      : '"Instrument Sans", "Helvetica Neue", Arial, sans-serif';
    const weight = cell.serif ? "700 italic" : "800";
    const lines = cell.lines;
    const maxWidth = cellW - 44;
    const fit = (text: string, start: number, minimum: number): number => {
      let px = start;
      do {
        ctx.font = `${weight} ${px}px ${family}`;
        if (ctx.measureText(text).width <= maxWidth) break;
        px -= 2;
      } while (px > minimum);
      return px;
    };
    if (lines.length === 1) {
      const px = fit(lines[0], 46, 18);
      ctx.font = `${weight} ${px}px ${family}`;
      ctx.fillText(lines[0], cx + cellW / 2, cy + cellH / 2 + 2);
    } else {
      // Works for any line count (2 or 3): fit each line, then centre the block.
      const threeLine = lines.length >= 3;
      const start = cell.small ? (threeLine ? 30 : 34) : 38;
      const sizes = lines.map((line) => fit(line, start, 14));
      const maxSize = Math.max(...sizes);
      let lineH = Math.min(48, maxSize + 8);
      if (threeLine) lineH = Math.min(lineH, 36);
      const top = cy + cellH / 2 - (lineH * (lines.length - 1)) / 2 + 2;
      lines.forEach((line, li) => {
        ctx.font = `${weight} ${sizes[li]}px ${family}`;
        ctx.fillText(line, cx + cellW / 2, top + li * lineH);
      });
    }
    ctx.restore();
  }
  return canvas;
}

function makeLightPool(): HTMLCanvasElement {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(0.7, "rgba(255,255,255,0.16)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function makeContactShadow(): HTMLCanvasElement {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0.85)");
  g.addColorStop(0.55, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function createArenaTextures(): ArenaTextures {
  const tiles: Record<ArenaTextureKey, THREE.CanvasTexture> = {
    grass: finishTexture(makeGrass()),
    asphalt: finishTexture(makeAsphalt()),
    sidewalk: finishTexture(makeSidewalk()),
    pavers: finishTexture(makePavers()),
    brick: finishTexture(makeBrick()),
    stucco: finishTexture(makeStucco()),
    roof: finishTexture(makeRoof()),
    wood: finishTexture(makeWood()),
    stone: finishTexture(makeStone()),
    concrete: finishTexture(makeConcrete()),
  };
  const signAtlas = finishTexture(makeSignAtlas(), false, 4);
  const lightPool = finishTexture(makeLightPool(), false, 1);
  const contactShadow = finishTexture(makeContactShadow(), false, 1);
  const all: THREE.Texture[] = [...Object.values(tiles), signAtlas, lightPool, contactShadow];
  return {
    tiles,
    signAtlas,
    lightPool,
    contactShadow,
    dispose: () => all.forEach((texture) => texture.dispose()),
  };
}
