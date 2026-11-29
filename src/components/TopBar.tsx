import { Play, Square, LoaderCircle, Image as ImageIcon, Film } from "lucide-react";
import clsx from "clsx";
import { BrandMark } from "./BrandMark";
import type { MediaKind } from "../lib/ipc";
import { formatCount } from "../lib/format";

interface Props {
  mode: MediaKind;
  counts: Record<MediaKind, number>;
  onMode: (mode: MediaKind) => void;
  running: boolean;
  cancelling: boolean;
  overall: number;
  onStart: () => void;
  onStop: () => void;
  canStart: boolean;
  statusText: string;
}

export function TopBar({
  mode,
  counts,
  onMode,
  running,
  cancelling,
  overall,
  onStart,
  onStop,
  canStart,
  statusText,
}: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <BrandMark size={30} />
        </span>
        <div className="brand-copy">
          <span className="brand-name">keizmedia</span>
          <span className="brand-sub">batch image & video</span>
        </div>
      </div>

      <div className="mode-switch" role="tablist" aria-label="Media type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "image"}
          className={clsx("mode-button", mode === "image" && "mode-button-active")}
          onClick={() => onMode("image")}
          disabled={running}
        >
          <ImageIcon size={13} />
          Images
          <span className="mode-count">{counts.image}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "video"}
          className={clsx("mode-button", mode === "video" && "mode-button-active")}
          onClick={() => onMode("video")}
          disabled={running}
        >
          <Film size={13} />
          Video
          <span className="mode-count">{counts.video}</span>
        </button>
      </div>

      <span className="topbar-status">
        {running ? <LoaderCircle size={12} className="spin" /> : <span className="status-dot" />}
        {statusText}
      </span>

      <span className="spacer" />
      <span className="local-badge">Local · nothing uploaded</span>

      {running ? (
        <button
          type="button"
          className="btn btn-danger-ghost"
          onClick={onStop}
          disabled={cancelling}
        >
          <Square size={13} />
          {cancelling ? "Stopping…" : "Stop"}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-start"
          onClick={onStart}
          disabled={!canStart}
          title="Start batch (⌘↵)"
        >
          <Play size={14} />
          Start batch
        </button>
      )}

      {running ? (
        <div className="top-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overall)}>
          <span style={{ width: `${Math.max(1, overall)}%` }} />
        </div>
      ) : null}
      <span className="sr-only">{formatCount(counts[mode], mode)}</span>
    </header>
  );
}
