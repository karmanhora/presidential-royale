import type { Rarity } from "./rarity";

/** Emote catalogue. Clips come from operative-emotes.glb (v2, 13 clips); the wheel shows 8. */
export type EmoteId =
  | "rally-dance"
  | "mic-drop"
  | "finger-guns"
  | "book-read"
  | "laser-eyes"
  | "concession-speech"
  | "victory-lap"
  | "debate-point";

export type EmoteClipName =
  | "emote_rally_dance"
  | "emote_mic_drop"
  | "emote_finger_guns"
  | "emote_book_read"
  | "emote_concession"
  | "emote_victory_lap"
  | "emote_debate_point";

/** Synthesised groove families (original patterns; no copyrighted melodies). */
export type GrooveStyle = "funk" | "stab" | "pop" | "lounge" | "blues" | "disco" | "march";

export interface EmoteDef {
  id: EmoteId;
  name: string;
  /** Wheel slot 1..8. */
  slot: number;
  clip: EmoteClipName;
  /** Seconds; matches the clip length in operative-emotes.glb. */
  duration: number;
  /** Tempo of the paired synthesised beat (REPORT.md BPM table). */
  bpm: number;
  groove: GrooveStyle;
  /** Two-hand emotes put the weapon away for the clip. */
  twoHand: boolean;
  /** Owned from the first launch (the two free starters). */
  starter: boolean;
  /** Reuses the Alter-Ego laser-eye effect on the rig. */
  laser?: boolean;
  rarity: Rarity;
  price: number;
  blurb: string;
}

export const EMOTES: readonly EmoteDef[] = [
  {
    id: "rally-dance",
    name: "Rally Dance",
    slot: 1,
    clip: "emote_rally_dance",
    duration: 4,
    bpm: 150,
    groove: "funk",
    twoHand: true,
    starter: true,
    rarity: "starter",
    price: 0,
    blurb: "Four letters, one crowd, zero shame.",
  },
  {
    id: "mic-drop",
    name: "Mic Drop",
    slot: 2,
    clip: "emote_mic_drop",
    duration: 1.6,
    bpm: 150,
    groove: "stab",
    twoHand: true,
    starter: true,
    rarity: "starter",
    price: 0,
    blurb: "A hot mic, a short fall, a loud thud.",
  },
  {
    id: "finger-guns",
    name: "Finger Guns",
    slot: 3,
    clip: "emote_finger_guns",
    duration: 1.8,
    bpm: 133,
    groove: "pop",
    twoHand: true,
    starter: false,
    rarity: "common",
    price: 350,
    blurb: "Two fists, double point, one wink.",
  },
  {
    id: "book-read",
    name: "Book Read",
    slot: 4,
    clip: "emote_book_read",
    duration: 3,
    bpm: 120,
    groove: "lounge",
    twoHand: true,
    starter: false,
    rarity: "common",
    price: 300,
    blurb: "Read the bill. All of it. Out loud.",
  },
  {
    id: "laser-eyes",
    name: "Laser Eyes",
    slot: 5,
    clip: "emote_debate_point",
    duration: 1.6,
    bpm: 150,
    groove: "march",
    twoHand: false,
    starter: false,
    laser: true,
    rarity: "rare",
    price: 500,
    blurb: "The stare that fact-checks you back.",
  },
  {
    id: "concession-speech",
    name: "Concession Speech",
    slot: 6,
    clip: "emote_concession",
    duration: 2.4,
    bpm: 100,
    groove: "blues",
    twoHand: false,
    starter: false,
    rarity: "rare",
    price: 550,
    blurb: "A sad wave for a tough night.",
  },
  {
    id: "victory-lap",
    name: "Victory Lap",
    slot: 7,
    clip: "emote_victory_lap",
    duration: 2.6,
    bpm: 138,
    groove: "disco",
    twoHand: false,
    starter: false,
    rarity: "legendary",
    price: 800,
    blurb: "Called it early. Danced anyway.",
  },
  {
    id: "debate-point",
    name: "Debate Point",
    slot: 8,
    clip: "emote_debate_point",
    duration: 1.6,
    bpm: 150,
    groove: "march",
    twoHand: true,
    starter: false,
    rarity: "rare",
    price: 450,
    blurb: "Two fists aimed at the record.",
  },
];

/** Seconds after an emote ends before the next one can start. */
export const EMOTE_COOLDOWN = 1;

export function emoteById(id: string): EmoteDef | undefined {
  return EMOTES.find((e) => e.id === id);
}

export function emoteBySlot(slot: number): EmoteDef | undefined {
  return EMOTES.find((e) => e.slot === slot);
}

export const STARTER_EMOTES: readonly EmoteId[] = EMOTES.filter((e) => e.starter).map((e) => e.id);
export const DEFAULT_EMOTE: EmoteId = "rally-dance";
