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

/** One preset table for the renderer and the pause-card copy, so they cannot drift. */
export interface QualitySpec {
  /** Pixel ratio cap; 0 means native device pixel ratio. */
  pixelRatioCap: number;
  shadows: boolean;
  /** Shadow map edge in pixels; 0 when shadows are off. */
  shadowMapSize: number;
  bloom: boolean;
  /** FogExp2 density; null when fog is off. */
  fogDensity: number | null;
  /** Street-level mist sheets (drawn only with fog). */
  mist: boolean;
}

export const QUALITY_SPEC: Record<Quality, QualitySpec> = {
  low: { pixelRatioCap: 1, shadows: false, shadowMapSize: 0, bloom: false, fogDensity: null, mist: false },
  medium: { pixelRatioCap: 1.5, shadows: true, shadowMapSize: 1024, bloom: true, fogDensity: 0.0036, mist: false },
  high: { pixelRatioCap: 0, shadows: true, shadowMapSize: 2048, bloom: true, fogDensity: 0.0062, mist: true },
};

export const QUALITY_DETAIL: Record<Quality, string> = {
  low: "Pixel ratio 1 · no shadows, bloom or fog",
  medium: "Up to 1.5× · shadows, bloom, fog",
  high: "Native · 2048 shadows, bloom, fog, mist",
};
