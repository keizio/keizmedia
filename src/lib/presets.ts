import type {
  ImageFormat,
  MediaKind,
  ResizeMode,
  VideoFormat,
  VideoPreset,
} from "./ipc";

export interface ImageSettings {
  format: ImageFormat;
  resizeMode: ResizeMode;
  width: string;
  height: string;
  percent: string;
  quality: number;
  allowUpscale: boolean;
}

export interface VideoSettings {
  format: VideoFormat;
  width: string;
  height: string;
  crf: number;
  preset: VideoPreset;
}

export interface OutputSettings {
  dir: string;
  suffix: string;
  overwrite: boolean;
  recursive: boolean;
}

export interface Settings {
  image: ImageSettings;
  video: VideoSettings;
  output: OutputSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  image: {
    format: "webp",
    resizeMode: "fit",
    width: "1600",
    height: "1600",
    percent: "50",
    quality: 80,
    allowUpscale: false,
  },
  video: {
    format: "mp4",
    width: "",
    height: "",
    crf: 23,
    preset: "medium",
  },
  output: {
    dir: "",
    suffix: "-keiz",
    overwrite: false,
    recursive: true,
  },
};

export interface Preset {
  id: string;
  label: string;
  description: string;
  mode: MediaKind;
  apply: (settings: Settings) => Settings;
}

function imagePreset(
  id: string,
  label: string,
  description: string,
  patch: Partial<ImageSettings>,
): Preset {
  return {
    id,
    label,
    description,
    mode: "image",
    apply: (settings) => ({
      ...settings,
      image: { ...settings.image, ...patch },
    }),
  };
}

function videoPreset(
  id: string,
  label: string,
  description: string,
  patch: Partial<VideoSettings>,
): Preset {
  return {
    id,
    label,
    description,
    mode: "video",
    apply: (settings) => ({
      ...settings,
      video: { ...settings.video, ...patch },
    }),
  };
}

export const PRESETS: Preset[] = [
  imagePreset("web", "Web hero", "WebP · 1600 px · q80", {
    format: "webp",
    resizeMode: "fit",
    width: "1600",
    height: "1600",
    quality: 80,
    allowUpscale: false,
  }),
  imagePreset("social", "Social square", "JPEG · 1080 crop · q82", {
    format: "jpeg",
    resizeMode: "cover",
    width: "1080",
    height: "1080",
    quality: 82,
    allowUpscale: true,
  }),
  imagePreset("email", "Email", "JPEG · 1280 fit · q75", {
    format: "jpeg",
    resizeMode: "fit",
    width: "1280",
    height: "1280",
    quality: 75,
    allowUpscale: false,
  }),
  imagePreset("half", "Half size", "Keep format · 50% · q85", {
    format: "keep",
    resizeMode: "percent",
    percent: "50",
    quality: 85,
    allowUpscale: false,
  }),
  imagePreset("png", "PNG lossless", "PNG · 2400 fit", {
    format: "png",
    resizeMode: "fit",
    width: "2400",
    height: "2400",
    quality: 80,
    allowUpscale: false,
  }),
  videoPreset("1080p", "1080p MP4", "H.264 · 1080p · CRF 23", {
    format: "mp4",
    width: "1920",
    height: "1080",
    crf: 23,
    preset: "medium",
  }),
  videoPreset("720p", "720p MP4", "H.264 · 720p · CRF 24", {
    format: "mp4",
    width: "1280",
    height: "720",
    crf: 24,
    preset: "medium",
  }),
  videoPreset("webm", "WebM 1080p", "VP9 · 1080p · CRF 30", {
    format: "webm",
    width: "1920",
    height: "1080",
    crf: 30,
    preset: "slow",
  }),
  videoPreset("small", "Small MP4", "H.264 · 720p · CRF 28", {
    format: "mp4",
    width: "1280",
    height: "720",
    crf: 28,
    preset: "fast",
  }),
];

export const IMAGE_FILTERS = [
  {
    name: "Images",
    extensions: ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif"],
  },
];

export const VIDEO_FILTERS = [
  { name: "Video", extensions: ["mp4", "mov", "m4v", "webm", "mkv", "avi"] },
];
