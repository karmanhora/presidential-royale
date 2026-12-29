import * as THREE from "three";
import type { Team } from "../../data/roster";
import type { BackBlingKind, HatKind } from "../../data/shop";

/**
 * Run 2.4: procedural hats and back bling. Owned by no external asset: every piece is built from
 * Three.js primitives on the operative's Head / Chest bones, so it follows the idle, run and emote
 * animations for free. Pieces use only team colours plus neutral trim (cream, ink, gold, leather),
 * so camo / suit colours never bleed into them: red operatives always get red trim, blue get blue.
 * Used by the match rigs (player + bots) and the shop / loadout previews through
 * applyOperativeCosmetics.
 */

const TEAM_HEX: Record<Team, string> = { red: "#b3232a", blue: "#1d4e9e" };
const TEAM_DEEP: Record<Team, string> = { red: "#8f1a22", blue: "#173f80" };
const CREAM = "#f6eee0";
const INK = "#241423";
const GOLD = "#d9b13b";
const TAN = "#c9a86a";
const HARD_HAT = "#e7b247";
const LEATHER = "#3a2416";
const PALE = "#c9b99f";

/** Head-bone local placement: sits on the crown of the head, a touch forward. */
const HAT_POS = new THREE.Vector3(0, 0.262, -0.012);
/** Chest-bone local placement: flat on the back of the jacket. */
const BACK_POS = new THREE.Vector3(0, 0.02, 0.2);

interface MatOpts {
  rough?: number;
  metal?: number;
  side?: THREE.Side;
}

/** Small builder: one group, materials cached by finish, every mesh tagged for disposal. */
class Kit {
  readonly group = new THREE.Group();
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();

  mat(hex: string, opts: MatOpts = {}): THREE.MeshStandardMaterial {
    const rough = opts.rough ?? 0.7;
    const metal = opts.metal ?? 0;
    const side = opts.side ?? THREE.FrontSide;
    const key = `${hex}|${rough}|${metal}|${side}`;
    let material = this.mats.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: rough, metalness: metal, side });
      this.mats.set(key, material);
    }
    return material;
  }

  add(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.userData.prAccessory = true;
    this.group.add(mesh);
    return mesh;
  }
}

function buildHat(kind: HatKind, team: Team): THREE.Group {
  const kit = new Kit();
  const teamMat = kit.mat(TEAM_HEX[team], { rough: 0.62 });
  const bandMat = kit.mat(TEAM_DEEP[team], { rough: 0.58, side: THREE.DoubleSide });
  const gold = kit.mat(GOLD, { rough: 0.32, metal: 0.65 });
  switch (kind) {
    case "campaign-cap": {
      kit.add(new THREE.CylinderGeometry(0.108, 0.122, 0.095, 24), teamMat, 0, 0.05, 0);
      kit.add(new THREE.SphereGeometry(0.108, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), teamMat, 0, 0.097, 0);
      // Brim: the front half of a disc, slightly forward of the crown.
      kit.add(new THREE.CylinderGeometry(0.16, 0.16, 0.018, 24, 1, false, Math.PI * 0.56, Math.PI * 0.88), teamMat, 0, 0.014, -0.018);
      const badge = kit.add(new THREE.CircleGeometry(0.036, 5), gold, 0, 0.06, -0.113);
      badge.rotation.set(0, Math.PI, Math.PI / 2);
      kit.add(new THREE.SphereGeometry(0.016, 10, 8), gold, 0, 0.205, 0);
      return kit.group;
    }
    case "hard-hat": {
      const shell = kit.mat(HARD_HAT, { rough: 0.42 });
      kit.add(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), shell, 0, 0, 0);
      kit.add(new THREE.BoxGeometry(0.04, 0.05, 0.235), shell, 0, 0.108, 0);
      kit.add(new THREE.CylinderGeometry(0.172, 0.186, 0.02, 28), shell, 0, 0.004, -0.022);
      // Team stripe around the rim.
      kit.add(new THREE.CylinderGeometry(0.131, 0.134, 0.03, 24, 1, true), bandMat, 0, 0.014, 0);
      return kit.group;
    }
    case "ranger-hat": {
      const tan = kit.mat(TAN, { rough: 0.85 });
      kit.add(new THREE.CylinderGeometry(0.245, 0.262, 0.02, 28), tan, 0, 0, 0);
      kit.add(new THREE.CylinderGeometry(0.102, 0.126, 0.135, 22), tan, 0, 0.082, 0);
      kit.add(new THREE.BoxGeometry(0.09, 0.03, 0.075), tan, 0, 0.15, 0);
      kit.add(new THREE.CylinderGeometry(0.126, 0.131, 0.034, 24, 1, true), bandMat, 0, 0.032, 0);
      const badge = kit.add(new THREE.CircleGeometry(0.026, 5), gold, 0, 0.036, -0.131);
      badge.rotation.set(0, Math.PI, Math.PI / 2);
      return kit.group;
    }
    case "top-hat": {
      const silk = kit.mat(INK, { rough: 0.48 });
      kit.add(new THREE.CylinderGeometry(0.104, 0.114, 0.24, 28), silk, 0, 0.128, 0);
      kit.add(new THREE.CylinderGeometry(0.208, 0.216, 0.022, 28), silk, 0, 0.006, 0);
      kit.add(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 26, 1, true), kit.mat(TEAM_HEX[team], { rough: 0.55, side: THREE.DoubleSide }), 0, 0.048, 0);
      kit.add(new THREE.BoxGeometry(0.045, 0.045, 0.012), gold, 0, 0.048, -0.119);
      const rim = kit.add(new THREE.TorusGeometry(0.104, 0.009, 8, 26), silk, 0, 0.249, 0);
      rim.rotation.x = Math.PI / 2;
      return kit.group;
    }
  }
}

function buildBackBling(kind: BackBlingKind, team: Team): THREE.Group {
  const kit = new Kit();
  const teamMat = kit.mat(TEAM_HEX[team], { rough: 0.62 });
  const deepMat = kit.mat(TEAM_DEEP[team], { rough: 0.58 });
  const cream = kit.mat(CREAM, { rough: 0.8 });
  const ink = kit.mat(INK, { rough: 0.55 });
  const gold = kit.mat(GOLD, { rough: 0.32, metal: 0.65 });
  switch (kind) {
    case "ballot-box": {
      kit.add(new THREE.BoxGeometry(0.25, 0.29, 0.12), cream, 0, 0, 0);
      kit.add(new THREE.BoxGeometry(0.27, 0.032, 0.14), teamMat, 0, 0.155, 0);
      kit.add(new THREE.BoxGeometry(0.135, 0.02, 0.012), ink, 0, 0.158, 0.066);
      kit.add(new THREE.BoxGeometry(0.12, 0.05, 0.01), deepMat, 0, 0.01, 0.064);
      // A paper ballot sticking out of the slot, with a party stripe.
      const paper = kit.add(new THREE.BoxGeometry(0.1, 0.15, 0.008), kit.mat("#ffffff", { rough: 0.9 }), 0.015, 0.235, 0.02);
      paper.rotation.z = 0.1;
      const stripe = kit.add(new THREE.BoxGeometry(0.1, 0.028, 0.01), teamMat, 0.015, 0.235, 0.02);
      stripe.rotation.z = 0.1;
      stripe.position.y += 0.055 * Math.cos(0.1);
      stripe.position.x += 0.055 * Math.sin(0.1);
      return kit.group;
    }
    case "pennant": {
      const pole = kit.add(new THREE.CylinderGeometry(0.012, 0.012, 0.58, 10), kit.mat(PALE, { rough: 0.5, metal: 0.3 }), 0, 0.0, 0);
      pole.rotation.z = -0.3;
      const flag = new THREE.Group();
      flag.position.set(0.085, 0.29, 0);
      flag.rotation.z = -0.3;
      const cloth = new THREE.BufferGeometry();
      cloth.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.17, 0, 0.28, -0.085, 0], 3));
      cloth.computeVertexNormals();
      const flagMesh = new THREE.Mesh(cloth, kit.mat(TEAM_HEX[team], { rough: 0.75, side: THREE.DoubleSide }));
      flagMesh.userData.prAccessory = true;
      flagMesh.castShadow = true;
      flag.add(flagMesh);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.032, 5), cream);
      disc.position.set(0.09, -0.085, 0.004);
      disc.userData.prAccessory = true;
      flag.add(disc);
      kit.group.add(flag);
      return kit.group;
    }
    case "boombox": {
      kit.add(new THREE.BoxGeometry(0.34, 0.2, 0.1), ink, 0, 0, 0);
      kit.add(new THREE.BoxGeometry(0.3, 0.022, 0.012), teamMat, 0, -0.074, 0.052);
      const speaker = kit.mat("#2c1d2b", { rough: 0.4 });
      for (const side of [-1, 1]) {
        const cone = kit.add(new THREE.CylinderGeometry(0.062, 0.062, 0.022, 20), speaker, side * 0.095, 0.005, 0.055);
        cone.rotation.x = Math.PI / 2;
        const cap = kit.add(new THREE.CircleGeometry(0.024, 12), teamMat, side * 0.095, 0.005, 0.067);
        cap.userData.prAccessory = true;
      }
      const handle = kit.add(new THREE.TorusGeometry(0.09, 0.012, 8, 20, Math.PI), kit.mat(PALE, { rough: 0.5 }), 0, 0.1, 0);
      handle.position.y = 0.1;
      const antenna = kit.add(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), kit.mat(PALE, { rough: 0.5 }), 0.14, 0.16, -0.02);
      antenna.rotation.z = -0.35;
      return kit.group;
    }
    case "briefcase": {
      const leather = kit.mat(LEATHER, { rough: 0.62 });
      kit.add(new THREE.BoxGeometry(0.34, 0.25, 0.085), leather, 0, 0, 0);
      kit.add(new THREE.BoxGeometry(0.345, 0.022, 0.09), gold, 0, 0.114, 0);
      kit.add(new THREE.BoxGeometry(0.345, 0.022, 0.09), gold, 0, -0.114, 0);
      kit.add(new THREE.BoxGeometry(0.055, 0.036, 0.014), gold, 0, 0.03, 0.048);
      kit.add(new THREE.BoxGeometry(0.09, 0.04, 0.01), gold, 0, -0.035, 0.046);
      const handle = kit.add(new THREE.TorusGeometry(0.07, 0.014, 8, 18, Math.PI), gold, 0, 0.125, 0);
      handle.position.y = 0.125;
      return kit.group;
    }
  }
}

function placeOnBone(root: THREE.Object3D, boneName: string, group: THREE.Group, pos: THREE.Vector3): void {
  const bone = root.getObjectByName(boneName);
  if (!bone) return;
  group.position.copy(pos);
  bone.add(group);
}

/**
 * Attach a hat and/or back bling to an operative scene (clone). Safe to call once per rig:
 * shop previews, loadout previews and every match rig call it through applyOperativeCosmetics.
 */
export function attachAccessories(
  root: THREE.Object3D,
  hat: HatKind | null,
  backBling: BackBlingKind | null,
  team: Team,
): void {
  if (!root) return;
  if (hat) placeOnBone(root, "Head", buildHat(hat, team), HAT_POS);
  if (backBling) placeOnBone(root, "Chest", buildBackBling(backBling, team), BACK_POS);
}
