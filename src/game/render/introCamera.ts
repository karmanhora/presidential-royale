import * as THREE from "three";

/**
 * Run 2.16: intro camera inertialization (moved out of introScene.ts).
 *
 * Each intro phase calls setBase() with its lens pose. After a phase cut, the previous camera
 * pose is kept as an offset over the new base (plus the velocity the camera had at the cut) and
 * decayed by a slightly under-damped spring, so the camera carries momentum through the
 * skyfall -> parachute cut instead of snapping. Every other cut is a hard scene cut: cut(false)
 * clears the carried pose and snaps to the new base. While the intro is paused (dt = 0) the
 * resolved pose is held and the springs do not advance.
 */

// Spring rate (rad/s) for the carried pose; the cut that carries momentum uses this single value.
const CAM_OMEGA = 8.5;

/** Rotation vector (axis * angle, radians) of a quaternion into `out`. */
function quatToRotVec(q: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
  let w = q.w;
  let x = q.x;
  let y = q.y;
  let z = q.z;
  if (w < 0) {
    w = -w;
    x = -x;
    y = -y;
    z = -z;
  }
  const s = Math.sqrt(Math.max(0, 1 - w * w));
  const angle = 2 * Math.acos(Math.min(1, Math.max(-1, w)));
  if (s < 1e-5) return out.set(x * 2, y * 2, z * 2);
  return out.set((x / s) * angle, (y / s) * angle, (z / s) * angle);
}

/** Semi-implicit spring on a vector offset; long frames are split so the step stays stable. */
function springVec(pos: THREE.Vector3, vel: THREE.Vector3, omega: number, zeta: number, dt: number): void {
  if (dt <= 0) return;
  const steps = dt > 0.02 ? Math.ceil(dt / 0.01) : 1;
  const h = dt / steps;
  const k = omega * omega;
  const c = 2 * zeta * omega;
  for (let s = 0; s < steps; s++) {
    vel.x += (-k * pos.x - c * vel.x) * h;
    vel.y += (-k * pos.y - c * vel.y) * h;
    vel.z += (-k * pos.z - c * vel.z) * h;
    pos.addScaledVector(vel, h);
  }
}

export class IntroCameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private reduced = false;

  // Base pose set by the active phase.
  private readonly basePos = new THREE.Vector3();
  private readonly baseQuat = new THREE.Quaternion();
  private baseFov = 38;
  private readonly lookTarget = new THREE.Vector3();
  private readonly lookMat = new THREE.Matrix4();
  private readonly up = new THREE.Vector3(0, 1, 0);

  // Carried pose over the base (offset + velocity springs).
  private readonly posOff = new THREE.Vector3();
  private readonly posVel = new THREE.Vector3();
  private readonly rotVec = new THREE.Vector3();
  private readonly rotVel = new THREE.Vector3();
  private fovOff = 0;
  private fovVel = 0;

  private cutPending = false;
  private blendNext = false;
  private hasPose = false;
  private readonly lastPos = new THREE.Vector3();
  private readonly lastQuat = new THREE.Quaternion();
  private lastFov = 38;
  private readonly velEst = new THREE.Vector3();
  private readonly angEst = new THREE.Vector3();
  private fovEst = 0;
  private readonly qOff = new THREE.Quaternion();
  private readonly qInv = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  /** Reduced motion skips the carried momentum: every cut snaps to its base pose. */
  setReduced(reduced: boolean): void {
    this.reduced = reduced;
  }

  /** Set the target lens pose (position, look-at point and vertical FOV) for this frame. */
  setBase(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number): void {
    this.basePos.set(px, py, pz);
    this.lookTarget.set(tx, ty, tz);
    this.lookMat.lookAt(this.basePos, this.lookTarget, this.up);
    this.baseQuat.setFromRotationMatrix(this.lookMat);
    this.baseFov = fov;
  }

  /** Mark a phase cut. blend = true keeps momentum across it (skyfall -> parachute only). */
  cut(blend: boolean): void {
    this.cutPending = true;
    this.blendNext = blend;
  }

  /** Resolve the camera pose. dt = 0 holds the resolved pose and does not step the springs. */
  resolve(dt: number): void {
    const camera = this.camera;
    const stepDt = dt > 0 ? dt : 0;
    if (this.cutPending) {
      this.cutPending = false;
      // Only the skyfall -> parachute cut carries momentum; the other cuts (suite -> plane,
      // plane -> map, canopy -> touchdown insert, insert -> wide) are hard scene cuts.
      if (this.reduced || !this.hasPose || !this.blendNext) {
        this.posOff.set(0, 0, 0);
        this.posVel.set(0, 0, 0);
        this.rotVec.set(0, 0, 0);
        this.rotVel.set(0, 0, 0);
        this.fovOff = 0;
        this.fovVel = 0;
      } else {
        this.posOff.copy(this.lastPos).sub(this.basePos);
        this.qOff.copy(this.lastQuat).multiply(this.qInv.copy(this.baseQuat).invert());
        quatToRotVec(this.qOff, this.rotVec);
        this.fovOff = this.lastFov - this.baseFov;
        // Carry the velocity the camera had before the cut into the decay.
        this.posVel.copy(this.velEst).clampLength(0, 24);
        this.rotVel.copy(this.angEst).clampLength(0, 14);
        this.fovVel = Math.min(30, Math.max(-30, this.fovEst));
      }
      this.blendNext = false;
    }
    springVec(this.posOff, this.posVel, CAM_OMEGA, 0.9, stepDt);
    springVec(this.rotVec, this.rotVel, CAM_OMEGA * 1.15, 0.9, stepDt);
    if (stepDt > 0) {
      const steps = stepDt > 0.02 ? 2 : 1;
      const h = stepDt / steps;
      for (let s = 0; s < steps; s++) {
        const a = -CAM_OMEGA * CAM_OMEGA * this.fovOff - 2 * 0.9 * CAM_OMEGA * this.fovVel;
        this.fovVel += a * h;
        this.fovOff += this.fovVel * h;
      }
    }
    const angle = this.rotVec.length();
    if (angle > 1e-6) {
      this.qOff.setFromAxisAngle(this.axis.copy(this.rotVec).multiplyScalar(1 / angle), angle);
    } else {
      this.qOff.identity();
    }
    camera.position.copy(this.basePos).add(this.posOff);
    camera.quaternion.copy(this.qOff).multiply(this.baseQuat);
    camera.fov = this.baseFov + this.fovOff;
    camera.updateProjectionMatrix();
    // Keep the camera's real velocity so the next cut can carry it across.
    if (this.hasPose && stepDt > 0) {
      this.velEst.copy(camera.position).sub(this.lastPos).multiplyScalar(1 / stepDt);
      this.qInv.copy(this.lastQuat).invert();
      this.qOff.copy(camera.quaternion).multiply(this.qInv);
      quatToRotVec(this.qOff, this.angEst).multiplyScalar(1 / stepDt);
      this.fovEst = (camera.fov - this.lastFov) / stepDt;
    }
    this.lastPos.copy(camera.position);
    this.lastQuat.copy(camera.quaternion);
    this.lastFov = camera.fov;
    this.hasPose = true;
  }

  /** Length (m) of the carried position offset; 0 once the blend has decayed or snapped. */
  get blend(): number {
    return this.posOff.length();
  }

  /** Length (rad) of the carried rotation offset. */
  get rot(): number {
    return this.rotVec.length();
  }
}
