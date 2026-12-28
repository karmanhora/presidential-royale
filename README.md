# Republicans vs Democrats — M0 Field Test

A satirical, fan-made third-person arcade shooter that runs in the browser. You pick a parody candidate, drop into a suburban arena called Maple Heights, and shoot it out with target dummies. It is a work of parody: any resemblance to actual presidents is purely coincidental and extremely funny.

M0 is a **field test** for the Run 1.5 art pass: stylised-realism characters, weapons, environment and lighting built from primitives and canvas textures, plus a fully synthesized sound layer and a meme pickup layer. It checks movement, aiming, weapons, camera, character, HUD, sound and the meme items. It is not a finished game yet.

## Screenshots

| | |
|---|---|
| <img src="screenshots/loadout-1366.png" alt="Loadout screen with a live 3D operative, candidate, class and weapon choices" width="440"> | <img src="screenshots/arena-1366.png" alt="Red operative at Red HQ in Maple Heights looking toward Town Hall at dusk" width="440"> |
| *Loadout: pick a candidate, a campaign class and a primary weapon. The inspect stage shows the live 3D operative.* | *Arena: Red operative at Red HQ looking toward Town Hall at dusk.* |
| <img src="screenshots/arena-aim-byden-1366.png" alt="Blue operative aiming the Talking Point Rifle" width="440"> | <img src="screenshots/arena-sprint-1366.png" alt="Red operative sprinting across Maple Green" width="440"> |
| *Aiming: Blue operative with the Talking Point Rifle outside Blue HQ.* | *Sprinting across Maple Green toward Town Hall.* |
| <img src="screenshots/meme-debate-mic-1366.png" alt="Debate Mic item: giant microphone prop and MIC DROP banner by Town Hall" width="440"> | <img src="screenshots/meme-redacted-files-1366.png" alt="Redacted Files item: semi-transparent operative with redacted nameplate and flying paper sheets" width="440"> |
| *Debate Mic: giant mic prop, starburst and the MIC DROP banner.* | *Redacted Files: ghosted operative, redacted nameplate and paper burst.* |
| <img src="screenshots/meme-banner-split-1366.png" alt="Split-screen knockout gag: AT THE RALLY against AT THE RALLY (derogatory)" width="440"> | <img src="screenshots/taunt-read-bill-1366.png" alt="Deadpan reading taunt: operative with a tiny book and a speech bubble reading I will read the bill now. It is very long." width="440"> |
| *Knockout gag: the split-screen comparison banner.* | *Taunt: deadpan reading of the bill.* |

All 45 captures are in [`screenshots/`](screenshots): 29 refreshed captures (four identities aiming and from the front, fire, hit, reload, swap, sprint, slide, crouch, HUD, pause, settings, how-to-play, and 1920×1080 versions) plus 16 new ones (pickup pads, held item, each of the six meme items, the three knockout banners, the knockout feed and the four taunts).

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
| `F` | Use item | Uses the meme item loaded from a glowing pickup pad. |
| `T` | Taunt | Cycles the four taunts: point and laugh, wave, rally dance, read the bill. |
| `Q` | Stump Speech | Shows a rally ring around your feet. No gameplay effect in M0. |
| `Esc` | Pause | Freezes the match and opens the pause card. |

The pause card includes **How to play**, mouse sensitivity, field of view (65°–100°), graphics quality (Low / Medium / High), a master volume slider and **Mute all sound**. Settings are saved in the browser.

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
- **HUD:** approval meter, location card, score and match clock, district pills, knockout feed, weapon and ammo panel, and campaign event pips. The cream/serif system is kept, with tighter card padding so the arena breathes. The crosshair and hit markers are minimal. The new meme layer adds a held-item card (item name, effect line and F keycap), effect chips with countdowns, a knockout banner slot above the crosshair, and a feed that lists your three most recent knockouts.
- **Pause and settings:** resume, how to play, quit to loadout, sensitivity, FOV, quality, a working master volume slider and a mute control (all saved).
- **Q ability visual:** the Stump Speech rally ring.
- **Tested sizes:** 1366×768 and 1920×1080.

### Not in M0

- **No bots and no enemy fire.** Target dummies are the only opposition.
- **No real scoring or win condition.** The score (187 · 164, "First to 270") and the "Attack Ad · 4" pip are fixed display values. The knockout feed lists your recent dummy knockouts but does not change the score.
- **No damage to the player.** The approval meter stays at 100.
- **No music loop.** Sound effects and ambience only.
- **No gameplay effect** from campaign classes, candidate choice or the Q rally ring.
- **No campaign mode, progression, multiplayer or extra maps.**
- **No touch or gamepad support.**
- **M1 is not started.** It waits for human approval of the M0 character.

## Sound effects

All sound is synthesized at runtime with the Web Audio API. There are no audio files. One AudioContext unlocks on the **Deploy** click and feeds a master gain (wired to the pause-card volume slider) into a compressor.

- **44 effects:** Talking Point Rifle, Wave Scattergun, dry fire, reload (magazine out and in), weapon swap, hit marker, confetti pop, knockout pop, dummy respawn blip, footsteps on hard ground and grass, jump, land, slide, crouch rustle, Q rally horn, pickup, pad restock, empty-item click, redacted crate stamp, plus a paired set for every meme item, taunt, knockout gag and UI control.
- **Ambience:** birdsong, wind and a faint crowd bed that grows near Town Hall. It follows the listener position.
- **Mix and limits:** 26 pooled voices, an 80 ms per-sound throttle, short cooldowns (for example dry fire) and world-sound falloff up to 34 m from the operative. Volume and mute save with the other settings.
- **No music loop.** Silence beats a bad loop, and music could not be auditioned in this environment.
- **How it was verified:** an offline probe rendered all 44 sounds and checked level and length (44/44 passed; RMS ≥ 0.0011, peak ≤ 0.93, longest 2.2 s). Scripted play-throughs then triggered every name in the live game (`audio.played`), confirmed the context is running and ambience is active, and checked the master gain against the controls (volume 55% → gain 0.367, mute → 0). **No human has listened to the result**; balance and taste are unverified.

## Meme layer

Glowing pickup pads sit at the Library, Town Hall and Diner (on the Library sidewalk, the Town Hall lawn and the Diner sidewalk). They start as Redacted Files (Library), Debate Mic (Town Hall) and Sleepy Grenade (Diner). Walk over a pad to load its item; the HUD shows the held item and **F** uses it. Pads restock after 6 s and rotate to the next item every 16 s. Knockouts rotate three banner gags (phone call, split-screen, judge cards) and the Debate Mic adds a fourth (MIC DROP). The joke is the format: no real people or likenesses, no real slogans or branding, no blood.

| Item | Effect | Paired sound |
|---|---|---|
| **Debate Mic** | 12 m front cone knocks dummies back with a giant microphone prop flash and the MIC DROP banner. | Feedback screech, bass thump, crowd "oooh". |
| **Redacted Files** | 4 s semi-transparent operative with black bars over the eyes and nameplate; paper sheets flutter off as it starts. | Paper shuffle and censor beep on, beep off; stamp thunk when the crate appears. |
| **Sleepy Grenade** | Lobbed grenade leaves a 4.8 m Zzz cloud; dummies in it slump and bob for 3 s. | Soft poof, snore loop, alarm ding. |
| **Fact-Check Shield** | 3 s team-tinted bubble with a wireframe rim and a TRUE stamp. | Stamp thunk and a "ding — TRUE". |
| **Filibuster Beam** | 2 s cone of speech bubbles that pushes dummies up to 17 m ahead. | Blah-blah synth babble and a gavel bang. |
| **Alter-Ego Laser Eyes** | 5 s team-colour glowing eyes, head halo and speed lines. | Riser and laser zap. |

- **Taunts (`T`):** point and laugh, wave, rally dance (arm-letter poses) and deadpan reading (tiny book and the speech bubble "I will read the bill now. It is very long."). Each has its own sting: a short airhorn with "ha ha" chatter blips, a crowd cheer, an original disco-ish rally sting, and a page flip with flat metronome ticks. The airhorn and cheer are volume-capped and throttled.
- **Knockout gags:** phone-call panels ("Knock knock." / "Who's there?" / "270."), split-screen comparison ("AT THE RALLY" / "AT THE RALLY (derogatory)"), and judge score cards (10, 9.5, "fact-check pending"). Sounds: retro phone ring and receiver click, record scratch and sad trombone, card flip and pencil scribble.
- **Knockout feed lines:** "Grump ratio'd Byden", "Byden got fact-checked", "Shrub filibustered the timeline", "O'Bama dropped the mic." — newest first, three shown, with a small notification pop.
- **World dressing:** six new yard signs using three new slogans, two each ("POV: the district is swinging", "270 or bust", "this town hall could have been an email"); a folding debate table on the Library lawn with a "PROVE ME WRONG-ISH" banner, tabletop mic and name card; and a slatted crate labeled "THE FILES (REDACTED)" by the Library. All are visual only and do not collide; they merge into the existing sign and prop draw buckets.

## Performance

Measured at Medium quality, device pixel ratio 1, in Chrome with ANGLE Metal on an Apple M6, the same way as the M0 numbers:

| Resolution | Frames per second | Draw calls | Triangles |
|---|---|---|---|
| 1366×768 | 60.1 | 79 | 98,735 |
| 1920×1080 | 60.0 | 79 | 98,735 |

- Measured with Joel Byden (the heaviest operative because of the glasses). The other three candidates render 96.5k–97.0k triangles and 78 draw calls in the same refresh run.
- Frame time is 16.6 ms in both resolutions. Budget is 60 fps and under 150 draw calls.
- Meme effects are pooled and add at most 8 draw calls in the scripted item, taunt and knockout-banner QA run (69–83 draw calls, 96.9k–104.0k triangles, 58–60 fps at 1366×768).
- Medium preset here: pixel ratio 1 (cap 1.5), 1024 shadow map, shadows on, fog off.
- M0 before this pass, for reference: 60.2 fps / 44 draw calls / 23,057 triangles at 1366×768. Before the sound and meme layer (Run 1.5 build): 60.2 fps / 75 draw calls / 97,681 triangles.

Quality presets (unchanged):

- **Low:** pixel ratio 1, shadows off, no fog.
- **Medium:** pixel ratio up to 1.5, 1024 shadow map, no fog.
- **High:** native pixel ratio, 2048 shadow map, distance fog.

## Bundle

The arena and the Three.js scene now load after **Deploy**, while the loadout stays instant. Sizes from `npm run build`:

| Asset | Before | After |
|---|---|---|
| Initial JS (`index-*.js`) | 1,001.42 kB | 398.54 kB (gzip 125.00 kB) |
| Three.js (`three-*.js`, async) | — | 548.94 kB (gzip 141.92 kB) |
| Arena scene (`Arena-*.js`, async) | — | 130.38 kB (gzip 42.90 kB) |
| Operative (`operative-*.js`, async) | — | 44.17 kB (gzip 14.73 kB) |
| Inspect preview (`inspectScene-*.js`, lazy) | — | 3.21 kB (gzip 1.59 kB) |
| CSS (`index-*.css`) | 44.54 kB | 47.64 kB (gzip 9.02 kB) |

The initial JS chunk is under 500 kB even with the synthesized audio and meme layer. The sound code is plain code in the entry chunk and ships no audio files; the meme geometry, sign cells and effect pools add about 30 kB to the async arena chunk and about 12 kB to the async operative chunk. Vite still prints a size warning for the async `three` chunk (548.94 kB); it does not block loadout paint.

## Project layout

```text
src/
  data/       candidate roster, campaign classes, control list
  game/       fixed-step simulation, input, map and collision, weapons, meme tuning
    audio/    Web Audio engine and 44 synthesized sound definitions (no audio files)
    render/   Three.js renderer, arena geometry and canvas textures,
              operative rig, meme effects and inspect preview
  state/      HUD store and saved settings
  ui/         loadout, inspect stage, HUD, pause menu and arena components
  styles/     design tokens and screen styles
screenshots/  verification captures at 1366×768 and 1920×1080
index.html    page shell
```

The simulation (`src/game/simulation.ts`) does not import Three.js or the audio engine. It runs at a fixed 60 Hz step and publishes state plus typed sound events (`sim.events`); the game engine routes sound events to the audio module and visual events to the renderer. This keeps game logic separate from drawing and mixing.

Built with TypeScript, React 19, Three.js and Vite.

## Assets and credits

- **Game art and audio:** primitives, canvas textures and synthesized audio only. All models, textures and sounds are generated in code — no external models, textures, animation files, audio files or asset packs. The operative and weapons are built in `src/game/render/operative.ts`; the inspect preview in `src/game/render/inspectScene.ts`; the arena and meme props in `src/game/render/buildArena.ts`; the canvas textures and sign atlas (including the five meme sign cells) in `src/game/render/arenaTextures.ts`; the meme effects in `src/game/render/memeFx.ts`; the sounds in `src/game/audio/synth.ts`; and the audio engine in `src/game/audio/audio.ts`.
- **Fonts:** Caveat, Playfair Display and Instrument Sans, bundled through `@fontsource` (SIL Open Font License).
- **Libraries:** Three.js, React, Vite and motion (MIT licenses).
- **License:** MIT. See [LICENSE](LICENSE).

## Known limits in M0

- **Set dressing does not collide.** Parked cars, campaign buses, the news van, yard signs, benches, planters, hydrants, bins, mailboxes, the folding debate table, the redacted crate and the pickup pads are visual only. The HQ canopy columns do block walking, shots and the camera.
- **Spawn camera.** At spawn, the HQ wall limits how far back the camera can sit, so the operative looks larger (about 22–23% of screen height) until you step forward. In the open, idle is 18.0%, aim is 18.3–18.5%, sprint is 15.2–15.8%, slide is 16.9–17.8% and crouch is 15.4–15.7%.
- **Backpedaling** toward the camera measures 20.4–21.1% of screen height.
- **Character detail.** Hands are simple grouped forms with no finger animation. Faces use fixed primitive features and do not change expression. Hair and glasses are fixed primitive shapes. The reload magazine swap is a hand-animated sequence (lowered magazine, fresh magazine from the belt), not physics.
- **No vignette pass.** The optional vignette and colour grade were not added.
- **No distance fog on Low or Medium** (High only, as before).
- **Audio was checked by measurement, not by ear.** The offline probe and the live play log prove every sound renders with usable level and that the controls work; they cannot judge whether the mix sounds good. World sounds are positional by distance only (no stereo panning). Music is deliberately absent.
- **Meme effects are bounded but simple.** Speech bubbles are a single instanced pool; the sleepy cloud affects dummies only; the laser eyes and shield are visual (the mic cone and filibuster push move dummies; the sleepy grenade makes them nap). Held items are single-use and the slot starts empty.
- **Tested on desktop Chrome on macOS only.**

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Karman Hora.
