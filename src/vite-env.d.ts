/// <reference types="vite/client" />
import type { GameEngine } from "./game/GameEngine";

declare global {
  interface Window {
    __RVD_DEBUG__?: { engine: GameEngine };
  }
}

export {};
