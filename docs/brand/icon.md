# keizmedia app icon

Single source of truth: `public/brand/keizmedia-icon.svg`. Everything else in
`public/brand/*.png` and `src-tauri/icons/` is generated from it.

## Design

An amber photo frame on the same dark tile as keizquery, with a light ridge and
amber sun inside, and a second frame peeking out behind for the batch queue.
It deliberately does **not** reuse the keizquery "K": different silhouette,
different marks, same family (tile, amber, light ridge).

The ridge has two peaks with a valley, so it also reads as an "M" at 128 px and
above — keizmedia's initial — without costing anything at small sizes.

| Token | Value | Where it comes from |
| --- | --- | --- |
| Tile top / bottom | `#151a21` → `#0b0e12` | `--bg` `#0b0e11` and panel tone from `src/styles/global.css` |
| Frame | `#f2b45a` → `#d88f2a` | `--accent` `#e8a33d` / `--accent-strong` `#f2b45a` |
| Frame interior | `#0f1318` | `--bg` family |
| Sun | `#f2b45a` | `--accent-strong` |
| Ridge | `#dce1e8` | `--text` |
| Back frame | `#8a6420` | amber, darkened for depth |
| Tile edge | `#2d3540` | `--border-strong` family |

Geometry: 1024 canvas, 896 tile (64 margin, same as the keizquery icon so the two
apps match in the Dock), 204 corner radius. Front frame 258–766 × 278–746;
sun r 42 at (402, 418); ridge baseline 704.

Small variant (`docs/brand/keizmedia-icon-small.svg`) is used for 16, 24 and 32 px
only: bigger frame, bigger sun, no back frame, so the shape survives a 1–2 px ring.

## Files

| File | What |
| --- | --- |
| `public/brand/keizmedia-icon.svg` | master, 1024, transparent |
| `docs/brand/keizmedia-icon-source.svg` | same artwork with `width`/`height` for rasterisers |
| `docs/brand/keizmedia-icon-small.svg` | 16–32 px variant |
| `public/brand/keizmedia-icon-{32,180,192,512,512-square}.png` | favicon / touch / PWA |
| `src-tauri/icons/*` | macOS `.icns` (10 reps), Windows `.ico` (7 frames) + Square/Store logos, Linux PNGs |

`index.html` and `public/site.webmanifest` already point at these paths, so no
markup change was needed.

## Verified

- `pnpm build` exit 0.
- Every generated PNG square, RGBA, matching filename.
- `icon.icns` round-trips through `iconutil` with all 10 slots; 16/32 slots and the
  `.ico` 16/24/32 frames use the small variant.
- `icon.ico` 7 PNG-compressed frames, 16–256, 17.5 KB.
- Contrast: frame/inner 8.64:1, ridge/inner 14.18:1, sun/inner 10.16:1, back
  frame/tile 3.42:1 (decorative, above the 3:1 non-text minimum).
- 16 / 30 / 32 / 128 px inspected: still reads as a photo frame, not a blob.

Not checked: Dock after installing a packaged `.app` (this change only touches
sources and generated icons; the bundle needs a rebuild), Windows Explorer, and
the dev window is still showing the previous mark until it reloads.

## Provenance

| Field | Value |
| --- | --- |
| Author | Visual & Media Producer (OpenBot), brief: "add new icon for keizmedia dont use same icon as keizquery" |
| Method | Hand-authored SVG; no generative model, no stock, no third-party asset |
| Rasteriser | Tauri CLI 2 `tauri icon` (resvg); `iconutil` for `.icns`; Python/ICO writer for PNG-compressed frames |
| Date | 28 Nov 2026 |
| Version | v01 |
| Licence | Original artwork for keizmedia, same terms as the project |
| Alt text | "keizmedia app icon: an amber photo frame with a sun and mountain ridge on a dark tile, a second frame behind it" |
