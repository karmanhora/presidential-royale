import type { Team } from "../data/roster";

/** Pickup meme items. Each one has a visual gag and a paired synthesized sound. */
export type MemeItemId =
  | "debate-mic"
  | "redacted-files"
  | "sleepy-grenade"
  | "fact-check-shield"
  | "filibuster-beam"
  | "laser-eyes";

/** 0 = none, 1 = point and laugh, 2 = wave, 3 = rally dance (arm letters), 4 = deadpan reading. */
export type TauntId = 0 | 1 | 2 | 3 | 4;

export type BannerKind = "phone" | "split" | "cards" | "mic-drop";

export type PadId = "library" | "town-hall" | "diner" | "pool" | "steps" | "garden" | "vault" | "dock";

export interface MemeItemDef {
  id: MemeItemId;
  name: string;
  cue: string;
  duration: number;
}

export const MEME_ITEMS: Record<MemeItemId, MemeItemDef> = {
  "debate-mic": {
    id: "debate-mic",
    name: "Debate Mic",
    cue: "F · cone blast",
    duration: 0.7,
  },
  "redacted-files": {
    id: "redacted-files",
    name: "Redacted Files",
    cue: "F · 4s hidden from bot",
    duration: 4,
  },
  "sleepy-grenade": {
    id: "sleepy-grenade",
    name: "Sleepy Grenade",
    cue: "F · lob, 3s nap",
    duration: 3,
  },
  "fact-check-shield": {
    id: "fact-check-shield",
    name: "Fact-Check Shield",
    cue: "F · 3s shield",
    duration: 3,
  },
  "filibuster-beam": {
    id: "filibuster-beam",
    name: "Filibuster Beam",
    cue: "F · 2s push",
    duration: 2,
  },
  "laser-eyes": {
    id: "laser-eyes",
    name: "Alter-Ego Laser Eyes",
    cue: "F · 5s eyes + speed lines",
    duration: 5,
  },
};

/** Items rotate through the three pads in this order. */
export const PAD_ROTATION: readonly MemeItemId[] = [
  "debate-mic",
  "redacted-files",
  "sleepy-grenade",
  "filibuster-beam",
  "fact-check-shield",
  "laser-eyes",
];

/** Pickup pads: Library, Town Hall, Diner. All three sit on open ground. */
export const PAD_SPOTS: readonly {
  id: PadId;
  label: string;
  x: number;
  z: number;
  first: MemeItemId;
}[] = [
  { id: "library", label: "Library", x: -16.9, z: 17.3, first: "redacted-files" },
  { id: "town-hall", label: "Town Hall", x: 4.6, z: 6.6, first: "debate-mic" },
  { id: "diner", label: "Diner", x: 16.9, z: 17.3, first: "sleepy-grenade" },
];

export const PAD_PICKUP_RADIUS = 1.35;
export const PAD_RESPAWN_TIME = 6;
export const PAD_ROTATE_TIME = 16;

/** Rotating knockout feed lines. Parody names only. */
export const KO_FEED_LINES: readonly { line: string; team: Team }[] = [
  { line: "Grump ratio'd Byden", team: "red" },
  { line: "Byden got fact-checked", team: "blue" },
  { line: "Shrub filibustered the timeline", team: "red" },
  { line: "O'Bama dropped the mic.", team: "blue" },
];

/** Knockout banners rotate through these three gags. */
export const KNOCKOUT_BANNER_KINDS = ["phone", "split", "cards"] as const;

/** Deadpan lines for the phone-call panel gag. */
export const PHONE_GAG_LINES = ["Knock knock.", "Who's there?", "270."] as const;

export const SPLIT_GAG_LABEL = "AT THE RALLY (derogatory)";
export const CARDS_GAG_SCORES = ["10", "9.5", "fact-check pending"] as const;

/** Deadpan reading taunt line (original, written for this parody). */
export const READING_TAUNT_LINE = "I will read the bill now. It is very long.";

export const TAUNT_DURATION: Record<1 | 2 | 3 | 4, number> = {
  1: 1.7,
  2: 1.7,
  3: 2.6,
  4: 2.6,
};

export const TAUNT_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: "Point and laugh",
  2: "Wave",
  3: "Rally dance",
  4: "Read the bill",
};

export const ITEM_TIMERS = {
  redacted: 4,
  shield: 3,
  /** Seconds the shield bubble flashes after it absorbs a hit (presentation only). */
  shieldFlash: 0.22,
  laser: 5,
  filibuster: 2,
  micFlash: 0.7,
  banner: 2.8,
  micBanner: 2.0,
} as const;

export const SLEEPY_RADIUS = 4.8;
export const SLEEPY_NAP_TIME = 3;
export const MIC_CONE_RANGE = 12;
export const MIC_CONE_COS = Math.cos(0.62);
export const MIC_KNOCKBACK = 11;
export const FILIBUSTER_RANGE = 17;
export const FILIBUSTER_CONE_COS = Math.cos(0.38);
export const FILIBUSTER_PUSH = 46;
