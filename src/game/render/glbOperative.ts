import * as THREE from "three";
import type { Politician, Team } from "../../data/roster";
import { emoteById } from "../../data/emotes";
import { applyOperativeCosmetics, skinGunRig, type AppliedCosmetics } from "../cosmetics/apply";
import { attachEmoteProps, emoteClip, loadEmoteAssets, type EmoteAssets } from "./emoteClips";
import { clamp } from "../math";
import { slotWeaponId } from "../simulation";
import type { PlayerState, SimulationState } from "../types";
import {
  MELEE,
  weaponById,
  type GunModelId,
  type MeleeModelId,
  type MeleeSkinId,
  type WeaponId,
} from "../weapons";
import type { NameplateHandle } from "./nameplate";
import { FEEL } from "../feel";
import {
  BOBBLEHEAD_BUBBLE_Y,
  BOBBLEHEAD_CALLOUT_Y,
  BOBBLEHEAD_HEAD_CENTER_Y,
  BOBBLEHEAD_HEAD_FRONT_Z,
  BOBBLEHEAD_NAMEPLATE_Y,
  BOBBLEHEAD_REDACTED_Y,
  BOBBLEHEAD_WEAPON_SCALE,
  installBobbleheadGrump,
} from "./bobbleheadGrump";
import {
  GUN_IDS,
  MELEE_IDS,
  buildGunRigFromTemplate,
  buildMeleeRigFromTemplate,
  disposeRigMaterials,
  loadGunTemplate,
  loadMeleeTemplate,
  preloadWeaponModels,
  type GunRig,
  type MeleeRig,
} from "./weaponModels";
import { instantiateOperative, type OperativeTemplate } from "./glbLoader";
import type { BaseCharacterDebugStats, HairStyle } from "./operativeTypes";
import {
  BOOK_PITCH,
  BOOK_YAW,
  MIC_FLASH_TIME,
  approach,
  buildBookGeometries,
  buildLaserEyesGeometry,
  buildLaserHaloGeometry,
  buildMicGeometries,
  buildRedactionBarsGeometry,
  buildSpeedLinesGeometry,
  createBookMaterials,
  createConfettiPuffMesh,
  createLaserHaloMaterial,
  createLaserMaterial,
  createMicMaterials,
  createRedactionMaterial,
  createRedactedPlateSprite,
  createRedactedPlateTexture,
  createSpeechBubbleSprite,
  createSpeedLineMaterial,
  createSpeechBubbleTexture,
  createStarburstSprite,
  createStarburstTexture,
  dampAngle,
  easeOutCubic,
  hex,
  round,
  sharpBox,
  smoothstep,
} from "./operativeFx";

/**
 * GLB campaign operative: the delivered president models (meshopt-compressed public GLBs,
 * 34-bone rig, 14 clips at 30 fps, vertex colours only). Render-side only; every state is
 * read from SimulationState, and nothing here changes gameplay.
 *
 * Animation layout
 * - Base layer: a full-body pose ("idle", "run", "sprint", "aim_idle", "aim_walk", "crouch",
 *   "slide", "jump", "land", "taunt_wave", "taunt_dance", "knockout"). Each base clip is split
 *   into a lower-body half (Hips + legs + feet) and an upper-body half (Spine upward, arms,
 *   weapon bones). With no overlay the two halves play at equal weight, which is exactly the
 *   full clip; when an overlay plays, the upper half fades out so the overlay owns the torso.
 * - Overlay layer: masked upper-body clips ("fire", "reload", "aim") that run on top of the
 *   locomotion legs. That is how firing works while moving, how reloading keeps the run cycle,
 *   and how aiming at full aim speed keeps planted run feet under the aim pose.
 *
 * Only forward locomotion exists in the clips, so the character turns to face the aim direction
 * while aiming (the existing yaw rule) and strafing / backpedalling reuse the run or aim_walk
 * cycle; see README for the documented compromises.
 */

type PoseName =
  | "idle"
  | "run"
  | "sprint"
  | "aim_idle"
  | "aim_walk"
  | "crouch"
  | "slide"
  | "jump"
  | "land"
  | "taunt_wave"
  | "taunt_dance"
  | "knockout";

type OverlayName = "fire" | "reload" | "aim";

interface BaseActions {
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
}

const POSE_NAMES: readonly PoseName[] = [
  "idle",
  "run",
  "sprint",
  "aim_idle",
  "aim_walk",
  "crouch",
  "slide",
  "jump",
  "land",
  "taunt_wave",
  "taunt_dance",
  "knockout",
];

const BOBBLE_HOLD_LIFT: Partial<Record<PoseName, number>> = {
  idle: 0.42,
  run: 0.26,
  sprint: 0.24,
  aim_idle: 0.34,
  aim_walk: 0.3,
  crouch: 0.42,
  jump: 0.3,
  land: 0.38,
};

/**
 * Bobblehead test only: root Y swing (radians) of both upper arms to the character's right. The
 * gun otherwise sits on the centre line and disappears behind the wide torso and head from the
 * rear camera; held to his right side its barrel, muzzle flash and support hand stay in view.
 */
const BOBBLE_HOLD_SIDE = 0.45;

const LOOP_POSES = new Set<PoseName>([
  "idle",
  "run",
  "sprint",
  "aim_idle",
  "aim_walk",
  "crouch",
  "taunt_wave",
  "taunt_dance",
]);


/** Bones that make up the masked clips. Confetti bones stay out of both masks: they only move in knockout. */
const UPPER_BONES: ReadonlySet<string> = new Set([
  "Spine",
  "Chest",
  "Neck",
  "Head",
  "LeftShoulder",
  "LeftUpperArm",
  "LeftLowerArm",
  "LeftHand",
  "RightShoulder",
  "RightUpperArm",
  "RightLowerArm",
  "RightHand",
  "WeaponSocket",
  "BlasterMag",
  "LeftHandIK_Target",
]);

const LOWER_BONES: ReadonlySet<string> = new Set([
  "Hips",
  "LeftUpperLeg",
  "LeftLowerLeg",
  "LeftFoot",
  "RightUpperLeg",
  "RightLowerLeg",
  "RightFoot",
]);

const TEAM_HEX: Record<Team, number> = { red: 0xb3232a, blue: 0x1d4e9e };
const TIE_HEX: Record<string, number> = {
  "ronald-grump": 0xb3232a,
  "george-shrub": 0xb3232a,
  "joel-byden": 0x1d4e9e,
  "barry-obama": 0x1d4e9e,
};
const SKIN_HEX: Record<string, number> = {
  "ronald-grump": 0xecb489,
  "george-shrub": 0xe1b093,
  "joel-byden": 0xe8bea1,
  "barry-obama": 0x8a5a3d,
};
const HAIR_HEX: Record<string, number> = {
  "ronald-grump": 0xe8c258,
  "george-shrub": 0xbdb9b1,
  "joel-byden": 0xf2efe7,
  "barry-obama": 0x1c1826,
};
const HAIR_STYLE: Record<string, HairStyle> = {
  "ronald-grump": "sweep",
  "george-shrub": "crop",
  "joel-byden": "white",
  "barry-obama": "neat",
};

// Clip speeds from the delivery report (metres per second at timeScale 1, in place).
const RUN_CLIP_SPEED = 3.23;
const SPRINT_CLIP_SPEED = 4.54;
const AIM_WALK_CLIP_SPEED = 0.81;
// Gameplay constants mirrored for presentation timing only (simulation.ts owns the real values).
const SLIDE_TIME = 0.78;
const AIM_WALK_MAX_SPEED = 1.6; // faster aim movement keeps the run cycle and masks the aim pose on top
const SPRINT_CLIP_MIN = 6.0;
const LAND_MIN_TIME = 0.5;

// FX presentation constants (shared gags and prop timings live in operativeFx).
const BOOK_POS = new THREE.Vector3(0.0, 1.34, -0.36);
const NAMEPLATE_Y = 2.1;
const REDACTED_PLATE_Y = 2.05;
const BUBBLE_Y = 2.74;
const FLASH_TIME = FEEL.effects.muzzle.time;
const RELOAD_TWIST = 0.62;
// Reload readability: the support arm and the magazine it holds swing out to the left about the
// shoulder by RELOAD_SWING radians while the clip carries the magazine to the hip and back, so
// the swap clears the torso silhouette for the rear camera. Presentation only.
const RELOAD_SWING = 0.95;
// The forearm also swings out about the elbow so the magazine is presented at chest height.
const RELOAD_ELBOW_SWING = 0.55;

// Measured from the delivered blaster in WeaponSocket-local space (all four GLBs share it):
// the barrel runs along +Y of WeaponSocket, the tip sits at the end of the orange muzzle ring.
const RIFLE_TIP = new THREE.Vector3(-0.047, 0.352, 0.056);
const FLASH_SCALE_RIFLE = 0.62;
/** Muzzle puff scale per attached GLB gun (the Talk Point keeps the blaster's 0.62). */
const FLASH_SCALES: Record<GunModelId, number> = {
  "talking-point": 0.62,
  "filibuster-smg": 0.82,
  "exit-poll": 1.15,
  "red-tape": 1.1,
  "pork-barrel": 1.55,
  "wave-scattergun": 1.04,
};

const FORWARD = new THREE.Vector3(0, 0, -1);
const BORE_AXIS = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/** Keep only the tracks of the bones in `keep`. Track names are "<BoneName>.position|quaternion|scale". */
function maskClip(clip: THREE.AnimationClip, keep: ReadonlySet<string>): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    const dot = track.name.lastIndexOf(".");
    return keep.has(track.name.slice(0, dot));
  });
  return new THREE.AnimationClip(`${clip.name}#mask`, clip.duration, tracks);
}

/** Rim + hit-flash uniforms shared by every body material of one operative. */
interface RimUniforms {
  uRimColor: { value: THREE.Color };
  uRimPower: { value: number };
  uRimStrength: { value: number };
  uRimFill: { value: number };
  uHitFlash: { value: number };
  uHitColor: { value: THREE.Color };
  uHitStrength: { value: number };
}

/**
 * Run 2.12 fresnel rim: adds a bright team-tinted edge glow plus a flat self-fill so every
 * character stands out from the dusk backdrop, and a white hit flash driven by uHitFlash.
 * Only character materials get this, so the map keeps its own lighting. Chains the previous
 * onBeforeCompile (cosmetics hook these materials too).
 */
function applyFresnelRim(material: THREE.Material, uniforms: RimUniforms): void {
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return;
  // Chain, never replace: cosmetics (suit / tie / weapon) already hook onBeforeCompile on these
  // materials, and overwriting the hook would drop their shader patch.
  const previousBefore = standard.onBeforeCompile;
  const previousKey = standard.customProgramCacheKey.call(standard);
  standard.onBeforeCompile = (shader, renderer) => {
    previousBefore.call(standard, shader, renderer);
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uRimFill = uniforms.uRimFill;
    shader.uniforms.uHitFlash = uniforms.uHitFlash;
    shader.uniforms.uHitColor = uniforms.uHitColor;
    shader.uniforms.uHitStrength = uniforms.uHitStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;\nuniform float uRimFill;\nuniform float uHitFlash;\nuniform vec3 uHitColor;\nuniform float uHitStrength;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n{\n  float rimF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);\n  totalEmissiveRadiance += uRimColor * pow(rimF, uRimPower) * uRimStrength;\n  totalEmissiveRadiance += diffuseColor.rgb * uRimFill;\n  totalEmissiveRadiance += uHitColor * (uHitFlash * uHitStrength);\n}",
      );
  };
  standard.customProgramCacheKey = () => `${previousKey}|rim2`;
  standard.needsUpdate = true;
}

/** Inverted-hull outline material: bright unlit team colour, back faces, depth-tested.
 *  Extruding along the model normal keeps the hull outside the body at any animation pose. */
function makeOutlineMaterial(colorHex: number, thickness: { value: number }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex).multiplyScalar(1.35),
    side: THREE.BackSide,
    toneMapped: false,
    fog: false,
    depthTest: true,
    depthWrite: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uThickness = thickness;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uThickness;")
      .replace(
        "#include <begin_vertex>",
        "vec3 transformed = vec3( position ) + normalize( normal ) * uThickness;",
      );
  };
  material.customProgramCacheKey = () => "outline-hull";
  return material;
}

/** Source meshes that never get an outline hull (weapon parts, team trims, confetti bones). */
function skipsOutline(name: string): boolean {
  return (
    name.startsWith("Confetti") ||
    name.startsWith("Blaster") ||
    name.startsWith("TeamAccent_") ||
    name.includes("Stripe")
  );
}

/* ------------------------------------------------------------------ */
/* GLB operative                                                       */
/* ------------------------------------------------------------------ */

export class GlbOperative {
  readonly root = new THREE.Group();

  private readonly politician: Politician;
  private readonly teamWord: "Red" | "Blue";
  private readonly teamHex: number;
  private readonly model: THREE.Object3D;
  private readonly nameplate: THREE.Sprite;
  private readonly mixer: THREE.AnimationMixer;

  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly accentRed: THREE.Object3D;
  private readonly accentBlue: THREE.Object3D;
  private readonly weaponSocket: THREE.Bone;

  // Base layer.
  private readonly baseActions = {} as Record<PoseName, BaseActions>;
  private readonly state: { cur: PoseName | null; prev: PoseName | null; blend: number; blendDur: number } = {
    cur: null,
    prev: null,
    blend: 1,
    blendDur: 0.001,
  };
  private readonly overlay: { cur: OverlayName | null; w: number } = { cur: null, w: 0 };

  // Overlay actions.
  private readonly fireAction: THREE.AnimationAction;
  private readonly reloadAction: THREE.AnimationAction;
  private readonly aimAction: THREE.AnimationAction;
  private readonly overlayActions: Record<OverlayName, THREE.AnimationAction>;

  // Weapons and muzzle: built-in GLB blaster (rifle) plus attached v2 gun GLBs and melee props.
  private readonly blasterParts: THREE.Object3D[] = [];
  private readonly stripeRed: THREE.Object3D;
  private readonly stripeBlue: THREE.Object3D;
  private readonly rifleMuzzle = new THREE.Group();
  private readonly gunRigs = new Map<GunModelId, GunRig>();
  private readonly meleeRigs = new Map<MeleeModelId, MeleeRig>();
  private readonly flashMesh: THREE.Mesh;
  private shownSlot: 0 | 1 = 0;
  private shownWeapon: WeaponId = "rifle";
  private flashAnchor: THREE.Object3D;
  private meleeSwingOn = false;
  private meleeSkinNow: MeleeSkinId = "letter-opener";
  private inspectMode = false;
  /** Extra Red Tape roll spin accumulated during a reload (Run 2.7). */
  private tapeSpin = 0;
  private tapeSpinTime = -1;
  private inspectWeapon: WeaponId = "rifle";
  private flashSlotScale = FLASH_SCALE_RIFLE;
  private disposed = false;

  // Run 2.12: bright rim + hit flash uniforms shared by this operative's body materials, and
  // the inverted-hull outline (rivals only) with its distance-scaled thickness.
  private readonly rimUniforms: RimUniforms = {
    uRimColor: { value: new THREE.Color(0xffffff) },
    uRimPower: { value: FEEL.rim.power },
    uRimStrength: { value: FEEL.rim.strength },
    uRimFill: { value: FEEL.rim.fill },
    uHitFlash: { value: 0 },
    uHitColor: { value: new THREE.Color(FEEL.rim.hitColor) },
    uHitStrength: { value: FEEL.rim.hitStrength },
  };
  private readonly outlineThickness: { value: number } = { value: FEEL.outline.thickness };
  private hitFlashOverride = 0;
  private readonly outlineOn: boolean;
  /** Bobblehead test mode (?bobble=1): replaces the Grump meshes on the same skeleton and clips. */
  private readonly bobblehead: boolean;
  private bobbleTime = 0;
  private readonly bobbleHeadBase = new THREE.Quaternion();
  private bobbleHeadPosed = false;
  private readonly bobbleArmBaseLeft = new THREE.Quaternion();
  private readonly bobbleArmBaseRight = new THREE.Quaternion();

  // Meme FX.
  private readonly fx = new THREE.Group();
  private readonly bodyMats: THREE.Material[] = [];
  private redactBars!: THREE.Mesh;
  private redactMat!: THREE.MeshBasicMaterial;
  private readonly laserEyes = new THREE.Group();
  private laserMat!: THREE.MeshBasicMaterial;
  private laserHaloMat!: THREE.MeshBasicMaterial;
  private speedLines!: THREE.Mesh;
  private speedMat!: THREE.MeshBasicMaterial;
  private readonly micProp = new THREE.Group();
  private micBurst!: THREE.Sprite;
  private micBurstTex!: THREE.CanvasTexture;
  private readonly book = new THREE.Group();
  private bookPageMat!: THREE.MeshStandardMaterial;
  private bookCoverMat!: THREE.MeshStandardMaterial;
  private speechBubble!: THREE.Sprite;
  private speechTex!: THREE.CanvasTexture;
  private nameplateRedacted!: THREE.Sprite;
  private redactedTex!: THREE.CanvasTexture;
  private readonly ownGeometries: THREE.BufferGeometry[] = [];
  private readonly ownMaterials: THREE.Material[] = [];
  private readonly ownTextures: THREE.Texture[] = [];

  private tauntW = 0;
  private tauntKind = 0;
  private lastTaunt = 0;
  private lastRedacted = false;
  private lastAlterEgo = false;
  /** Presentation fade during the first-person camera dolly (1 = solid, 0 = gone). */
  private dollyFade = 1;

  // Run 2.14 ultimate cinematic clip (ult_grump_rally / ult_shrub_banner / ult_byden_train /
  // ult_obama_orator): a full-body one-shot played on the live rig by the Renderer during the
  // widescreen shot. While active it owns every pose weight and the weapon stays put away.
  private readonly clipsByName = new Map<string, THREE.AnimationClip>();
  private ultAction: THREE.AnimationAction | null = null;
  private ultActive = false;
  private ultClipName = "";

  // Emote wheel: clips from operative-emotes.glb, hand props and the weight of the active clip.
  private readonly cosmetics: AppliedCosmetics | null;
  private emoteAssets: EmoteAssets | null = null;
  private emoteClipsReady = false;
  private readonly emoteActions = new Map<string, THREE.AnimationAction>();
  private bobbleRebaseEmote: ((clip: THREE.AnimationClip) => THREE.AnimationClip) | null = null;
  private readonly emoteProps: THREE.Object3D[] = [];
  private readonly emotePropMats: THREE.Material[] = [];
  private emoteClipNow: string | null = null;
  private emoteW = 0;
  private emoteHideWeapon = false;
  /** Callout bubble above the head: the emote name for the player, a reaction line for the bot. */
  private calloutSprite!: THREE.Sprite;
  private calloutCanvas!: HTMLCanvasElement;
  private calloutTex!: THREE.CanvasTexture;
  private calloutShown: string | null = null;

  // Presentation state.
  private bodyYaw = 0;
  private yawInit = false;
  private aimW = 0;
  private sprintW = 0;
  private slideW = 0;
  private airW = 0;
  private crouchW = 0;
  private wasAir = false;
  private landTimer = 0;
  private fireHold = 0;
  private knockout = false;
  private lastPose = "idle";
  private lastPlayerY = 0;
  private lastSimTime = -1;
  private lastReloadDip = 0;
  private lastSwapDip = 0;
  private lastClipLabel = "idle";
  private lastOverlayLabel = "";

  private flashTimer = 0;
  private flashBase = 1;
  private flashRot = 0;

  // Scratch.
  private readonly tmpQ1 = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpQ3 = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpPivot = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly swingRootQ = new THREE.Quaternion();
  private readonly swingAxis = new THREE.Vector3();
  private readonly swingRot = new THREE.Quaternion();
  /** Clip-pose transforms of the bones the reload swap pose moves, restored before each mixer update. */
  private readonly posedSlots: { bone: THREE.Bone | null; position: THREE.Vector3; quaternion: THREE.Quaternion }[] =
    Array.from({ length: 10 }, () => ({
      bone: null,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
    }));
  private posedCount = 0;
  private readonly boxScratch = new THREE.Box3();
  private readonly boxPart = new THREE.Box3();
  private readonly projVec = new THREE.Vector3();

  constructor(
    politician: Politician,
    template: OperativeTemplate,
    nameplate: NameplateHandle,
    cosmetics: AppliedCosmetics | null = null,
    outline = false,
    bobblehead = false,
  ) {
    this.politician = politician;
    this.cosmetics = cosmetics;
    this.outlineOn = outline;
    this.bobblehead = bobblehead;
    this.teamWord = politician.team === "red" ? "Red" : "Blue";
    this.teamHex = TEAM_HEX[politician.team];
    this.nameplate = nameplate.sprite;

    const instantiated = instantiateOperative(template);
    const scene = instantiated.scene;
    // Bobblehead test mode: swap the original meshes for one head, one hair shape and one body
    // mesh on the same skeleton, and re-base the 14 clips onto the new bone rest offsets.
    const bobble = bobblehead ? installBobbleheadGrump(scene, instantiated.animations) : null;
    const animations = bobble ? bobble.animations : instantiated.animations;
    if (bobble) {
      this.ownGeometries.push(...bobble.geometries);
      this.ownMaterials.push(...bobble.materials);
      this.ownTextures.push(...bobble.textures);
      this.bobbleRebaseEmote = bobble.rebaseClip;
    }
    this.model = scene;
    this.root.name = "GlbOperative";
    this.root.add(scene);

    // Poses leave the rest bounds, so every mesh skips frustum culling (delivery report).
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    });
    // Rest-pose world matrices for the attachments below (relative to WeaponSocket).
    this.root.updateMatrixWorld(true);

    const accentRed = scene.getObjectByName("TeamAccent_Red");
    const accentBlue = scene.getObjectByName("TeamAccent_Blue");
    const blaster = scene.getObjectByName("Blaster");
    const blasterMag = scene.getObjectByName("Blaster_Magazine");
    const stripeRed = scene.getObjectByName("Blaster_Stripe_Red");
    const stripeBlue = scene.getObjectByName("Blaster_Stripe_Blue");
    const weaponSocket = scene.getObjectByName("WeaponSocket");
    if (
      !accentRed ||
      !accentBlue ||
      !blaster ||
      !blasterMag ||
      !stripeRed ||
      !stripeBlue ||
      !weaponSocket ||
      !(weaponSocket as THREE.Bone).isBone
    ) {
      throw new Error("Operative GLB is missing its team accents, blaster or WeaponSocket bone.");
    }
    this.accentRed = accentRed;
    this.accentBlue = accentBlue;
    this.stripeRed = stripeRed;
    this.stripeBlue = stripeBlue;
    this.weaponSocket = weaponSocket as THREE.Bone;

    for (const name of [
      "Hips",
      "Spine",
      "Chest",
      "Neck",
      "Head",
      "LeftShoulder",
      "LeftUpperArm",
      "LeftLowerArm",
      "LeftHand",
      "RightShoulder",
      "RightUpperArm",
      "RightLowerArm",
      "RightHand",
      "WeaponSocket",
      "BlasterMag",
      "LeftHandIK_Target",
      "LeftUpperLeg",
      "LeftLowerLeg",
      "LeftFoot",
      "RightUpperLeg",
      "RightLowerLeg",
      "RightFoot",
    ]) {
      const bone = scene.getObjectByName(name);
      if (bone && (bone as THREE.Bone).isBone) this.bones[name] = bone as THREE.Bone;
    }

    // Blaster meshes (rifle slot): the Blaster group holds Blaster_1/Blaster_2, plus the magazine and stripes.
    this.blasterParts.push(blaster, blasterMag);

    this.mixer = new THREE.AnimationMixer(scene);
    const fire = this.buildClipActions(animations);
    this.fireAction = fire.fire;
    this.reloadAction = fire.reload;
    this.aimAction = fire.aim;
    this.overlayActions = { fire: this.fireAction, reload: this.reloadAction, aim: this.aimAction };

    // Attached v2 gun GLBs and melee props. Templates are cached; each rig attaches to
    // WeaponSocket at (0, 0, 0) with GUN_QUAT / MELEE_QUAT as soon as its GLB is parsed.
    void preloadWeaponModels();
    for (const id of GUN_IDS) {
      void loadGunTemplate(id)
        .then((template) => {
          if (this.disposed) return;
          const rig = buildGunRigFromTemplate(template, this.politician.team);
          rig.root.visible = false;
          skinGunRig(rig, this.cosmetics?.weaponSkin ?? null);
          this.gunRigs.set(id, rig);
          this.weaponSocket.add(rig.root);
          this.registerRigMaterials(rig.materials);
          this.applyWeaponVisibility();
        })
        .catch((error) => console.warn(`Weapon GLB ${id} failed to load.`, error));
    }
    for (const id of MELEE_IDS) {
      void loadMeleeTemplate(id)
        .then((template) => {
          if (this.disposed) return;
          const rig = buildMeleeRigFromTemplate(template, this.politician.team);
          rig.root.visible = false;
          this.meleeRigs.set(id, rig);
          this.weaponSocket.add(rig.root);
          this.registerRigMaterials(rig.materials);
          this.applyWeaponVisibility();
        })
        .catch((error) => console.warn(`Melee GLB ${id} failed to load.`, error));
    }

    // Rifle muzzle rides WeaponSocket at the measured barrel tip; the bore runs along +Y there.
    this.rifleMuzzle.name = "RifleMuzzle";
    this.rifleMuzzle.position.copy(RIFLE_TIP);
    this.rifleMuzzle.quaternion.setFromUnitVectors(FORWARD, BORE_AXIS);
    this.weaponSocket.add(this.rifleMuzzle);
    this.flashMesh = createConfettiPuffMesh(this.teamHex);
    this.ownGeometries.push(this.flashMesh.geometry);
    this.ownMaterials.push(this.flashMesh.material as THREE.Material);
    this.rifleMuzzle.add(this.flashMesh);
    this.flashMesh.visible = false;

    // Equipped cosmetics (suit, tie) go on before the FX layer collects the body materials.
    if (!this.bobblehead) applyOperativeCosmetics(this.model, this.cosmetics, this.politician.team);
    // Meme layer props, then team colour and weapon-slot visibility.
    this.flashAnchor = this.rifleMuzzle;
    this.buildMemeFx();
    if (this.outlineOn) this.buildOutlineHulls();
    this.applyWeaponVisibility();

    // Emote clips and hand props arrive from operative-emotes.glb (shared, cached fetch).
    void loadEmoteAssets()
      .then((assets) => {
        if (this.disposed) return;
        this.emoteAssets = assets;
        const props = attachEmoteProps(assets, this.bones.RightHand, this.bones.LeftHand);
        this.emoteProps.push(...props.objects);
        this.emotePropMats.push(...props.materials);
        this.emoteClipsReady = true;
      })
      .catch((error) => console.warn("Emote clips failed to load; the wheel falls back to the base poses.", error));

    // Start on the idle pose so the first rendered frame is never a bind-pose frame.
    this.enterPose("idle", 0.001);
    this.stepMixer(0);
  }

  /* ---------------------------- setup ---------------------------- */

  private buildClipActions(animations: THREE.AnimationClip[]): { fire: THREE.AnimationAction; reload: THREE.AnimationAction; aim: THREE.AnimationAction } {
    const byName = new Map<string, THREE.AnimationClip>();
    for (const clip of animations) byName.set(clip.name, clip);
    // Run 2.14: keep every delivered clip (story and ultimate clips included) for cinematic use.
    this.clipsByName.clear();
    for (const [name, clip] of byName) this.clipsByName.set(name, clip);

    for (const name of POSE_NAMES) {
      const clip = byName.get(name);
      if (!clip) throw new Error(`Operative GLB is missing the "${name}" clip.`);
      const lower = this.mixer.clipAction(maskClip(clip, LOWER_BONES));
      const upper = this.mixer.clipAction(maskClip(clip, UPPER_BONES));
      const loop = LOOP_POSES.has(name);
      for (const action of [lower, upper]) {
        action.setEffectiveWeight(0);
        action.enabled = true;
        if (loop) {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
          action.paused = false;
        } else {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          // Slide is driven from the sim's slide timer; jump, land and knockout play on their own clock.
          action.paused = name === "slide";
        }
        action.play();
      }
      this.baseActions[name] = { lower, upper };
    }

    const masked = (name: string, loop: boolean, paused: boolean): THREE.AnimationAction => {
      const clip = byName.get(name);
      if (!clip) throw new Error(`Operative GLB is missing the "${name}" clip.`);
      const action = this.mixer.clipAction(maskClip(clip, UPPER_BONES));
      action.setEffectiveWeight(0);
      action.enabled = true;
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.paused = paused;
      action.play();
      return action;
    };
    return {
      fire: masked("fire", false, false),
      reload: masked("reload", false, true),
      aim: masked("aim_idle", true, false),
    };
  }

  private buildMemeFx(): void {
    this.fx.name = "OperativeFx";
    this.root.add(this.fx);

    // Every material on the GLB meshes ghosts out for Redacted Files; weapon rig materials
    // join this list through registerRigMaterials() when their GLBs arrive.
    const mats = new Set<THREE.Material>();
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => mats.add(entry));
      else if (material) mats.add(material);
    });
    this.bodyMats.push(...mats);
    // Run 2.12 rim: bright team-tinted edge, a small self-fill, and the white hit flash.
    this.rimUniforms.uRimColor.value
      .setHex(this.teamHex)
      .lerp(new THREE.Color(FEEL.rim.warmColor), FEEL.rim.warmMix);
    this.rimUniforms.uRimPower.value = FEEL.rim.power;
    this.rimUniforms.uRimStrength.value = FEEL.rim.strength;
    this.rimUniforms.uRimFill.value = FEEL.rim.fill;
    this.rimUniforms.uHitColor.value.setHex(FEEL.rim.hitColor);
    this.rimUniforms.uHitStrength.value = FEEL.rim.hitStrength;
    for (const material of mats) applyFresnelRim(material, this.rimUniforms);

    const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
      this.ownGeometries.push(geometry);
      return geometry;
    };
    const trackMat = <T extends THREE.Material>(material: T): T => {
      this.ownMaterials.push(material);
      return material;
    };

    // --- Redacted Files: black bars over the eyes, riding on the Head bone. ---
    this.redactMat = trackMat(createRedactionMaterial());
    const bars = track(buildRedactionBarsGeometry(sharpBox, 0.092, 0.044, 0.02, 0.004, 0.052, 0, 0));
    this.redactBars = new THREE.Mesh(bars, this.redactMat);
    this.redactBars.castShadow = false;
    this.redactBars.receiveShadow = false;
    if (this.bobblehead) {
      this.redactBars.position.set(0, BOBBLEHEAD_HEAD_CENTER_Y + 0.034, BOBBLEHEAD_HEAD_FRONT_Z + 0.012);
      this.redactBars.scale.setScalar(1.5);
    } else {
      this.redactBars.position.set(0, 0.142, -0.196);
    }
    this.redactBars.visible = false;
    this.redactBars.renderOrder = 2;
    this.bones.Head.add(this.redactBars);

    // Redacted nameplate: a black redaction bar that draws over the nameplate pill.
    this.redactedTex = createRedactedPlateTexture();
    this.ownTextures.push(this.redactedTex);
    this.nameplateRedacted = createRedactedPlateSprite(this.redactedTex);
    this.ownMaterials.push(this.nameplateRedacted.material as THREE.Material);
    this.nameplateRedacted.position.set(0, this.bobblehead ? BOBBLEHEAD_REDACTED_Y : REDACTED_PLATE_Y, 0);
    this.fx.add(this.nameplateRedacted);

    // Deadpan reading speech bubble (cream pill with ink text, two lines).
    this.speechTex = createSpeechBubbleTexture();
    this.ownTextures.push(this.speechTex);
    this.speechBubble = createSpeechBubbleSprite(this.speechTex);
    this.ownMaterials.push(this.speechBubble.material as THREE.Material);
    this.speechBubble.position.set(0, this.bobblehead ? BOBBLEHEAD_BUBBLE_Y : BUBBLE_Y, 0);
    this.fx.add(this.speechBubble);

    // Callout pill above the nameplate: "♪ RALLY DANCE" on the player, a deadpan line on the bot.
    this.calloutCanvas = document.createElement("canvas");
    this.calloutCanvas.width = 512;
    this.calloutCanvas.height = 96;
    this.calloutTex = new THREE.CanvasTexture(this.calloutCanvas);
    this.calloutTex.colorSpace = THREE.SRGBColorSpace;
    this.ownTextures.push(this.calloutTex);
    this.calloutSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.calloutTex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.calloutSprite.scale.set(1.56, 0.293, 1);
    this.calloutSprite.position.set(0, this.bobblehead ? BOBBLEHEAD_CALLOUT_Y : BUBBLE_Y + 0.05, 0);
    this.calloutSprite.renderOrder = 6;
    this.calloutSprite.visible = false;
    this.ownMaterials.push(this.calloutSprite.material as THREE.Material);
    this.fx.add(this.calloutSprite);

    // --- Alter-Ego Laser Eyes: additive eye glows, forward beams and a soft head halo. ---
    this.laserMat = trackMat(createLaserMaterial(this.teamHex));
    this.laserHaloMat = trackMat(createLaserHaloMaterial(this.teamHex));
    const eyesMesh = new THREE.Mesh(track(buildLaserEyesGeometry(0.034, 0.05, 0.023)), this.laserMat);
    eyesMesh.castShadow = false;
    eyesMesh.receiveShadow = false;
    eyesMesh.renderOrder = 3;
    const halo = new THREE.Mesh(track(buildLaserHaloGeometry()), this.laserHaloMat);
    halo.castShadow = false;
    halo.receiveShadow = false;
    halo.renderOrder = 2;
    this.laserEyes.add(eyesMesh, halo);
    if (this.bobblehead) {
      this.laserEyes.position.set(0, BOBBLEHEAD_HEAD_CENTER_Y + 0.036, BOBBLEHEAD_HEAD_FRONT_Z + 0.006);
      this.laserEyes.scale.setScalar(1.45);
    } else {
      this.laserEyes.position.set(0, 0.146, -0.2);
    }
    this.laserEyes.visible = false;
    this.bones.Head.add(this.laserEyes);

    // Speed lines: one merged additive mesh behind/beside the operative, sliding along Y.
    this.speedMat = trackMat(createSpeedLineMaterial(this.teamHex));
    this.speedLines = new THREE.Mesh(track(buildSpeedLinesGeometry(sharpBox)), this.speedMat);
    this.speedLines.castShadow = false;
    this.speedLines.receiveShadow = false;
    this.speedLines.visible = false;
    this.speedLines.renderOrder = 3;
    this.fx.add(this.speedLines);

    // --- Debate Mic: giant microphone prop with a starburst that pops in for 0.7 s. ---
    const micMats = createMicMaterials();
    const micDarkMat = trackMat(micMats.dark);
    const micMetalMat = trackMat(micMats.metal);
    const micTeamMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: this.teamHex,
        roughness: 0.42,
        metalness: 0,
        emissive: this.teamHex,
        emissiveIntensity: 0.16,
      }),
    );
    const propMesh = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    const mic = buildMicGeometries();
    this.micProp.add(
      propMesh(track(mic.dark), micDarkMat),
      propMesh(track(mic.band), micTeamMat),
      propMesh(track(mic.head), micMetalMat),
      propMesh(track(mic.rings), micDarkMat),
    );
    this.micBurstTex = createStarburstTexture();
    this.ownTextures.push(this.micBurstTex);
    this.micBurst = createStarburstSprite(this.micBurstTex);
    this.ownMaterials.push(this.micBurst.material as THREE.Material);
    this.micProp.add(this.micBurst);
    this.micProp.visible = false;
    this.fx.add(this.micProp);

    // --- Deadpan reading: a tiny open book held in front of the operative. ---
    const bookMats = createBookMaterials();
    this.bookPageMat = trackMat(bookMats.pages);
    this.bookCoverMat = trackMat(bookMats.cover);
    const bookParts = buildBookGeometries(sharpBox);
    this.book.add(
      propMesh(track(bookParts.pages), this.bookPageMat),
      propMesh(track(bookParts.cover), this.bookCoverMat),
    );
    this.book.visible = false;
    this.fx.add(this.book);
  }

  /** Run 2.12 enemy outline: inverted-hull skinned clones sharing each source mesh's skeleton. */
  private buildOutlineHulls(): void {
    const material = makeOutlineMaterial(FEEL.outline.colors[this.politician.team], this.outlineThickness);
    this.ownMaterials.push(material);
    const targets: THREE.Mesh[] = [];
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || skipsOutline(mesh.name)) return;
      targets.push(mesh);
    });
    for (const source of targets) {
      let hull: THREE.Mesh;
      if ((source as THREE.SkinnedMesh).isSkinnedMesh) {
        const skinned = source as THREE.SkinnedMesh;
        const h = new THREE.SkinnedMesh(skinned.geometry, material);
        h.bindMode = skinned.bindMode;
        h.bind(skinned.skeleton, skinned.bindMatrix);
        hull = h;
      } else {
        hull = new THREE.Mesh(source.geometry, material);
      }
      hull.name = `${source.name}_Outline`;
      hull.position.copy(source.position);
      hull.quaternion.copy(source.quaternion);
      hull.scale.copy(source.scale);
      hull.castShadow = false;
      hull.receiveShadow = false;
      hull.frustumCulled = false;
      source.parent?.add(hull);
    }
    this.setOutlineDistance(8);
  }

  /** Grow the outline hull with camera distance so it stays readable at long range. */
  setOutlineDistance(distance: number): void {
    const o = FEEL.outline;
    const d = Math.max(0, distance);
    this.outlineThickness.value = Math.min(o.thicknessMax, o.thickness + d * o.thicknessPerMeter);
  }

  /** White KO/hit flash pulse (0..1) that decays on its own over a quarter second. */
  setHitFlash(value: number): void {
    this.hitFlashOverride = Math.max(0, Math.min(1, value));
    this.rimUniforms.uHitFlash.value = Math.max(this.rimUniforms.uHitFlash.value, this.hitFlashOverride);
  }

  /* ----------------------------- weapons ----------------------------- */

  /** New weapon rig materials join the Redacted Files ghost list (no fresnel rim on steel). */
  private registerRigMaterials(mats: THREE.Material[]): void {
    for (const mat of mats) {
      if (this.bodyMats.includes(mat)) continue;
      this.bodyMats.push(mat);
      if (this.lastRedacted) {
        const sm = mat as THREE.MeshStandardMaterial;
        sm.transparent = true;
        sm.opacity = 0.4;
        sm.depthWrite = false;
      }
    }
  }

  /**
   * Decide what the operative holds: an attached gun GLB (v3, all six guns including the
   * Talking Point Rifle), or (mid-swing) the melee prop. The operative's built-in Blaster,
   * Blaster_Magazine and stripe meshes stay hidden; they show only for the Talking Point
   * while its GLB is still loading (first frames after spawn), so the hand is never empty.
   */
  private applyWeaponVisibility(): void {
    const mine = this.teamWord;
    const weaponId = this.inspectMode ? this.inspectWeapon : this.shownWeapon;
    const def = weaponById(weaponId);
    const gunId: GunModelId = def.model;
    const swinging = !this.inspectMode && this.meleeSwingOn;
    // Two-hand emotes put the weapon away for the clip (the hand props need the hands free).
    const emoteHidden = !this.inspectMode && this.emoteHideWeapon;
    // Ultimate cinematic: hands stay free, the gun rigs and built-in blaster hide even though
    // the ult clip already bakes WeaponSocket to zero scale.
    const cineHidden = this.ultActive;
    const rig = this.gunRigs.get(gunId);
    const useBlaster = !swinging && gunId === "talking-point" && !rig && !cineHidden;

    if (this.bobblehead) {
      // The bobblehead has its own suit, armband and tie: keep the original accents and built-in
      // blaster meshes hidden, including while an attached gun GLB is still loading.
      this.accentRed.visible = false;
      this.accentBlue.visible = false;
      for (const part of this.blasterParts) part.visible = false;
      this.stripeRed.visible = false;
      this.stripeBlue.visible = false;
    } else {
      this.accentRed.visible = mine === "Red";
      this.accentBlue.visible = mine === "Blue";
      for (const part of this.blasterParts) part.visible = useBlaster && !emoteHidden;
      this.stripeRed.visible = mine === "Red" && useBlaster && !emoteHidden;
      this.stripeBlue.visible = mine === "Blue" && useBlaster && !emoteHidden;
    }
    for (const [id, other] of this.gunRigs) other.root.visible = !swinging && !emoteHidden && !cineHidden && id === gunId;
    const skin: MeleeSkinId | null = this.inspectMode ? null : this.meleeSkinNow;
    for (const [id, other] of this.meleeRigs) other.root.visible = swinging && !emoteHidden && !cineHidden && id === skin;

    const anchor = swinging || !rig || !rig.muzzle ? this.rifleMuzzle : rig.muzzle;
    if (this.flashMesh.parent !== anchor) anchor.add(this.flashMesh);
    this.flashAnchor = anchor;
    this.flashMesh.position.set(0, 0, 0);
    this.flashSlotScale = !swinging && rig ? FLASH_SCALES[gunId] ?? 1 : FLASH_SCALE_RIFLE;
  }

  /** Loadout inspect stage: which gun (and melee skin) the operative holds on the turntable. */
  setInspectArsenal(primary: WeaponId, melee: MeleeSkinId): void {
    this.inspectWeapon = primary;
    this.meleeSkinNow = melee;
    if (this.inspectMode) this.applyWeaponVisibility();
  }

  /** Muzzle position of the weapon in hand, from the actual barrel tip node of the GLB in use. */
  getMuzzleWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.flashAnchor.getWorldPosition(target);
  }

  /** Fires the upper-body fire pose (0.333 s, starts and ends on the aim pose) and the muzzle puff. */
  flashMuzzle(_weapon: WeaponId): void {
    this.fireHold = this.fireAction.getClip().duration;
    this.fireAction.reset();
    this.fireAction.paused = false;
    this.fireAction.play();

    this.flashTimer = FLASH_TIME;
    this.flashBase = 0.86 + Math.random() * 0.34;
    this.flashRot = Math.random() * Math.PI * 2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.set(0, 0, this.flashRot);
    this.flashMesh.scale.setScalar(this.flashBase * this.flashSlotScale * FEEL.effects.muzzle.scale);
  }

  /* --------------------------- pose machine -------------------------- */

  private choosePose(p: PlayerState, speed: number, aiming: boolean): PoseName {
    if (p.emote) return "idle";
    if (p.sliding) return "slide";
    if (!p.grounded) return "jump";
    if (this.landTimer > 0 && speed < AIM_WALK_MAX_SPEED) return "land";
    if (p.taunt === 2 && speed < 2.5) return "taunt_wave";
    if (p.taunt === 3 && speed < 2.5) return "taunt_dance";
    if (p.crouchBlend > 0.55) return "crouch";
    if (aiming) {
      if (speed < 0.35) return "aim_idle";
      return speed > AIM_WALK_MAX_SPEED ? "run" : "aim_walk";
    }
    if (speed > 0.35) return p.sprinting && speed > SPRINT_CLIP_MIN ? "sprint" : "run";
    return "idle";
  }

  private fadeFor(next: PoseName, prev: PoseName | null): number {
    if (prev === null) return 0.001;
    if (next === "slide" || next === "jump" || next === "land" || next === "knockout") return 0.08;
    if (prev === "slide" || prev === "jump" || prev === "land" || prev === "knockout") return 0.12;
    if (next === "taunt_wave" || next === "taunt_dance" || prev === "taunt_wave" || prev === "taunt_dance") return 0.2;
    if ((next === "run" && prev === "sprint") || (next === "sprint" && prev === "run")) return 0.16;
    return 0.12;
  }

  private enterPose(name: PoseName, fade: number): void {
    const s = this.state;
    if (s.cur === name) return;
    s.prev = s.cur;
    s.cur = name;
    s.blend = s.prev === null ? 1 : 0;
    s.blendDur = Math.max(0.001, fade);
    if (name === "jump" || name === "land" || name === "knockout") {
      const acts = this.baseActions[name];
      for (const action of [acts.lower, acts.upper]) {
        action.reset();
        action.paused = false;
        action.play();
      }
    }
  }

  private rearmActions(): void {
    for (const name of POSE_NAMES) {
      const acts = this.baseActions[name];
      for (const action of [acts.lower, acts.upper]) {
        action.reset();
        action.setEffectiveWeight(0);
        action.paused = !LOOP_POSES.has(name) && name === "slide";
        action.play();
      }
    }
    for (const action of [this.fireAction, this.reloadAction, this.aimAction]) {
      action.reset();
      action.setEffectiveWeight(0);
      action.play();
    }
    this.reloadAction.paused = true;
  }

  /** QA/M1 hook: plays the knockout clip (once, hold) presentation-only. The arena has no player knockout. */
  playKnockout(): boolean {
    const acts = this.baseActions.knockout;
    this.knockout = true;
    // A knockout interrupts any emote: clear the clip, the weight and the hand props at once.
    for (const action of this.emoteActions.values()) action.stop();
    this.emoteClipNow = null;
    this.emoteW = 0;
    for (const prop of this.emoteProps) prop.visible = false;
    if (this.emoteHideWeapon) {
      this.emoteHideWeapon = false;
      this.applyWeaponVisibility();
    }
    this.setCallout(null);
    this.state.prev = null;
    this.state.cur = "knockout";
    this.state.blend = 1;
    this.state.blendDur = 0.001;
    this.overlay.cur = null;
    this.overlay.w = 0;
    this.fireHold = 0;
    this.landTimer = 0;
    for (const action of [acts.lower, acts.upper]) {
      action.reset();
      action.paused = false;
      action.play();
    }
    this.stepMixer(0);
    return true;
  }

  /**
   * Clears the knockout hold the way a respawn should: the mixer is reset (not crossfaded) so the
   * held confetti bones and the fall pose never blend back through the body.
   */
  resetKnockout(): boolean {
    if (!this.knockout) return false;
    this.knockout = false;
    this.mixer.stopAllAction();
    this.rearmActions();
    this.state.cur = null;
    this.state.prev = null;
    this.state.blend = 1;
    this.enterPose("idle", 0.001);
    this.stepMixer(0);
    return true;
  }

  private applyWeights(): void {
    const s = this.state;
    const ov = this.overlay;
    // Run 2.14: the ultimate clip owns the whole body: base poses, overlays and emotes go to zero.
    if (this.ultActive) {
      for (const name of POSE_NAMES) {
        const acts = this.baseActions[name];
        acts.lower.setEffectiveWeight(0);
        acts.upper.setEffectiveWeight(0);
      }
      for (const name of ["fire", "reload", "aim"] as const) this.overlayActions[name].setEffectiveWeight(0);
      for (const action of this.emoteActions.values()) action.setEffectiveWeight(0);
      this.ultAction?.setEffectiveWeight(1);
      return;
    }
    const ow = ov.cur ? ov.w : 0;
    // Emote clip weight owns the whole body while it fades in and out.
    const base = 1 - this.emoteW;
    let wCur = 0;
    let wPrev = 0;
    if (s.cur) {
      if (s.prev) {
        const t = smoothstep(0, 1, clamp(s.blend, 0, 1));
        wCur = t;
        wPrev = 1 - t;
      } else {
        wCur = 1;
      }
    }
    for (const name of POSE_NAMES) {
      const acts = this.baseActions[name];
      const w = (name === s.cur ? wCur : name === s.prev ? wPrev : 0) * base;
      acts.lower.setEffectiveWeight(w);
      acts.upper.setEffectiveWeight(w * (1 - ow));
    }
    for (const name of ["fire", "reload", "aim"] as const) {
      this.overlayActions[name].setEffectiveWeight(name === ov.cur ? ow * base : 0);
    }
    for (const [name, action] of this.emoteActions) {
      action.setEffectiveWeight(name === this.emoteClipNow ? this.emoteW : 0);
    }
  }

  /** Run 2.14: true when the delivered GLB carries this clip (ultimate / story clip). */
  hasClip(name: string): boolean {
    return this.clipsByName.has(name);
  }

  /**
   * Run 2.14 ultimate shot: play a full-body one-shot clip on the live rig. Clears every other
   * pose, emote, callout and meme prop so the shot starts on the clip's first frame. Returns
   * false when the clip is missing (the special then fires without the cinematic shot).
   */
  startUltCinematicClip(name: string): boolean {
    const clip = this.clipsByName.get(name);
    if (!clip) return false;
    this.inspectMode = false;
    this.knockout = false;
    this.hideMemeFx();
    this.flashTimer = 0;
    this.flashMesh.visible = false;
    this.fireHold = 0;
    this.tauntW = 0;
    this.tauntKind = 0;
    this.state.cur = null;
    this.state.prev = null;
    this.state.blend = 1;
    this.overlay.cur = null;
    this.overlay.w = 0;
    this.emoteW = 0;
    this.emoteClipNow = null;
    for (const action of this.emoteActions.values()) action.stop();
    for (const prop of this.emoteProps) prop.visible = false;
    if (this.ultAction) {
      this.ultAction.stop();
      this.ultAction = null;
    }
    const action = this.mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.setEffectiveWeight(1);
    action.play();
    this.ultAction = action;
    this.ultActive = true;
    this.ultClipName = name;
    this.nameplate.visible = false;
    this.applyWeaponVisibility();
    this.stepMixer(0);
    return true;
  }

  /** Run 2.14: end the ultimate shot and rebuild the base pose machine on the reset mixer. */
  stopUltCinematicClip(): void {
    if (!this.ultActive && !this.ultAction) return;
    this.ultActive = false;
    this.ultClipName = "";
    if (this.ultAction) {
      this.ultAction.stop();
      this.ultAction = null;
    }
    this.mixer.stopAllAction();
    this.rearmActions();
    this.state.cur = null;
    this.state.prev = null;
    this.state.blend = 1;
    this.overlay.cur = null;
    this.overlay.w = 0;
    this.emoteClipNow = null;
    this.emoteW = 0;
    for (const prop of this.emoteProps) prop.visible = false;
    this.yawInit = false;
    this.applyWeaponVisibility();
    this.enterPose("idle", 0.001);
    this.stepMixer(0);
    this.nameplate.visible = true;
    this.lastPose = "idle";
    this.lastClipLabel = "idle";
    this.lastOverlayLabel = "";
  }

  /**
   * Callout pill above the head. The player's own rig shows the active emote name ("♪ RALLY DANCE");
   * the renderer uses the same hook on the bot rig for its deadpan reaction to a seen emote.
   */
  setCallout(text: string | null): void {
    if (text === this.calloutShown) return;
    this.calloutShown = text;
    if (!text) {
      this.calloutSprite.visible = false;
      return;
    }
    const ctx = this.calloutCanvas.getContext("2d");
    if (ctx) {
      const w = this.calloutCanvas.width;
      const h = this.calloutCanvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.font = '800 34px "Instrument Sans", Arial, sans-serif';
      let size = 34;
      const label = text;
      while (ctx.measureText(label).width > w - 76 && size > 18) {
        size -= 2;
        ctx.font = `800 ${size}px "Instrument Sans", Arial, sans-serif`;
      }
      const textW = ctx.measureText(label).width;
      const boxW = Math.min(w - 8, Math.max(180, textW + 68));
      const x0 = (w - boxW) / 2;
      ctx.beginPath();
      const r = (h - 14) / 2;
      ctx.moveTo(x0 + r, 7);
      ctx.lineTo(x0 + boxW - r, 7);
      ctx.arc(x0 + boxW - r, 7 + r, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(x0 + r, h - 7);
      ctx.arc(x0 + r, 7 + r, r, Math.PI / 2, (Math.PI * 3) / 2);
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 253, 248, 0.96)";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(36, 20, 35, 0.35)";
      ctx.stroke();
      ctx.fillStyle = "#241423";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, w / 2, h / 2 + 2);
    }
    this.calloutTex.needsUpdate = true;
    const aspect = Math.min(2.1, Math.max(0.9, (text.length * 0.125) + 0.5));
    this.calloutSprite.scale.set(aspect, aspect * 0.1875, 1);
    this.calloutSprite.visible = true;
  }

  /** Root-space rotation applied on top of the current clip pose (used by the prop-only taunts). */
  private rotateBoneRoot(bone: THREE.Bone | undefined, axis: THREE.Vector3, angle: number): void {
    if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
    bone.parent.getWorldQuaternion(this.tmpQ1);
    this.root.getWorldQuaternion(this.tmpQ2);
    this.tmpV.copy(axis).applyQuaternion(this.tmpQ2).applyQuaternion(this.tmpQ1.invert()).normalize();
    this.tmpQ3.setFromAxisAngle(this.tmpV, angle);
    bone.quaternion.premultiply(this.tmpQ3);
  }

  /** Rotate a bone by a world-space rotation about a world pivot: orientation and origin together. */
  private rotateBoneAboutWorldPivot(
    bone: THREE.Bone | undefined,
    worldAxis: THREE.Vector3,
    angle: number,
    worldRotation: THREE.Quaternion,
    pivotWorld: THREE.Vector3,
  ): void {
    if (!bone || !bone.parent) return;
    bone.parent.getWorldQuaternion(this.tmpQ1).invert();
    this.tmpV.copy(worldAxis).applyQuaternion(this.tmpQ1).normalize();
    this.tmpQ3.setFromAxisAngle(this.tmpV, angle);
    bone.quaternion.premultiply(this.tmpQ3);
    bone.getWorldPosition(this.tmpPos);
    this.tmpPos.sub(pivotWorld).applyQuaternion(worldRotation).add(pivotWorld);
    bone.parent.worldToLocal(this.tmpPos);
    bone.position.copy(this.tmpPos);
  }

  /**
   * Remember a bone's clip-pose transform so it can be restored before the next mixer update.
   * Pass overrideQuaternion when the bone currently carries a temporary offset (the bobblehead
   * arm carry) that must not be saved into the restore pose.
   */
  private savePosedBone(bone: THREE.Bone | undefined, overrideQuaternion?: THREE.Quaternion): void {
    if (!bone) return;
    const slot = this.posedSlots[this.posedCount++];
    slot.bone = bone;
    slot.position.copy(bone.position);
    slot.quaternion.copy(overrideQuaternion ?? bone.quaternion);
  }

  /**
   * Reload readability (presentation only): while the reload clip carries the magazine from the
   * blaster to the left hip and back, the support arm swings out to the left about the shoulder
   * (plus a smaller forearm swing about the elbow that lifts the magazine) and the magazine bone
   * (plus the scattergun magazine riding it) turns about the same pivots, so hand and magazine
   * stay locked together while the swap clears the torso for the rear camera. The window is zero
   * at the start and the end of the reload, and fades out under a taunt, so the clip pose is
   * untouched then. Every moved bone is saved for restoreReloadPose().
   */
  private applyReloadSwapPose(progress: number): void {
    if (this.knockout || this.posedCount !== 0) return;
    const w = smoothstep(0.1, 0.36, progress) * (1 - smoothstep(0.64, 0.9, progress)) * (1 - clamp(this.tauntW, 0, 1));
    if (w <= 0.001) return;
    const arm = this.bones.LeftUpperArm;
    if (!arm) return;
    const elbow = this.bones.LeftLowerArm;
    const mag = this.bones.BlasterMag;
    // World-space equivalent of the root Z rotation: the shoulder swing and the elbow swing both use it.
    this.root.getWorldQuaternion(this.swingRootQ);
    this.swingAxis.copy(AXIS_Z).applyQuaternion(this.swingRootQ).normalize();
    const shoulderAngle = -RELOAD_SWING * w;
    const elbowAngle = -RELOAD_ELBOW_SWING * w;

    // Save the clip pose, not the bobble carry offset, so the carry swing never stacks.
    this.savePosedBone(arm, this.bobblehead ? this.bobbleArmBaseLeft : undefined);
    this.savePosedBone(elbow);
    this.savePosedBone(mag);
    this.swingRot.setFromAxisAngle(this.swingAxis, shoulderAngle);
    arm.getWorldPosition(this.tmpPivot);
    this.rotateBoneRoot(arm, AXIS_Z, shoulderAngle);
    this.rotateBoneAboutWorldPivot(mag, this.swingAxis, shoulderAngle, this.swingRot, this.tmpPivot);
    if (elbow) {
      this.swingRot.setFromAxisAngle(this.swingAxis, elbowAngle);
      elbow.getWorldPosition(this.tmpPivot);
      this.rotateBoneRoot(elbow, AXIS_Z, elbowAngle);
      this.rotateBoneAboutWorldPivot(mag, this.swingAxis, elbowAngle, this.swingRot, this.tmpPivot);
    }
  }

  /**
   * Undo the previous frame's reload pose offsets before the mixer runs. Three.js skips writing a
   * track whose value did not change since the last update (the reload action is time-driven and
   * many of its tracks hold still), so without this restore the pose offset would stack per frame.
   */
  private restoreReloadPose(): void {
    for (let i = 0; i < this.posedCount; i++) {
      const slot = this.posedSlots[i];
      if (!slot.bone) continue;
      slot.bone.position.copy(slot.position);
      slot.bone.quaternion.copy(slot.quaternion);
      slot.bone = null;
    }
    this.posedCount = 0;
  }

  /**
   * Melee swing (the delivered GLB has no melee clip): the right arm is driven procedurally in
   * root space on top of the clip pose. Wind-up lifts the knife arm out and up, the strike
   * sweeps it across the body, then it settles back to the aim pose. Every moved bone is saved
   * for restoreReloadPose() so the clip pose returns before the next mixer update.
   */
  private applyMeleePose(u: number, _skin: MeleeSkinId): void {
    if (this.knockout || this.posedCount !== 0) return;
    const wind = smoothstep(0, 0.3, u) * (1 - smoothstep(0.4, 0.62, u));
    const strike = smoothstep(0.28, 0.5, u) * (1 - smoothstep(0.64, 0.98, u));
    if (wind <= 0.001 && strike <= 0.001) return;
    const upper = this.bones.RightUpperArm;
    const lower = this.bones.RightLowerArm;
    const hand = this.bones.RightHand;
    const chest = this.bones.Chest;
    const spine = this.bones.Spine;
    // Save the clip pose, not the bobble carry offset, so the carry swing never stacks.
    this.savePosedBone(upper, this.bobblehead ? this.bobbleArmBaseRight : undefined);
    this.savePosedBone(lower);
    this.savePosedBone(hand);
    this.savePosedBone(chest);
    this.savePosedBone(spine);
    this.rotateBoneRoot(upper, AXIS_X, 0.95 * wind - 1.0 * strike);
    this.rotateBoneRoot(upper, AXIS_Y, -0.6 * wind + 1.2 * strike);
    this.rotateBoneRoot(lower, AXIS_X, 0.3 * wind - 0.55 * strike);
    this.rotateBoneRoot(hand, AXIS_Z, -0.75 * strike);
    this.rotateBoneRoot(chest, AXIS_Y, -0.16 * wind + 0.34 * strike);
    this.rotateBoneRoot(spine, AXIS_X, 0.09 * strike);
  }

  /**
   * Part animations for the attached gun GLBs, all read from simulation state and node rest
   * transforms captured at load time: recoil kick along the bore, Pump +0.055 z and back,
   * TapeRoll rotation.x spin, BarrelLoad hidden after firing, Magazine drop (-Y) or pull (+X)
   * during reload, and scissor Blade_A/Blade_B opening by -/+0.157 rad during a swing.
   */
  private updateWeaponRig(p: PlayerState | null, time: number): void {
    const weaponId = this.inspectMode ? this.inspectWeapon : this.shownWeapon;
    const def = weaponById(weaponId);
    const gunId: GunModelId = def.model;
    const rig = this.gunRigs.get(gunId);
    const inMatch = p !== null && !this.inspectMode;
    if (rig && rig.root.visible) {
      const kick = inMatch ? clamp(p.muzzleKick, 0, 1) : 0;
      rig.root.position.set(0, -0.05 * kick, 0);
      // Reload (Run 2.7): same window as the viewmodel and RELOAD_CUES in weapons.ts, so the
      // scattergun pump rack and the magazine swap match their sounds in both cameras.
      let reloadPr = -1;
      if (inMatch && p.reloading) reloadPr = clamp(1 - p.reloadTimer / def.reloadTime, 0, 1);
      if (rig.pump) {
        const pumpReload = reloadPr < 0 ? 0 : smoothstep(0.16, 0.46, reloadPr) * (1 - smoothstep(0.68, 0.84, reloadPr));
        rig.pump.position.z = rig.pumpRestZ + 0.055 * kick + 0.085 * pumpReload;
      }
      if (rig.magazine) {
        let e = 0;
        if (inMatch && p.reloading) {
          e = smoothstep(0.16, 0.34, reloadPr) * (1 - smoothstep(0.64, 0.86, reloadPr));
        }
        rig.magazine.position.copy(rig.magRest);
        if (rig.magStyle === "drop") {
          rig.magazine.position.y -= 0.32 * e;
          rig.magazine.rotation.x += 0.35 * e;
          rig.magazine.visible = e < 0.6;
        } else {
          rig.magazine.position.x += 0.24 * e;
          rig.magazine.visible = true;
        }
      }
      if (rig.barrelLoad) {
        // BarrelLoad is visible while a barrel sits in the tube; after firing it hides so the
        // muzzle flash (whose node sits inside the keg) is clear. Back for the next barrel.
        const ammo = inMatch ? (p.weaponSlot === 0 ? p.ammo[0] : 0) : def.magSize;
        rig.barrelLoad.visible = ammo > 0 && (!inMatch || (p.muzzleKick < 0.04 && !p.reloading));
      }
      if (rig.tapeRoll) {
        // Red Tape reload: the roll spins up while the fresh roll unspools (0.16..0.84), the
        // same window as the tapeRoll / tapeSlap cues.
        if (reloadPr >= 0.16 && reloadPr < 0.84) {
          const step = this.tapeSpinTime >= 0 ? clamp(time - this.tapeSpinTime, 0, 0.05) : 0;
          this.tapeSpin += step * 24;
        }
        rig.tapeRoll.rotation.x = rig.tapeRestRotX + time * 2.6 + this.tapeSpin;
      }
      this.tapeSpinTime = time;
    }
    // Ribbon-cutting scissors: blades open during the wind-up and snap shut at the hit frame.
    const u = inMatch ? clamp(1 - p.meleeTimer / MELEE.duration, 0, 1) : 0;
    const open = inMatch && this.meleeSwingOn ? smoothstep(0, 0.3, u) * (1 - smoothstep(0.32, 0.42, u)) : 0;
    const scissors = this.meleeRigs.get("golden-scissors");
    if (scissors) {
      if (scissors.bladeA) scissors.bladeA.rotation.x = scissors.bladeRestA - 0.157 * open;
      if (scissors.bladeB) scissors.bladeB.rotation.x = scissors.bladeRestB + 0.157 * open;
    }
  }

  /** Restore the reload-swung bones to their clip poses, apply action weights, then step the mixer. */
  private stepMixer(dt: number): void {
    // Bobblehead test: restore the clip pose before the mixer runs, so the wobble below never stacks.
    if (this.bobblehead && this.bobbleHeadPosed) {
      this.bones.Head.quaternion.copy(this.bobbleHeadBase);
      this.bobbleHeadPosed = false;
    }
    this.restoreReloadPose();
    this.applyWeights();
    this.mixer.update(dt);
    if (this.bobblehead) {
      // Keep the bobblehead's own scale (the clips' constant 1 track), scale the held weapon to
      // suit the big hands, then add a small collectible head wobble on top of the clip pose.
      this.bones.Head.scale.setScalar(1);
      this.bones.WeaponSocket.scale.setScalar(BOBBLEHEAD_WEAPON_SCALE);
      this.bobbleTime += dt;
      this.bobbleHeadBase.copy(this.bones.Head.quaternion);
      this.bobbleHeadPosed = true;
      const t = this.bobbleTime;
      this.rotateBoneRoot(this.bones.Head, AXIS_X, 0.02 * Math.sin(t * 2.3 + 0.5));
      this.rotateBoneRoot(this.bones.Head, AXIS_Z, 0.016 * Math.sin(t * 2.9));
      // Remember the pure clip pose of the upper arms for the reload / melee save below.
      this.bobbleArmBaseLeft.copy(this.bones.LeftUpperArm.quaternion);
      this.bobbleArmBaseRight.copy(this.bones.RightUpperArm.quaternion);
      // The short arms and deep round torso would bury the held gun and both hands in the tie in
      // the two-hand carry clips, so swing both upper arms forward a little while carrying.
      const lift = this.bobbleHoldLift();
      if (lift > 0.001) {
        this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_X, lift);
        this.rotateBoneRoot(this.bones.RightUpperArm, AXIS_X, lift);
      }
      // Shift the carry to his right side so the gun and hands clear the torso from behind.
      // During reload the support arm leaves the gun and swings out to his left, so it eases
      // back to the clip pose; only the gun arm keeps the side carry.
      const side = this.bobbleHoldSide();
      if (side > 0.001) {
        const reloading = this.overlay.cur === "reload" ? clamp(this.overlay.w, 0, 1) : 0;
        const leftSide = side * (1 - reloading);
        if (leftSide > 0.001) this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_Y, -leftSide);
        this.rotateBoneRoot(this.bones.RightUpperArm, AXIS_Y, -side);
      }
      return;
    }
  }

  /**
   * Bobblehead test only: how far (radians) to swing both upper arms to his right in the current
   * pose. Only the gun-carry poses use it; emote clips, clip taunts and the knockout have no lift
   * entry, and procedural taunts (p.taunt 1 / 4) ease the swing out with the taunt weight.
   */
  private bobbleHoldSide(): number {
    const base = (1 - clamp(this.emoteW, 0, 1)) * (1 - clamp(this.tauntW, 0, 1));
    if (base <= 0.001) return 0;
    const s = this.state;
    const cur = s.cur && BOBBLE_HOLD_LIFT[s.cur] ? 1 : 0;
    const prev = s.prev ? (BOBBLE_HOLD_LIFT[s.prev] ? 1 : 0) : cur;
    const t = s.prev ? smoothstep(0, 1, clamp(s.blend, 0, 1)) : 1;
    return BOBBLE_HOLD_SIDE * (prev + (cur - prev) * t) * base;
  }

  /**
   * Bobblehead test only: how far (radians) to swing the upper arms forward in the current pose
   * so the hands and held gun clear the deep round torso and the long tie.
   */
  private bobbleHoldLift(): number {
    const s = this.state;
    const base = 1 - this.emoteW;
    if (base <= 0.001) return 0;
    const cur = (s.cur && BOBBLE_HOLD_LIFT[s.cur]) || 0;
    const prev = (s.prev && BOBBLE_HOLD_LIFT[s.prev]) || cur;
    const t = s.prev ? smoothstep(0, 1, clamp(s.blend, 0, 1)) : 1;
    // Fire, reload and aim overlays own the upper body; ease the swing off so their arm
    // poses and the reload swap keep their authored shape.
    const overlay = this.overlay.cur ? clamp(this.overlay.w, 0, 1) : 0;
    return (prev + (cur - prev) * t) * base * (1 - 0.6 * overlay);
  }

  /**
   * Bobblehead test only: the shared emote clips place the dropped mic at the human-scale hand
   * height, which pushes it up to 0.33 m under the floor on the shorter body. Keep any visible
   * emote prop center at least 3 cm above the floor so Mic Drop's final pose rests on the ground.
   */
  private keepBobbleEmotePropsAboveFloor(floorY: number): void {
    if (this.emoteProps.length === 0) return;
    const minY = floorY + 0.03;
    for (const prop of this.emoteProps) {
      if (!prop.visible) continue;
      prop.getWorldPosition(this.tmpPos);
      if (this.tmpPos.y >= minY) continue;
      this.tmpPos.y = minY;
      if (prop.parent) {
        prop.parent.worldToLocal(this.tmpPos);
        prop.position.copy(this.tmpPos);
      }
    }
  }

  /** Run 2.12 hit flinch: a quick backward snap of spine, chest and head while flashTimer runs. */
  private applyHitFlinch(p: PlayerState): void {
    if (this.knockout) return;
    const timer = p.flashTimer ?? 0;
    if (timer <= 0) return;
    const k = clamp(timer / FEEL.effects.hit.flashSeconds, 0, 1);
    const spine = FEEL.effects.hit.flinchSpine * k;
    this.rotateBoneRoot(this.bones.Spine, AXIS_X, spine);
    this.rotateBoneRoot(this.bones.Chest, AXIS_X, spine * 0.45);
    this.rotateBoneRoot(this.bones.Head, AXIS_X, FEEL.effects.hit.flinchHead * k);
  }

  private applyTauntPose(sim: SimulationState, tw: number, tk: number): void {
    if (tw <= 0.001 || this.knockout) return;
    const t = sim.time;
    if (tk === 1) {
      // Point and laugh: chin up, shoulders bounce with the chuckle.
      const chuckle = Math.abs(Math.sin(t * 13.5));
      const spine = (0.05 + 0.025 * chuckle) * tw;
      const head = (0.2 + 0.05 * chuckle) * tw;
      this.rotateBoneRoot(this.bones.Spine, AXIS_X, spine);
      this.rotateBoneRoot(this.bones.Head, AXIS_X, head);
      this.rotateBoneRoot(this.bones.Head, AXIS_Z, 0.05 * Math.sin(t * 6.7) * tw);
      // Support arm leaves the blaster and points at the target, bouncing with the chuckle.
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_X, (0.82 + 0.06 * chuckle) * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_Y, 0.2 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_X, 0.25 * tw);
    } else if (tk === 4) {
      // Read the bill: head down over the pages, left arm folded up to hold the book.
      this.rotateBoneRoot(this.bones.Head, AXIS_X, -0.4 * tw);
      this.rotateBoneRoot(this.bones.Head, AXIS_Z, 0.04 * tw);
      this.rotateBoneRoot(this.bones.Chest, AXIS_X, -0.06 * tw);
      this.rotateBoneRoot(this.bones.Spine, AXIS_X, -0.04 * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_X, 0.62 * tw);
      this.rotateBoneRoot(this.bones.LeftUpperArm, AXIS_Z, 0.34 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_X, 1.3 * tw);
      this.rotateBoneRoot(this.bones.LeftLowerArm, AXIS_Y, -0.35 * tw);
    }
  }

  /* ------------------------------ update ----------------------------- */

  update(
    sim: SimulationState,
    px: number,
    py: number,
    pz: number,
    renderYaw: number,
    dt: number,
  ): void {
    const p = sim.player;
    if (this.inspectMode) {
      this.inspectMode = false;
      this.applyWeaponVisibility();
    }
    const frameDt = clamp(dt, 0.001, 0.05);
    const advancing = sim.time !== this.lastSimTime;
    this.lastSimTime = sim.time;
    this.lastPlayerY = py;
    // Run 2.14 ultimate cinematic: the simulation clock is frozen during the shot, so the clip
    // advances on wall-clock frameDt instead of sim time. Pose, root yaw and weapon visibility
    // all come from the shot; the nameplate, callout and meme props stay hidden.
    if (this.ultActive) {
      this.rimUniforms.uHitFlash.value = 0;
      this.hitFlashOverride = 0;
      this.bodyYaw = renderYaw;
      this.yawInit = true;
      this.nameplate.visible = false;
      this.root.position.set(px, py, pz);
      this.root.rotation.set(0, renderYaw, 0);
      this.root.updateMatrixWorld(true);
      this.stepMixer(frameDt);
      this.lastPose = "ultimate";
      this.lastClipLabel = this.ultClipName;
      this.lastOverlayLabel = "";
      return;
    }
    // Run 2.12 hit pulse: body emits white while the sim damage flash runs; the KO override decays.
    const hitTimer = p.flashTimer ?? 0;
    const hitPulse = clamp(hitTimer / FEEL.effects.hit.flashSeconds, 0, 1);
    if (this.hitFlashOverride > 0) this.hitFlashOverride = Math.max(0, this.hitFlashOverride - frameDt * 4);
    this.rimUniforms.uHitFlash.value = Math.max(hitPulse, this.hitFlashOverride);
    const speed = Math.hypot(p.vx, p.vz);
    const aiming = p.aiming;
    this.nameplate.visible = true;

    // Face the aim direction while aiming or sliding; otherwise face the movement direction.
    // (The clips only have forward locomotion, so strafing and backpedalling reuse run / aim_walk.)
    let targetYaw = renderYaw;
    if (p.meleeTimer > 0) targetYaw = renderYaw;
    else if (p.sliding) targetYaw = Math.atan2(-p.slideDirX, -p.slideDirZ);
    else if (!aiming && speed > 0.45) targetYaw = Math.atan2(-p.vx, -p.vz);
    if (!this.yawInit) {
      this.bodyYaw = targetYaw;
      this.yawInit = true;
    } else if (advancing) {
      this.bodyYaw = dampAngle(this.bodyYaw, targetYaw, aiming ? 16 : 10, frameDt);
    }

    if (advancing) {
      this.aimW = approach(this.aimW, aiming ? 1 : 0, 13, frameDt);
      this.sprintW = approach(this.sprintW, p.sprinting ? 1 : 0, 8, frameDt);
      this.slideW = approach(this.slideW, p.sliding ? 1 : 0, p.sliding ? 18 : 9, frameDt);
      this.airW = approach(this.airW, p.grounded ? 0 : 1, 13, frameDt);
      this.crouchW = approach(this.crouchW, clamp(p.crouchBlend, 0, 1), 14, frameDt);
      this.tauntW = approach(this.tauntW, p.taunt > 0 ? 1 : 0, 10, frameDt);
      if (p.taunt > 0) this.tauntKind = p.taunt;
      if (p.taunt === 0 && this.tauntW < 0.01) {
        this.tauntW = 0;
        this.tauntKind = 0;
      }

      // Emote wheel clip: start the clip once the assets arrived, fade it over the base pose,
      // fade it out when the sim clears p.emote (timer, cancel or knockout).
      const def = !this.knockout ? emoteById(p.emote ?? "") : undefined;
      const clipName = def ? def.clip : null;
      let clipReady = false;
      if (def && clipName && this.emoteClipsReady) {
        if (!this.emoteActions.has(clipName)) {
          const rawClip = emoteClip(this.emoteAssets, def.clip);
          // Emote clips come from the shared human-skeleton GLB, so the bobblehead re-bases
          // their bone translation tracks onto its short legs before the action is bound.
          const clip = rawClip ? (this.bobbleRebaseEmote ? this.bobbleRebaseEmote(rawClip) : rawClip) : null;
          if (clip) {
            const action = this.mixer.clipAction(clip);
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
            action.setEffectiveWeight(0);
            this.emoteActions.set(clipName, action);
          }
        }
        clipReady = this.emoteActions.has(clipName);
      }
      if (clipReady && clipName) {
        if (this.emoteClipNow !== clipName) {
          const prev = this.emoteClipNow ? this.emoteActions.get(this.emoteClipNow) : null;
          if (prev) prev.stop();
          const action = this.emoteActions.get(clipName);
          if (action) {
            action.reset();
            action.paused = false;
            action.play();
          }
          this.emoteClipNow = clipName;
        }
        this.emoteW = approach(this.emoteW, 1, 9, frameDt);
      } else {
        this.emoteW = approach(this.emoteW, 0, 7, frameDt);
        if (this.emoteW < 0.01) {
          this.emoteW = 0;
          if (this.emoteClipNow) {
            this.emoteActions.get(this.emoteClipNow)?.stop();
            this.emoteClipNow = null;
          }
        }
      }
      const emoteLive = this.emoteClipNow !== null && (clipReady || this.emoteW > 0.001);
      // Hand props (mic, book) only show while their clip is up; the clips scale them in.
      for (const prop of this.emoteProps) prop.visible = emoteLive;
      const hideWeapon = clipReady && !!def?.twoHand;
      if (hideWeapon !== this.emoteHideWeapon) {
        this.emoteHideWeapon = hideWeapon;
        this.applyWeaponVisibility();
      }

      // Jump / land edges.
      if (!p.grounded) this.wasAir = true;
      else if (this.wasAir) {
        this.wasAir = false;
        this.landTimer = LAND_MIN_TIME;
      }
      if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - frameDt);
      if (this.fireHold > 0) this.fireHold = Math.max(0, this.fireHold - frameDt);
    }

    // --- Base pose.
    if (!this.knockout) {
      const next = this.choosePose(p, speed, aiming);
      if (next !== this.state.cur) this.enterPose(next, this.fadeFor(next, this.state.cur));
    }

    // --- Upper-body overlay: reload beats fire, fire beats the aim mask; each clears through zero first.
    let targetOverlay: OverlayName | null = null;
    if (!this.knockout) {
      const base = this.state.cur;
      const aimMasked =
        aiming &&
        (base === "run" ||
          base === "sprint" ||
          base === "crouch" ||
          base === "jump" ||
          base === "land");
      if (p.reloading) targetOverlay = "reload";
      else if (this.fireHold > 0) targetOverlay = "fire";
      else if (aimMasked) targetOverlay = "aim";
      // The emote clip owns the whole body: no upper-body overlay on top of it.
      if (p.emote || this.emoteW > 0.05) targetOverlay = null;
    }
    const ov = this.overlay;
    if (advancing) {
      if (ov.cur === targetOverlay) {
        ov.w = approach(ov.w, targetOverlay === null ? 0 : 1, 24, frameDt);
      } else if (ov.cur !== null && targetOverlay !== null) {
        // Hand over directly between two upper-body overlays (aim <-> fire <-> reload).
        ov.cur = targetOverlay;
        ov.w = Math.max(ov.w, 0.5);
      } else {
        // Fade the old overlay out to zero before clearing it or entering the next one.
        ov.w = approach(ov.w, 0, 16, frameDt);
        if (ov.w < 0.02) {
          ov.cur = targetOverlay;
          ov.w = targetOverlay === null ? 0 : ov.w;
        }
      }
    }
    if (ov.cur === null) ov.w = 0;
    else ov.w = clamp(ov.w, 0, 1);

    // --- Blend timers.
    const s = this.state;
    if (advancing) {
      if (s.prev) {
        s.blend = Math.min(1, s.blend + frameDt / s.blendDur);
        if (s.blend >= 1) s.prev = null;
      }
      if (p.swapToSlot !== null) {
        const total = weaponById(slotWeaponId(p, p.swapToSlot)).swapTime;
        const progress = clamp(1 - p.swapTimer / total, 0, 1);
        this.lastSwapDip = Math.sin(Math.PI * progress);
      } else {
        this.lastSwapDip = approach(this.lastSwapDip, 0, 12, frameDt);
      }
    }

    // --- Sync clip clocks.
    const baseActions = this.baseActions;
    if (s.cur === "slide") {
      const progress = clamp(1 - p.slideTimer / SLIDE_TIME, 0, 1);
      const acts = baseActions.slide;
      const t = progress * acts.lower.getClip().duration;
      acts.lower.time = t;
      acts.upper.time = t;
    }
    const runScale = clamp(speed / RUN_CLIP_SPEED, 0.6, 1.9);
    baseActions.run.lower.timeScale = runScale;
    baseActions.run.upper.timeScale = runScale;
    const sprintScale = clamp(speed / SPRINT_CLIP_SPEED, 0.75, 2.0);
    baseActions.sprint.lower.timeScale = sprintScale;
    baseActions.sprint.upper.timeScale = sprintScale;
    const aimWalkScale = clamp(speed / AIM_WALK_CLIP_SPEED, 0.5, 2.0);
    baseActions.aim_walk.lower.timeScale = aimWalkScale;
    baseActions.aim_walk.upper.timeScale = aimWalkScale;

    let reloadDip = 0;
    let reloadProgress = 0;
    if (p.reloading) {
      const weapon = weaponById(slotWeaponId(p, p.weaponSlot));
      const progress = clamp(1 - p.reloadTimer / weapon.reloadTime, 0, 1);
      reloadProgress = progress;
      reloadDip = Math.sin(Math.PI * progress);
      if (ov.cur === "reload") {
        // The 1.8 s reload clip plays once across the weapon's sim reload time.
        this.reloadAction.time = progress * this.reloadAction.getClip().duration;
      }
    }
    this.lastReloadDip = reloadDip;

    // --- Weights, then evaluate the mixer on the clip pose of the reload-swung bones.
    this.stepMixer(advancing ? frameDt : 0);

    // --- Weapon visibility: flips mid-swap and swaps to the melee prop while a swing runs.
    let shownSlot: 0 | 1 = p.weaponSlot;
    if (p.swapToSlot !== null) {
      const total = weaponById(slotWeaponId(p, p.swapToSlot)).swapTime;
      const progress = clamp(1 - p.swapTimer / total, 0, 1);
      if (progress >= 0.5) shownSlot = p.swapToSlot;
    }
    const shownWeapon = slotWeaponId(p, shownSlot);
    const meleeOn = p.meleeTimer > 0;
    const skinNow: MeleeSkinId = p.meleeSkin;
    if (
      shownSlot !== this.shownSlot ||
      shownWeapon !== this.shownWeapon ||
      meleeOn !== this.meleeSwingOn ||
      skinNow !== this.meleeSkinNow
    ) {
      if (shownSlot !== this.shownSlot) {
        this.flashMesh.visible = false;
        this.flashTimer = 0;
      }
      this.shownSlot = shownSlot;
      this.shownWeapon = shownWeapon;
      this.meleeSwingOn = meleeOn;
      this.meleeSkinNow = skinNow;
      this.applyWeaponVisibility();
    }

    // --- Root placement, then the root-space pose offsets (they read world transforms).
    // A small mid-reload body twist brings the left-hip magazine swap into view of the rear camera.
    const reloadTwist = p.reloading ? RELOAD_TWIST * reloadDip : 0;
    this.root.position.set(px, py, pz);
    this.root.rotation.set(0, this.bodyYaw + reloadTwist, 0);
    this.root.updateMatrixWorld(true);
    if (p.reloading) this.applyReloadSwapPose(reloadProgress);
    if (this.meleeSwingOn) {
      this.applyMeleePose(clamp(1 - p.meleeTimer / MELEE.duration, 0, 1), this.meleeSkinNow);
    }
    this.applyTauntPose(sim, this.tauntW, this.tauntW > 0.001 ? this.tauntKind : 0);
    this.applyHitFlinch(p);
    this.updateWeaponRig(p, sim.time);
    this.root.updateMatrixWorld(true);
    if (this.bobblehead) this.keepBobbleEmotePropsAboveFloor(py);

    // --- Muzzle puff timer.
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - frameDt);
      if (this.flashTimer <= 0) {
        this.flashTimer = 0;
        this.flashMesh.visible = false;
      } else {
        const flashLife = this.flashTimer / FLASH_TIME;
        this.flashMesh.scale.setScalar(this.flashBase * this.flashSlotScale * FEEL.effects.muzzle.scale * (0.7 + flashLife * 0.5));
        this.flashMesh.rotation.z = this.flashRot;
      }
    }

    this.nameplate.position.set(px, py + (this.bobblehead ? BOBBLEHEAD_NAMEPLATE_Y : NAMEPLATE_Y), pz);
    this.updateMemeFx(sim, this.tauntW, this.tauntW > 0.001 ? this.tauntKind : 0);

    // --- Emote name above the nameplate while the clip is up (brief, self-clearing).
    {
      const def = !this.knockout ? emoteById(p.emote ?? "") : undefined;
      this.setCallout(def && (this.emoteClipNow !== null || this.emoteW > 0.02) ? `♪ ${def.name.toUpperCase()}` : null);
    }

    // --- Debug pose label.
    if (this.knockout) this.lastPose = "knockout";
    else if (this.emoteClipNow !== null && this.emoteW > 0.05) this.lastPose = "emote";
    else if (s.cur === "slide" || this.slideW > 0.55) this.lastPose = "slide";
    else if (s.cur === "jump" || this.airW > 0.55) this.lastPose = "air";
    else if (s.cur === "aim_idle" || s.cur === "aim_walk" || (aiming && this.aimW > 0.6)) this.lastPose = "aim";
    else if (s.cur === "sprint" || (this.sprintW > 0.5 && speed > 0.6)) this.lastPose = "sprint";
    else if (s.cur === "run" || speed > 0.5) this.lastPose = "run";
    else if (s.cur === "taunt_wave") this.lastPose = "taunt-wave";
    else if (s.cur === "taunt_dance") this.lastPose = "taunt-dance";
    else if (s.cur === "crouch" || this.crouchW > 0.55) this.lastPose = "crouch";
    else if (s.cur === "land") this.lastPose = "land";
    else this.lastPose = "idle";
    this.lastClipLabel = s.cur ?? "none";
    this.lastOverlayLabel = ov.cur && ov.w > 0.02 ? ov.cur : "";
  }

  private updateMemeFx(sim: SimulationState, tw: number, tk: number): void {
    const p = sim.player;
    const time = sim.time;

    const redacted = p.redactedTimer > 0;
    if (redacted !== this.lastRedacted) {
      this.lastRedacted = redacted;
      this.applyBodyOpacity();
    }
    this.redactBars.visible = redacted;
    this.nameplateRedacted.visible = redacted;

    // Laser Eyes emote reuses the Alter-Ego eye glow and speed lines for its clip.
    const emoteNow = p.emote ? emoteById(p.emote) : undefined;
    const alterEgo = p.laserTimer > 0 || (!!emoteNow?.laser && this.emoteW > 0.02 && this.emoteClipNow !== null);
    this.lastAlterEgo = alterEgo;
    this.laserEyes.visible = alterEgo;
    this.speedLines.visible = alterEgo;
    if (alterEgo) {
      this.laserEyes.scale.setScalar(1 + 0.24 * Math.sin(time * Math.PI * 2 * 8));
      const cycle = (time * 4.4) % 1;
      this.speedLines.position.y = (1 - cycle) * 0.6;
      this.speedMat.opacity = 0.42 + 0.22 * Math.sin(cycle * Math.PI);
    }

    const micOn = p.micFlash > 0;
    this.micProp.visible = micOn;
    if (micOn) {
      const micT = clamp(1 - p.micFlash / MIC_FLASH_TIME, 0, 1);
      const popIn = easeOutCubic(clamp(micT / 0.17, 0, 1));
      const popOut = 1 - smoothstep(0.72, 1, micT);
      this.micProp.scale.setScalar(Math.max(0.001, (0.2 + 1.05 * popIn) * popOut));
      this.micProp.position.set(0.56, 0.86 + 0.5 * easeOutCubic(micT), -0.48);
      this.micProp.rotation.set(0.28, 0.55, -0.42 + 0.55 * micT);
      (this.micBurst.material as THREE.SpriteMaterial).opacity = 0.9 * popOut;
    }

    const showRead = tk === 4 && tw > 0.06;
    this.book.visible = showRead;
    if (showRead) {
      if (this.bobblehead) this.book.position.set(0, 0.68, -0.38);
      else this.book.position.copy(BOOK_POS);
      this.book.scale.setScalar(1);
      this.book.rotation.set(BOOK_PITCH + Math.sin(time * 2.2) * 0.025, BOOK_YAW, 0.1);
    } else {
      this.book.scale.setScalar(0.00001);
    }
    this.speechBubble.visible = showRead;
    (this.speechBubble.material as THREE.SpriteMaterial).opacity = showRead ? smoothstep(0.06, 0.55, tw) : 0;
    this.lastTaunt = p.taunt;
  }

  /** Hidden pose for the loadout inspect stage: every meme prop off and materials opaque. */
  private hideMemeFx(): void {
    this.nameplateRedacted.visible = false;
    this.redactBars.visible = false;
    this.laserEyes.visible = false;
    this.speedLines.visible = false;
    this.micProp.visible = false;
    this.book.visible = false;
    this.speechBubble.visible = false;
    (this.speechBubble.material as THREE.SpriteMaterial).opacity = 0;
    this.flashMesh.visible = false;
    this.setCallout(null);
    for (const action of this.emoteActions.values()) action.stop();
    this.emoteClipNow = null;
    this.emoteW = 0;
    for (const prop of this.emoteProps) prop.visible = false;
    this.emoteHideWeapon = false;
    this.tauntW = 0;
    this.tauntKind = 0;
    this.lastTaunt = 0;
    this.lastAlterEgo = false;
    this.lastRedacted = false;
    this.dollyFade = 1;
    this.applyBodyOpacity();
  }

  /**
   * Smooth fade of the whole operative (body, gun, meme props share bodyMats) for the first-person
   * camera dolly: 1 = solid, 0 = fully transparent. The Redacted Files ghost opacity (0.4) is
   * kept as the base when both are active. Renderer hides the rig once the fade reaches 0.
   */
  setDollyFade(alpha: number): void {
    const a = Math.max(0, Math.min(1, alpha));
    if (a === this.dollyFade) return;
    this.dollyFade = a;
    this.applyBodyOpacity();
  }

  /** Body materials follow Redacted Files (0.4 ghost) and the first-person dolly fade together. */
  private applyBodyOpacity(): void {
    const fade = this.dollyFade;
    const ghost = this.lastRedacted || fade < 0.999;
    const opacity = (this.lastRedacted ? 0.4 : 1) * fade;
    for (const mat of this.bodyMats) {
      const sm = mat as THREE.MeshStandardMaterial;
      sm.transparent = ghost;
      sm.opacity = opacity;
      sm.depthWrite = !ghost;
    }
  }

  /* ----------------------------- inspect ----------------------------- */

  /**
   * Loadout inspect pose: idle clip on the turntable, facing +Z (toward the camera), turned by
   * yaw and tilted slightly by pitch. The clip is evaluated at `time` so reduced motion freezes it.
   */
  updateInspect(yaw: number, pitch: number, time: number): void {
    this.nameplate.visible = false;
    this.hideMemeFx();
    this.inspectMode = true;
    this.meleeSwingOn = false;
    this.applyWeaponVisibility();
    this.knockout = false;
    this.state.prev = null;
    this.state.cur = "idle";
    this.state.blend = 1;
    this.overlay.cur = null;
    this.overlay.w = 0;
    const acts = this.baseActions.idle;
    const dur = acts.lower.getClip().duration;
    const t = ((time % dur) + dur) % dur;
    acts.lower.time = t;
    acts.upper.time = t;
    if (this.bobblehead) this.bobbleTime = time;
    this.restoreReloadPose();
    this.stepMixer(0);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(pitch * 0.3, Math.PI + yaw, 0);
    this.root.updateMatrixWorld(true);
    this.updateWeaponRig(null, time);
    this.lastPose = "inspect";
    this.lastClipLabel = "idle";
    this.lastOverlayLabel = "";
  }

  /* ------------------------------ debug ------------------------------ */

  private measureBodyBox(): THREE.Box3 {
    const box = this.boxScratch.makeEmpty();
    const flashWasVisible = this.flashMesh.visible;
    this.flashMesh.visible = false;
    this.root.updateWorldMatrix(false, true);
    this.model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      if (mesh.name === "Confetti") return; // knockout confetti hides inside the torso and is not part of the silhouette
      let visible = true;
      let parent = mesh.parent;
      while (parent && parent !== this.model) {
        if (!parent.visible) visible = false;
        parent = parent.parent;
      }
      if (!visible) return;
      const skinned = mesh as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        skinned.computeBoundingBox();
        if (!skinned.boundingBox) return;
        this.boxPart.copy(skinned.boundingBox).applyMatrix4(mesh.matrixWorld);
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (!mesh.geometry.boundingBox) return;
        this.boxPart.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      }
      box.union(this.boxPart);
    });
    this.flashMesh.visible = flashWasVisible;
    return box;
  }

  getDebug(camera: THREE.PerspectiveCamera): BaseCharacterDebugStats {
    const box = this.measureBodyBox();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.projVec
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .project(camera);
      if (this.projVec.x < minX) minX = this.projVec.x;
      if (this.projVec.x > maxX) maxX = this.projVec.x;
      if (this.projVec.y < minY) minY = this.projVec.y;
      if (this.projVec.y > maxY) maxY = this.projVec.y;
    }
    const id = this.politician.id;
    const tie = TIE_HEX[id] ?? TEAM_HEX[this.politician.team];
    // Report the equipped cosmetics actually patched onto the rig (suit variant by team, tie base).
    const team = this.politician.team;
    const suitColors = this.cosmetics?.suit
      ? { ...this.cosmetics.suit.colors, ...(this.cosmetics.suit.teamVariants?.[team] ?? {}) }
      : null;
    const suitHexNow = suitColors?.SUIT ?? "#262b3b";
    const tieHexNow = this.cosmetics?.tieBase ?? hex(tie);
    return {
      pose: this.lastPose,
      height: round(box.max.y - box.min.y, 2),
      topY: round(box.max.y, 2),
      feetMinY: round(box.min.y, 3),
      groundDelta: round(box.min.y - this.lastPlayerY, 3),
      heightFraction: round((maxY - minY) / 2, 3),
      widthFraction: round((maxX - minX) / 2, 3),
      centerXFraction: round((minX + maxX) / 4 + 0.5, 3),
      centerYFraction: round(0.5 - (minY + maxY) / 4, 3),
      bodyYaw: round(this.bodyYaw, 3),
      weaponSlot: this.shownSlot,
      activeWeapon: this.inspectMode ? this.inspectWeapon : this.shownWeapon,
      reloadDip: round(this.lastReloadDip, 3),
      swapDip: round(this.lastSwapDip, 3),
      aimBlend: round(this.aimW, 2),
      sprintBlend: round(this.sprintW, 2),
      crouchBlend: round(this.crouchW, 2),
      slideBlend: round(this.slideW, 2),
      airBlend: round(this.airW, 2),
      armReachError: 0,
      suitHex: suitHexNow,
      tieHex: tieHexNow,
      armbandHex: hex(this.teamHex),
      hairStyle: HAIR_STYLE[id] ?? "crop",
      skinHex: hex(SKIN_HEX[id] ?? 0xe4b696),
      hairHex: hex(HAIR_HEX[id] ?? 0x3a2a24),
      taunt: this.lastTaunt,
      redacted: this.lastRedacted,
      alterEgo: this.lastAlterEgo,
      emote: this.emoteClipNow !== null && this.emoteW > 0.02 ? this.emoteClipNow : "",
    };
  }

  get clipName(): string {
    return this.ultActive ? this.ultClipName : this.lastClipLabel;
  }

  get overlayName(): string {
    return this.lastOverlayLabel;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.disposed = true;
    // Materials are cloned per rig; geometries and clips stay shared with the cached template.
    for (const material of this.bodyMats) material.dispose();
    for (const material of this.emotePropMats) material.dispose();
    for (const rig of this.gunRigs.values()) disposeRigMaterials(rig.materials);
    for (const rig of this.meleeRigs.values()) disposeRigMaterials(rig.materials);
    for (const geometry of this.ownGeometries) geometry.dispose();
    for (const material of this.ownMaterials) material.dispose();
    for (const texture of this.ownTextures) texture.dispose();
  }
}
