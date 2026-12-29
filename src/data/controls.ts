export interface ControlLegendItem {
  keys: string;
  action: string;
  detail: string;
}

export const CONTROL_LEGEND: readonly ControlLegendItem[] = [
  { keys: "WASD", action: "Move", detail: "Walk and strafe relative to your aim." },
  { keys: "Shift", action: "Sprint", detail: "Sprint forward for a wider view." },
  { keys: "Space", action: "Jump", detail: "Coyote time and short hops." },
  { keys: "C", action: "Crouch / Slide", detail: "Hold to crouch, sprint + press to slide." },
  { keys: "RMB", action: "Aim", detail: "Tighter spread, tighter view, slower steps." },
  { keys: "LMB", action: "Fire", detail: "Hitscan and lobbed shots; confetti hits." },
  { keys: "R", action: "Reload", detail: "Swap in a fresh magazine from reserve." },
  { keys: "1 / 2", action: "Swap", detail: "Primary or power weapon; 2 is Scattergun." },
  { keys: "V", action: "Melee", detail: "Short lunge; hits from behind blindside." },
  { keys: "B", action: "View", detail: "Switch third-person and first-person view." },
  { keys: "X", action: "Special", detail: "Spend a full Public Opinion meter." },
  { keys: "F", action: "Use item", detail: "Use the meme item from a glowing pad." },
  { keys: "T", action: "Emote wheel", detail: "Open the wheel, then press 1-8 or click a wedge." },
  { keys: "Q", action: "Stump Speech", detail: "Rally ring visual only; no gameplay effect." },
  { keys: "Esc", action: "Pause", detail: "Freeze the match and open this card." },
];
