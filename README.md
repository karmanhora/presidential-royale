# Presidential Royale — M0 Field Test

**First to 270.** Presidential Royale is a satirical, fan-made third-person arcade shooter that runs in the browser. You pick a parody candidate, drop into a suburban arena called Maple Heights, and shoot it out with target dummies. It is a work of parody: any resemblance to actual presidents is purely coincidental and extremely funny.

M0 is a **field test** for the Run 1.5 art pass: environment, weapons and lighting built from primitives and canvas textures, a fully synthesized sound layer, a meme pickup layer, and the **GLB operative integration** — four rigged, animated president models that now replace the earlier primitive operative. It checks movement, aiming, weapons, camera, character, HUD, sound and the meme items. It is not a finished game yet.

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
| <img src="screenshots/loadout-800x450.png" alt="Loadout screen at 800×450 with the compact landscape layout" width="440"> | <img src="screenshots/arena-800x450.png" alt="Arena HUD at 800×450" width="440"> |
| *800×450 portal size: the whole loadout fits the viewport.* | *800×450 arena HUD.* |

All 50 captures are in [`screenshots/`](screenshots): 30 refreshed captures with the GLB operatives (the loadout inspect stage for Grump, Byden, Shrub and O'Bama at 1366×768 and 1920×1080; four identities aiming and from the front; fire, hit, reload mid-swap, swap, sprint, slide, crouch; HUD, pause, settings, how-to-play; the knockout hold; and 1920×1080 arena and pause views), 4 captures at the 800×450 portal size (loadout, arena HUD, pause, how-to-play) and 16 meme-layer captures (pickup pads, held item, each of the six meme items, the three knockout banners, the knockout feed and the four taunts).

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
- **Operative (GLB pack):** each candidate is a separate rigged GLB model — Ronald Grump, George Shrub, Joel Byden and Barry O'Bama — loaded from `src/assets/models/operative-<key>.glb`. Vite emits each GLB with a content hash in its file name (`assets/operative-<key>-<hash>.glb`), so a replaced model gets a new URL and the year-long immutable cache header in `vercel.json` never keeps an old file. To replace a model, overwrite its file in `src/assets/models/` and rebuild; the new content gets a new hash. Each is about 1.80 m tall, Y-up, facing −Z with the origin at the feet, about 10k triangles (9,444–9,956 drawn with one team colour), 34 bones, 14 animation clips at 30 fps, five vertex-coloured materials (`M_Matte`, `M_Skin`, `M_Gloss`, `Team_Red`, `Team_Blue`) and no textures. Look per candidate: Grump (blond swept quiff, long red tie), Shrub (grey hair, red tie), Byden (white hair, glasses, blue tie), O'Bama (short dark hair, blue tie). The pack ships both team accents visible on every file; the game hides `TeamAccent_Red` and `Blaster_Stripe_Red` on Blue candidates and `TeamAccent_Blue` and `Blaster_Stripe_Blue` on Red candidates, and sets `frustumCulled = false` on every mesh.
- **Loading:** the chosen candidate's GLB is the only operative model fetched for the arena. The other candidates load lazily when you select them on the loadout screen (templates are cached). Each GLB is meshopt-compressed: 1.66–1.69 MB raw → 464–467 KB each (117–119 KB gzipped, 72% smaller), decoded by Three's meshopt decoder; clips, bones and bounds are unchanged. The old primitive operative remains only as a loading/failure fallback: it shows while a GLB is still in flight or when a GLB fails to load, and is removed and disposed as soon as the GLB is in.
- **Loadout inspect stage:** the same GLB renders live in the right-hand panel in its idle pose and turns as you drag it (or with the arrow keys). The stage is GLB-only: the previous candidate stays on screen for the few frames a newly selected candidate's GLB is in flight (the stage is empty only on first mount), and it never falls back to the primitive.
- **Weapons:** the GLB blaster is the Talking Point Rifle. For slot 2 the game hides the GLB blaster (the `Blaster` meshes, `Blaster_Magazine` and the team stripe) and attaches a copy of the procedural Wave Scattergun geometry (the same design as the primitive rig's slot 2) to the `WeaponSocket` bone at 0.5 scale with its barrel on the socket bore, so it follows the `idle`, `run`, `sprint`, `aim_idle`, `fire` and `reload` clips. The scattergun's magazine is attached to the `BlasterMag` bone, so the reload clip moves it. The muzzle position comes from the real barrel tip in both slots: a point on the `WeaponSocket` bone at the rifle muzzle, and a point on the scattergun's own barrel end. Tracers start at that tip and the confetti puff is parented to the active tip.
  - **Talking Point Rifle** — automatic, 24-round magazine, 96 in reserve, long range.
  - **Wave Scattergun** (Red Wave / Blue Wave by team) — semi-auto, 6 shells, 9 pellets per shot, strong knockback at close range, 30 in reserve.
  - Weapon stats, spread, recoil and swap times are unchanged.
- **Animation state machine:** clips are driven from the existing game state with crossfades:
  - `idle` / `run` / `sprint` by ground speed; `timeScale = speed / clip speed` (run 3.23 m/s, sprint 4.54 m/s; clamped 0.6–1.9 and 0.75–2.0).
  - Aiming: `aim_idle` when standing or slow; `aim_walk` (0.81 m/s, timeScale clamped 0.5–2.0) for slow aim movement (below 1.6 m/s); above 1.6 m/s while aiming the legs come from `run` and the torso from a masked `aim_idle`, so fast aim movement does not foot-skate on the 0.81 m/s clip. While crouched, airborne or landing, the same masked `aim_idle` upper body layers over the crouch / jump / land legs, so aiming still shoulders the rifle.
  - `fire` plays as a 0.333 s upper-body overlay that starts and ends on the aim pose, so firing while standing or moving works. `reload` is an upper-body overlay synced to the simulation's reload timer across the 1.8 s clip (paused and seeked; 1.35 s rifle, 1.65 s scattergun). To make the magazine swap read from the rear camera, the operative twists slightly at mid-reload and the support arm swings out to the left about the shoulder (up to 0.95 rad) with a smaller forearm swing about the elbow (+0.55 rad) that lifts the magazine, eased in over reload progress 0.10–0.36 and out over 0.64–0.90; the `BlasterMag` bone (plus the scattergun magazine riding it) turns about the same shoulder and elbow pivots, so the left hand and the magazine stay locked together and the magazine sits clear of the torso silhouette at the clip's magazine-out moment. The swing fades out under a taunt so the two upper-body presentations do not fight. The offset is applied after the mixer, and the swung bone transforms are restored before each mixer update so it never stacks. Reload timing and gameplay are unchanged.
  - `crouch` (hold), `slide` (1.0 s clip driven by the sim's slide timer, holds its end pose until the slide ends), `jump` (LoopOnce, held while airborne) → `land` (0.5 s, only when the landing speed is below 1.6 m/s).
  - `knockout` (LoopOnce, holds, with the 12-bone confetti burst). The player has no knockout state in M0, so the knockout clip is exposed as a presentation-only preview hook (`debugPlayKnockout()` / `debugResetKnockout()`); reset stops every action on the mixer before re-arming, so the held confetti does not blend back into the body.
  - Taunts: `taunt_wave` and `taunt_dance` are the GLB clips (the dance clip hides the blaster through the `WeaponSocket` scale, as authored). Point-and-laugh and read-the-bill stay procedural on top of `idle` (pointing arm and chuckle bounce; book prop, left-arm pose and the speech bubble).
  - Masks: each base clip is split into a lower-body mask (hips, legs, feet) and an upper-body mask (spine, chest, neck, head, arms, hands, `WeaponSocket`, `BlasterMag`, `LeftHandIK_Target`). Overlay clips use only the upper mask and take `1 − overlay weight` of the base upper weight; the base lower body keeps driving the legs.
  - Only forward locomotion exists in the pack. While aiming or sliding the operative faces the aim (slide) direction and strafing/backpedalling reuse `run` / `aim_walk`; otherwise it faces its movement direction, so walking toward the camera turns the operative to face the camera. Gameplay is unchanged.
- **Third-person camera:** over-the-shoulder view, re-tuned for the 1.80 m GLB operative (stand distance 5.24 m, aim 5.10 m, sprint 4.95 m, crouch 4.75 m, slide 5.3 m). The operative sits left of the crosshair (centre at 0.44–0.46 of screen width) and covers 17.5–18.0% of screen height when idle and 17.3–17.7% when aiming in the open. The camera still pulls in near walls and collides with the HQ canopy columns. A small team nameplate sprite floats above the head (2.1 m above the feet).
- **Meme effects on the GLB operative:** the redaction bars and the laser-eye beams/halo are parented to the `Head` bone; Redacted Files sets every GLB material (and the scattergun's) to transparent, opacity 0.4 and `depthWrite = false` for the duration and restores opaque sorting afterwards, and a redacted nameplate bar is drawn over the nameplate. The Debate Mic prop, read-the-bill book, speech bubble, starburst and speed lines are child meshes of the operative rig. Sleepy Grenade, Fact-Check Shield and Filibuster Beam are world effects and are unchanged.
- **Environment (Run 1.5):** procedural canvas textures for asphalt (with wear), sidewalk slabs, brick, roof shingles, stucco, grass and road markings; buildings with window frames, mixed warm and cool glass, doors, awnings, cornices, chimneys and porches; Town Hall with columns, steps, clock, flag poles and team-neutral bunting; yard signs with fictional slogans ("GRUMP 270", "SHRUB ON MAIN STREET", "BYDEN FOR MAPLE HEIGHTS", "O'BAMA THE ORATOR", "VOTE HERE", "POLLING PLACE"); ballot crates; TURN OUT campaign buses at each HQ; a Maple Heights News van; benches, planters, hydrants, bins, mailboxes and streetlights; layered trees; and four parked cars as set dressing. The rooftop ramp now reads as a roof-access structure with side walls, handrails and ROOF ACCESS signs. The stray floating black posts are gone.
- **Lighting (Run 1.5):** dusk gradient sky with a sun disc and glow, stronger hemisphere fill, a warm key light with PCF soft shadows, a cool rim light, emissive warm windows and streetlights with ground glow pools, and contact shadows under props and characters.
- **Target dummies:** 10 fixed dummies. They flash, wobble, burst confetti when hit and pop on a knockout, then respawn after a short delay. There is no blood.
- **HUD:** approval meter, location card, score and match clock, district pills, knockout feed, weapon and ammo panel, and campaign event pips. The cream/serif system is kept, with tighter card padding so the arena breathes. The crosshair and hit markers are minimal. The new meme layer adds a held-item card (item name, effect line and F keycap), effect chips with countdowns, a knockout banner slot above the crosshair, and a feed that lists your three most recent knockouts.
- **Pause and settings:** resume, how to play, quit to loadout, sensitivity, FOV, quality, a working master volume slider and a mute control (all saved).
- **Q ability visual:** the Stump Speech rally ring.
- **Tested sizes:** 1366×768, 1920×1080 and 800×450. In landscape viewports at least 800 px wide and at most 640 px tall (800×450, 960×540, 1024×600, 1366×500 and the like) a compact landscape layout keeps the whole loadout — logo, tagline, candidates, class, weapon, inspect stage, controls, disclaimer and Deploy — inside the viewport with no scrolling; the pause card and the how-to-play card also fit without scrolling in that range. The smallest text in those views is 10 px, apart from the single-letter party and slot chips (8–9 px glyphs inside badges). Layout was checked at 26 viewport sizes from 390×844 to 1920×1080 with no clipped or overlapping text; narrow and portrait windows use the stacked layout, which scrolls.
- **Portal gates:** no fullscreen button anywhere (the portal supplies it), no external links, social handles or follow prompts in the UI, and no web fonts, scripts or images loaded from other hosts. All in-game text is profanity-free (a scan of the runtime DOM at every screen and 2,461 source string literals found no profanity or slurs).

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

- **Taunts (`T`):** point and laugh (support arm points, chuckle bounce), wave (GLB `taunt_wave` clip, a fist wave), rally dance (GLB `taunt_dance` clip with T, V, O, M arm letters; the blaster hides through the `WeaponSocket` scale) and deadpan reading (tiny book held in front of the face and the speech bubble "I will read the bill now. It is very long."). Each has its own sting: a short airhorn with "ha ha" chatter blips, a crowd cheer, an original disco-ish rally sting, and a page flip with flat metronome ticks. The airhorn and cheer are volume-capped and throttled.
- **Knockout gags:** phone-call panels ("Knock knock." / "Who's there?" / "270."), split-screen comparison ("AT THE RALLY" / "AT THE RALLY (derogatory)"), and judge score cards (10, 9.5, "fact-check pending"). Sounds: retro phone ring and receiver click, record scratch and sad trombone, card flip and pencil scribble.
- **Knockout feed lines:** "Grump ratio'd Byden", "Byden got fact-checked", "Shrub filibustered the timeline", "O'Bama dropped the mic." — newest first, three shown, with a small notification pop.
- **World dressing:** six new yard signs using three new slogans, two each ("POV: the district is swinging", "270 or bust", "this town hall could have been an email"); a folding debate table on the Library lawn with a "PROVE ME WRONG-ISH" banner, tabletop mic and name card; and a slatted crate labeled "THE FILES (REDACTED)" by the Library. All are visual only and do not collide; they merge into the existing sign and prop draw buckets.

## Performance

Measured at Medium quality, device pixel ratio 1, in Chrome with ANGLE Metal on an Apple M6, the same way as the M0 numbers:

| Resolution | Frames per second | Draw calls | Triangles |
|---|---|---|---|
| 1366×768 | 60.2 | 56 | 75,898 |
| 1920×1080 | 60.1 | 56 | 75,898 |

- Measured with Joel Byden. The other three candidates render 75,630–76,034 triangles (Grump 76,034, Shrub 75,654, O'Bama 75,630) and 56 draw calls each in the same refresh run.
- Frame time is 16.7 ms in both resolutions. Budget is 60 fps and under 150 draw calls.
- Meme effects are pooled; the scripted item, taunt and knockout-banner QA run stayed at 47–59 draw calls, 76,016–77,334 triangles and 60 fps at 1366×768.
- Medium preset here: pixel ratio 1 (cap 1.5), 1024 shadow map, shadows on, fog off.
- History at 1366×768: M0 before Run 1.5: 60.2 fps / 44 draw calls / 23,057 triangles. Run 1.5 with the sound and meme layer and the primitive operative: 60.1 fps / 79 draw calls / 98,735 triangles. With the GLB operatives: 60.2 fps / 56 draw calls / 75,898 triangles — the pack meshes are fewer and lighter than the primitive operative's.
- **Frame-rate independence.** The simulation runs on a fixed 1/60 s step (`FIXED_DT = 1/60`). `GameEngine.frame()` adds real frame time to an accumulator and calls `stepSimulation(sim, input.buildStepInput(), FIXED_DT)` zero to five times per rendered frame; rendering interpolates with the leftover fraction. `InputController.buildStepInput()` snapshots held keys, one-shot presses and accumulated mouse look once per fixed step. The simulation never calls `Math.random`, `Date.now` or `performance.now`; its random rolls come from the seeded `sim.rng`. Test (production build in Chrome; synthetic `requestAnimationFrame` timestamps fed into the real `GameEngine.frame()`; the same 34-event input script — sprint, jump, slide, mouse look, aim, automatic fire, strafe, backpedal, reload, weapon swap, three scattergun shots, ability, item, swap back, jump — applied at fixed-step boundaries): after 440 steps (7.33 s of game time, 6 hits, 1 knockout) the complete simulation state (player, dummies, camera, pads, RNG, feed) is identical at 30, 60, 75, 120 and 144 Hz. At 60 Hz the accumulator delivered the 440 steps unevenly (79 frames with no step and 79 with two), and 144 Hz rendered 1,057 frames for the same 440 steps; the outcome did not change. When more than 5 catch-up steps are owed in one frame (below about 12 fps) the engine drops the leftover time on purpose, so the game slows down instead of spiralling. There are no bots in M0, so bot decisions are not part of this test. Presentation systems (animation mixer, camera smoothing, audio) read real frame time; they do not feed back into the simulation.

Quality presets (unchanged):

- **Low:** pixel ratio 1, shadows off, no fog.
- **Medium:** pixel ratio up to 1.5, 1024 shadow map, no fog.
- **High:** native pixel ratio, 2048 shadow map, distance fog.

## Bundle

The arena and the Three.js scene load after **Deploy**, while the loadout stays instant. Sizes from `npm run build`:

| Asset | M0 | Run 1.5 (primitive operative) | Now (GLB operative) |
|---|---|---|---|
| Initial JS (`index-*.js`) | 1,001.42 kB | 398.54 kB (gzip 125.00 kB) | 398.61 kB (gzip 125.02 kB) |
| Three.js (`three-*.js`, async) | — | 548.94 kB (gzip 141.92 kB) | 671.71 kB (gzip 175.87 kB) |
| Arena scene (`Arena-*.js`, async) | — | 130.38 kB (gzip 42.90 kB) | 130.83 kB (gzip 43.04 kB) |
| Operative (`operative-*.js`, async) | — | 44.17 kB (gzip 14.73 kB) | 73.70 kB (gzip 22.59 kB) |
| Inspect preview (`inspectScene-*.js`, lazy) | — | 3.21 kB (gzip 1.59 kB) | 3.30 kB (gzip 1.65 kB) |
| CSS (`index-*.css`) | 44.54 kB | 47.64 kB (gzip 9.02 kB) | 53.03 kB (gzip 10.04 kB) |
| Operative GLBs (`assets/operative-<key>-<hash>.glb`, static) | — | — | 4 files, 464–467 KB each (1.86 MB total; 1.66–1.69 MB each raw) |

The initial JS chunk is unchanged at 398.54 kB (398.61 kB after the rename). The CSS chunk grew by 5.39 kB (1.02 kB gzip) for the compact short-landscape layouts in `loadout.css` and `pause.css`. The async `three` chunk grew by 122.77 kB because GLTFLoader, SkeletonUtils and the meshopt decoder now ship with it; the loadout shell still paints without it and the inspect stage fills in when the chunk and the selected GLB arrive. The async operative chunk grew by 29.53 kB for the GLB rig and loader; the geometry, material and FX builders both rigs share now live once in `operativeFx.ts` (−4.82 kB). The four GLBs are not JS: Vite emits them as content-hashed files under `assets/` (for example `assets/operative-grump-<hash>.glb`), so `vercel.json` gives them the immutable header and a new model file always gets a new name. Vite still prints its usual size warning for the async `three` chunk only; it does not block loadout paint.

**Load time and initial download** (production build behind a local gzip server, cold cache, headless Chrome on an Apple M6, 1366×768, median of 3 cold runs): the loadout screen is interactive — shell rendered, Deploy enabled, web fonts loaded — **55 ms** after navigation start (runs: 55, 55, 54 ms). At that point **243 kB** has been transferred over 7 requests: the HTML (0.9 kB), the initial JS (125 kB gzip), the CSS (10 kB gzip), three font subsets (105 kB: Instrument Sans, Playfair Display 700 italic, Caveat) and the small inspect-preview chunk (1.9 kB). About one second later the loadout has settled at **952 kB over 11 requests**: the rest is the selected candidate's GLB (467 kB, binary and not gzipped), Three.js (176 kB gzip), the operative rig chunk (23 kB gzip) and the arena chunk (43 kB gzip), which the loadout prefetches after 900 ms of idle time. Lazy loading in place: the arena (Three.js, engine, audio, arena scene) is a separate chunk fetched only on Deploy or during that idle window; the inspect preview is its own chunk; only the selected candidate's GLB is fetched for the stage or the arena, and the other three load only when picked. These numbers are loopback-only and exclude real-network latency.

## Project layout

```text
src/
  assets/     operative GLB sources (Vite emits them with content hashes under assets/)
  data/       candidate roster, campaign classes, control list
  game/       fixed-step simulation, input, map and collision, weapons, meme tuning
    audio/    Web Audio engine and 44 synthesized sound definitions (no audio files)
    render/   Three.js renderer, arena geometry and canvas textures, GLB operative
              rig, loader and fallback primitive, meme effects and inspect preview
  state/      HUD store and saved settings
  ui/         loadout, inspect stage, HUD, pause menu and arena components
  styles/     design tokens and screen styles
screenshots/  verification captures at 1366×768 and 1920×1080
index.html    page shell
vercel.json   Vercel headers: immutable cache for /assets, revalidating index.html
```

The simulation (`src/game/simulation.ts`) does not import Three.js or the audio engine. It runs at a fixed 60 Hz step and publishes state plus typed sound events (`sim.events`); the game engine routes sound events to the audio module and visual events to the renderer. This keeps game logic separate from drawing and mixing.

Built with TypeScript, React 19, Three.js and Vite.

## Assets and credits

- **Operative models:** four GLB files delivered as `operative-pack.zip` (Ronald Grump, George Shrub, Joel Byden, Barry O'Bama), stored as `src/assets/models/operative-<key>.glb`, each with 14 embedded clips. They were meshopt-compressed with `@gltf-transform/cli` 4.5.1 (skeleton, clips, bounds and blaster placement verified unchanged) and carry vertex-coloured materials only — no textures. The rest of the game art remains primitives, canvas textures and synthesized audio: the weapons, arena and meme props in `src/game/render/buildArena.ts`; the canvas textures and sign atlas (including the five meme sign cells) in `src/game/render/arenaTextures.ts`; the world-side meme effects in `src/game/render/memeFx.ts`; the sounds in `src/game/audio/synth.ts`; and the audio engine in `src/game/audio/audio.ts`. Operative code: `src/game/render/glbOperative.ts` (GLB rig, state machine, weapons, meme props), `operativeFx.ts` (geometry, material, canvas and FX builders shared by both rigs: box/cylinder/ellipsoid helpers, Wave Scattergun part lists, book, mic, laser eyes, speed lines, redaction bars, prop material factories, and the texture and sprite factories), `operative.ts` (rig facade with fallback), `operativePrimitive.ts` (loading/failure fallback only), `glbLoader.ts` (content-hashed asset URLs, fetch, meshopt decode, template cache), `nameplate.ts`, `operativeTypes.ts`; inspect preview in `src/game/render/inspectScene.ts`.
- **Fonts:** Caveat, Playfair Display and Instrument Sans, bundled through `@fontsource` (SIL Open Font License).
- **Libraries:** Three.js (including GLTFLoader, SkeletonUtils and the meshopt decoder), React, Vite and motion (MIT licenses); `@gltf-transform/cli` was used at build time only, to compress the GLBs.
- **License:** MIT. See [LICENSE](LICENSE).

## Known limits in M0

- **Set dressing does not collide.** Parked cars, campaign buses, the news van, yard signs, benches, planters, hydrants, bins, mailboxes, the folding debate table, the redacted crate and the pickup pads are visual only. The HQ canopy columns do block walking, shots and the camera.
- **Spawn camera.** At spawn, the HQ wall limits how far back the camera can sit, so the operative looks larger (about 20.5–20.9% of screen height) until you step forward. In the open: idle 17.5–18.0%, aiming 17.3–17.7%, run 16.9–17.3%, sprint 15.8–16.5%, crouch 16.1–16.5%, jump 16.6–16.9%, slide 10.8–11.2% (the slide clip drops the body to 1.05 m but the camera keeps its distance).
- **Backpedaling** toward the camera turns the operative to face the camera and measures 18.0–18.6% of screen height.
- **GLB operative limits.** Only forward locomotion clips exist; strafing and backpedalling reuse `run` / `aim_walk`, and the operative faces the aim direction while aiming (its movement direction otherwise), so backpedalling turns it toward the camera. There is no crouch-walk clip: holding crouch while moving plays the crouch loop, so the feet do not step. `aim_walk` is authored at 0.81 m/s; it is used only below 1.6 m/s with a clamped timeScale. The simulation's aim movement speed is 3.2 m/s (unchanged), so in normal play aim movement is above the threshold and shows the `run` legs with the masked `aim_idle` upper body; `aim_walk` is reached only while the speed decays through 1.6 m/s. The player never enters a knockout state in M0: the knockout clip, hold and confetti run only through the presentation-only preview hook (`debugPlayKnockout()` / `debugResetKnockout()`), not from gameplay; `screenshots/arena-knockout-1366.png` was captured with that hook. `Blaster` and team accents are hidden with visibility flags because glTF has no hidden flag; both `TeamAccent_*` and `Blaster_Stripe_*` meshes exist in every file. The primitive operative stays in the code as the loading/failure fallback only. The pack's contact sheet and extra-pose renders were compared with the in-game captures; the owner's target sheet was not attached to the pack (as its report says), so likeness was not checked against a target.
- **Pack flaws, checked in-game.** *Tie clipping:* confirmed in part — Grump's long tie overlaps the raised thigh in the slide pose; no tie penetration was seen in idle, run, sprint or reload. *Fist wave:* confirmed — the waving hand in `taunt_wave` is a closed fist with no fingers, and the wave is a wrist/forearm motion. *Joint creasing:* not visible in the checked poses (wave, dance, crouch, slide, reload, run, sprint) at the game's camera distance; the low-poly sleeves and knees bend cleanly in the captures. *No strafe/backpedal clips, `aim_walk` at 0.81 m/s and no crouch-walk:* confirmed and handled as described above. *Dance blaster hide:* confirmed — the `taunt_dance` clip scales `WeaponSocket` down and the game's muzzle anchors follow it. Blaster/arm/head clipping and face detail were checked by eye only.
- **No vignette pass.** The optional vignette and colour grade were not added.
- **No distance fog on Low or Medium** (High only, as before).
- **Audio was checked by measurement, not by ear.** The offline probe and the live play log prove every sound renders with usable level and that the controls work; they cannot judge whether the mix sounds good. World sounds are positional by distance only (no stereo panning). Music is deliberately absent.
- **Meme effects are bounded but simple.** Speech bubbles are a single instanced pool; the sleepy cloud affects dummies only; the laser eyes and shield are visual (the mic cone and filibuster push move dummies; the sleepy grenade makes them nap). Held items are single-use and the slot starts empty.
- **Tested on desktop Chrome on macOS only.** The 800×450 layout was checked in a normal tab, not inside the CrazyGames iframe. No bots, difficulty select, results screen, district pressure, respawn waves or bot abilities exist in this build (M0 is a field test against target dummies).
- **Tiny viewports.** The arena HUD keeps its desktop size at every resolution, so below 800×450 it covers more of the view. Menus use the compact layout in landscape from 800 px wide and up to 640 px tall; narrower windows and portrait screens use the stacked layout, which scrolls, and windows taller than 640 px use the full-size layout. At 800×450 the loadout has only 8 px of vertical slack, so heights below 450 px in the compact range are not supported (the 450 px minimum matches the portal size).

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Karman Hora.
