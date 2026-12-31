# Presidential Royale — web-ready Fab textures (subset)

This folder holds four materials from the "Presidential Royale — web-ready Fab textures
(Dec 30, 2026)" pack, copied as-is (WebP: basecolor and normal at 1024 px, roughness and ao at
512 px; `red_brick/metallic.webp` is kept with its folder but is not loaded):

- `asphalt/` (Quixel) — roads and paved ground.
- `concrete/` (Quixel) — sidewalks, plaza slabs, kerbs and concrete trim.
- `red_brick/` (GridForge) — brick walls.
- `sand/` (Quixel) — Redacted Island ground.

The other four pack materials (`terrazzo`, `titanium_hull`, `gold_foil`, `cyan_panel`) are not
part of this subset and are not shipped.

## Three.js notes (from the pack)

- `basecolor` → `map`, colorSpace = SRGBColorSpace. All other maps: NoColorSpace.
- wrapS/wrapT = RepeatWrapping, anisotropy = renderer.capabilities.getMaxAnisotropy().
- UVs are scaled in metres when they are generated, so no texture repeat is ever mutated.
- `aoMap` uses UV channel 0 explicitly (`texture.channel = 0`).

## License

License: Fab Standard License, free packs saved in Karman's Epic/Fab library Dec 30, 2026. Keep this note with the assets.
