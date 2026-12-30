import * as THREE from "three";
import type { CinematicOperative } from "./cinematicOperative";

/**
 * Run 2.14 intro motion layer ("animation words"). The delivered story clips give the base
 * poses; this layer runs after the mixer every frame and adds the craft that makes the jump and
 * the landing read as motion instead of pose-to-pose:
 *   - anticipation crouch on the sill of the plane's real jump opening (read from the JumpPoint
 *     node) with both hands IK-braced on the two jambs;
 *   - hang time in skyfall (the fall eases in, then accelerates) and additive lean into the wind;
 *   - overlapping action: torso, head and arms lag the fall or the canopy sway on springs, which
 *     reads as the suit and tie dragging behind the body;
 *   - counter-rotation: hips turn against the shoulders and the arms swing against each other;
 *   - a kinetic chain through the touchdown roll (feet, hips, spine, chest, neck, head, arms)
 *     with foot locking on the ground contacts and a spring-settled landing recovery.
 * All offsets are additive rotations in the operative's own frame, so the baked clip keeps its
 * timing and nothing here changes simulation state.
 */

interface CraftDebug {
  grip: number;
  gripErr: number;
  grounded: number;
  footDrift: number;
  lag: number;
  sway: number;
  squash: number;
  chain: number;
  rise: number;
  prep: number;
  footY: number;
  footZ: number;
}

const _qRootInv = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _right = new THREE.Vector3();
const _down = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _vL = new THREE.Vector3();
const _vR = new THREE.Vector3();
const _corr = new THREE.Vector3();
// Scratch for solveArm (two-bone arm IK).
const _aS = new THREE.Vector3();
const _aE = new THREE.Vector3();
const _aW = new THREE.Vector3();
const _aT = new THREE.Vector3();
const _aDir = new THREE.Vector3();
const _aPerp = new THREE.Vector3();
const _aP = new THREE.Vector3();
const _aCur = new THREE.Vector3();
const _aWant = new THREE.Vector3();
const _aQ = new THREE.Quaternion();
const _aQp = new THREE.Quaternion();
const _aQd = new THREE.Quaternion();
const _aLocal = new THREE.Quaternion();

export function smooth01(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Critically damped-ish spring used for the overlap and settle channels (semi-implicit Euler). */
class Spring {
  x = 0;
  v = 0;
  step(target: number, omega: number, zeta: number, dt: number): number {
    if (dt <= 0) return this.x;
    const steps = dt > 0.02 ? Math.ceil(dt / 0.01) : 1;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = omega * omega * (target - this.x) - 2 * zeta * omega * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v: number): void {
    this.v += v;
  }
  reset(): void {
    this.x = 0;
    this.v = 0;
  }
}

const CHAIN_JOINTS = 6; // hips, spine, chest, neck, head, arms
const FOOT_REST_Y = 0.095; // Foot bone height above the sole in the rest pose
// Touchdown kicks in clip seconds: [clip time, channel, velocity]. Channel 0 is the hip squash,
// 1..6 the chain (hips, spine, chest, neck, head, arms) and 7 the rise.
const LAND_KICKS: ReadonlyArray<readonly [number, number, number]> = [
  [0.08, 0, -4.5],
  [0.08, 1, -3.0],
  [0.11, 2, -3.2],
  [0.14, 3, -3.0],
  [0.17, 4, -2.6],
  [0.2, 5, -2.8],
  [0.23, 6, -2.2],
  [0.85, 0, -1.8],
  [1.02, 7, 3.4],
  [1.02, 2, 1.2],
];

export class OperativeCraft {
  readonly debug: CraftDebug = {
    grip: 0,
    gripErr: 0,
    grounded: 0,
    footDrift: 0,
    lag: 0,
    sway: 0,
    squash: 0,
    chain: 0,
    rise: 0,
    prep: 0,
    footY: 0,
    footZ: 0,
  };

  private readonly windLag = new Spring();
  private readonly headLag = new Spring();
  private readonly swayLag = new Spring();
  private readonly squash = new Spring();
  private readonly chain: Spring[] = Array.from({ length: CHAIN_JOINTS }, () => new Spring());
  private readonly rise = new Spring();
  private readonly planted: [boolean, boolean] = [false, false];
  private readonly lockX: [number, number] = [0, 0];
  private readonly lockZ: [number, number] = [0, 0];
  private readonly footW: [number, number] = [0, 0];
  private readonly footOff = new THREE.Vector3();
  private lastClipT = -1;

  constructor(
    private readonly op: CinematicOperative,
    private readonly index: number,
  ) {}

  reset(): void {
    this.windLag.reset();
    this.headLag.reset();
    this.swayLag.reset();
    this.squash.reset();
    for (const spring of this.chain) spring.reset();
    this.rise.reset();
    this.planted[0] = this.planted[1] = false;
    this.footW[0] = this.footW[1] = 0;
    this.footOff.set(0, 0, 0);
    this.lastClipT = -1;
    this.debug.grip = 0;
    this.debug.gripErr = 0;
    this.debug.grounded = 0;
    this.debug.footDrift = 0;
    this.debug.lag = 0;
    this.debug.sway = 0;
    this.debug.squash = 0;
    this.debug.chain = 0;
    this.debug.rise = 0;
    this.debug.prep = 0;
    this.debug.footY = 0;
    this.debug.footZ = 0;
  }

  /* ------------------------------------------------------------------ helpers */

  /**
   * Additive rotation on one bone, expressed in the operative's own frame (X = pitch, positive
   * tips the head back; Y = yaw; Z = roll, positive tips toward the operative's left), converted
   * to the bone's parent space so it works on any rest orientation in the delivered rig.
   */
  private boneRot(name: string, x: number, y: number, z: number): void {
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-5) return;
    const bone = this.op.getBone(name);
    if (!bone || !bone.parent) return;
    _qRootInv.copy(this.op.root.quaternion).invert();
    bone.parent.getWorldQuaternion(_qParent);
    _qParent.premultiply(_qRootInv); // parent orientation relative to the operative root
    _euler.set(x, y, z, "XYZ");
    _qDelta.setFromEuler(_euler);
    _qLocal.copy(_qParent).invert().multiply(_qDelta).multiply(_qParent);
    bone.quaternion.premultiply(_qLocal);
  }

  /**
   * Two-bone arm IK (analytic): swings the upper arm and forearm so the wrist lands on `target`,
   * with the elbow pushed toward `pole`, then aims the hand bone along `aimDir` (fingers run
   * along the hand bone's +Y). Weight blends the solution over the clip pose. Returns the
   * remaining wrist-to-target error in metres.
   */
  private solveArm(
    side: "Left" | "Right",
    target: THREE.Vector3,
    weight: number,
    pole: THREE.Vector3,
    aimDir: THREE.Vector3 | null,
  ): number {
    if (weight <= 0.001) return 0;
    const upper = this.op.getBone(`${side}UpperArm`);
    const lower = this.op.getBone(`${side}LowerArm`);
    const hand = this.op.getBone(`${side}Hand`);
    if (!upper || !lower || !hand) return 0;
    this.op.root.updateMatrixWorld(true);

    // Module scratch (solveArm runs once per arm in sequence, never re-enters): no per-frame
    // Vector3 / Quaternion allocation while the hands are on the jambs.
    const S = _aS;
    const E = _aE;
    const W = _aW;
    const T = _aT;
    const dir = _aDir;
    const perp = _aPerp;
    const P = _aP;
    const cur = _aCur;
    const want = _aWant;
    const q = _aQ;
    const qp = _aQp;
    const qd = _aQd;
    const local = _aLocal;

    upper.getWorldPosition(S);
    lower.getWorldPosition(E);
    hand.getWorldPosition(W);
    const a = S.distanceTo(E);
    const b = E.distanceTo(W);
    dir.copy(target).sub(S);
    const d = dir.length();
    if (d < 1e-5) dir.set(0, -1, 0);
    else dir.multiplyScalar(1 / d);
    const dc = Math.min(a + b - 0.02, Math.max(Math.abs(a - b) + 0.02, d));
    T.copy(S).addScaledVector(dir, dc);
    const along = (dc * dc + a * a - b * b) / (2 * dc);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    perp.copy(pole).sub(S);
    perp.addScaledVector(dir, -perp.dot(dir));
    if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0).addScaledVector(dir, dir.y);
    perp.normalize();
    P.copy(S).addScaledVector(dir, along).addScaledVector(perp, h);

    // Upper arm: swing the elbow direction from E−S to P−S.
    cur.copy(E).sub(S).normalize();
    want.copy(P).sub(S).normalize();
    qd.setFromUnitVectors(cur, want);
    upper.getWorldQuaternion(q);
    q.premultiply(qd);
    if (upper.parent) {
      upper.parent.getWorldQuaternion(qp);
      qp.invert();
    } else qp.identity();
    local.copy(qp).multiply(q);
    upper.quaternion.slerp(local, weight);
    upper.updateMatrixWorld(true);

    // Forearm: swing the hand direction from W−E to T−E.
    lower.getWorldPosition(E);
    hand.getWorldPosition(W);
    cur.copy(W).sub(E).normalize();
    want.copy(T).sub(E).normalize();
    qd.setFromUnitVectors(cur, want);
    lower.getWorldQuaternion(q);
    q.premultiply(qd);
    if (lower.parent) {
      lower.parent.getWorldQuaternion(qp);
      qp.invert();
    } else qp.identity();
    local.copy(qp).multiply(q);
    lower.quaternion.slerp(local, weight);
    lower.updateMatrixWorld(true);

    // Wrist: point the fingers down onto the frame corner and slightly into the sill.
    if (aimDir) {
      hand.getWorldQuaternion(q);
      cur.set(0, 1, 0).applyQuaternion(q);
      want.copy(aimDir).normalize();
      qd.setFromUnitVectors(cur, want);
      q.premultiply(qd);
      if (hand.parent) {
        hand.parent.getWorldQuaternion(qp);
        qp.invert();
      } else qp.identity();
      local.copy(qp).multiply(q);
      hand.quaternion.slerp(local, weight * 0.9);
    }
    hand.getWorldPosition(W);
    return W.distanceTo(target);
  }

  /* ------------------------------------------------------------------ jump door */

  /** Both hands IK-braced on the two jambs of the plane's jump opening (called after op.update). */
  doorGrip(weight: number, gripLeft: THREE.Vector3, gripRight: THREE.Vector3): void {
    this.debug.grip = weight;
    this.debug.gripErr = 0;
    if (weight <= 0.001) return;
    const rootQ = this.op.root.quaternion;
    _right.set(1, 0, 0).applyQuaternion(rootQ);
    _down.set(0, -1, 0).applyQuaternion(rootQ);
    _fwd.set(0, 0, -1).applyQuaternion(rootQ);
    // Fingers point down and curl slightly back into the opening (the operative faces outward).
    _aim.copy(_down).multiplyScalar(0.9).addScaledVector(_fwd, -0.25).addScaledVector(_right, 0.1).normalize();
    _pole.copy(gripLeft).addScaledVector(_right, -0.55).addScaledVector(_down, 0.25);
    const errL = this.solveArm("Left", gripLeft, weight, _pole, _aim);
    _pole.copy(gripRight).addScaledVector(_right, 0.55).addScaledVector(_down, 0.25);
    const errR = this.solveArm("Right", gripRight, weight, _pole, _aim);
    this.debug.gripErr = Math.max(errL, errR);
  }

  /** Launch and free-fall out of the door: wind layers build up as the operative tips into skyfall. */
  jumpFlight(dt: number, et: number, reduced: boolean): void {
    this.debug.grip = 0;
    this.debug.gripErr = 0;
    this.skyfall(dt, et + 0.6, Math.min(1, et / 0.65), reduced);
  }

  /* ------------------------------------------------------------------ skyfall */

  skyfall(dt: number, st: number, k: number, reduced: boolean): void {
    const kc = Math.min(1, Math.max(0, k));
    const speed = Math.min(1, Math.pow(kc, 0.55)); // fall speed after the hang beat
    const lag = this.windLag.step(speed, 4.0, 0.85, dt);
    const head = this.headLag.step(speed, 2.8, 0.8, dt);
    const wave = reduced ? 0 : Math.sin(st * 2.7 + this.index * 1.3);
    const flutter = reduced ? 0 : Math.sin(st * 10.5 + this.index) * 0.018 * speed;
    this.debug.lag = lag;

    // Additive lean into the wind: the torso arches back against the rushing air a beat late
    // (the spring lag is the suit and tie trailing behind the body), with a small cloth flutter.
    this.boneRot("Spine", 0.07 * lag + flutter, -0.05 * wave, 0.04 * wave);
    this.boneRot("Chest", 0.09 * lag - flutter, 0.08 * wave, 0.03 * wave);
    this.boneRot("Neck", 0.05 * head, 0, 0);
    this.boneRot("Head", 0.07 * head - 0.05 * speed, -0.04 * wave, 0);

    // Counter-rotation: hips turn against the shoulders, arms swing against each other, legs
    // trail the opposite way so no two halves of the body lock together.
    this.boneRot("Hips", -0.02 * lag, -0.10 * wave, -0.05 * wave);
    this.boneRot("LeftUpperArm", 0.14 * wave, 0, 0.10 * wave);
    this.boneRot("RightUpperArm", -0.14 * wave, 0, 0.10 * wave);
    this.boneRot("LeftUpperLeg", -0.06 * wave, 0, 0);
    this.boneRot("RightUpperLeg", 0.06 * wave, 0, 0);
  }

  /* ------------------------------------------------------------------ parachute */

  parachute(dt: number, pt: number, swayTarget: number, prep: number, reduced: boolean): void {
    const sway = this.swayLag.step(swayTarget, 3.4, 0.5, dt); // delayed pendulum under the canopy
    const flutter = reduced ? 0 : Math.sin(pt * 8.5 + this.index) * 0.02;
    this.debug.sway = sway;
    this.debug.prep = prep;

    // Sway overlap: the torso trails the canopy, hips counter-roll against the shoulder line.
    this.boneRot("Hips", -0.02 * sway + 0.03 * prep, 0.05 * sway, -0.06 * sway);
    this.boneRot("Spine", 0.05 * sway - 0.04 * prep + flutter, -0.04 * sway, 0.05 * sway);
    this.boneRot("Chest", 0.07 * sway - 0.07 * prep - flutter, -0.05 * sway, 0.06 * sway);
    this.boneRot("Neck", 0.02 * sway - 0.03 * prep, 0.02 * sway, -0.03 * sway);
    this.boneRot("Head", 0.03 * sway - 0.05 * prep, 0.03 * sway, -0.04 * sway);

    // Hands on the risers: small pulls with the canopy, then the arms drop into landing prep.
    this.boneRot("LeftUpperArm", -0.20 * prep, 0, -0.05 * sway + 0.05 * prep);
    this.boneRot("RightUpperArm", -0.20 * prep, 0, 0.05 * sway - 0.05 * prep);
    this.boneRot("LeftLowerArm", -0.10 * prep, 0, 0);
    this.boneRot("RightLowerArm", -0.10 * prep, 0, 0);

    // Legs tuck under the canopy so the boots are ready for touchdown.
    this.boneRot("LeftUpperLeg", 0.24 * prep, 0, 0);
    this.boneRot("RightUpperLeg", 0.24 * prep, 0, 0);
    this.boneRot("LeftLowerLeg", -0.34 * prep, 0, 0);
    this.boneRot("RightLowerLeg", -0.34 * prep, 0, 0);
  }

  /* ------------------------------------------------------------------ touchdown */

  /**
   * Foot locking: pin the boots to the spot where they touched down. Two short lock windows
   * follow the clip: the landing contact (crouch before the roll) and the settle after the
   * rise. The roll's own replant is left to the clip because the boots step there. Each window
   * re-captures its lock spots and eases the root back to the spawn point when it ends.
   */
  private footLockStep(dt: number, clipT: number, groundY: number): void {
    const lf = this.op.getBone("LeftFoot");
    const rf = this.op.getBone("RightFoot");
    if (!lf || !rf) return;
    this.op.root.updateMatrixWorld(true);
    lf.getWorldPosition(_vL);
    rf.getWorldPosition(_vR);
    this.debug.footY = Math.min(_vL.y, _vR.y);
    this.debug.footZ = _vL.z;
    const lockW =
      smooth01(0.1, 0.125, clipT) * (1 - smooth01(0.2, 0.26, clipT)) +
      0.8 * smooth01(1.22, 1.3, clipT) * (1 - smooth01(1.46, 1.62, clipT));
    const locking = lockW > 0.04;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let wsum = 0;
    let drift = 0;
    let groundedCount = 0;
    for (let i = 0; i < 2; i++) {
      const p = i === 0 ? _vL : _vR;
      const grounded = p.y <= groundY + 0.16;
      if (grounded) groundedCount++;
      const wTarget = grounded && locking ? 1 : 0;
      this.footW[i] += (wTarget - this.footW[i]) * (1 - Math.exp(-24 * dt));
      if (!locking) {
        this.planted[i] = false;
        continue;
      }
      if (grounded && !this.planted[i]) {
        this.planted[i] = true;
        this.lockX[i] = p.x;
        this.lockZ[i] = p.z;
      } else if (!grounded && this.footW[i] < 0.3) {
        this.planted[i] = false;
      }
      if (this.planted[i] && this.footW[i] > 0.01) {
        const w = this.footW[i] * lockW;
        cx += (this.lockX[i] - p.x) * w;
        cz += (this.lockZ[i] - p.z) * w;
        cy += (groundY + FOOT_REST_Y - p.y) * w;
        wsum += w;
        drift = Math.max(drift, Math.hypot(this.lockX[i] - p.x, this.lockZ[i] - p.z));
      }
    }
    const gain = 1 - Math.exp(-16 * dt);
    if (wsum > 0.02) {
      _corr.set(cx / wsum, Math.min(0.035, Math.max(-0.035, cy / wsum)), cz / wsum).clampLength(0, 0.3);
      this.footOff.addScaledVector(_corr, gain);
    } else {
      this.footOff.multiplyScalar(Math.exp(-12 * dt));
    }
    this.footOff.clampLength(0, 0.3);
    this.footOff.y = Math.min(0.035, Math.max(-0.035, this.footOff.y));
    this.op.root.position.x += this.footOff.x;
    this.op.root.position.y += this.footOff.y;
    this.op.root.position.z += this.footOff.z;
    this.op.root.updateMatrixWorld(true);
    this.debug.grounded = groundedCount;
    this.debug.footDrift = locking ? drift : 0;
  }

  /**
   * Touchdown roll, foot lock and recovery. `clipT` is the story_land_roll time (seconds), so
   * the chain events follow the clip: feet touch at 0.08, the roll runs 0.25–0.96, the boots
   * replant at 0.85, the body rises at 1.02 and settles by 1.72.
   */
  land(dt: number, clipT: number, lt: number, groundY: number, reduced: boolean): void {
    if (clipT > this.lastClipT) {
      for (const k of LAND_KICKS) {
        if (this.lastClipT < k[0] && clipT >= k[0]) {
          if (k[1] === 0) this.squash.kick(k[2]);
          else if (k[1] === 7) this.rise.kick(k[2]);
          else this.chain[k[1] - 1].kick(k[2]);
        }
      }
    }
    this.lastClipT = clipT;
    this.squash.step(0, 10.5, 0.55, dt);
    for (const spring of this.chain) spring.step(0, 11, 0.6, dt);
    this.rise.step(0, 6.2, 0.48, dt);
    this.footLockStep(dt, clipT, groundY);

    const rollW = smooth01(0.18, 0.36, clipT) * (1 - smooth01(0.96, 1.14, clipT));
    const rec = smooth01(1.28, 1.72, clipT);
    const tilt = this.index % 2 === 0 ? 1 : -1;
    const breath = Math.sin(lt * 2.7 + this.index * 1.1);
    const flutter = reduced ? 0 : Math.sin(clipT * 15 + this.index) * 0.02 * rollW;
    const c0 = this.chain[0].x;
    const c1 = this.chain[1].x;
    const c2 = this.chain[2].x;
    const c3 = this.chain[3].x;
    const c4 = this.chain[4].x;
    const c5 = this.chain[5].x;
    const rise = this.rise.x;

    // Kinetic chain: every joint takes its own kick a few frames after the one below it, so the
    // impact travels up from the boots and the rise unwinds back down. The roll also leans to
    // one side per operative, with the shoulders counter-rotating against the hips.
    this.boneRot("Hips", 0.35 * c0, 0.04 * tilt * rollW, -0.10 * rollW * tilt);
    this.boneRot("Spine", 0.45 * c1 - 0.10 * rollW + 0.05 * rise, 0, 0.05 * rollW * tilt);
    this.boneRot(
      "Chest",
      0.55 * c2 - 0.12 * rollW + 0.07 * rise + flutter + 0.012 * breath * rec,
      0.05 * tilt * rollW,
      0.11 * rollW * tilt,
    );
    this.boneRot("Neck", 0.5 * c3 - 0.06 * rollW + 0.04 * rise, 0, -0.04 * rollW * tilt);
    this.boneRot(
      "Head",
      0.6 * c4 - 0.09 * rollW + 0.05 * rise - 0.01 * Math.sin(lt * 2.7 + this.index * 1.1 - 0.6) * rec,
      0,
      -0.05 * rollW * tilt,
    );
    this.boneRot(
      "LeftUpperArm",
      0.4 * c5 + 0.22 * rollW - 0.16 * rise,
      0,
      0.12 * rollW * tilt + 0.015 * breath * rec,
    );
    this.boneRot(
      "RightUpperArm",
      0.4 * c5 + 0.22 * rollW - 0.16 * rise,
      0,
      0.12 * rollW * tilt - 0.015 * breath * rec,
    );
    this.boneRot("LeftLowerArm", 0.3 * c5 + 0.26 * rollW - 0.08 * rise, 0, 0);
    this.boneRot("RightLowerArm", 0.3 * c5 + 0.26 * rollW - 0.08 * rise, 0, 0);

    // Impact squash rides the hips vertically on top of the clip.
    const hips = this.op.getBone("Hips");
    if (hips) hips.position.y += Math.min(0.07, Math.max(-0.14, this.squash.x * 0.16));
    this.debug.squash = this.squash.x;
    this.debug.chain = c2;
    this.debug.rise = rise;
  }
}
