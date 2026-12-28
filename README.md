# Presidential Royale — M0 Field Test

**First to 270.** Presidential Royale is a satirical, fan-made third-person arcade shooter that runs in the browser. You pick a parody candidate, drop into a suburban arena called Maple Heights, and shoot it out with target dummies. It is a work of parody: any resemblance to actual presidents is purely coincidental and extremely funny.

M0 is a **field test** for the Run 1.5 art pass (environment, weapons and lighting built from primitives and canvas textures, a fully synthesized sound layer, a meme pickup layer, and four rigged, animated GLB president models), the **Run 1.6 render pass** (ACES filmic tone mapping, PBR materials with canvas normal and roughness maps, tuned soft sunset shadows, baked contact AO, half-res bloom, dusk fog and denser map dressing) and the **Run 1.7 arsenal update**: five primaries (Talking Point Rifle, Wave Scattergun, Filibuster SMG, Exit Poll Marksman, Red Tape Launcher), a Town Hall power weapon (Pork Barrel Launcher), a melee swing with three skins on `V`, and a per-character **Public Opinion** meter with an `X` special. The live rifle and scattergun stats, movement, map, collision, meme items, sound-design language, HUD design system and parody rules are unchanged. It checks movement, aiming, weapons, camera, character, HUD, sound and the meme items. It is not a finished game yet.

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

### Arsenal update captures (Run 1.7)

| | |
|---|---|
| <img src="screenshots/arsenal/loadout-smg-scissors-1366.png" alt="Loadout with five primary tabs, the melee skin picker, the Filibuster SMG held on the inspect stage and Golden Scissors selected" width="440"> | <img src="screenshots/arsenal/weapon-smg-fire-1366.png" alt="Filibuster SMG firing at a dummy beside Town Hall" width="440"> |
| *Loadout: five primary tabs and the melee skin picker; the stage holds the selected SMG.* | *Filibuster SMG: 40-round drum, 10 damage, 0.045 s interval, wide hip spread.* |
| <img src="screenshots/arsenal/weapon-marksman-aim-1366.png" alt="Exit Poll Marksman aim-down-sights zoom at a dummy" width="440"> | <img src="screenshots/arsenal/weapon-marksman-fire-1366.png" alt="Exit Poll Marksman firing a thin red tracer at a dummy" width="440"> |
| *Exit Poll Marksman: aim zoom is 0.58× of the base FOV.* | *Exit Poll Marksman: thin team-colour tracer, 60 damage, 5-round mag.* |
| <img src="screenshots/arsenal/weapon-redtape-stuck-1366.png" alt="Red Tape Launcher glob stuck to a dummy wrapped in a RED TAPE band" width="440"> | <img src="screenshots/arsenal/porkbarrel-blast-wide-1366.png" alt="Pork Barrel Launcher blast ring and confetti burst on Maple Green in front of Town Hall" width="440"> |
| *Red Tape Launcher: a stuck glob wraps the dummy in RED TAPE and slows it.* | *Pork Barrel Launcher: 6.5 m confetti blast (splash hit on the nearest dummy).* |
| <img src="screenshots/arsenal/porkbarrel-pad-1366.png" alt="Town Hall power pad with the PORK BARREL LAUNCHER label and a gold ground ring" width="440"> | <img src="screenshots/arsenal/porkbarrel-held-1366.png" alt="Operative holding the Pork Barrel Launcher with the PORK BARREL IN 20s countdown at Town Hall" width="440"> |
| *Town Hall power pad: PORK BARREL LAUNCHER, 20 s respawn.* | *Pork Barrel Launcher in hand with the respawn countdown.* |
| <img src="screenshots/arsenal/melee-scissors-1366.png" alt="Golden Scissors melee swing with a golden slash arc beside Town Hall" width="440"> | <img src="screenshots/arsenal/melee-blindside-feed-1366.png" alt="Blindside knockout with the feed line Golden Scissors blindsided" width="440"> |
| *Melee: procedural right-arm swing with Golden Scissors; the gun hides during the swing.* | *Blindside knockout: the feed reads "Golden Scissors ▸ blindsided".* |
| <img src="screenshots/arsenal/melee-pen-feed-1366.png" alt="Executive Pen blindside knockout with the feed line Executive Pen signed into law" width="440"> | <img src="screenshots/arsenal/weapon-scattergun-fire-1366.png" alt="Wave Scattergun GLB firing at a dummy beside Town Hall" width="440"> |
| *Executive Pen blindside: the feed reads "Executive Pen ▸ signed into law".* | *Wave Scattergun: now a GLB model, stats unchanged; also a primary pick.* |
| <img src="screenshots/arsenal/special-rally-ready-1366.png" alt="Public Opinion meter full with the SPECIAL READY flag" width="440"> | <img src="screenshots/arsenal/special-rally-active-1366.png" alt="The Rally King active: HUGE RALLY banner, gold aura ring and confetti rain" width="440"> |
| *Public Opinion full: SPECIAL READY flag and ready panel.* | *The Rally King: HUGE RALLY banner, 9 m aura ring and confetti rain.* |
| <img src="screenshots/arsenal/special-banner-active-1366.png" alt="Mission Accomplished active: banner plate, world banner reading MISSION ACCOMPLISHED and a gold banner zone" width="440"> | <img src="screenshots/arsenal/special-train-active-1366.png" alt="Amtrak Joel active: train dash with a ghost-train trail" width="440"> |
| *Mission Accomplished: banner zone, world banner and Approval regeneration.* | *Amtrak Joel: train dash with the ghost-train trail.* |
| <img src="screenshots/arsenal/special-orator-active-1366.png" alt="The Orator active: mic-drop shockwave ring and a FACT-CHECKED marker on a dummy" width="440"> | <img src="screenshots/arsenal/loadout-smg-scissors-800x450.png" alt="Compact 800×450 loadout with all five primary tabs and the melee picker visible" width="440"> |
| *The Orator: mic-drop shockwave ring and the FACT-CHECKED marker.* | *800×450 portal: all five primary tabs and the melee picker fit without scrolling.* |

All 29 Run 1.7 captures are in [`screenshots/arsenal/`](screenshots/arsenal) and were taken headless in Chrome with ANGLE Metal from the production build (loadout at 1366×768, 800×450 and 1920×1080; each new gun held and firing; pad, countdown, flight, blast and wide blast; three melee skins, blindside swing and feed; each special ready or active with its banner). The rest of [`screenshots/`](screenshots) holds the 50 gallery captures from the Run 1.6 production build; 7 of them were re-taken on the Run 1.7 build because the loadout and arena HUD changed (`loadout-1366`, `loadout-1920`, `loadout-800x450`, `arena-1366`, `arena-800x450`, `arena-sprint-1366`, `arena-aim-byden-1366`). The older meme, taunt and pause captures show the pre-Run-1.7 HUD (no Public Opinion panel) but are otherwise unchanged.

### Run 1.6 render pass: before / after from identical cameras

Same camera position, target and field of view on the old build (`dist` before the pass) and the new build, captured headless in Chrome with ANGLE Metal on an Apple M6; HUD hidden so the frame is only the scene. Every pair is in [`screenshots/render16/`](screenshots/render16):

| View | 1366×768 | 1920×1080 | 800×450 |
|---|---|---|---|
| Loadout podium | [before](screenshots/render16/loadout-podium-before-1366x768.png) · [after](screenshots/render16/loadout-podium-after-1366x768.png) | [before](screenshots/render16/loadout-podium-before-1920x1080.png) · [after](screenshots/render16/loadout-podium-after-1920x1080.png) | [before](screenshots/render16/loadout-podium-before-800x450.png) · [after](screenshots/render16/loadout-podium-after-800x450.png) |
| Town Hall plaza | [before](screenshots/render16/town-hall-before-1366x768.png) · [after](screenshots/render16/town-hall-after-1366x768.png) | [before](screenshots/render16/town-hall-before-1920x1080.png) · [after](screenshots/render16/town-hall-after-1920x1080.png) | [before](screenshots/render16/town-hall-before-800x450.png) · [after](screenshots/render16/town-hall-after-800x450.png) |
| Diner lane | [before](screenshots/render16/diner-lane-before-1366x768.png) · [after](screenshots/render16/diner-lane-after-1366x768.png) | [before](screenshots/render16/diner-lane-before-1920x1080.png) · [after](screenshots/render16/diner-lane-after-1920x1080.png) | [before](screenshots/render16/diner-lane-before-800x450.png) · [after](screenshots/render16/diner-lane-after-800x450.png) |
| Red HQ spawn | [before](screenshots/render16/red-hq-spawn-before-1366x768.png) · [after](screenshots/render16/red-hq-spawn-after-1366x768.png) | [before](screenshots/render16/red-hq-spawn-before-1920x1080.png) · [after](screenshots/render16/red-hq-spawn-after-1920x1080.png) | [before](screenshots/render16/red-hq-spawn-before-800x450.png) · [after](screenshots/render16/red-hq-spawn-after-800x450.png) |
| Aerial | [before](screenshots/render16/aerial-before-1366x768.png) · [after](screenshots/render16/aerial-after-1366x768.png) | [before](screenshots/render16/aerial-before-1920x1080.png) · [after](screenshots/render16/aerial-after-1920x1080.png) | [before](screenshots/render16/aerial-before-800x450.png) · [after](screenshots/render16/aerial-after-800x450.png) |

Four extra Run 1.6 checks are in the same folder: `extra-operative-rim.png` (operative close-up at Red HQ: warm fresnel rim, wet-look pavers and the dark contact disc under the feet), `extra-confetti-burst.png` (saturated knockout burst with bloom), `extra-town-hall-low.png` (Low preset, direct render, no bloom or shadows) and `extra-diner-high-mist.png` (High preset fog and mist sheets).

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
| Left mouse | Fire | Hitscan shots with tracers and confetti hits. Hold for automatic fire (Rifle, SMG); semi-auto guns need one click per shot. |
| `R` | Reload | Swap in a fresh magazine from reserve. |
| `1` / `2` | Swap weapon | Slot 1: your loadout primary (or the Pork Barrel Launcher while it is carried). Slot 2: your team's Wave Scattergun. |
| `V` (or mouse side button 3) | Melee swing | Quick swing with a short lunge, any gun in hand. A hit from behind a dummy is a blindside and knocks it out in one hit. |
| `X` | Character special | Uses a full Public Opinion meter. Each candidate has one special. |
| `F` | Use item | Uses the meme item loaded from a glowing pickup pad. |
| `T` | Taunt | Cycles the four taunts: point and laugh, wave, rally dance, read the bill. |
| `Q` | Stump Speech | Shows a rally ring around your feet. No gameplay effect in M0. |
| `Esc` | Pause | Freezes the match and opens the pause card. |

The pause card includes **How to play**, mouse sensitivity, field of view (65°–100°), graphics quality (Low / Medium / High), a master volume slider and **Mute all sound**. Settings are saved in the browser.

## M0 scope

### In M0

- **One arena:** Maple Heights, a three-lane suburb with ramps, a rooftop lane, Town Hall, the Library, the Diner, and the Red and Blue HQ plazas. The HUD shows five districts. Layout, lanes, district positions and collision are unchanged from M0, except that the two HQ canopy columns are now solid.
- **Loadout screen:** four parody candidates — Ronald Grump and George Shrub (Red), Joel Byden and Barry O'Bama (Blue) — three campaign classes (Hype Machine, Union Boss, Attack Dog), five primary weapon tabs and a melee skin picker (Run 1.7). Campaign mode is visible but locked ("Later").
- **Operative (GLB pack):** each candidate is a separate rigged GLB model — Ronald Grump, George Shrub, Joel Byden and Barry O'Bama — loaded from `src/assets/models/operative-<key>.glb`. Vite emits each GLB with a content hash in its file name (`assets/operative-<key>-<hash>.glb`), so a replaced model gets a new URL and the year-long immutable cache header in `vercel.json` never keeps an old file. To replace a model, overwrite its file in `src/assets/models/` and rebuild; the new content gets a new hash. Each is about 1.80 m tall, Y-up, facing −Z with the origin at the feet, about 10k triangles (9,444–9,956 drawn with one team colour), 34 bones, 14 animation clips at 30 fps, five vertex-coloured materials (`M_Matte`, `M_Skin`, `M_Gloss`, `Team_Red`, `Team_Blue`) and no textures. Look per candidate: Grump (blond swept quiff, long red tie), Shrub (grey hair, red tie), Byden (white hair, glasses, blue tie), O'Bama (short dark hair, blue tie). The pack ships both team accents visible on every file; the game hides `TeamAccent_Red` and `Blaster_Stripe_Red` on Blue candidates and `TeamAccent_Blue` and `Blaster_Stripe_Blue` on Red candidates, and sets `frustumCulled = false` on every mesh.
- **Loading:** the chosen candidate's GLB is the only operative model fetched for the arena. The other candidates load lazily when you select them on the loadout screen (templates are cached). Each GLB is meshopt-compressed: 1.66–1.69 MB raw → 464–467 KB each (117–119 KB gzipped, 72% smaller), decoded by Three's meshopt decoder; clips, bones and bounds are unchanged. The old primitive operative remains only as a loading/failure fallback: it shows while a GLB is still in flight or when a GLB fails to load, and is removed and disposed as soon as the GLB is in.
- **Loadout inspect stage:** the same GLB renders live in the right-hand panel in its idle pose and turns as you drag it (or with the arrow keys). The stage is GLB-only: the previous candidate stays on screen for the few frames a newly selected candidate's GLB is in flight (the stage is empty only on first mount), and it never falls back to the primitive.
- **Weapons:** the Talking Point Rifle is the default slot-1 primary and the Wave Scattergun is always slot 2; both keep their live stats, spread, recoil and swap times. Every gun is now a GLB rig under `public/models/` (see **Arsenal update** below). The operative's built-in `Blaster` meshes, `Blaster_Magazine` and team stripe are hidden whenever another gun or a melee prop is in hand. Tracers start at the active gun's muzzle node.
  - **Talking Point Rifle** — automatic, 24-round magazine, 96 in reserve, long range (stats unchanged).
  - **Wave Scattergun** (Red Wave / Blue Wave by team) — semi-auto, 6 shells, 9 pellets per shot, strong knockback at close range, 30 in reserve (stats unchanged; now a GLB model and also selectable as a primary).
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
- **Lighting and materials (Run 1.6):**
  - **Tone mapping:** `ACESFilmicToneMapping`, exposure 1.0 in the arena and 1.12 on the loadout inspect stage; lights rebalanced around it (lavender/warm hemisphere 0.8, one sunset directional key at 3.2 from a low 24 m elevation for long lane shadows, cool rim 0.7).
  - **Shadows:** PCF soft shadows from the single directional light; shadow map 1024 (Medium) or 2048 (High), off on Low. The orthographic shadow camera is fitted to the playable arena (±55 × ±42 m, near 4, far 150); bias −0.00035 and normalBias 0.045. Operatives, dummies, buildings, vehicles, trees and props cast; ground, roofs and walls receive.
  - **Materials:** every textured bucket is a `MeshStandardMaterial` with a canvas colour map, a normal map and a roughness map derived from canvas height fields. Vehicles (paint, chrome, glass) share one glossy PBR bucket (roughness 0.22, metalness 0.18); opaque props use a rough standard material. Emissive surfaces (windows, lamps, sun disc, rings, TV screens, tracers, confetti, light pools/cones) stay unlit basic materials.
  - **Fake AO:** baked vertex AO darkens vertical faces near the ground (wall bases, kerbs, trunks, vehicle sills) and downward-facing faces by 26% (soffits under awnings, eaves, porch roofs and canopies); soft contact discs sit under vehicles, large props, trees (18), bushes (12) and the player operative.
  - **Procedural canvas textures:** 10 tiles — grass, asphalt (noise, aggregate, tar seam, cracks), sidewalk (slabs, expansion joints), pavers, brick, stucco, roof shingles, wood planks, stone and concrete. Each tile has a seamless grayscale height canvas that is turned into a tangent-space normal map (Sobel, wrapped) and a grayscale roughness map (matte lawns/asphalt, semi-gloss painted wood, wet-look plaza pavers and stone with low-roughness puddle patches). UV scale and offset are jittered per building so tiles never line up wall to wall; the Diner roof slab became edge copings so its shingle roof shows, and the distant skyline blocks now use textured stucco instead of flat colour.
  - **Tier 2 shipped:** half-res `UnrealBloomPass` (threshold 0.95, strength 0.36, radius 0.55) through `EffectComposer` on Medium and High (4× MSAA half-float target → RenderPass → UnrealBloomPass → OutputPass; Low renders directly with ACES). HDR values on glow windows and lamp heads, the sun disc and halo, tracers, confetti, district rings, the rally ring and the flickering TV screens pass the threshold; world labels were dimmed so they stay crisp, and the HUD is DOM so it cannot bloom. `FogExp2` tinted dusk purple (0.0036 Medium, 0.0062 High), 10 additive street-level mist sheets on High and the 12 streetlight light cones. Fresnel rim injected into the operative's standard materials (team-tinted, strength 0.5).
  - **Dressing:** 190 early stars in the upper sky dome; the sun disc lowered toward the horizon (about 6.6°) with an HDR core and halo; 2 runs of utility poles with cross-arms, transformers and sagging wires along the back walls; 28 distant hills and a treeline ring of 60 candidate positions around the boundary wall, with a gap at the sunset azimuth. The key light casts shadows along the same azimuth as the sun disc (`src/game/render/sun.ts`), raised to about 21° elevation so shadows run about 2.75× a caster's height instead of the 8.6× a 6.6° light would throw; 4 TV windows (2 on the Diner's east wall, 1 on Town Hall's east side, 1 on the Library front) flickering blue; streetlights on with emissive heads, additive ground pools and cones. **Real dynamic point lights: 0** — all streetlight light is baked into emissive heads, pools and cones.
  - **Tier 3 cut:** planar reflection skipped (no fountain or pond exists in Maple Heights; the plaza keeps its wet-look roughness gloss only), fake subsurface scattering skipped (bunting, yard signs and tree canopies keep plain lighting), water caustics skipped (no water surface).
  - Run 1.5 baseline still in place: dusk gradient sky, emissive warm and cool windows, contact shadows and light pools.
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
- **No gameplay effect** from campaign classes or the Q rally ring. Candidate choice now picks the `X` character special and the team colour, and the class still only changes flavour.
- **No campaign mode, progression, multiplayer or extra maps.**
- **No touch or gamepad support.**
- **M1 is not started.** It waits for human approval of the M0 character.

## Sound effects

All sound is synthesized at runtime with the Web Audio API. There are no audio files. One AudioContext unlocks on the **Deploy** click and feeds a master gain (wired to the pause-card volume slider) into a compressor.

- **66 effects:** Talking Point Rifle, Wave Scattergun, Filibuster SMG, Exit Poll Marksman, Red Tape fire, tape stick and tape rip, Pork Barrel thump, whistle and boom, crowd gasp, power pad pickup, melee whoosh, letter-opener ting, scissor snip, pen scratch, special-ready chime, the four special stings (rally, banner, train, orator), rally cheer, rail clatter, crowd ooh, dry fire, reload (magazine out and in), weapon swap, hit marker, confetti pop, knockout pop, dummy respawn blip, footsteps on hard ground and grass, jump, land, slide, crouch rustle, Q rally horn, pickup, pad restock, empty-item click, redacted crate stamp, plus a paired set for every meme item, taunt, knockout gag and UI control.
- **Ambience:** birdsong, wind and a faint crowd bed that grows near Town Hall. It follows the listener position.
- **Mix and limits:** 26 pooled voices, an 80 ms per-sound throttle, short cooldowns (for example dry fire) and world-sound falloff up to 34 m from the operative. Volume and mute save with the other settings.
- **No music loop.** Silence beats a bad loop, and music could not be auditioned in this environment.
- **How it was verified:** an offline probe renders every sound and checks level and length. On Run 1.7 all 66 names pass (RMS 0.0028–0.0627, peak 0.066–0.858, durations 0.07–1.59 s; the 22 new sounds: shortest `filibusterSmg` 0.071 s, longest `specialRally` 1.586 s, loudest `porkBoom` peak 0.858). Run 1.6 also ran scripted play-throughs that triggered every name in the live game (`audio.played`), confirmed the context is running and ambience is active, and checked the master gain against the controls. **No human has listened to the result**; balance and taste are unverified.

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

## Arsenal update (Run 1.7): weapons, melee and character specials

The loadout now has **five primary tabs** (Rifle, Scattergun, SMG, Marksman, Red Tape) and a **melee skin picker** (Letter Opener, Golden Scissors, Executive Pen). Slot 2 is always the Wave Scattergun for everyone. The Talking Point Rifle and Wave Scattergun keep their live stats; movement, map, collision, meme items, sound-design language, the HUD/loadout design system and the parody rules are unchanged.

### Weapon models and loadout

- **GLB weapon set:** eight GLB files are served from `public/models/` (not content-hashed; `vercel.json` only caches `/assets` immutably): `weapon-filibuster-smg.glb` (218 KB), `weapon-exit-poll.glb` (318 KB), `weapon-red-tape.glb` (336 KB), `weapon-pork-barrel.glb` (355 KB), `weapon-wave-scattergun.glb` (233 KB, v2 pack) and `melee-letter-opener.glb` (53 KB), `melee-golden-scissors.glb` (50 KB), `melee-executive-pen.glb` (47 KB). Total 1.63 MB. They follow the attach rotations and node names of the two delivery reports (guns v2 pack and the melee pack).
- **Attaching:** every gun is cloned from its template into a wrapper root under the operative's `WeaponSocket` bone with the pack attach rotation (`GUN_QUAT = [-0.6645, 0.2418, -0.2418, -0.6645]`); the melee prop uses its own rotation (`MELEE_QUAT = [-0.9397, 0, -0.3420, 0]`) and a per-skin scale (Letter Opener 1.0, Golden Scissors 1.12, Executive Pen 1.45). Material clones get a `RoomEnvironment` PMREM environment map (intensity 0.95) so the steel reads in dusk light. The built-in `Blaster`, `Blaster_Magazine` and `Blaster_Stripe_Red/Blue` meshes are hidden whenever another gun or a melee prop is out, and the opposite team stripe is hidden on every rig. The loadout inspect stage loads the same rigs, so the stage shows the selected primary and melee skin.
- **Part animations:** `Pump` slides +0.055 m on Z and back per shot (Wave Scattergun); `TapeRoll` spins on X (Red Tape Launcher); `Magazine` drops −Y on reload (SMG, Marksman, Red Tape) or pulls +X (Scattergun, Pork Barrel); `BarrelLoad` is hidden after the Pork Barrel fires; `Blade_A`/`Blade_B` open to ±0.157 rad and snap shut on the Golden Scissors swing.
- **Muzzle flash and tracers** start at each model's `Muzzle` node (flash scale per gun: SMG 0.82, Marksman 1.15, Red Tape 1.1, Pork Barrel 1.55, Scattergun 1.04).
- **Loadout layout:** the compact landscape block (800×450 up to 640 px tall) still fits without scrolling. In the 500 px-tall block the three section headings hide, the column ratio is 0.46/0.54 and tabs drop to 9 px so every label (SCATTERGUN, MARKSMAN, RED TAPE, Golden Scissors) shows in full. Measured at 800×450: column content 326 px = 326 px available, melee picker bottom at 379 px, footer top at 390 px; 1366×768 and 1920×1080 fit as before.

### Weapon numbers

| Weapon | Slot / how | Fire | Damage | Mag / reserve | Reload / swap | Interval | Spread hip / aim (rad) | Falloff | Notes |
|---|---|---|---|---|---|---|---|---|---|
| **Talking Point Rifle** | Primary (default) | Auto | 19 | 24 / 96 | 1.35 s / 0.34 s | 0.105 s | 0.014 / 0.0032 | 24–55 m → ×0.65 | Live stats unchanged. Range 95 m, recoil 0.006 pitch / 0.0026 yaw. |
| **Wave Scattergun** (Red/Blue Wave by team) | Slot 2 (always); also a primary pick | Semi | 9 × 8.6 | 6 / 30 | 1.65 s / 0.38 s | 0.72 s | 0.098 / 0.064 | 7–21 m → ×0.30 | Live stats unchanged. 9 pellets, 0.22 knockback per pellet, recoil 0.03 / 0.012. |
| **Filibuster SMG** | Primary | Auto | 10 | 40 / 120 | 0.95 s / 0.28 s | 0.045 s | 0.036 / 0.017 | 9–24 m → ×0.40 | Range 45 m, recoil 0.0042 / 0.0042, 0.1 knockback. Rising-pitch foam pops. |
| **Exit Poll Marksman** | Primary | Semi | 60 | 5 / 20 | 2.3 s / 0.42 s | 0.55 s | 0.034 / 0.0008 | 40–80 m → ×0.70 | Range 120 m, aim FOV ×0.58, recoil 0.03 / 0.006, 0.5 knockback, thin red/blue tracer. |
| **Red Tape Launcher** | Primary | Semi | 14 (direct) | 4 / 12 | 1.9 s / 0.40 s | 0.85 s | 0.02 / 0.02 | none | Lobbed glob: speed 15.5 m/s, lift 4.4, gravity 15, fuse 2.2 s. Patch 5 s, radius 1.7 m; direct hit slows the stuck dummy 3.2 s. Recoil 0.014 / 0.004. |
| **Pork Barrel Launcher** | Town Hall pad; replaces slot 1 until empty | Semi | 110 direct / 70–20 splash | 3 / 0 | none / 0.50 s | 1.0 s | 0.02 / 0.02 | none | Arc: speed 16 m/s, lift 7.2, gravity 13, fuse 3.2 s. Direct ≤1.3 m 110; inner ≤2.5 m 70; outer to 6.5 m 20; knockback 12. Recoil 0.045 / 0.008. Pad at (−4.6, 6.6), radius 1.5 m, respawn 20 s. |

**Time to knock out a 100 HP dummy** (first shot at t = 0, no reload, before falloff):

- **Rifle:** 6 hits in 0.525 s (5 × 0.105); past 55 m, 8 hits (12.35 each) in 0.735 s.
- **SMG:** 10 hits in 9 × 0.045 = **0.405 s** inside 9 m (rifle 0.525 s) — the only band where it is faster. At 16.5 m it is level with the rifle (7 damage, 15 hits, 0.63 s); at 24 m and beyond 4 damage needs 24 more hits (1.08 s). Measured in-game at 2.1 m: 10 shots, dummy knocked out at 0.42–0.50 s.
- **Marksman:** 2 hits (120) in 0.55 s; at 80 m and beyond 42 each, 3 hits in 1.10 s. Hip spread 0.034 is 42× the aimed spread 0.0008, so it is an aim-down-sights gun.
- **Scattergun (unchanged):** 9 × 8.6 = 77.4 at point-blank, so a 100 HP dummy takes 2 shots (0.72 s) at any range and 5 shots (2.88 s) at 21 m and beyond (2.58 per pellet). The brief's "scattergun 1 point-blank" is not what the live numbers do; they were kept unchanged as instructed.
- **Red Tape:** 14 direct; the patch slows dummies that stand in it and a stuck glob slows its dummy for 3.2 s. Eight direct hits (two magazines) to knock out alone — it is an area-denial gun.
- **Pork Barrel:** a direct hit within 1.3 m does 110 = one-hit knockout; splash does 70 inside 2.5 m (30 HP left) down to 20 at 6.5 m. Real round: barrel landed 3.5 m from dummy 6, 42 HP left (58 splash) and no knockout. After the third barrel, slot 1 returns to the primary with its saved ammo (measured: back to Rifle 24 / 96).
- **The Rally King fire rate** multiplies the fire cooldown by 0.8 inside the 9 m aura (SMG 0.046 → 0.036 s, rifle 0.105 → 0.084 s).

### Melee (`V` or mouse side button 3)

- **Rules:** works with any gun in hand. Swing 0.42 s, hit resolved at 0.16 s, cooldown 0.6 s, reach 2.5 m (+0.45 m tolerance) in a 60° half-angle cone, lunge 8.5 m/s decaying over 0.2 s (about 0.7–0.8 m), 55 damage, 7.5 knockback. If a dummy is already inside the swing cone, the lunge steers toward it instead of running straight ahead (so a target under the crosshair at 1–2 m stays in the arc), and it does not lunge once the target is within 1 m. Two hits knock out a dummy. A **blindside** (attacker behind the dummy's facing plane, dot < −0.35) does 121 damage: a one-hit knockout with double knockback. The three skins (Letter Opener, Golden Scissors, Executive Pen) share the same stats.
- **Feedback:** the gun hides during the swing and the prop shows. Slash effects: cream arc (Letter Opener), gold arc with a ribbon-confetti trail (Golden Scissors), dark ink slash with ink flecks (Executive Pen). Sounds: `meleeWhoosh` at swing start, then a per-skin contact sound (`meleeTing`, `meleeSnip`, `meleeScratch`). Feed lines: "Golden Scissors ▸ blindsided", "Letter Opener ▸ blindsided", and "Executive Pen ▸ signed into law" (the pen line wins over the blindside line). Meter: +6 for a hit, +12 for a blindside (plus the normal knockout +10).
- **Animation approach:** no melee clip came with the pack, so the swing is procedural on the existing skeleton. After the mixer update the rig applies eased wind-up and strike curves to the right arm (RightUpperArm X/Y, RightLowerArm X, RightHand Z), chest Y and spine X. Those bones are saved before the mixer and restored before the next update, so the offset never stacks. The prop hangs on `WeaponSocket` with the melee attach rotation and the gun is hidden while `meleeTimer > 0`.
- **Is a dedicated clip worth commissioning?** Not for M0. The procedural swing reads clearly at the third-person camera distance in all three skins, lands exactly on the simulation's 0.16 s contact frame, and adds no download. A keyed upper-body clip (0.42 s, contact at 0.16 s, starting and ending on the aim pose, with a prop bone aligned to `WeaponSocket`) would polish follow-through and could show a real two-blade snip; treat it as a low-priority art upgrade.

### Public Opinion meter and character specials

- **Meter:** max 100, starts empty, carried in `X` (the old Stump Speech ring stays on `Q`). Gains: hit +4, knockout +10, melee hit +6, melee blindside +12, meme item use +25. That is about 6 clean rifle hits (0.53 s) or 4 knockouts per special, and a meme item pays a quarter of the bar. `X` at a full meter empties it and starts the candidate's special.
- **HUD:** a "PUBLIC OPINION" panel under Approval with 10 pips, the special name and the gain key; a gold "SPECIAL READY" flag under the score; and while active a broadcast banner plate (kicker with a LIVE tag, the banner word, the rule line and a countdown). The panel switches to the live banner name and timer while the special runs.

| Candidate | Special (banner) | Duration | Effect (with measured check) | Visuals and sound |
|---|---|---|---|---|
| Ronald Grump | The Rally King ("HUGE RALLY") | 6 s | +18 % move speed (5.1 → 6.02 m/s measured) and fire cooldown ×0.8 while inside the 9 m aura around the cast point | Gold 9 m aura ring, confetti rain (24 per second), `specialRally` sting and a `rallyCheer` loop every 0.72 s. |
| George Shrub | Mission Accomplished ("MISSION ACCOMPLISHED") | 8 s | 4.5 m banner zone at the feet: Approval regenerates 12 HP per second up to 100 (40 → 45.4 in 0.45 s measured) and any reload started inside finishes at once (5-round mag → full 24 in 0.12 s measured) | HUD banner plate, a world banner literally reading "MISSION ACCOMPLISHED" hanging above the zone, a gold zone ring and disc, `specialBanner` brass fanfare. |
| Joel Byden | Amtrak Joel ("AMTRAK JOEL") | 4 s | Speed ×1.55 (5.1 → 7.9 m/s measured). Shoulder-check: active dummies within 1.7 m + body radius take 18 damage and a push of 10, once per dummy per 0.5 s (measured: dummy 6 at 100 → 82 after the pass). District capture-rate hook ×1.5 (`SPECIAL_TUNING.trainCaptureMult`), not wired because M0 has no capture system. | Ghost-train boxes dropped every 0.055 s behind the runner, blue-ghost trail, `specialTrain` horn and a `railClatter` loop every 0.34 s. |
| Barry O'Bama | The Orator ("THE ORATOR") | 4 s | Mic-drop shockwave at activation: 7 m radius, 15 damage, push 10 falling to 5 at the rim, slow 2.2 s, and all targets in the ring are marked. For the next 4 s every hit applies FACT-CHECKED (mark 6 s). Measured: dummy at 4.4 m went to 85 HP, slow 1.7 s, mark 5.5 s; a rifle hit during the window kept it marked at 5.8 s. | Expanding white shockwave ring and flash, `FACT-CHECKED` markers drawn with depth test off so they show through walls, `specialOrator` mic feedback + bass thump + crowd "oooh". |

**Added sounds (22, all synthesized in `src/game/audio/synth.ts`):** `filibusterSmg` (pitch rises with the burst count), `exitPoll`, `redTapeFire`, `tapeStick`, `tapeRip`, `porkThump`, `porkWhistle`, `porkBoom`, `crowdGasp`, `meleeWhoosh`, `meleeTing`, `meleeSnip`, `meleeScratch`, `specialReady`, `specialRally`, `rallyCheer`, `specialBanner`, `specialTrain`, `railClatter`, `specialOrator`, `crowdOoh`, `powerPickup`. The offline probe renders all 66 sounds and all pass (RMS > 0.0008, peak ≤ 1.05, duration > 0.01 s).

**How Run 1.7 was verified:** `npm run build` passes (type check + 761 ms build). A headless Chrome harness (Playwright, ANGLE Metal, 1366×768 unless noted) ran on the production build and drove the real UI and input events: primary tabs and melee picker clicks; each gun held and fired at dummy 6 (SMG 10 damage, 10 shots to knockout; Marksman 60 in one hit and FOV 78 → 45.24 on aim; Red Tape patch zone plus a stuck glob at 14 damage with a 3.18 s slow; Scattergun 77 damage; pad pickup replacing slot 1, 3 barrels, 58 splash at 3.5 m, and slot 1 reverting to the Rifle at 24 / 96 after the third barrel); melee front hits (55), blindsides (121, knockout) and the pen and scissors feed lines; all four specials from the ready flag to the active banner, with the numbers above; loadout fit at 1366×768, 800×450 and 1920×1080 with no overlap; and the offline sound probe (66 / 66). A production smoke test loaded the Red Tape Launcher and Executive Pen from `/models` with no page errors. **No human played it and no human listened to the new sounds.**

## Performance

Measured headless in Chrome with ANGLE Metal on an Apple M6, device pixel ratio 1, Joel Byden, 4 s rAF sample after a 2 s warm-up, on the production build. Draw calls and triangles are `renderer.info` totals for the whole frame: shadow pass + main scene + post-processing passes. The old build's stats reported the main scene pass only, so its totals below were re-measured including its shadow pass (same scene, same camera; Low has no shadow pass).

| Preset | 1366×768 before: fps / calls / tris | 1366×768 after: fps / calls / tris | 1920×1080 before | 1920×1080 after |
|---|---|---|---|---|
| Low | 60.2 / 56 / 75,898 | 60.0 / 60 / 87,804 | 60.1 / 56 / 75,898 | 60.1 / 60 / 87,804 |
| Medium | 60.1 / 82 / 140,682 | 60.1 / 101 / 164,254 | 60.1 / 82 / 140,682 | 60.1 / 101 / 164,254 |
| High | 60.2 / 82 / 140,682 | 60.1 / 102 / 164,274 | 60.1 / 82 / 140,682 | 60.1 / 102 / 164,274 |

- Average frame time is 16.6–16.7 ms in every cell (vsync); the worst frame in each 4 s sample was 17.7–18.2 ms. Budget is 60 fps and under 150 draw calls.

**Run 1.7 arsenal re-measure** (production build, Medium, device pixel ratio 1, 2.6 s rAF samples after warm-up, headless Chrome ANGLE Metal; values are fps / draw calls / triangles, worst frame 16.8 ms in every sample):

| Scene (Medium) | 1366×768 | 1920×1080 |
|---|---|---|
| Default loadout: Talking Point Rifle, idle at Town Hall | 60.4 / 92 / 164,478 | 60.1 / 92 / 164,478 |
| Filibuster SMG held, firing | 60.2 / 98 / 166,387 | 60.2 / 98 / 166,394 |
| The Rally King active + SMG firing (confetti rain, aura ring) | 60.4 / 99 / 166,558 | 60.4 / 99 / 166,558 |

The GLB weapon rigs add about 220 triangles over the Run 1.6 baseline (164,254) with the rifle or SMG out and about 2.3k in the busiest sample; draw calls sit between 92 and 100, under the 150 budget, and every sample holds 60 fps at both sizes. Effect pools are fixed-size and reused: the highest single-frame count seen in QA was 111 calls / 170,976 triangles with the Red Tape Launcher, a stuck tape band and a tape patch on screen at 1366×768. The new sounds, HUD panels and banners are DOM or Web Audio work outside the WebGL frame cost.

- **Main-pass cost of the render pass** (Low, before → after): +4 draw calls and +11,906 triangles (60 vs 56 calls, 87,804 vs 75,898 tris) for the gloss bucket, TV bucket, backdrop hills and treeline, power lines, extra contact discs, texture maps and sky stars. Everything else is per-frame shadow and post-processing work.
- **Measured cost of bloom and shadows** (Medium, 1366×768, production build; QA-only toggles `renderer.setDebugFx({ bloom, shadows, fog })`):
  - GPU frame time from `EXT_disjoint_timer_query_webgl2`, median of 4 interleaved runs of about 85 frames each — latest run: all on 5.29 ms, bloom off 1.45 ms, shadows off 4.64 ms, bloom + shadows off 1.26 ms; an earlier run of the same probe measured 6.48, 1.90, 5.57 and 1.36 ms. Across both runs half-res bloom costs about **3.8–4.6 ms GPU** and the shadow pass about **0.5–0.9 ms GPU**.
  - Draw calls: bloom adds 14 calls (7 fullscreen passes counted as 14 calls, 14 triangles; 87 → 101); shadows add 27 calls and 76,572 triangles in the shadow pass (74 → 101 at 1366×768 and 1920×1080, 102 on High with the 2048 map).
  - Wall-clock fps stays 60 in every toggle combination because the GPU frame time stays under 7 ms at 1366×768. For a heavier load, Medium at 2880×1620 (1.5× pixel ratio on a 1920×1080 viewport) measured 9.2 ms all on and 4.6 ms bloom off, and High at 2880×1620 (2× pixel ratio) measured 11.7 ms all on and 5.9 ms bloom off — both still hold 60 fps.
- **Fog and mist:** +1 draw call and +20 triangles on High; the GPU-time difference sits inside run-to-run noise (±0.5 ms).
- Medium preset in the perf runs: pixel ratio 1 (cap 1.5), 1024 shadow map, half-res bloom, light dusk fog. High: pixel ratio 1 (native), 2048 shadow map, half-res bloom, dense fog + 10 mist sheets.
- History at 1366×768 (main-pass calls only, before this pass): M0 before Run 1.5: 60.2 fps / 44 calls / 23,057 tris. Run 1.5 with the sound and meme layer and the primitive operative: 60.1 fps / 79 calls / 98,735 tris. With the GLB operatives: 60.2 fps / 56 calls / 75,898 tris.
- **Frame-rate independence.** The simulation runs on a fixed 1/60 s step (`FIXED_DT = 1/60`). `GameEngine.frame()` adds real frame time to an accumulator and calls `stepSimulation(sim, input.buildStepInput(), FIXED_DT)` zero to five times per rendered frame; rendering interpolates with the leftover fraction. `InputController.buildStepInput()` snapshots held keys, one-shot presses and accumulated mouse look once per fixed step. The simulation never calls `Math.random`, `Date.now` or `performance.now`; its random rolls come from the seeded `sim.rng`. Test (production build in Chrome; synthetic `requestAnimationFrame` timestamps fed into the real `GameEngine.frame()`; the same 34-event input script — sprint, jump, slide, mouse look, aim, automatic fire, strafe, backpedal, reload, weapon swap, three scattergun shots, ability, item, swap back, jump — applied at fixed-step boundaries): after 440 steps (7.33 s of game time, 6 hits, 1 knockout) the complete simulation state (player, dummies, camera, pads, RNG, feed) is identical at 30, 60, 75, 120 and 144 Hz. At 60 Hz the accumulator delivered the 440 steps unevenly (79 frames with no step and 79 with two), and 144 Hz rendered 1,057 frames for the same 440 steps; the outcome did not change. When more than 5 catch-up steps are owed in one frame (below about 12 fps) the engine drops the leftover time on purpose, so the game slows down instead of spiralling. There are no bots in M0, so bot decisions are not part of this test. Presentation systems (animation mixer, camera smoothing, audio) read real frame time; they do not feed back into the simulation.

Quality presets (Run 1.6; the pause-card detail line matches):

- **Low:** pixel ratio 1, shadows off, no bloom, no fog or mist. ACES tone mapping, PBR materials with normal and roughness maps, baked AO, stars, power lines, hills, treeline and glossy vehicles stay on.
- **Medium:** pixel ratio up to 1.5, 1024 shadow map, half-res bloom, light dusk fog (`FogExp2` density 0.0036).
- **High:** native pixel ratio, 2048 shadow map, half-res bloom, dusk fog (density 0.0062) and 10 street-level mist sheets.

## Bundle

The arena and the Three.js scene load after **Deploy**, while the loadout stays instant. Sizes from `npm run build`:

| Asset | M0 | Run 1.5 (GLB operative) | Run 1.6 render pass | Run 1.7 arsenal |
|---|---|---|---|---|
| Initial JS (`index-*.js`) | 1,001.42 kB | 398.61 kB (gzip 125.02 kB) | 398.89 kB (gzip 125.13 kB) | 413.45 kB (gzip 128.81 kB) |
| Three.js (`three-*.js`, async) | — | 671.71 kB (gzip 175.87 kB) | 690.66 kB (gzip 180.15 kB) | 692.61 kB (gzip 180.83 kB) |
| Arena scene (`Arena-*.js`, async) | — | 130.83 kB (gzip 43.04 kB) | 144.32 kB (gzip 47.62 kB) | 148.76 kB (gzip 46.76 kB) |
| Operative (`operative-*.js`, async) | — | 73.70 kB (gzip 22.59 kB) | 74.32 kB (gzip 22.90 kB) | 108.93 kB (gzip 35.09 kB) |
| Inspect preview (`inspectScene-*.js`, lazy) | — | 3.30 kB (gzip 1.65 kB) | 3.33 kB (gzip 1.66 kB) | 3.61 kB (gzip 1.80 kB) |
| CSS (`index-*.css`) | 44.54 kB | 53.03 kB (gzip 10.04 kB) | 53.03 kB (gzip 10.04 kB) | 60.23 kB (gzip 11.24 kB) |
| Operative GLBs (`assets/operative-<key>-<hash>.glb`, static) | — | 4 files, 464–467 KB each (1.86 MB total) | unchanged | unchanged |
| Weapon + melee GLBs (`public/models/*.glb`, static) | — | — | — | 8 files, 1,628 KB total (guns 218–355 KB, melee 47–53 KB) |

Run 1.7 grows the initial chunk by 14.56 kB (+3.68 kB gzip) for the weapon, melee and special tables, the new HUD panels and the loadout tabs; the async `three` chunk by 1.95 kB (+0.68 kB gzip, `RoomEnvironment`); the async Arena chunk by 4.44 kB for `arsenalFx.ts` (power pad, tape patches, explosion rings, shockwave, ghost-train trail, banner and marker sprites); and the operative chunk by 34.61 kB (+12.19 kB gzip) for `weaponModels.ts`, the rig builders, part animations and melee pose. CSS grows by 7.20 kB (+1.20 kB gzip). The eight GLB files (1.63 MB) are fetched on demand: a gun loads when it is first shown in the arena or on the inspect stage, and the arena prefetches them together with the other weapon models when the operative loads. Vite still prints its size warning for the async `three` chunk only.

Run 1.6 adds no image, texture or model files. The initial JS chunk grew by 0.28 kB (+0.11 kB gzip) for the shared quality preset table (`QUALITY_SPEC` in `src/state/settings.ts`) that drives both the renderer and the pause-card copy; the CSS chunk is unchanged. The async `three` chunk grew by 18.95 kB (+4.28 kB gzip) for the post-processing passes (`EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`); the loadout shell still paints without it and the inspect stage fills in when the chunk and the selected GLB arrive. The async Arena chunk grew by 13.49 kB (+4.58 kB gzip) for the canvas height/normal/roughness generators and mist sprite, the gloss/TV/mist buckets, per-building UV jitter, baked vertex AO (wall bases and soffits), extra contact discs, power lines, hills/treeline and the reworked sky. The operative chunk grew by 0.62 kB (+0.31 kB gzip) for the fresnel rim. Vite still prints its usual size warning for the async `three` chunk only; it does not block loadout paint.

**Load time and initial download** (production build behind a local gzip server, cold cache, headless Chrome on an Apple M6, 1366×768, median of 3 cold runs, re-measured on the Run 1.6 build): the loadout screen is interactive — shell rendered, Deploy enabled, web fonts loaded — **56 ms** after navigation start (runs: 70, 56, 53 ms; an earlier run of the same build measured 52, 49, 47 ms). At that point **243 kB** has been transferred over 7 requests: the HTML (0.9 kB), the initial JS (125 kB gzip), the CSS (10 kB gzip), three font subsets (105 kB: Instrument Sans, Playfair Display 700 italic, Caveat) and the small inspect-preview chunk (1.7 kB). About one second later the loadout has settled at **961 kB over 11 requests**: the rest is the selected candidate's GLB (467 kB, binary and not gzipped), Three.js (180 kB gzip), the operative rig chunk (23 kB gzip) and the arena chunk (48 kB gzip), which the loadout prefetches after 900 ms of idle time. Lazy loading in place: the arena (Three.js, engine, audio, arena scene) is a separate chunk fetched only on Deploy or during that idle window; the inspect preview is its own chunk; only the selected candidate's GLB is fetched for the stage or the arena, and the other three load only when picked. These numbers are loopback-only and exclude real-network latency.

## Project layout

```text
public/
  models/     weapon and melee GLBs served statically (8 files, 1.63 MB)
src/
  assets/     operative GLB sources (Vite emits them with content hashes under assets/)
  data/       candidate roster, campaign classes, control list
  game/       fixed-step simulation, input, map and collision, weapons, specials, meme tuning
    audio/    Web Audio engine and 66 synthesized sound definitions (no audio files)
    render/   Three.js renderer, arena geometry and canvas textures, GLB operative
              rig, weapon rigs (weaponModels.ts), arsenal effects (arsenalFx.ts),
              loader and fallback primitive, meme effects and inspect preview
  state/      HUD store and saved settings
  ui/         loadout, inspect stage, HUD, pause menu and arena components
  styles/     design tokens and screen styles
screenshots/  verification captures at 1366×768 and 1920×1080 (+ arsenal/ for Run 1.7)
index.html    page shell
vercel.json   Vercel headers: immutable cache for /assets, revalidating index.html
```

The simulation (`src/game/simulation.ts`) does not import Three.js or the audio engine. It runs at a fixed 60 Hz step and publishes state plus typed sound events (`sim.events`); the game engine routes sound events to the audio module and visual events to the renderer. This keeps game logic separate from drawing and mixing.

Built with TypeScript, React 19, Three.js and Vite.

## Assets and credits

- **Run 1.6 canvas-only art:** no image, texture, HDRI or model files were added. Every arena texture — the 10 tile colour maps, their normal and roughness maps (computed at startup from canvas height fields), the mist sprite, light pool, contact shadow, sign atlas and zone labels — is drawn at runtime with Canvas 2D code in `src/game/render/arenaTextures.ts` and `src/game/render/Renderer.ts`. Club licences: original procedural work in this repository, no downloaded assets.
- **Operative models:** four GLB files delivered as `operative-pack.zip` (Ronald Grump, George Shrub, Joel Byden, Barry O'Bama), stored as `src/assets/models/operative-<key>.glb`, each with 14 embedded clips. They were meshopt-compressed with `@gltf-transform/cli` 4.5.1 (skeleton, clips, bounds and blaster placement verified unchanged) and carry vertex-coloured materials only — no textures. The rest of the game art remains primitives, canvas textures and synthesized audio: the weapons, arena and meme props in `src/game/render/buildArena.ts`; the canvas textures and sign atlas (including the five meme sign cells) in `src/game/render/arenaTextures.ts`; the world-side meme effects in `src/game/render/memeFx.ts`; the sounds in `src/game/audio/synth.ts`; and the audio engine in `src/game/audio/audio.ts`. Operative code: `src/game/render/glbOperative.ts` (GLB rig, state machine, weapons, meme props), `operativeFx.ts` (geometry, material, canvas and FX builders shared by both rigs: box/cylinder/ellipsoid helpers, Wave Scattergun part lists, book, mic, laser eyes, speed lines, redaction bars, prop material factories, and the texture and sprite factories), `operative.ts` (rig facade with fallback), `operativePrimitive.ts` (loading/failure fallback only), `glbLoader.ts` (content-hashed asset URLs, fetch, meshopt decode, template cache), `nameplate.ts`, `operativeTypes.ts`; inspect preview in `src/game/render/inspectScene.ts`.
- **Weapon models (Run 1.7):** eight GLB files delivered as `guns-v2.zip` (Filibuster SMG, Exit Poll Marksman, Red Tape Launcher, Pork Barrel Launcher, Wave Scattergun v2) and the melee pack (Letter Opener, Golden Scissors, Executive Pen), copied unchanged to `public/models/`. They are plain glTF, not meshopt-compressed. The attach rotations, node names (`Muzzle`, `Magazine`, `Pump`, `TapeRoll`, `BarrelLoad`, `Blade_A`, `Blade_B`, `Tip`) and the v2 changes come from the delivery reports. The v1 procedural Wave Scattergun geometry is gone from `glbOperative.ts`; the primitive operative stays only as the loading/failure fallback. Weapon code: `src/game/weapons.ts` (numbers and tuning), `src/game/specials.ts` (specials and meter tuning), `src/game/render/weaponModels.ts` (rig cloning, materials, env map, part handles), `src/game/render/arsenalFx.ts` (pad, tape, projectiles, explosion, melee slashes, shockwave, ghost train, markers, banner).
- **Fonts:** Caveat, Playfair Display and Instrument Sans, bundled through `@fontsource` (SIL Open Font License).
- **Libraries:** Three.js (including GLTFLoader, SkeletonUtils, the meshopt decoder and the post-processing addons EffectComposer, RenderPass, UnrealBloomPass, OutputPass), React, Vite and motion (MIT licenses); `@gltf-transform/cli` was used at build time only, to compress the GLBs.
- **License:** MIT. See [LICENSE](LICENSE).

## Known limits in M0

- **Set dressing does not collide.** Parked cars, campaign buses, the news van, yard signs, benches, planters, hydrants, bins, mailboxes, the folding debate table, the redacted crate and the pickup pads are visual only. The HQ canopy columns do block walking, shots and the camera.
- **Spawn camera.** At spawn, the HQ wall limits how far back the camera can sit, so the operative looks larger (about 20.5–20.9% of screen height) until you step forward. In the open: idle 17.5–18.0%, aiming 17.3–17.7%, run 16.9–17.3%, sprint 15.8–16.5%, crouch 16.1–16.5%, jump 16.6–16.9%, slide 10.8–11.2% (the slide clip drops the body to 1.05 m but the camera keeps its distance).
- **Backpedaling** toward the camera turns the operative to face the camera and measures 18.0–18.6% of screen height.
- **GLB operative limits.** Only forward locomotion clips exist; strafing and backpedalling reuse `run` / `aim_walk`, and the operative faces the aim direction while aiming (its movement direction otherwise), so backpedalling turns it toward the camera. There is no crouch-walk clip: holding crouch while moving plays the crouch loop, so the feet do not step. `aim_walk` is authored at 0.81 m/s; it is used only below 1.6 m/s with a clamped timeScale. The simulation's aim movement speed is 3.2 m/s (unchanged), so in normal play aim movement is above the threshold and shows the `run` legs with the masked `aim_idle` upper body; `aim_walk` is reached only while the speed decays through 1.6 m/s. The player never enters a knockout state in M0: the knockout clip, hold and confetti run only through the presentation-only preview hook (`debugPlayKnockout()` / `debugResetKnockout()`), not from gameplay; `screenshots/arena-knockout-1366.png` was captured with that hook. `Blaster` and team accents are hidden with visibility flags because glTF has no hidden flag; both `TeamAccent_*` and `Blaster_Stripe_*` meshes exist in every file. The primitive operative stays in the code as the loading/failure fallback only. The pack's contact sheet and extra-pose renders were compared with the in-game captures; the owner's target sheet was not attached to the pack (as its report says), so likeness was not checked against a target.
- **Pack flaws, checked in-game.** *Tie clipping:* confirmed in part — Grump's long tie overlaps the raised thigh in the slide pose; no tie penetration was seen in idle, run, sprint or reload. *Fist wave:* confirmed — the waving hand in `taunt_wave` is a closed fist with no fingers, and the wave is a wrist/forearm motion. *Joint creasing:* not visible in the checked poses (wave, dance, crouch, slide, reload, run, sprint) at the game's camera distance; the low-poly sleeves and knees bend cleanly in the captures. *No strafe/backpedal clips, `aim_walk` at 0.81 m/s and no crouch-walk:* confirmed and handled as described above. *Dance blaster hide:* confirmed — the `taunt_dance` clip scales `WeaponSocket` down and the game's muzzle anchors follow it. Blaster/arm/head clipping and face detail were checked by eye only.
- **No vignette pass.** The optional vignette and colour grade were not added; ACES filmic tone mapping plus the rebalanced lights act as the grade.
- **Atmosphere is preset-gated and Tier 3 is not implemented.** Low has no shadows, bloom or fog; Medium has shadows, half-res bloom and light dusk fog (no mist sheets); High adds denser fog, 10 street-level mist sheets and a 2048 shadow map. Tier 3 of the render pass is cut: no planar reflection (there is no fountain or pond in Maple Heights; the plaza keeps its wet-look roughness gloss only), no fake subsurface scattering on bunting, yard signs or tree canopies, and no water caustics. Streetlights are emissive heads with additive pools and cones and **0 real point lights**.
- **Bloom is one whole-frame pass.** Anything brighter than the 0.95 threshold blooms, including the sun disc and bright specular hits on wet pavers, not just emissive surfaces. World-space labels were dimmed below the threshold so they stay crisp, and the HUD is DOM so it never blooms.
- **Distant dressing is stylised.** The 28 hills and the treeline crowns (60 positions, thinned around the sunset gap) beyond the boundary wall are low-poly dome silhouettes with flat colour (no textures or shadows). Texture repetition is broken by per-building scale and offset jitter, not by rotated UVs, so the long lane and plaza surfaces can still show the tile grid at grazing angles. Only 4 windows flicker as TVs (2 Diner east wall, 1 Town Hall east side, 1 Library front). Shadows come from one fitted directional light: casters outside the ±55 × ±42 m shadow camera (parts of the backdrop and outer walls) cast nothing.
- **Audio was checked by measurement, not by ear.** The offline probe and the live play log prove every sound renders with usable level and that the controls work; they cannot judge whether the mix sounds good. World sounds are positional by distance only (no stereo panning). Music is deliberately absent.
- **Meme effects are bounded but simple.** Speech bubbles are a single instanced pool; the sleepy cloud affects dummies only; the laser eyes and shield are visual (the mic cone and filibuster push move dummies; the sleepy grenade makes them nap). Held items are single-use and the slot starts empty.
- **Arsenal limits (Run 1.7).** GLB weapons are 218–355 KB each without compression; the first selection of a new gun fetches its file on demand, and `/models/*.glb` are not content-hashed, so a replaced file relies on normal revalidation. The Wave Scattergun still cannot knock out a 100 HP dummy in one shot (see Weapon numbers); the brief's "scattergun 1 point-blank" was not applied because the live stats had to stay unchanged. The Red Tape ground patch slows only while a dummy stands in it (0.14 s grace); only a direct hit sticks for the full 3.2 s. The Pork Barrel Launcher cannot be reloaded; it spends its 3 barrels and then slot 1 reverts to the saved primary. The Rally King aura is fixed at the cast point (not carried with the player), the Mission Accomplished regeneration and instant reload apply only to the player (there are no allies or bots in M0), and Amtrak Joel's capture-rate hook is defined (`trainCaptureMult`) but unused because M0 has no district capture system. The Orator's FACT-CHECKED marker is drawn with depth test off so it shows over walls; it also draws over any foreground object in the same screen area. Melee has no dedicated clip: it is a procedural right-arm overlay that overrides the gun pose for 0.42 s, a swing at empty air still plays the full animation and sound, and the lunge is blocked by walls like normal movement. The melee glint, magazine and pump part motions were checked in stills, not in motion. The older top-level meme, taunt and pause screenshots predate the Public Opinion HUD panel.
- **Tested on desktop Chrome on macOS only.** The 800×450 layout was checked in a normal tab, not inside the CrazyGames iframe. No bots, difficulty select, results screen, district pressure, respawn waves or bot abilities exist in this build (M0 is a field test against target dummies).
- **Tiny viewports.** The arena HUD keeps its desktop size at every resolution, so below 800×450 it covers more of the view. Menus use the compact layout in landscape from 800 px wide and up to 640 px tall; narrower windows and portrait screens use the stacked layout, which scrolls, and windows taller than 640 px use the full-size layout. At 800×450 the loadout has only 8 px of vertical slack, so heights below 450 px in the compact range are not supported (the 450 px minimum matches the portal size).

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Karman Hora.
