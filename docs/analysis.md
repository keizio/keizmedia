# keizmedia — analysis and references

Goal: a macOS bulk image resizer/compressor/converter, with video conversion and
resizing where the toolchain allows it. Tauri 2, same stack as keizquery.

## Reference products

| Product | What it does well | What we take |
|---|---|---|
| **ImageOptim** (imageoptim.com) | Drag-and-drop batch, lossless + lossy, strips metadata, shows bytes saved | Batch queue, before/after size, honest savings |
| **Squoosh** (squoosh.app) | Per-format quality control, side-by-side size/quality, AVIF/WebP | Format + quality as first-class options |
| **Permute** (macOS, Charlie Monroe) | Convert/resize video and audio, presets, batch | Preset-shaped options, output folder + suffix |
| **HandBrake** | Video presets, queue, CRF/preset controls | CRF + speed preset, not a wall of encoder flags |
| **ImageMagick** | `-resize`, `-quality`, format matrix | Semantics: fit vs exact vs percentage |
| **FFmpeg** | `scale`, `-crf`, `-preset`, `-progress` | Video engine, progress parsing |
| **macOS `sips`** | Native HEIC/AVIF decode | Fallback decoder for formats the Rust image crate cannot read |

## Decisions

1. **Tauri 2 + Rust**, same as keizquery: one window, no server, no upload.
2. **Images are processed in Rust** with the `image` crate (JPEG/PNG/WebP/GIF/
   BMP/TIFF). No ImageMagick dependency for the common path.
3. **HEIC/AVIF input** goes through `sips` (present on every Mac) to a temporary
   PNG, then the same pipeline. AVIF/WebP output uses `avifenc` / `cwebp` when
   installed, otherwise the Rust encoder (lossless WebP).
4. **Video uses the system `ffmpeg`/`ffprobe`** — bundling a 100 MB ffmpeg is a
   packaging decision for later. If ffmpeg is absent the Video tab says so
   instead of failing per file.
5. **Bulk is the default**: files and folders, recursive scan, stable output
   naming, collision suffixes, per-file status and a final summary.
6. **No cloud, no telemetry, no network.** Files never leave the Mac.

## Feature set (v1)

### Images
- Resize: **fit** (keep aspect, shrink only unless "allow upscale"), **cover**
  (crop to exact box), **exact** (stretch), **percent**.
- Convert: keep, JPEG, PNG, WebP, AVIF.
- Quality 1–100 for lossy formats; PNG uses best compression.
- Output folder, filename suffix, overwrite or auto-suffix.
- EXIF/metadata is not copied (the `image` crate decodes pixels only). This is
  stated in the UI; it is also what makes outputs smaller.

### Video
- Container/codec: MP4 (H.264/AAC), WebM (VP9/Opus), MOV (H.264/AAC), keep.
- Resize: width and/or height; the other side follows the aspect ratio.
- CRF 18–32 and speed preset (fast/medium/slow).
- Progress from `ffmpeg -progress`, cancel kills the process.

### Out of scope for v1
- Lossless optimisation passes (mozjpeg/pngquant), audio-only conversion,
  hardware `VideoToolbox` encoding, subtitle tracks, trimming, HDR handling,
  HEIC output, App Store sandboxing. Finder drag-and-drop is implemented through the
  Tauri webview event; the buttons remain the keyboard path.

## UI implemented

One window, three panes: presets/tool status on the left, the batch queue in the
centre, and the selected-file inspector on the right. A top bar switches Images/Video,
starts or stops a batch, and shows overall progress; a status bar carries input/output
bytes, savings, elapsed time and engine readiness. The queue has per-file type, input
and output size, status, progress, reveal and remove; empty and failed states are
explicit. Settings persist in localStorage; output folder and suffix are shared by both
media types. Presets map to the settings in the contract; video width/height default to
"keep source" so a batch never silently upscales.

## Architecture

```
React UI (queue, presets, progress)
   │  start_job(request, Channel<JobEvent>) / cancel_job
   ▼
Rust job runner
   ├── scan inputs (files + folders, extension filter)
   ├── image path: decode (image | sips fallback) → resize → encode (image | cwebp | avifenc)
   └── video path: ffprobe → ffmpeg with -progress → parse → output
   └── events: started, file, progress, done, failed, cancelled
```

Output naming: `{stem}{suffix}.{ext}`; if the target exists and overwrite is off,
`{stem}{suffix}-2.{ext}` etc. A failed file never aborts the batch.

## Pass criteria

1. `pnpm build` and `cargo build` succeed.
2. 20 mixed JPEG/PNG/WebP images resize + convert in one batch; every output
   opens and has the requested dimensions; total bytes drop for compression
   presets.
3. 3 videos convert/resize in one batch; `ffprobe` reports the requested
   container/codec/dimensions.
4. Cancel stops the batch and kills the running ffmpeg.
5. The packaged `.app` launches (DMG optional).

## Open questions

- Bundle ffmpeg or require it? v1 detects; bundling later needs licences
  (LGPL/GPL) and ~100 MB.
- HEIC output: not in v1; `sips` could add it.
- Sandbox/App Store distribution: file access and process spawning need
  entitlements; not targeted.
