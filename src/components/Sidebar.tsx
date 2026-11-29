import { Check, CircleCheck, CircleExclamationPoint, Sparkles } from "lucide-react";
import clsx from "clsx";
import type { MediaKind, ToolStatus } from "../lib/ipc";
import type { Preset } from "../lib/presets";

interface Props {
  mode: MediaKind;
  presets: Preset[];
  activePreset: string | null;
  onApply: (preset: Preset) => void;
  tools: ToolStatus | null;
  toolsError: string | null;
}

const ENGINE_ROWS: { key: keyof ToolStatus; label: string; required?: boolean }[] = [
  { key: "ffmpeg", label: "ffmpeg", required: true },
  { key: "ffprobe", label: "ffprobe" },
  { key: "cwebp", label: "cwebp" },
  { key: "avifenc", label: "avifenc" },
  { key: "sips", label: "sips" },
];

export function Sidebar({ mode, presets, activePreset, onApply, tools, toolsError }: Props) {
  return (
    <aside className="sidebar" aria-label="Presets and tools">
      <div className="sidebar-section">
        <div className="section-label">
          <span>Presets</span>
          <Sparkles size={12} aria-hidden="true" />
        </div>
        <div className="preset-list">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={clsx("preset-card", activePreset === preset.id && "preset-active")}
              onClick={() => onApply(preset)}
            >
              <span className="preset-head">
                <span>{preset.label}</span>
                {activePreset === preset.id ? <Check size={12} /> : null}
              </span>
              <span className="preset-desc">{preset.description}</span>
            </button>
          ))}
        </div>
        <p className="sidebar-note">
          Presets change the {mode === "image" ? "image" : "video"} settings. Files stay in the
          queue.
        </p>
      </div>

      <div className="sidebar-section sidebar-engines">
        <div className="section-label">
          <span>Engines</span>
        </div>
        {toolsError ? (
          <div className="engine-error" role="alert">
            <CircleExclamationPoint size={12} />
            <span>{toolsError}</span>
          </div>
        ) : (
          <ul className="engine-list">
            {ENGINE_ROWS.map((row) => {
              const ok = tools?.[row.key] ?? false;
              return (
                <li key={row.key} className={clsx(!ok && "engine-missing")}>
                  {ok ? <CircleCheck size={12} /> : <span className="engine-dot" />}
                  <span>{row.label}</span>
                  <span className="engine-state">{ok ? "ready" : "missing"}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="sidebar-note">
          Image work is native Rust. Video needs ffmpeg on PATH; HEIC input uses sips.
        </p>
      </div>
    </aside>
  );
}
