export interface ControlLegendItem {
  keys: string;
  action: string;
  detail: string;
}

export const CONTROL_LEGEND: readonly ControlLegendItem[] = [
  { keys: "WASD", action: "Move", detail: "Walk and strafe relative to your aim." },
  { keys: "Shift", action: "Sprint", detail: "Push forward for a wider view and a speed boost." },
  { keys: "Space", action: "Jump", detail: "Coyote time and short hops are tuned for the field test." },
  { keys: "C", action: "Crouch / Slide", detail: "Hold to crouch. Press while sprinting to slide." },
  { keys: "RMB", action: "Aim", detail: "Tighter spread, tighter view, slower steps." },
  { keys: "LMB", action: "Fire", detail: "Hitscan shots and lobbed globs, with confetti hits." },
  { keys: "R", action: "Reload", detail: "Swap in a fresh magazine from reserve." },
  { keys: "1 / 2", action: "Swap", detail: "Your primary (or power weapon) and the Wave Scattergun." },
  { keys: "V", action: "Melee", detail: "Quick lunge swing with your knife skin. Hits from behind blindside." },
  { keys: "B", action: "View", detail: "Switch between third-person and first-person view." },
  { keys: "X", action: "Special", detail: "Spend a full Public Opinion meter on your president's special." },
  { keys: "F", action: "Use item", detail: "Use the meme item loaded from a glowing pickup pad." },
  { keys: "T", action: "Taunt", detail: "Cycle taunts: point and laugh, wave, rally dance, read the bill." },
  { keys: "Q", action: "Stump Speech", detail: "Rally ring: a campaign burst around your feet. No gameplay effect in M0." },
  { keys: "Esc", action: "Pause", detail: "Freeze the match and open this card." },
];
