/// <reference types="vite/client" />
import type { GameEngine } from "./game/GameEngine";
import type * as AudioApi from "./game/audio/audio";

declare global {
  interface Window {
    /** QA hook: the live engine plus direct access to the audio mixer for probes. */
    __RVD_DEBUG__?: {
      engine: GameEngine;
      audio?: Pick<
        typeof AudioApi,
        "applyAudioSettings" | "getAudioDebug" | "playImpact" | "playSfx" | "playSupersonicSnap" | "playWorldSfx"
      >;
    };
  }
}

export {}
