# keizmedia — backend IPC contract

Frontend calls these four Tauri commands. Types below are the JSON shape on the
wire (camelCase); the Rust structs live in `src-tauri/src/types.rs`.

## Commands

| Command | Args | Returns |
|---|---|---|
| `tool_status` | — | `ToolStatus` |
| `scan_inputs` | `inputs: string[]`, `recursive: boolean`, `kind: "image"｜"video"` | `MediaFile[]` |
| `start_job` | `request: JobRequest`, `onEvent: Channel<JobEvent>` | `jobId: string` |
| `cancel_job` | `jobId: string` | `boolean` |

`scan_inputs` accepts files and folders, filters by extension, skips dot-files,
dedupes by canonical path and sorts by path.

`start_job` validates, registers a cancel token, spawns the batch and returns
immediately. The channel receives every event below. A failed file never aborts
the batch.

## Types

```ts
interface MediaFile { path: string; name: string; size: number; kind: "image" | "video" }
interface ToolStatus { ffmpeg: boolean; ffprobe: boolean; cwebp: boolean; avifenc: boolean; sips: boolean }

interface JobRequest {
  kind: "image" | "video";
  inputs: string[];          // files and/or folders
  recursive: boolean;
  outputDir: string;         // "" = next to each source
  suffix: string;            // sanitised: / \ and NUL removed
  overwrite: boolean;        // false = add -2, -3… on collision
  width: number | null;
  height: number | null;
  resizeMode: "fit" | "cover" | "exact" | "percent" | "none";
  percent: number | null;    // used by resizeMode "percent"
  format: "keep" | "jpeg" | "png" | "webp" | "avif";
  quality: number | null;    // 1–100, JPEG/WebP/AVIF
  allowUpscale: boolean;
  videoFormat: "keep" | "mp4" | "webm" | "mov";
  crf: number | null;        // 0–51
  preset: "fast" | "medium" | "slow" | null;
}

type JobEvent =
  | { type: "started"; jobId: string; total: number }
  | { type: "fileStarted"; jobId: string; index: number; input: string; name: string }
  | { type: "progress"; jobId: string; index: number; percent: number; stage: string }
  | { type: "fileDone"; jobId: string; index: number; input: string; output: string;
      bytesIn: number; bytesOut: number; width: number | null; height: number | null }
  | { type: "fileFailed"; jobId: string; index: number; input: string; error: string }
  | { type: "done"; jobId: string; done: number; failed: number; elapsedMs: number }
  | { type: "cancelled"; jobId: string; done: number; failed: number };
```

## Image path

- Decode with the `image` crate; HEIC/HEIF/AVIF fall back to `sips`, then
  `ffmpeg`.
- `fit`: shrink inside the box unless `allowUpscale`; `cover`: scale then
  centre-crop; `exact`: stretch; `percent`: scale by percent; `none`: no resize.
- `keep` maps by input extension (GIF/BMP/TIFF → PNG, HEIC → JPEG).
- JPEG flattens alpha onto white. PNG uses best compression. WebP uses `cwebp`
  when present, else lossless Rust encoding. AVIF needs `avifenc`.
- Alpha in PNG output is preserved.
- EXIF and other metadata are not copied.

## Video path

- `ffprobe` reads dimensions and duration. `ffmpeg` runs with
  `-progress pipe:1 -nostats`.
- Resize keeps aspect ratio inside the requested box; dimensions are rounded to
  even numbers.
- MP4/MOV → libx264 + AAC, `-movflags +faststart` for MP4.
- WebM → libvpx-vp9 + Opus, `-b:v 0`, `-row-mt 1`, speed mapped from preset.
- Cancel kills the running ffmpeg and removes the partial output.

## Errors

Rejected commands return `{ code, message }` with `code` one of
`validation`, `io`, `image`, `encode`, `ffmpeg`, `cancelled`.

## Requirements

Image work needs no external tool. Video needs `ffmpeg`/`ffprobe`; WebP quality
needs `cwebp`; AVIF output needs `avifenc`. `tool_status` reports each one so the
UI can warn before a batch.
