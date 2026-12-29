import { useSyncExternalStore } from "react";

/**
 * Level-up celebration banner. The engine pushes one entry when a match payout crosses a level
 * threshold; the HUD shows the confetti burst + "LEVEL UP — <title>" banner and dismisses it
 * after a few seconds (or on click / key press).
 */
export interface LevelUpNotice {
  serial: number;
  level: number;
  title: string;
  titleUnlocked: boolean;
  at: number;
}

let notice: LevelUpNotice | null = null;
let serial = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getLevelUp(): LevelUpNotice | null {
  return notice;
}

export function subscribeLevelUp(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLevelUp(): LevelUpNotice | null {
  return useSyncExternalStore(subscribeLevelUp, getLevelUp, getLevelUp);
}

export function pushLevelUp(level: number, title: string, titleUnlocked: boolean): void {
  serial += 1;
  notice = { serial, level, title, titleUnlocked, at: Date.now() };
  emit();
}

export function dismissLevelUp(): void {
  if (!notice) return;
  notice = null;
  emit();
}
