import { Channel, invoke } from "@tauri-apps/api/core";

export type MediaKind = "image" | "video";

export interface MediaFile {
  path: string;
  name: string;
  size: number;
  kind: MediaKind;
}

export interface ToolStatus {
  ffmpeg: boolean;
  ffprobe: boolean;
  cwebp: boolean;
  avifenc: boolean;
  sips: boolean;
}

export type ResizeMode = "none" | "fit" | "cover" | "exact" | "percent";
export type ImageFormat = "keep" | "jpeg" | "png" | "webp" | "avif";
export type VideoFormat = "keep" | "mp4" | "webm" | "mov";
export type VideoPreset = "fast" | "medium" | "slow";

export interface JobRequest {
  kind: MediaKind;
  inputs: string[];
  recursive: boolean;
  outputDir: string;
  suffix: string;
  overwrite: boolean;
  width: number | null;
  height: number | null;
  resizeMode: ResizeMode;
  percent: number | null;
  format: ImageFormat;
  quality: number | null;
  allowUpscale: boolean;
  videoFormat: VideoFormat;
  crf: number | null;
  preset: VideoPreset | null;
}

export type JobEvent =
  | { type: "started"; jobId: string; total: number }
  | { type: "fileStarted"; jobId: string; index: number; input: string; name: string }
  | { type: "progress"; jobId: string; index: number; percent: number; stage: string }
  | {
      type: "fileDone";
      jobId: string;
      index: number;
      input: string;
      output: string;
      bytesIn: number;
      bytesOut: number;
      width: number | null;
      height: number | null;
    }
  | { type: "fileFailed"; jobId: string; index: number; input: string; error: string }
  | { type: "done"; jobId: string; done: number; failed: number; elapsedMs: number }
  | { type: "cancelled"; jobId: string; done: number; failed: number };

interface RawJobEvent {
  type?: string;
  job_id?: string;
  jobId?: string;
  total?: number;
  index?: number;
  input?: string;
  name?: string;
  percent?: number;
  stage?: string;
  output?: string;
  bytes_in?: number;
  bytesIn?: number;
  bytes_out?: number;
  bytesOut?: number;
  width?: number | null;
  height?: number | null;
  error?: string;
  done?: number;
  failed?: number;
  elapsed_ms?: number;
  elapsedMs?: number;
}

export function normalizeJobEvent(raw: RawJobEvent): JobEvent | null {
  const jobId = raw.jobId ?? raw.job_id ?? "";
  const index = raw.index ?? 0;
  switch (raw.type) {
    case "started":
      return { type: "started", jobId, total: raw.total ?? 0 };
    case "fileStarted":
      return {
        type: "fileStarted",
        jobId,
        index,
        input: raw.input ?? "",
        name: raw.name ?? "",
      };
    case "progress":
      return {
        type: "progress",
        jobId,
        index,
        percent: raw.percent ?? 0,
        stage: raw.stage ?? "",
      };
    case "fileDone":
      return {
        type: "fileDone",
        jobId,
        index,
        input: raw.input ?? "",
        output: raw.output ?? "",
        bytesIn: raw.bytesIn ?? raw.bytes_in ?? 0,
        bytesOut: raw.bytesOut ?? raw.bytes_out ?? 0,
        width: raw.width ?? null,
        height: raw.height ?? null,
      };
    case "fileFailed":
      return {
        type: "fileFailed",
        jobId,
        index,
        input: raw.input ?? "",
        error: raw.error ?? "Unknown error",
      };
    case "done":
      return {
        type: "done",
        jobId,
        done: raw.done ?? 0,
        failed: raw.failed ?? 0,
        elapsedMs: raw.elapsedMs ?? raw.elapsed_ms ?? 0,
      };
    case "cancelled":
      return { type: "cancelled", jobId, done: raw.done ?? 0, failed: raw.failed ?? 0 };
    default:
      return null;
  }
}

export type ErrorCode = "validation" | "image" | "ffmpeg" | "io" | "cancelled" | "internal" | string;

export class MediaError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "MediaError";
    this.code = code;
  }
}

export function toMediaError(error: unknown): MediaError {
  if (error instanceof MediaError) return error;
  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; message?: unknown; error?: unknown };
    const code = typeof record.code === "string" ? record.code : "internal";
    const message =
      typeof record.message === "string"
        ? record.message
        : typeof record.error === "string"
          ? record.error
          : "The command failed.";
    return new MediaError(code, message);
  }
  if (typeof error === "string") return new MediaError("internal", error);
  if (error instanceof Error) return new MediaError("internal", error.message);
  return new MediaError("internal", "The command failed.");
}

export function errorText(error: unknown): string {
  const e = toMediaError(error);
  return `${e.code}: ${e.message}`;
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw toMediaError(error);
  }
}

export function toolStatus(): Promise<ToolStatus> {
  return call<ToolStatus>("tool_status");
}

export function scanInputs(
  inputs: string[],
  recursive: boolean,
  kind: MediaKind,
): Promise<MediaFile[]> {
  return call<MediaFile[]>("scan_inputs", { inputs, recursive, kind });
}

export function createJobChannel(handler: (event: JobEvent) => void): Channel<RawJobEvent> {
  const channel = new Channel<RawJobEvent>();
  channel.onmessage = (raw) => {
    const event = normalizeJobEvent(raw);
    if (event) handler(event);
  };
  return channel;
}

export async function startJob(
  request: JobRequest,
  onEvent: Channel<RawJobEvent>,
): Promise<string> {
  return call<string>("start_job", { request, onEvent });
}

export function cancelJob(jobId: string): Promise<boolean> {
  return call<boolean>("cancel_job", { jobId });
}
