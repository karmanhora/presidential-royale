import * as THREE from "three";
import type { Politician, Team } from "../../data/roster";

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export interface NameplateHandle {
  readonly sprite: THREE.Sprite;
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  draw(): void;
  /** Show an SVG banner (data URL) as the plate, or null to return to the classic pill. */
  setBanner(url: string | null): void;
  /** True while a banner image is the active plate (probes read this). */
  hasBanner(): boolean;
  dispose(): void;
}

/**
 * Team nameplate billboard shared by both character backends (GLB and primitive fallback)
 * so the swap to the GLB keeps the same single sprite in the scene. An equipped nameplate
 * banner (item shop) replaces the pill with the delivered SVG artwork, drawn with the player
 * name and level title filled in.
 */
export function createNameplate(politician: Politician): NameplateHandle {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  sprite.scale.set(1.34, 0.335, 1);
  sprite.position.set(0, 2.2, 0);
  sprite.renderOrder = 5;

  const teamColor = hex(TEAM_HEX[politician.team]);
  let bannerUrl: string | null = null;
  let bannerImage: HTMLImageElement | null = null;
  let bannerSerial = 0;

  const drawBanner = (): void => {
    const ctx = canvas.getContext("2d");
    if (!ctx || !bannerImage) return;
    ctx.clearRect(0, 0, 512, 128);
    // Fit the 5:1 artwork into the 512 x 128 plate (keeps its aspect, centred vertically).
    const w = 512;
    const h = (w * bannerImage.height) / Math.max(1, bannerImage.width);
    const y = (128 - h) / 2;
    ctx.drawImage(bannerImage, 0, y, w, h);
    // Thin ink keyline so a pale banner still reads on bright backdrops.
    roundedRectPath(ctx, 2, y + 2, w - 4, h - 4, 12);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(36, 20, 35, 0.35)";
    ctx.stroke();
    texture.needsUpdate = true;
  };

  const draw = (): void => {
    if (bannerImage) {
      drawBanner();
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 128);
    roundedRectPath(ctx, 8, 14, 496, 100, 50);
    ctx.fillStyle = "rgba(246, 238, 224, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(36, 20, 35, 0.22)";
    ctx.stroke();
    ctx.fillStyle = teamColor;
    ctx.beginPath();
    ctx.arc(64, 64, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f6eee0";
    ctx.font = '700 42px "Instrument Sans", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(politician.party, 64, 67);
    ctx.fillStyle = "#241423";
    ctx.font = 'italic 700 52px "Playfair Display", Georgia, serif';
    ctx.textAlign = "left";
    ctx.fillText(politician.lastName.toUpperCase(), 116, 69);
    texture.needsUpdate = true;
  };
  draw();

  return {
    sprite,
    canvas,
    texture,
    draw,
    setBanner(url: string | null): void {
      const serial = ++bannerSerial;
      bannerUrl = url;
      if (!url) {
        bannerImage = null;
        draw();
        return;
      }
      const image = new Image();
      image.decoding = "async";
      image.onload = () => {
        if (serial !== bannerSerial) return;
        bannerImage = image;
        drawBanner();
      };
      image.onerror = () => {
        if (serial === bannerSerial) bannerImage = null;
      };
      image.src = url;
    },
    hasBanner(): boolean {
      return bannerUrl !== null && bannerImage !== null;
    },
    dispose(): void {
      (sprite.material as THREE.SpriteMaterial).dispose();
      texture.dispose();
    },
  };
}
