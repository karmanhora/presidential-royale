import * as THREE from "three";
import { clamp } from "../math";
import type { MapSky } from "../maps/types";

/**
 * Sky dome, early stars, sun disc and halo for one map lighting preset. Shared by the live
 * arena renderer and the match intro so both show the same sky.
 */
export function buildSky(sky: MapSky, sunDir: readonly [number, number, number]): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(260, 32, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const horizon = new THREE.Color(sky.horizon);
  const rose = new THREE.Color(sky.rose);
  const top = new THREE.Color(sky.top);
  const below = new THREE.Color(sky.below);
  const sunTint = new THREE.Color(sky.sunTint);
  const tmp = new THREE.Color();
  const skyLift = sky.skyLift;
  const sdx = sunDir[0];
  const sdy = sunDir[1];
  const sdz = sunDir[2];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / 260;
    const y = position.getY(i) / 260;
    const z = position.getZ(i) / 260;
    if (y < 0) {
      tmp.copy(horizon).lerp(below, clamp(-y * 2.4, 0, 1));
    } else if (y < 0.26) {
      tmp.copy(horizon).lerp(rose, y / 0.26);
    } else {
      const t = clamp((y - 0.26) / 0.62, 0, 1);
      tmp.copy(rose).lerp(top, Math.pow(t, 0.8));
    }
    // Warm glow around the low sun and a brighter band along the horizon beneath it.
    const towardSun = Math.max(0, x * sdx + y * sdy + z * sdz);
    const horizonBand = Math.exp(-Math.abs(y - 0.04) * 9) * Math.max(0, x * sdx + z * sdz) * 0.2;
    const glowAmt = clamp(Math.pow(towardSun, 8) * 0.34 + Math.pow(towardSun, 40) * 0.44 + horizonBand, 0, 0.72);
    tmp.lerp(sunTint, glowAmt);
    colors[i * 3] = tmp.r * skyLift;
    colors[i * 3 + 1] = tmp.g * skyLift;
    colors[i * 3 + 2] = tmp.b * skyLift;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  group.add(mesh);

  // Early stars in the upper dome, fading out toward the bright horizon.
  const STAR_COUNT = sky.stars;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  let starSeed = 4242;
  const srand = (): number => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    const az = srand() * Math.PI * 2;
    const sy = 0.2 + Math.pow(srand(), 0.7) * 0.78;
    const ring = Math.sqrt(Math.max(0.01, 1 - sy * sy));
    starPos[i * 3] = Math.cos(az) * ring * 236;
    starPos[i * 3 + 1] = sy * 236;
    starPos[i * 3 + 2] = Math.sin(az) * ring * 236;
    const warm = srand();
    const fade = Math.min(1, Math.max(0, (sy - 0.18) / 0.42));
    const b = (0.35 + Math.pow(srand(), 1.6) * 1.15) * fade;
    starCol[i * 3] = b * (0.9 + warm * 0.3);
    starCol[i * 3 + 1] = b * 0.95;
    starCol[i * 3 + 2] = b * (1.15 - warm * 0.2);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 1.8,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  group.add(stars);

  // Sun disc and soft halo, far outside the playable space. Colours exceed 1.0 so
  // the half-res bloom pass catches the disc while ACES rolls the core off to warm white.
  const discPos = new THREE.Vector3(sdx, sdy, sdz).multiplyScalar(246);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(7.5, 28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.6, 2.5, 1.45), transparent: true, opacity: 0.96, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  disc.position.copy(discPos);
  disc.lookAt(0, 0, 0);
  disc.renderOrder = -9;
  disc.frustumCulled = false;
  group.add(disc);
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(25, 28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.5, 1.15, 0.62), transparent: true, opacity: 0.26, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  halo.position.copy(new THREE.Vector3(sdx, sdy, sdz).multiplyScalar(244));
  halo.lookAt(0, 0, 0);
  halo.renderOrder = -9;
  halo.frustumCulled = false;
  group.add(halo);
  return group;
}
