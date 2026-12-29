# arena-redacted
Fictional island, fictional files. 90 x 56 m playable (60 m island depth; bounds at y = ±28), west = Red, east = Blue, north = pool lane, south = dock lane.

## Assumed names (Capitol Hill files were not available: please compare)
- District_Vault, District_Pool, District_Dock, District_VillaWest, District_VillaEast (custom property `radius`: 10.5, 7, 7, 6, 6 m)
- Spawn_Red_1..8, Spawn_Blue_1..8; Pickup_Pool, Pickup_Vault, Pickup_Dock
- District_Vault and Pickup_Vault sit on the helipad, 3.6 m up.
- Visual nodes: Arena, Decals_Text, Yacht, Backdrop. Collision: one mesh, no materials, including invisible 5 m boundary walls.

## Budgets
| | Result | Limit |
|---|---|---|
| Visual triangles | 16,181 | 120,000 |
| Visual materials | 12 | 12 |
| Collision triangles | 1,684 | 5,000 |

## Checks (run on the exported GLBs; raw numbers in checks.json)
- Mirror error: collision 0.004 mm across both axes; arena mesh 0.008 mm Red/Blue (lettering, yacht and backdrop excluded; Red and Blue materials swap).
- All 24 markers reachable from both spawns without jumping (0.5 m grid, 0.35 m step, 0.35 m body radius). Nobody can walk outside the bounds.
- Route lengths Red / Blue (m): Vault 60.5 / 61, Pool 54.5 / 55, Dock 54.5 / 55, own villa 28 / 28, enemy villa 81.5 / 81.5. The 0.5 m differences are grid rounding.
- Spawn to enemy spawn: 0 clear lines. Spawn to district marker: 0 clear lines.
- Sightlines at 1.6 m eye height (30,000 clear random pairs): median 22.9 m, 95th percentile 53.5 m, 99th 68 m, longest 89.3 m.

## Flaws
- A few lines still run nearly the full length of the island diagonally (89 m). The Marksman will like them.
- The infinity pool and yacht are scenery just outside the bounds. North and south "lanes" share the same cover boxes, with different skins.
- Villas are open colonnaded terraces, not buildings with interiors.
- The vault cliff is a block with four crags, not a sculpted cliff. The vault door does not open.
- Flat sand and water, no animation. Torches glow but cast no light. Lettering is block capitals on flat quads and may flicker at long range.
- The test does not model jumping: check in game whether players can get onto decks, crates or cover you do not want them on.
- Not played in game. Renders are Blender Cycles with their own sunset sky and sun, which are not exported.
