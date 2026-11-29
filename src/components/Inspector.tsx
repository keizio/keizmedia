import {
  CircleExclamationPoint,
  CircleCheck,
  FolderOpen,
  Image as ImageIcon,
  Film,
  Info,
  ArrowDownToLine,
} from "lucide-react";
import clsx from "clsx";
import type { MediaKind, ToolStatus } from "../lib/ipc";
import type { ImageSettings, OutputSettings, Settings, VideoSettings } from "../lib/presets";
import { formatBytes, stemOf } from "../lib/format";
import type { QueueItem } from "../lib/queue";

interface Props {
  mode: MediaKind;
  selected: QueueItem | null;
  settings: Settings;
  tools: ToolStatus | null;
  running: boolean;
  onImage: (patch: Partial<ImageSettings>) => void;
  onVideo: (patch: Partial<VideoSettings>) => void;
  onOutput: (patch: Partial<OutputSettings>) => void;
  onBrowseOutput: () => void;
  onRevealOutput: () => void;
  onRevealItem: (path: string) => void;
}

const RESIZE_MODES: { id: ImageSettings["resizeMode"]; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fit", label: "Fit" },
  { id: "cover", label: "Cover" },
  { id: "exact", label: "Exact" },
  { id: "percent", label: "Percent" },
];

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={clsx("segmented-button", value === option.id && "segmented-active")}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          disabled={disabled}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function outputExtension(mode: MediaKind, settings: Settings, item: QueueItem | null): string {
  if (mode === "video") {
    if (settings.video.format !== "keep") return settings.video.format;
    return item?.name.split(".").pop()?.toLowerCase() || "mp4";
  }
  if (settings.image.format !== "keep") {
    return settings.image.format === "jpeg" ? "jpg" : settings.image.format;
  }
  return item?.name.split(".").pop()?.toLowerCase() || "webp";
}

export function Inspector({
  mode,
  selected,
  settings,
  tools,
  running,
  onImage,
  onVideo,
  onOutput,
  onBrowseOutput,
  onRevealOutput,
  onRevealItem,
}: Props) {
  const image = settings.image;
  const video = settings.video;
  const output = settings.output;
  const ffmpegMissing = tools !== null && !tools.ffmpeg;
  const avifMissing = tools !== null && !tools.avifenc;
  const webpLossless = tools !== null && !tools.cwebp;

  const exampleName = selected
    ? `${stemOf(selected.name)}${output.suffix}.${outputExtension(mode, settings, selected)}`
    : `photo${output.suffix}.${mode === "video" ? "mp4" : "webp"}`;

  return (
    <aside className="inspector" aria-label="Output settings">
      <div className="inspector-scroll">
        <section className="selected-card">
          <div className={clsx("selected-tile", mode)}>
            {mode === "image" ? <ImageIcon size={22} /> : <Film size={22} />}
            <span>{selected?.name.split(".").pop()?.slice(0, 5).toUpperCase() ?? "—"}</span>
          </div>
          <div className="selected-copy">
            <span className="selected-name">{selected?.name ?? "No file selected"}</span>
            <span className="selected-meta">
              {selected
                ? `${selected.kind === "image" ? "Image" : "Video"} · ${formatBytes(selected.size)}`
                : "Select a queued file to inspect it"}
            </span>
            {selected ? (
              <span className="selected-path" title={selected.path}>
                {selected.path}
              </span>
            ) : null}
          </div>
        </section>

        {selected?.status === "done" ? (
          <div className="result-box">
            <div className="result-head">
              <CircleCheck size={13} />
              <span>Output ready</span>
              <span className="spacer" />
              <button type="button" className="link-button" onClick={() => onRevealItem(selected.outputPath ?? "")}>
                <ArrowDownToLine size={11} /> Reveal
              </button>
            </div>
            <span className="result-line mono">
              {selected.outputWidth && selected.outputHeight
                ? `${selected.outputWidth}×${selected.outputHeight} · `
                : ""}
              {formatBytes(selected.outputBytes ?? 0)}
            </span>
            <span className="result-path" title={selected.outputPath}>
              {selected.outputPath}
            </span>
          </div>
        ) : null}

        {selected?.status === "failed" ? (
          <div className="inline-error" role="alert">
            <CircleExclamationPoint size={13} />
            <span>{selected.error}</span>
          </div>
        ) : null}

        {mode === "video" && ffmpegMissing ? (
          <div className="inline-warning" role="note">
            <CircleExclamationPoint size={13} />
            <span>
              ffmpeg is not on PATH. Install it with <code>brew install ffmpeg</code> before
              starting a video batch.
            </span>
          </div>
        ) : null}

        <section className="settings-section">
          <div className="settings-title">Destination</div>
          <label className="field">
            <span className="field-label">Output folder</span>
            <div className="input-row">
              <input
                className="input mono"
                value={output.dir}
                readOnly
                placeholder="Choose a folder…"
                aria-label="Output folder"
                title={output.dir}
              />
              <button type="button" className="btn btn-sm" onClick={onBrowseOutput} disabled={running}>
                <FolderOpen size={12} /> Browse
              </button>
            </div>
          </label>
          <div className="inline-actions">
            <button
              type="button"
              className="link-button"
              onClick={onRevealOutput}
              disabled={!output.dir}
            >
              Reveal output folder
            </button>
            <span className="muted">Created automatically</span>
          </div>

          <label className="field">
            <span className="field-label">Name suffix</span>
            <input
              className="input mono"
              value={output.suffix}
              onChange={(event) => onOutput({ suffix: event.target.value })}
              disabled={running}
              spellCheck={false}
              placeholder="-keiz"
            />
            <span className="field-hint">Example: {exampleName}</span>
          </label>

          <div className="check-row">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={output.overwrite}
                onChange={(event) => onOutput({ overwrite: event.target.checked })}
                disabled={running}
              />
              Overwrite existing files
            </label>
            {!output.overwrite ? <span className="muted">Auto-suffix instead</span> : null}
          </div>
        </section>

        {mode === "image" ? (
          <section className="settings-section">
            <div className="settings-title">Image output</div>
            <label className="field">
              <span className="field-label">Format</span>
              <select
                className="input"
                value={image.format}
                onChange={(event) => onImage({ format: event.target.value as ImageSettings["format"] })}
                disabled={running}
              >
                <option value="keep">Keep original</option>
                <option value="jpeg">JPEG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="avif" disabled={avifMissing}>
                  AVIF{avifMissing ? " (avifenc missing)" : ""}
                </option>
              </select>
            </label>

            <div className="field">
              <span className="field-label">Resize</span>
              <Segmented
                label="Resize mode"
                value={image.resizeMode}
                options={RESIZE_MODES}
                onChange={(resizeMode) => onImage({ resizeMode })}
                disabled={running}
              />
            </div>

            {image.resizeMode === "percent" ? (
              <label className="field">
                <span className="field-label">Scale</span>
                <div className="suffix-input">
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    max={500}
                    value={image.percent}
                    onChange={(event) => onImage({ percent: event.target.value })}
                    disabled={running}
                  />
                  <span className="suffix">%</span>
                </div>
              </label>
            ) : null}

            {image.resizeMode !== "none" && image.resizeMode !== "percent" ? (
              <>
                <div className="two-col">
                  <label className="field">
                    <span className="field-label">Width</span>
                    <div className="suffix-input">
                      <input
                        className="input mono"
                        type="number"
                        min={1}
                        value={image.width}
                        onChange={(event) => onImage({ width: event.target.value })}
                        disabled={running}
                        placeholder="auto"
                      />
                      <span className="suffix">px</span>
                    </div>
                  </label>
                  <label className="field">
                    <span className="field-label">Height</span>
                    <div className="suffix-input">
                      <input
                        className="input mono"
                        type="number"
                        min={1}
                        value={image.height}
                        onChange={(event) => onImage({ height: event.target.value })}
                        disabled={running}
                        placeholder="auto"
                      />
                      <span className="suffix">px</span>
                    </div>
                  </label>
                </div>
                <p className="field-note">
                  {image.resizeMode === "cover"
                    ? "Cover crops around the centre to the target box."
                    : image.resizeMode === "exact"
                      ? "Exact stretches to both values; empty values keep the original side."
                      : "Fit keeps the aspect ratio inside the box. One empty side follows the original."}
                </p>
              </>
            ) : null}

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={image.allowUpscale}
                onChange={(event) => onImage({ allowUpscale: event.target.checked })}
                disabled={running || image.resizeMode === "none"}
              />
              <span>Allow upscaling small images</span>
            </label>

            <label className="field">
              <span className="field-label">
                Quality <span className="field-value">{image.quality}</span>
              </span>
              <input
                className="range"
                type="range"
                min={1}
                max={100}
                value={image.quality}
                onChange={(event) => onImage({ quality: Number(event.target.value) })}
                disabled={running || image.format === "png"}
                aria-label="Image quality"
              />
              <span className="field-hint">
                {image.format === "png"
                  ? "PNG uses best compression; quality is ignored."
                  : `Higher keeps more detail. ${webpLossless && image.format === "webp" ? "cwebp is missing, so WebP is lossless." : "Metadata is not copied."}`}
              </span>
            </label>

            {webpLossless ? (
              <p className="field-note">
                <Info size={11} /> Without <code>cwebp</code>, WebP output uses the lossless Rust
                encoder and ignores the quality value.
              </p>
            ) : null}
          </section>
        ) : (
          <section className="settings-section">
            <div className="settings-title">Video output</div>
            <label className="field">
              <span className="field-label">Container</span>
              <select
                className="input"
                value={video.format}
                onChange={(event) => onVideo({ format: event.target.value as VideoSettings["format"] })}
                disabled={running}
              >
                <option value="keep">Keep original</option>
                <option value="mp4">MP4 · H.264 + AAC</option>
                <option value="webm">WebM · VP9 + Opus</option>
                <option value="mov">MOV · H.264 + AAC</option>
              </select>
            </label>

            <div className="two-col">
              <label className="field">
                <span className="field-label">Width</span>
                <div className="suffix-input">
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    value={video.width}
                    onChange={(event) => onVideo({ width: event.target.value })}
                    disabled={running}
                    placeholder="auto"
                  />
                  <span className="suffix">px</span>
                </div>
              </label>
              <label className="field">
                <span className="field-label">Height</span>
                <div className="suffix-input">
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    value={video.height}
                    onChange={(event) => onVideo({ height: event.target.value })}
                    disabled={running}
                    placeholder="auto"
                  />
                  <span className="suffix">px</span>
                </div>
              </label>
            </div>
            <p className="field-note">
              Both values fit inside that box; one value keeps the aspect ratio. Empty means keep
              the source size.
            </p>

            <label className="field">
              <span className="field-label">
                CRF <span className="field-value">{video.crf}</span>
              </span>
              <input
                className="range"
                type="range"
                min={18}
                max={32}
                value={video.crf}
                onChange={(event) => onVideo({ crf: Number(event.target.value) })}
                disabled={running}
                aria-label="Video CRF"
              />
              <span className="field-hint">Lower is better quality and larger. 23 is a good default.</span>
            </label>

            <div className="field">
              <span className="field-label">Encoder preset</span>
              <Segmented
                label="Video encoder preset"
                value={video.preset}
                options={[
                  { id: "fast", label: "Fast" },
                  { id: "medium", label: "Medium" },
                  { id: "slow", label: "Slow" },
                ]}
                onChange={(preset) => onVideo({ preset })}
                disabled={running}
              />
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
