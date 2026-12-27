# Republicans vs Democrats — M0 Field Test

A satirical, fan-made third-person arcade shooter that runs in the browser. You pick a parody candidate, drop into a suburban arena called Maple Heights, and shoot it out with target dummies. It is a work of parody: any resemblance to actual presidents is purely coincidental and extremely funny.

M0 is a **greybox feel test**. It checks movement, aiming, weapons, camera, character and HUD. It is not a finished game yet.

## Screenshots

| | |
|---|---|
| <img src="screenshots/loadout-1366.png" alt="Loadout screen with candidate, class and weapon choices" width="440"> | <img src="screenshots/arena-1366.png" alt="Red operative in Maple Green looking toward Town Hall" width="440"> |
| *Loadout: pick a candidate, a campaign class and a primary weapon.* | *Arena: Red operative in Maple Green.* |
| <img src="screenshots/arena-aim-byden-1366.png" alt="Blue operative aiming the Talking Point Rifle" width="440"> | <img src="screenshots/arena-sprint-1366.png" alt="Red operative sprinting with the Red Wave Scattergun" width="440"> |
| *Aiming: Blue operative with the Talking Point Rifle.* | *Sprinting with the Red Wave Scattergun.* |

More captures (all 29) are in [`screenshots/`](screenshots): four identities aiming and from the front, fire, hit, reload, swap, slide, crouch, HUD, pause, settings, how-to-play, and 1920×1080 versions.

## Install and run

You need:

- [Node.js](https://nodejs.org/) 20.19 or newer (or 22.12 or newer) with npm
- A desktop browser with WebGL 2 and mouse pointer lock (tested in Chrome on macOS)
- A mouse and keyboard. There are no touch or gamepad controls.

```bash
# 1. Install dependencies
npm ci

# 2. Start the dev server at http://127.0.0.1:5173
npm run dev

# 3. Build for production (type check + bundle into dist/)
npm run build

# 4. Preview the production build at http://127.0.0.1:4173
npm run preview
```

Open the URL in your browser, choose a candidate on the loadout screen, and press **Deploy**. Click the game view to lock the mouse.

## Controls

| Input | Action | Notes |
|---|---|---|
| `W` `A` `S` `D` | Move | Walk and strafe relative to your aim. |
| `Shift` | Sprint | Push forward for a wider view and a speed boost. |
| `Space` | Jump | Short hops with coyote time. |
| `C` | Crouch / Slide | Hold to crouch. Press while sprinting to slide. |
| Right mouse | Aim | Tighter spread, tighter view, slower steps. |
| Left mouse | Fire | Hitscan shots with tracers and confetti hits. Hold for the rifle's automatic fire. |
| `R` | Reload | Swap in a fresh magazine from reserve. |
| `1` / `2` | Swap weapon | Talking Point Rifle (slot 1) or your team's Wave Scattergun (slot 2). |
| `Q` | Stump Speech | Shows a rally ring around your feet. No gameplay effect in M0. |
| `Esc` | Pause | Freezes the match and opens the pause card. |

The pause card includes **How to play**, plus mouse sensitivity, field of view (65°–100°) and graphics quality (Low / Medium / High). Settings are saved in the browser.

## M0 scope

### In M0

- **One arena:** Maple Heights, a three-lane suburb with ramps, a rooftop lane, Town Hall, the Library, the Diner, and the Red and Blue HQ plazas. The HUD shows five districts.
- **Loadout screen:** four parody candidates — Ronald Grump and George Shrub (Red), Joel Byden and Barry O'Bama (Blue) — and three campaign classes (Hype Machine, Union Boss, Attack Dog). Each candidate has a distinct low-poly figure with a dark suit, cream shirt and team tie. Campaign mode is visible but locked ("Later").
- **Third-person camera:** over-the-shoulder view. The operative sits left of the crosshair and covers about 18–19% of screen height when idle or aiming. The camera pulls in near walls and the HQ canopy columns.
- **Procedural animation:** idle breathing, run and sprint cycles, crouch squash, slide pose, two-arm aim, fire recoil, reload dip, weapon swap swing, and foot contact on the ground.
- **Two weapons:**
  - **Talking Point Rifle** — automatic, 24-round magazine, 96 in reserve, long range.
  - **Wave Scattergun** (Red Wave / Blue Wave by team) — semi-auto, 6 shells, 9 pellets per shot, strong knockback at close range, 30 in reserve.
- **Target dummies:** 10 fixed dummies. They flash, wobble, burst confetti when hit and pop on a knockout, then respawn after a short delay. There is no blood.
- **HUD:** approval meter, location card, score and match clock, district pills, knockout feed, weapon and ammo panel, and campaign event pips. The crosshair and hit markers react to aiming and hits.
- **Pause and settings:** resume, how to play, quit to loadout, sensitivity, FOV, quality and a volume slider (inert in M0).
- **Q ability visual:** the Stump Speech rally ring.
- **Tested sizes:** 1366×768 and 1920×1080.

### Not in M0

- **No bots and no enemy fire.** Target dummies are the only opposition.
- **No real scoring or win condition.** The score (187 · 164, "First to 270"), the knockout feed and the "Attack Ad · 4" pip are fixed display values.
- **No damage to the player.** The approval meter stays at 100.
- **No audio.** The volume slider does nothing yet.
- **No gameplay effect** from campaign classes, candidate choice or the Q rally ring.
- **No campaign mode, progression, multiplayer or extra maps.**
- **No touch or gamepad support.**
- **M1 is not started.** It waits for human approval of the M0 character.

## Performance

Measured at Medium quality, device pixel ratio 1, in Chrome with ANGLE Metal on an Apple M6:

| Resolution | Frames per second | Draw calls | Triangles |
|---|---|---|---|
| 1366×768 | 60.2 | 44 | 23,057 |
| 1920×1080 | 60.0 | 44 | 23,057 |

Quality presets:

- **Low:** pixel ratio 1, shadows off, no fog.
- **Medium:** pixel ratio up to 1.5, 1024 shadow map, no fog.
- **High:** native pixel ratio, 2048 shadow map, distance fog.

## Project layout

```text
src/
  data/       candidate roster, campaign classes, control list
  game/       fixed-step simulation, input, map and collision, weapons
    render/   Three.js renderer, arena geometry, operative rig
  state/      HUD store and saved settings
  ui/         loadout, HUD, pause menu and arena React components
  styles/     design tokens and screen styles
screenshots/  verification captures at 1366×768 and 1920×1080
index.html    page shell
```

The simulation (`src/game/simulation.ts`) does not import Three.js. It runs at a fixed 60 Hz step and publishes state; the renderer only reads that state. This keeps game logic separate from drawing.

Built with TypeScript, React 19, Three.js and Vite.

## Assets and credits

- **Game art:** all models and textures are generated in code from Three.js primitives and canvas textures. No external models or texture files are used. The operative is built in `src/game/render/operative.ts`.
- **Fonts:** Caveat, Playfair Display and Instrument Sans, bundled through `@fontsource` (SIL Open Font License).
- **Libraries:** Three.js, React, Vite and motion (MIT licenses).
- **License:** MIT. See [LICENSE](LICENSE).

## Known limits in M0

- The HQ canopy columns are visual only. They do not block walking or shots, and the camera moves around them, but you can still walk through them.
- At spawn, the HQ wall limits how far back the camera can sit, so the operative looks larger (about 23% of screen height) until you step forward. In the open, idle is 17.9–18.5% and aim is 18.0–18.6%.
- Backpedaling while facing the camera measures about 21% of screen height.
- The operative has no facial or finger animation, and the reload has no detaching magazine.
- Tested on desktop Chrome on macOS only.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Karman Hora.
