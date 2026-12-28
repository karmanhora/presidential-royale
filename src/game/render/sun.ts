import * as THREE from "three";

/**
 * Shared sunset direction. The key light casts shadows along the same azimuth as
 * the visible sun disc and the backdrop gap, so shadows, sky glow and horizon
 * silhouettes agree.
 *
 * Azimuth is measured in the XZ plane (see map: +x east, +z south).
 */
export const SUN_AZIMUTH = Math.atan2(0.66, -0.74);

/** Direction toward the visible sun disc, low on the skyline (about 6.6° up). */
export const SUN_DIR = new THREE.Vector3(-0.74, 0.115, 0.66).normalize();

/**
 * Key light position: same azimuth as the disc, raised to about 21° elevation.
 * The disc is drawn lower for looks; a 6.6° light would throw 8× height shadows
 * across the whole map and darken the play space.
 */
export const SUN_LIGHT_POS = new THREE.Vector3(Math.cos(SUN_AZIMUTH) * 66, 24, Math.sin(SUN_AZIMUTH) * 66);
