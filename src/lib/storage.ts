import { DEFAULT_SETTINGS, type Settings } from "./presets";

const KEY = "keizmedia.settings.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return DEFAULT_SETTINGS;
    const image = isRecord(parsed.image) ? parsed.image : {};
    const video = isRecord(parsed.video) ? parsed.video : {};
    const output = isRecord(parsed.output) ? parsed.output : {};
    const str = (value: unknown, fallback: string) =>
      typeof value === "string" ? value : fallback;
    const num = (value: unknown, fallback: number) =>
      typeof value === "number" && Number.isFinite(value) ? value : fallback;
    const bool = (value: unknown, fallback: boolean) =>
      typeof value === "boolean" ? value : fallback;
    return {
      image: {
        ...DEFAULT_SETTINGS.image,
        format: str(image.format, DEFAULT_SETTINGS.image.format) as Settings["image"]["format"],
        resizeMode: str(
          image.resizeMode,
          DEFAULT_SETTINGS.image.resizeMode,
        ) as Settings["image"]["resizeMode"],
        width: str(image.width, DEFAULT_SETTINGS.image.width),
        height: str(image.height, DEFAULT_SETTINGS.image.height),
        percent: str(image.percent, DEFAULT_SETTINGS.image.percent),
        quality: num(image.quality, DEFAULT_SETTINGS.image.quality),
        allowUpscale: bool(image.allowUpscale, DEFAULT_SETTINGS.image.allowUpscale),
      },
      video: {
        ...DEFAULT_SETTINGS.video,
        format: str(video.format, DEFAULT_SETTINGS.video.format) as Settings["video"]["format"],
        width: str(video.width, DEFAULT_SETTINGS.video.width),
        height: str(video.height, DEFAULT_SETTINGS.video.height),
        crf: num(video.crf, DEFAULT_SETTINGS.video.crf),
        preset: str(video.preset, DEFAULT_SETTINGS.video.preset) as Settings["video"]["preset"],
      },
      output: {
        ...DEFAULT_SETTINGS.output,
        dir: str(output.dir, DEFAULT_SETTINGS.output.dir),
        suffix: str(output.suffix, DEFAULT_SETTINGS.output.suffix),
        overwrite: bool(output.overwrite, DEFAULT_SETTINGS.output.overwrite),
        recursive: bool(output.recursive, DEFAULT_SETTINGS.output.recursive),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage can be full; settings still work for the session
  }
}
