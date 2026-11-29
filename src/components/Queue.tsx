import {
  ArrowDownToLine,
  FileBox,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  Trash,
  X,
} from "lucide-react";
import clsx from "clsx";
import type { MediaKind } from "../lib/ipc";
import { formatBytes, formatCount, reducePath, savingsPercent } from "../lib/format";
import type { QueueItem } from "../lib/queue";

interface Props {
  mode: MediaKind;
  items: QueueItem[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
  onRemove: (path: string) => void;
  onClear: () => void;
  onAddFiles: () => void;
  onAddFolder: () => void;
  onReveal: (path: string) => void;
  running: boolean;
  busy: boolean;
  dragActive: boolean;
  recursive: boolean;
  onRecursive: (value: boolean) => void;
}

function KindTile({ item }: { item: QueueItem }) {
  const ext = item.name.split(".").pop()?.slice(0, 4).toUpperCase() || "?";
  return (
    <span className={clsx("kind-tile", item.kind === "video" ? "kind-video" : "kind-image")}>
      {item.kind === "video" ? <Film size={14} /> : <ImageIcon size={14} />}
      <span>{ext}</span>
    </span>
  );
}

export function Queue({
  mode,
  items,
  selectedPath,
  onSelect,
  onRemove,
  onClear,
  onAddFiles,
  onAddFolder,
  onReveal,
  running,
  busy,
  dragActive,
  recursive,
  onRecursive,
}: Props) {
  const inputBytes = items.reduce((sum, item) => sum + item.size, 0);
  const outputBytes = items.reduce((sum, item) => sum + (item.outputBytes ?? 0), 0);
  const finished = items.filter((item) => item.status === "done").length;

  return (
    <section className="queue-panel" aria-label={`${mode === "image" ? "Image" : "Video"} queue`}>
      <div className="queue-head">
        <div className="queue-title">
          <h2>{mode === "image" ? "Image queue" : "Video queue"}</h2>
          <span className="count-chip">{formatCount(items.length, "file")}</span>
          {finished > 0 ? <span className="done-chip">{finished} done</span> : null}
        </div>
        <span className="spacer" />
        <label className="check-inline">
          <input
            type="checkbox"
            checked={recursive}
            onChange={(event) => onRecursive(event.target.checked)}
            disabled={running}
          />
          Subfolders
        </label>
        <button type="button" className="btn btn-sm" onClick={onAddFolder} disabled={running}>
          <FolderOpen size={13} />
          Add folder
        </button>
        <button type="button" className="btn btn-sm" onClick={onAddFiles} disabled={running}>
          <Plus size={13} />
          Add files
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClear}
          disabled={running || items.length === 0}
        >
          <Trash size={13} />
          Clear
        </button>
      </div>

      <div className="queue-body">
        {items.length === 0 ? (
          <div className="dropzone">
            <span className="drop-icon" aria-hidden="true">
              {mode === "image" ? <ImageIcon size={34} /> : <Film size={34} />}
            </span>
            <h3>Drop {mode === "image" ? "images" : "video"} here</h3>
            <p>
              Add a few files or a whole folder. keizmedia processes them locally in one batch and
              writes to a separate output folder.
            </p>
            <div className="drop-actions">
              <button type="button" className="btn btn-primary" onClick={onAddFiles}>
                <Plus size={14} />
                Add files
              </button>
              <button type="button" className="btn" onClick={onAddFolder}>
                <FolderOpen size={14} />
                Add folder
              </button>
            </div>
            <span className="drop-note">
              JPEG, PNG, WebP, GIF, BMP, TIFF, HEIC · video MP4, MOV, WebM, MKV, AVI
            </span>
          </div>
        ) : (
          <div className="queue-scroll">
            <table className="queue-table">
              <thead>
                <tr>
                  <th scope="col" className="col-file">
                    File
                  </th>
                  <th scope="col" className="col-kind">
                    Type
                  </th>
                  <th scope="col" className="col-size">
                    Input
                  </th>
                  <th scope="col" className="col-size">
                    Output
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col" className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const selected = selectedPath === item.path;
                  const saving =
                    item.status === "done" && item.outputBytes !== undefined
                      ? savingsPercent(item.size, item.outputBytes)
                      : null;
                  return (
                    <tr
                      key={item.path}
                      className={clsx(
                        "queue-row",
                        selected && "queue-row-selected",
                        item.status === "failed" && "queue-row-failed",
                        item.status === "done" && "queue-row-done",
                      )}
                      tabIndex={0}
                      aria-selected={selected}
                      onClick={() => onSelect(item.path)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(item.path);
                        }
                      }}
                    >
                      <td className="col-file">
                        <div className="file-cell">
                          <KindTile item={item} />
                          <div className="file-copy">
                            <span className="file-name" title={item.path}>
                              {item.name}
                            </span>
                            <span className="file-path" title={item.path}>
                              {reducePath(item.path, 68)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="col-kind">
                        <span className={clsx("type-badge", item.kind)}>
                          {item.name.split(".").pop()?.toUpperCase() ?? "?"}
                        </span>
                      </td>
                      <td className="col-size mono">{formatBytes(item.size)}</td>
                      <td className="col-size mono">
                        {item.status === "done" && item.outputBytes !== undefined ? (
                          <span className="output-size">
                            {formatBytes(item.outputBytes)}
                            {saving !== null ? (
                              <span className={clsx("save-pill", saving < 0 && "save-negative")}>
                                {saving > 0 ? `−${saving}%` : `+${Math.abs(saving)}%`}
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="status-cell">
                          {item.status === "queued" ? (
                            <span className="status-text muted">Queued</span>
                          ) : null}
                          {item.status === "running" ? (
                            <>
                              <span className="status-text">
                                <LoaderCircle size={11} className="spin" />
                                {item.stage || "Working"} · {Math.round(item.percent)}%
                              </span>
                              <span className="row-progress">
                                <span style={{ width: `${Math.max(2, item.percent)}%` }} />
                              </span>
                            </>
                          ) : null}
                          {item.status === "done" ? (
                            <span className="status-text status-ok">
                              Done
                              {item.outputWidth && item.outputHeight
                                ? ` · ${item.outputWidth}×${item.outputHeight}`
                                : ""}
                            </span>
                          ) : null}
                          {item.status === "failed" ? (
                            <span className="status-text status-failed" title={item.error}>
                              Failed · {item.error || "Unknown error"}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {item.status === "done" && item.outputPath ? (
                            <button
                              type="button"
                              className="icon-button icon-button-xs"
                              aria-label={`Reveal ${item.name} output`}
                              title="Reveal output in Finder"
                              onClick={(event) => {
                                event.stopPropagation();
                                onReveal(item.outputPath!);
                              }}
                            >
                              <ArrowDownToLine size={12} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="icon-button icon-button-xs"
                            aria-label={`Remove ${item.name}`}
                            title="Remove from queue"
                            disabled={running}
                            onClick={(event) => {
                              event.stopPropagation();
                              onRemove(item.path);
                            }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {dragActive ? (
          <div className="drag-overlay" aria-hidden="true">
            <ArrowDownToLine size={28} />
            <strong>Drop to add</strong>
            <span>{mode === "image" ? "Images" : "Video"} will join this batch</span>
          </div>
        ) : null}

        {busy ? (
          <div className="queue-busy" role="status">
            <LoaderCircle size={16} className="spin" />
            Scanning files…
          </div>
        ) : null}
      </div>

      <div className="queue-foot">
        <span>
          {formatCount(items.length, "file")} · {formatBytes(inputBytes)} in
          {outputBytes > 0 ? ` · ${formatBytes(outputBytes)} out` : ""}
        </span>
        <span className="spacer" />
        {items.length > 0 ? (
          <span className="muted">
            <FileBox size={11} /> {mode === "image" ? "Images" : "Video"} only
          </span>
        ) : null}
      </div>
    </section>
  );
}
