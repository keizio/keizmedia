# keizmedia

A local, bulk image and video resizer, compressor and converter for macOS.
Tauri 2 (Rust) + React 19 + Vite; files never leave the machine.

![keizmedia icon](public/brand/keizmedia-icon-512.png)

## What it does

- **Bulk queue**: add files or folders, recursive scan, per-file status, before/after bytes,
  collision-safe output names, cancellation.
- **Images**: JPEG, PNG, WebP, GIF, BMP, TIFF, HEIC/HEIF, AVIF input; output JPEG, PNG,
  WebP, AVIF or keep format. Resize by fit, cover crop, exact, or percent; quality 1–100;
  metadata is not copied.
- **Video**: MP4, MOV, M4V, WebM, MKV, AVI input; MP4 (H.264/AAC), WebM (VP9/Opus), MOV
  or keep. Optional width/height preserving aspect ratio, CRF 18–32, fast/medium/slow
  preset. Progress is parsed from `ffmpeg -progress`; Stop kills the running ffmpeg.
- **Presets**: Web hero, social square, email, half size, PNG lossless, 1080p/720p MP4,
  WebM 1080p, small MP4.
- **No cloud** and no telemetry.

## Requirements

- macOS 12+ (Apple Silicon or Intel).
- Node 22+ and pnpm.
- Rust stable (Tauri).
- Optional video tools: `ffmpeg` and `ffprobe` (`brew install ffmpeg`).
- Optional image encoders: `cwebp` for quality-controlled WebP, `avifenc` for AVIF output.
  Without `cwebp`, WebP output is lossless; without `avifenc`, AVIF output is disabled in
  the UI. HEIC input uses the built-in `sips` fallback.

## Run

```sh
pnpm install
pnpm tauri dev
```

The dev server listens on `http://localhost:1430`.

## Build

```sh
pnpm build                 # TypeScript + Vite frontend
pnpm tauri build           # macOS .app and DMG (Finder/DMG step may need attention)
```

The packaged app is under `src-tauri/target/release/bundle/`. A local arm64 installer
is at `release/keizmedia-0.1.0-macos-arm64.dmg` (created with `hdiutil`; the Tauri DMG
step can time out in Finder automation). It is ad-hoc signed, not notarized: on first
launch, right-click **Open** or run
`xattr -dr com.apple.quarantine /Applications/keizmedia.app`.

## Tests / checks

```sh
pnpm build
cd src-tauri && cargo test --lib
cd src-tauri && cargo test --lib smoke_media -- --ignored --nocapture
```

The ignored smoke tests process a real JPEG through JPEG/PNG/WebP/AVIF and transcode a
real clip to MP4, including cancellation.

## Design and analysis

- [`docs/analysis.md`](docs/analysis.md) — reference products (ImageOptim, Squoosh,
  Permute, HandBrake, ImageMagick, FFmpeg, sips), feature set, architecture and limits.
- [`docs/contract.md`](docs/contract.md) — the four-command IPC contract and wire types.

## Limits

No HEIC output, audio-only conversion, subtitles, trimming, HDR handling, hardware
VideoToolbox encoding, or App Store sandboxing. Video is sequential; macOS-only for now.
