export type Quality = "low" | "medium" | "high";

export interface GameSettings {
  sensitivity: number;
  fov: number;
  quality: Quality;
  /** Master volume, 0-100. Wired to the audio engine's master gain. */
  volume: number;
  /** Mute toggle. Persisted with the other settings. */
  muted: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1,
  fov: 78,
  quality: "medium",
  volume: 70,
  muted: false,
};

const STORAGE_KEY = "rvd.settings.v1";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitize(raw: unknown): GameSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const r = raw as Partial<GameSettings>;
  const quality: Quality =
    r.quality === "low" || r.quality === "medium" || r.quality === "high"
      ? r.quality
      : DEFAULT_SETTINGS.quality;
  return {
    sensitivity: clamp(Number(r.sensitivity) || DEFAULT_SETTINGS.sensitivity, 0.3, 2.5),
    fov: clamp(Number(r.fov) || DEFAULT_SETTINGS.fov, 65, 100),
    quality,
    volume: clamp(Number.isFinite(Number(r.volume)) ? Number(r.volume) : 70, 0, 100),
    muted: r.muted === true,
  };
}

export function loadSettings(): GameSettings {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...DEFAULT_SETTINGS };
    return sanitize(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked. Settings still work for this session.
  }
}

export const QUALITY_LABEL: Record<Quality, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export const QUALITY_DETAIL: Record<Quality, string> = {
  low: "Pixel ratio 1 · shadows off",
  medium: "Pixel ratio up to 1.5 · shadows on",
  high: "Native pixel ratio · shadows and fog",
};
