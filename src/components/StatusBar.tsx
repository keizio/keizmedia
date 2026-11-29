import { CircleCheck, CircleExclamationPoint, HardDrive, Timer } from "lucide-react";
import clsx from "clsx";
import type { MediaKind, ToolStatus } from "../lib/ipc";
import { formatBytes, formatCount, formatDuration, savingsPercent } from "../lib/format";
import type { QueueItem } from "../lib/queue";

interface Props {
  mode: MediaKind;
  items: QueueItem[];
  tools: ToolStatus | null;
  running: boolean;
  elapsedMs: number;
  status: string;
}

export function StatusBar({ mode, items, tools, running, elapsedMs, status }: Props) {
  const input = items.reduce((sum, item) => sum + item.size, 0);
  const done = items.filter((item) => item.status === "done");
  const failed = items.filter((item) => item.status === "failed").length;
  const output = done.reduce((sum, item) => sum + (item.outputBytes ?? 0), 0);
  const inputDone = done.reduce((sum, item) => sum + item.size, 0);
  const saved = inputDone > 0 ? savingsPercent(inputDone, output) : null;
  const engineOk = mode === "image" ? true : Boolean(tools?.ffmpeg && tools?.ffprobe);

  return (
    <footer className="statusbar">
      <span className="status-item">
        {formatCount(items.length, mode === "image" ? "image" : "video")} · {formatBytes(input)}
      </span>
      {done.length > 0 ? (
        <>
          <span className="status-sep">·</span>
          <span className={clsx("status-item", saved !== null && saved < 0 ? "status-worse" : "status-saved")}>
            <CircleCheck size={11} />
            {formatBytes(output)}
            {saved !== null ? (
              <b>{saved > 0 ? `−${saved}%` : `+${Math.abs(saved)}%`}</b>
            ) : null}
          </span>
        </>
      ) : null}
      {failed > 0 ? (
        <>
          <span className="status-sep">·</span>
          <span className="status-item status-failed">
            <CircleExclamationPoint size={11} /> {failed} failed
          </span>
        </>
      ) : null}
      <span className="status-sep">·</span>
      <span className="status-item">
        <HardDrive size={11} /> {status}
      </span>
      {running ? (
        <>
          <span className="status-sep">·</span>
          <span className="status-item">
            <Timer size={11} /> {formatDuration(elapsedMs)}
          </span>
        </>
      ) : null}
      <span className="spacer" />
      <span className={clsx("engine-pill", !engineOk && "engine-pill-bad")}>
        <span className="status-dot" />
        {mode === "image" ? "Rust image engine" : engineOk ? "ffmpeg ready" : "ffmpeg missing"}
      </span>
      <span className="status-sep">·</span>
      <span className="status-muted">local only · v0.1.0</span>
    </footer>
  );
}
