import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { EmoteClipName } from "../../data/emotes";
import { publicAsset } from "../../data/shop";

/**
 * Emote clips and hand props from public/models/operative-emotes.glb (emotes v2 delivery).
 * The GLB carries the 13 emote clips on the same 34-bone skeleton as the four operative models
 * plus three prop nodes: Prop_Mic (child of RightHand) and Prop_Book (child of LeftHand, with
 * Prop_Book_Page). The clips animate the props' scale from 0.001 up to full size while they are
 * in the hand. Every operative rig adds clones of those props to its own hand bones before the
 * emote actions are bound, so the AnimationMixer finds the tracks by name.
 */

export interface EmoteAssets {
  clips: Map<string, THREE.AnimationClip>;
  mic: THREE.Object3D;
  book: THREE.Object3D;
}

let pending: Promise<EmoteAssets> | null = null;

export function loadEmoteAssets(): Promise<EmoteAssets> {
  if (!pending) {
    const loader = new GLTFLoader();
    pending = loader
      .loadAsync(publicAsset("models/operative-emotes.glb"))
      .then((gltf) => {
        const clips = new Map<string, THREE.AnimationClip>();
        for (const clip of gltf.animations) clips.set(clip.name, clip);
        const mic = gltf.scene.getObjectByName("Prop_Mic");
        const book = gltf.scene.getObjectByName("Prop_Book");
        if (!mic || !book) throw new Error("operative-emotes.glb is missing Prop_Mic or Prop_Book");
        mic.removeFromParent();
        book.removeFromParent();
        return { clips, mic, book };
      })
      .catch((error) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

export function emoteClip(assets: EmoteAssets | null, name: EmoteClipName): THREE.AnimationClip | null {
  return assets?.clips.get(name) ?? null;
}

/**
 * Add hidden clones of the emote props to the rig's hand bones. Returns the created objects so
 * the rig can show them only while an emote plays and dispose their cloned materials.
 */
export function attachEmoteProps(
  assets: EmoteAssets,
  rightHand: THREE.Object3D | undefined,
  leftHand: THREE.Object3D | undefined,
): { objects: THREE.Object3D[]; materials: THREE.Material[] } {
  const objects: THREE.Object3D[] = [];
  const materials: THREE.Material[] = [];
  const clone = (source: THREE.Object3D, bone: THREE.Object3D | undefined): THREE.Object3D | null => {
    if (!bone) return null;
    const copy = source.clone(true);
    copy.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mesh.material = mat.map((entry) => {
          const c = entry.clone();
          materials.push(c);
          return c;
        });
      } else if (mat) {
        const c = mat.clone();
        materials.push(c);
        mesh.material = c;
      }
    });
    copy.visible = false;
    bone.add(copy);
    objects.push(copy);
    return copy;
  };
  clone(assets.mic, rightHand);
  clone(assets.book, leftHand);
  return { objects, materials };
}
