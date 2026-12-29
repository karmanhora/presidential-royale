import { useSyncExternalStore } from "react";
import { EMOTES } from "../data/emotes";

/**
 * Taunt-wheel UI state shared by the engine (input) and the HUD (rendering). Kept outside the
 * 20 Hz HUD snapshot because the highlighted wedge follows the mouse every frame.
 */
export interface EmoteWheelState {
  open: boolean;
  /** Highlighted wheel slot, 1..8. */
  highlight: number;
}

let state: EmoteWheelState = { open: false, highlight: 1 };
/** Pick requested by a DOM click on a wedge (HUD click path, pointer lock or not). */
let pendingPick: number | null = null;
const listeners = new Set<() => void>();

export function getEmoteWheel(): EmoteWheelState {
  return state;
}

export function subscribeEmoteWheel(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEmoteWheel(): EmoteWheelState {
  return useSyncExternalStore(subscribeEmoteWheel, getEmoteWheel, getEmoteWheel);
}

export function setEmoteWheel(next: Partial<EmoteWheelState>): void {
  const open = next.open ?? state.open;
  const highlight = Math.min(EMOTES.length, Math.max(1, next.highlight ?? state.highlight));
  if (open === state.open && highlight === state.highlight) return;
  state = { open, highlight };
  for (const listener of listeners) listener();
}

export function resetEmoteWheel(): void {
  pendingPick = null;
  setEmoteWheel({ open: false, highlight: 1 });
}

/** HUD wedge click: the engine consumes it on the next frame exactly like a number-key pick. */
export function requestWheelPick(slot: number): void {
  pendingPick = slot;
}

export function consumeWheelPickRequest(): number | null {
  const slot = pendingPick;
  pendingPick = null;
  return slot;
}

/**
 * Wedge under the mouse gesture: 8 slots clockwise from the top (slot 1 = up, 3 = right,
 * 5 = down, 7 = left). Returns null while the gesture is too short to pick a new wedge.
 */
export function wheelSlotForVector(dx: number, dy: number, deadZone = 26): number | null {
  const len = Math.hypot(dx, dy);
  if (len < deadZone) return null;
  const angle = Math.atan2(dx, -dy); // 0 = up, positive = clockwise
  const slice = (Math.PI * 2) / EMOTES.length;
  const turned = ((angle + Math.PI * 2 + slice / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  return Math.min(EMOTES.length, Math.floor(turned / slice) + 1);
}
