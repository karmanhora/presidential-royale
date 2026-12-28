# Republicans vs Democrats — M0 Field Test

A satirical, fan-made third-person arcade shooter that runs in the browser. You pick a parody candidate, drop into a suburban arena called Maple Heights, and shoot it out with target dummies. It is a work of parody: any resemblance to actual presidents is purely coincidental and extremely funny.

M0 is a **field test** for the Run 1.5 art pass: stylised-realism characters, weapons, environment and lighting built from primitives and canvas textures. It checks movement, aiming, weapons, camera, character and HUD. It is not a finished game yet.

## Screenshots

| | |
|---|---|
| <img src="screenshots/loadout-1366.png" alt="Loadout screen with a live 3D operative, candidate, class and weapon choices" width="440"> | <img src="screenshots/arena-1366.png" alt="Red operative at Red HQ in Maple Heights looking toward Town Hall at dusk" width="440"> |
| *Loadout: pick a candidate, a campaign class and a primary weapon. The inspect stage shows the live 3D operative.* | *Arena: Red operative at Red HQ looking toward Town Hall at dusk.* |
| <img src="screenshots/arena-aim-byden-1366.png" alt="Blue operative aiming the Talking Point Rifle" width="440"> | <img src="screenshots/arena-sprint-1366.png" alt="Red operative sprinting across Maple Green" width="440"> |
| *Aiming: Blue operative with the Talking Point Rifle outside Blue HQ.* | *Sprinting across Maple Green toward Town Hall.* |

More captures (all 29) are in [`screenshots/`](screenshots): four identities aiming and from the front, fire, hit, reload, swap, sprint, slide, crouch, HUD, pause, settings, how-to-play, and 1920×1080 versions.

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

- **One arena:** Maple Heights, a three-lane suburb with ramps, a rooftop lane, Town Hall, the Library, the Diner, and the Red and Blue HQ plazas. The HUD shows five districts. Layout, lanes, district positions and collision are unchanged from M0, except that the two HQ canopy columns are now solid.
- **Loadout screen:** four parody candidates — Ronald Grump and George Shrub (Red), Joel Byden and Barry O'Bama (Blue) — and three campaign classes (Hype Machine, Union Boss, Attack Dog). Campaign mode is visible but locked ("Later").
- **Operative (Run 1.5):** one shared 3D design for both teams, about six heads tall (≈1.85–1.88 m). Dark charcoal-navy suit with lapels, jacket opening, belt line, trouser creases and gloss dress shoes; cream shirt; team colour appears only on the tie, the left armband and a small lapel pin. Each candidate has a distinct skin tone and hair style — Grump (swept blond quiff, very long red tie), Shrub (neat gray hair), Byden (white hair, glasses, blue tie), O'Bama (short dark hair, blue tie). Faces use simple primitive features (eyes, brows, nose, mouth, ears), not portraits.
- **Loadout inspect stage:** the same 3D operative renders live in the right-hand panel and turns as you drag it (or with the arrow keys). It holds the cream blaster in both hands. The old flat cartoon figure is removed.
- **Hands and weapons:** two-hand hold in every pose — trigger hand on the grip, support hand under the barrel, built with a two-bone arm IK and a fixed hand reach. No floating weapon and no hand through the weapon.
- **Third-person camera:** over-the-shoulder view. The operative sits left of the crosshair and covers 18.0% of screen height when idle and 18.3–18.5% when aiming. The camera pulls in near walls and collides with the HQ canopy columns. A small team nameplate floats above the operative.
- **Procedural animation:** idle breathing; run and sprint cycles with hip sway, shoulder counter-rotation and a stabilised head; a landing dip after jumps; crouch; slide; an aim pose with cheek-side alignment; recoil that moves the shoulders; a reload with a visible magazine swap (old magazine drops away, the hand fetches a fresh one from the belt and seats it); a weapon swap swing; and planted feet through a two-bone leg IK so there is no foot skating at walk or sprint speed.
- **Two weapons** (stats unchanged), rebuilt as cream foam blasters with body panels, barrel, grip, magazine, sight, team-colour stripe, and an orange safety tip:
  - **Talking Point Rifle** — automatic, 24-round magazine, 96 in reserve, long range.
  - **Wave Scattergun** (Red Wave / Blue Wave by team) — semi-auto, 6 shells, 9 pellets per shot, strong knockback at close range, 30 in reserve.
  - Muzzle flash is a confetti puff. Tracers and confetti hit bursts are unchanged.
- **Environment (Run 1.5):** procedural canvas textures for asphalt (with wear), sidewalk slabs, brick, roof shingles, stucco, grass and road markings; buildings with window frames, mixed warm and cool glass, doors, awnings, cornices, chimneys and porches; Town Hall with columns, steps, clock, flag poles and team-neutral bunting; yard signs with fictional slogans ("GRUMP 270", "SHRUB ON MAIN STREET", "BYDEN FOR MAPLE HEIGHTS", "O'BAMA THE ORATOR", "VOTE HERE", "POLLING PLACE"); ballot crates; TURN OUT campaign buses at each HQ; a Maple Heights News van; benches, planters, hydrants, bins, mailboxes and streetlights; layered trees; and four parked cars as set dressing. The rooftop ramp now reads as a roof-access structure with side walls, handrails and ROOF ACCESS signs. The stray floating black posts are gone.
- **Lighting (Run 1.5):** dusk gradient sky with a sun disc and glow, stronger hemisphere fill, a warm key light with PCF soft shadows, a cool rim light, emissive warm windows and streetlights with ground glow pools, and contact shadows under props and characters.
- **Target dummies:** 10 fixed dummies. They flash, wobble, burst confetti when hit and pop on a knockout, then respawn after a short delay. There is no blood.
- **HUD:** approval meter, location card, score and match clock, district pills, knockout feed, weapon and ammo panel, and campaign event pips. The cream/serif system is kept, with tighter card padding so the arena breathes. The crosshair and hit markers are minimal.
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

Measured at Medium quality, device pixel ratio 1, in Chrome with ANGLE Metal on an Apple M6, the same way as the M0 numbers:

| Resolution | Frames per second | Draw calls | Triangles |
|---|---|---|---|
| 1366×768 | 60.2 | 75 | 97,681 |
| 1920×1080 | 60.2 | 75 | 97,681 |

- Measured with Joel Byden (the heaviest operative because of the glasses). The other three candidates render 95.4k–96.0k triangles and 73–76 draw calls.
- Frame time is 16.6–16.7 ms in both resolutions. Budget is 60 fps and under 150 draw calls.
- Medium preset here: pixel ratio 1 (cap 1.5), 1024 shadow map, shadows on, fog off.
- M0 before this pass, for reference: 60.2 fps / 44 draw calls / 23,057 triangles at 1366×768.

Quality presets (unchanged):

- **Low:** pixel ratio 1, shadows off, no fog.
- **Medium:** pixel ratio up to 1.5, 1024 shadow map, no fog.
- **High:** native pixel ratio, 2048 shadow map, distance fog.

## Bundle

The arena and the Three.js scene now load after **Deploy**, while the loadout stays instant. Sizes from `npm run build`:

| Asset | Before | After |
|---|---|---|
| Initial JS (`index-*.js`) | 1,001.42 kB | 373.94 kB (gzip 118.21 kB) |
| Three.js (`three-*.js`, async) | — | 548.94 kB (gzip 141.92 kB) |
| Arena scene (`Arena-*.js`, async) | — | 100.84 kB (gzip 34.28 kB) |
| Operative (`operative-*.js`, async) | — | 32.37 kB (gzip 10.90 kB) |
| Inspect preview (`inspectScene-*.js`, lazy) | — | 3.21 kB (gzip 1.59 kB) |
| CSS (`index-*.css`) | 44.54 kB | 42.35 kB (gzip 8.23 kB) |

The initial JS chunk is under 500 kB. Vite still prints a size warning for the async `three` chunk (548.94 kB); it does not block loadout paint.

## Project layout

```text
src/
  data/       candidate roster, campaign classes, control list
  game/       fixed-step simulation, input, map and collision, weapons
    render/   Three.js renderer, arena geometry and canvas textures,
              operative rig and inspect preview
  state/      HUD store and saved settings
  ui/         loadout, inspect stage, HUD, pause menu and arena components
  styles/     design tokens and screen styles
screenshots/  verification captures at 1366×768 and 1920×1080
index.html    page shell
```

The simulation (`src/game/simulation.ts`) does not import Three.js. It runs at a fixed 60 Hz step and publishes state; the renderer only reads that state. This keeps game logic separate from drawing.

Built with TypeScript, React 19, Three.js and Vite.

## Assets and credits

- **Game art:** primitives and canvas textures only. All models and textures are generated in code — no external models, textures, animation files or asset packs. The operative and weapons are built in `src/game/render/operative.ts`; the inspect preview in `src/game/render/inspectScene.ts`; the arena in `src/game/render/buildArena.ts`; the canvas textures and sign atlas in `src/game/render/arenaTextures.ts`.
- **Fonts:** Caveat, Playfair Display and Instrument Sans, bundled through `@fontsource` (SIL Open Font License).
- **Libraries:** Three.js, React, Vite and motion (MIT licenses).
- **License:** MIT. See [LICENSE](LICENSE).

## Known limits in M0

- **Set dressing does not collide.** Parked cars, campaign buses, the news van, yard signs, benches, planters, hydrants, bins and mailboxes are visual only. The HQ canopy columns do block walking, shots and the camera.
- **Spawn camera.** At spawn, the HQ wall limits how far back the camera can sit, so the operative looks larger (about 22–23% of screen height) until you step forward. In the open, idle is 18.0%, aim is 18.3–18.5%, sprint is 15.2–15.8%, slide is 16.9–17.8% and crouch is 15.4–15.7%.
- **Backpedaling** toward the camera measures 20.4–21.1% of screen height.
- **Character detail.** Hands are simple grouped forms with no finger animation. Faces use fixed primitive features and do not change expression. Hair and glasses are fixed primitive shapes. The reload magazine swap is a hand-animated sequence (lowered magazine, fresh magazine from the belt), not physics.
- **No vignette pass.** The optional vignette and colour grade were not added.
- **No distance fog on Low or Medium** (High only, as before).
- **Tested on desktop Chrome on macOS only.**

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Karman Hora.
