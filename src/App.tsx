import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { join, pictureDir } from "@tauri-apps/api/path";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { CircleExclamationPoint } from "lucide-react";
import { TopBar } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { Queue } from "./components/Queue";
import { Inspector } from "./components/Inspector";
import { StatusBar } from "./components/StatusBar";
import { useToast } from "./components/Toast";
import {
  cancelJob,
  createJobChannel,
  errorText,
  scanInputs,
  startJob,
  toolStatus,
  type JobEvent,
  type JobRequest,
  type MediaKind,
  type ToolStatus,
} from "./lib/ipc";
import {
  IMAGE_FILTERS,
  PRESETS,
  VIDEO_FILTERS,
  type ImageSettings,
  type OutputSettings,
  type Preset,
  type Settings,
  type VideoSettings,
} from "./lib/presets";
import { loadSettings, saveSettings } from "./lib/storage";
import {
  formatBytes,
  formatCount,
  formatDuration,
  parsePositiveInteger,
  savingsPercent,
} from "./lib/format";
import { progressOf, totalsOf, type QueueItem } from "./lib/queue";

type JobStatus = "running" | "cancelling" | "done" | "cancelled";

interface ActiveJob {
  id: string;
  mode: MediaKind;
  total: number;
  status: JobStatus;
  startedAt: number;
  elapsedMs: number;
  done: number;
  failed: number;
}

interface BuiltRequest {
  request?: JobRequest;
  error?: string;
}

function queued(items: QueueItem[]): QueueItem[] {
  return items.map((item) => ({
    ...item,
    status: "queued",
    percent: 0,
    stage: "",
    outputPath: undefined,
    outputBytes: undefined,
    outputWidth: undefined,
    outputHeight: undefined,
    error: undefined,
  }));
}

function buildRequest(
  mode: MediaKind,
  items: QueueItem[],
  settings: Settings,
  tools: ToolStatus | null,
): BuiltRequest {
  if (items.length === 0) return { error: "Add at least one file." };
  if (!settings.output.dir.trim()) return { error: "Choose an output folder." };

  const parseDimension = (raw: string, label: string): number | string | null => {
    if (!raw.trim()) return null;
    const value = parsePositiveInteger(raw);
    return value ?? `${label} must be a positive whole number.`;
  };

  if (mode === "image") {
    const image = settings.image;
    if (image.format === "avif" && !tools?.avifenc) {
      return { error: "AVIF output needs avifenc installed." };
    }
    let width: number | null = null;
    let height: number | null = null;
    let percent: number | null = null;
    if (image.resizeMode === "percent") {
      const parsed = Number(image.percent);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
        return { error: "Percent must be between 1 and 500." };
      }
      percent = parsed;
    } else if (image.resizeMode !== "none") {
      const w = parseDimension(image.width, "Width");
      const h = parseDimension(image.height, "Height");
      if (typeof w === "string") return { error: w };
      if (typeof h === "string") return { error: h };
      width = w;
      height = h;
      if (width === null && height === null) {
        return { error: "Enter a width or height for this resize mode." };
      }
    }
    return {
      request: {
        kind: "image",
        inputs: items.map((item) => item.path),
        recursive: settings.output.recursive,
        outputDir: settings.output.dir.trim(),
        suffix: settings.output.suffix,
        overwrite: settings.output.overwrite,
        width,
        height,
        resizeMode: image.resizeMode,
        percent,
        format: image.format,
        quality: Math.min(100, Math.max(1, image.quality)),
        allowUpscale: image.allowUpscale,
        videoFormat: "keep",
        crf: null,
        preset: null,
      },
    };
  }

  if (!tools?.ffmpeg || !tools.ffprobe) {
    return { error: "Video needs ffmpeg and ffprobe on PATH." };
  }
  const video = settings.video;
  const w = parseDimension(video.width, "Width");
  const h = parseDimension(video.height, "Height");
  if (typeof w === "string") return { error: w };
  if (typeof h === "string") return { error: h };
  return {
    request: {
      kind: "video",
      inputs: items.map((item) => item.path),
      recursive: settings.output.recursive,
      outputDir: settings.output.dir.trim(),
      suffix: settings.output.suffix,
      overwrite: settings.output.overwrite,
      width: w,
      height: h,
      resizeMode: "fit",
      percent: null,
      format: "keep",
      quality: null,
      allowUpscale: false,
      videoFormat: video.format,
      crf: Math.min(32, Math.max(18, video.crf)),
      preset: video.preset,
    },
  };
}

function App() {
  const { notify } = useToast();
  const [mode, setMode] = useState<MediaKind>("image");
  const [queues, setQueues] = useState<Record<MediaKind, QueueItem[]>>({
    image: [],
    video: [],
  });
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolStatus | null>(null);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [job, setJob] = useState<ActiveJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const queuesRef = useRef(queues);
  const modeRef = useRef(mode);
  const settingsRef = useRef(settings);
  const runningRef = useRef(false);
  queuesRef.current = queues;
  modeRef.current = mode;
  settingsRef.current = settings;

  const running = job?.status === "running" || job?.status === "cancelling";
  runningRef.current = running;
  const items = queues[mode];
  const selected = items.find((item) => item.path === selectedPath) ?? null;
  const overall = progressOf(items);
  const totals = totalsOf(items);

  const imagePresets = PRESETS.filter((preset) => preset.mode === "image");
  const videoPresets = PRESETS.filter((preset) => preset.mode === "video");
  const presets = mode === "image" ? imagePresets : videoPresets;

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    toolStatus()
      .then((status) => {
        setTools(status);
        setToolsError(null);
      })
      .catch((error) => {
        setTools(null);
        setToolsError(errorText(error));
      });
  }, []);

  useEffect(() => {
    if (settings.output.dir.trim()) return;
    let cancelled = false;
    pictureDir()
      .then(async (pictures) => {
        const dir = await join(pictures, "keizmedia");
        if (!cancelled) {
          setSettings((current) =>
            current.output.dir
              ? current
              : { ...current, output: { ...current.output, dir } },
          );
        }
      })
      .catch(() => {
        // The user can still pick a folder with Browse.
      });
    return () => {
      cancelled = true;
    };
  }, [settings.output.dir]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(timer);
  }, [running]);

  const elapsedMs = job
    ? job.status === "running" || job.status === "cancelling"
      ? now - job.startedAt
      : job.elapsedMs
    : 0;

  const addPaths = useCallback(
    async (paths: string[], kind: MediaKind, silent = false): Promise<boolean> => {
      if (runningRef.current) {
        notify("Wait for the current batch to finish.", "info");
        return false;
      }
      if (paths.length === 0) return false;
      setBusy(true);
      try {
        const recursive = settingsRef.current.output.recursive;
        const scanned = await scanInputs(paths, recursive, kind);
        if (scanned.length === 0) {
          if (!silent) {
            notify(
              kind === "image"
                ? "No supported images in that selection."
                : "No supported video files in that selection.",
              "info",
            );
          }
          return false;
        }
        const existing = queuesRef.current[kind].map((item) => item.path);
        const merged = Array.from(new Set([...existing, ...scanned.map((file) => file.path)]));
        const canonical = await scanInputs(merged, false, kind);
        const previous = new Map(queuesRef.current[kind].map((item) => [item.path, item]));
        const next: QueueItem[] = canonical.map((file) => {
          const old = previous.get(file.path);
          return old
            ? { ...old, ...file }
            : {
                ...file,
                status: "queued",
                percent: 0,
                stage: "",
              };
        });
        setQueues((current) => ({ ...current, [kind]: next }));
        setSelectedPath((current) => {
          if (current && next.some((item) => item.path === current)) return current;
          return next[0]?.path ?? null;
        });
        const added = next.length - existing.length;
        if (added > 0) {
          notify(
            `Added ${formatCount(added, kind === "image" ? "image" : "video")}.`,
            "success",
          );
        }
        return true;
      } catch (error) {
        notify("Could not scan the selection.", "error", errorText(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [notify],
  );

  const addPathsRef = useRef(addPaths);
  addPathsRef.current = addPaths;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragActive(true);
        } else if (payload.type === "leave") {
          setDragActive(false);
        } else if (payload.type === "drop") {
          setDragActive(false);
          if (runningRef.current) {
            notify("Wait for the current batch to finish.", "info");
            return;
          }
          const active = modeRef.current;
          void (async () => {
            const accepted = await addPathsRef.current(payload.paths, active, true);
            if (!accepted) {
              const other: MediaKind = active === "image" ? "video" : "image";
              const alternate = await addPathsRef.current(payload.paths, other, true);
              if (alternate) {
                setMode(other);
                setActivePreset(null);
              } else {
                notify("No supported media in that drop.", "info");
              }
            }
          })();
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {
        // Drag and drop is optional; the buttons still work.
      });
    return () => {
      unlisten?.();
    };
  }, [notify]);

  const addFiles = useCallback(async () => {
    if (running) return;
    try {
      const selectedPaths = await openDialog({
        title: mode === "image" ? "Add images" : "Add video",
        multiple: true,
        directory: false,
        filters: mode === "image" ? IMAGE_FILTERS : VIDEO_FILTERS,
      });
      const paths =
        typeof selectedPaths === "string"
          ? [selectedPaths]
          : Array.isArray(selectedPaths)
            ? selectedPaths
            : [];
      if (paths.length > 0) await addPaths(paths, mode);
    } catch (error) {
      notify("Could not open the file picker.", "error", errorText(error));
    }
  }, [addPaths, mode, notify, running]);

  const addFolder = useCallback(async () => {
    if (running) return;
    try {
      const folder = await openDialog({
        title: mode === "image" ? "Add image folder" : "Add video folder",
        directory: true,
        multiple: false,
      });
      if (typeof folder === "string") await addPaths([folder], mode);
    } catch (error) {
      notify("Could not open the folder picker.", "error", errorText(error));
    }
  }, [addPaths, mode, notify, running]);

  const start = useCallback(async () => {
    if (runningRef.current) return;
    if (busy) {
      notify("Wait for the file scan to finish.", "info");
      return;
    }
    const current = queuesRef.current[modeRef.current];
    const built = buildRequest(modeRef.current, current, settingsRef.current, tools);
    if (!built.request) {
      notify(built.error ?? "Check the settings.", "error");
      return;
    }
    const runMode = modeRef.current;
    const startedAt = Date.now();
    setNow(startedAt);
    setJob({
      id: "",
      mode: runMode,
      total: current.length,
      status: "running",
      startedAt,
      elapsedMs: 0,
      done: 0,
      failed: 0,
    });
    setQueues((state) => ({ ...state, [runMode]: queued(state[runMode]) }));

    const handleEvent = (event: JobEvent) => {
      if (event.type === "started") {
        setJob((active) =>
          active ? { ...active, id: event.jobId || active.id, total: event.total } : active,
        );
        return;
      }
      if (event.type === "done") {
        setJob((active) =>
          active
            ? {
                ...active,
                id: event.jobId || active.id,
                status: "done",
                done: event.done,
                failed: event.failed,
                elapsedMs: event.elapsedMs,
              }
            : active,
        );
        notify(
          event.failed > 0
            ? `Finished with ${event.failed} failure${event.failed === 1 ? "" : "s"}.`
            : `Batch complete · ${formatCount(event.done, "file")}.`,
          event.failed > 0 ? "info" : "success",
        );
        return;
      }
      if (event.type === "cancelled") {
        setJob((active) =>
          active
            ? {
                ...active,
                id: event.jobId || active.id,
                status: "cancelled",
                done: event.done,
                failed: event.failed,
                elapsedMs: Date.now() - active.startedAt,
              }
            : active,
        );
        notify("Batch stopped.", "info");
        return;
      }
      if (!("index" in event)) return;
      setQueues((state) => {
        const list = [...state[runMode]];
        const index = event.index;
        const item = list[index];
        if (!item) return state;
        let next = item;
        if (event.type === "fileStarted") {
          next = { ...item, status: "running", percent: 0, stage: "Starting", error: undefined };
        } else if (event.type === "progress") {
          next = {
            ...item,
            status: "running",
            percent: Math.max(0, Math.min(100, event.percent)),
            stage: event.stage,
          };
        } else if (event.type === "fileDone") {
          next = {
            ...item,
            status: "done",
            percent: 100,
            stage: "",
            outputPath: event.output,
            outputBytes: event.bytesOut,
            outputWidth: event.width,
            outputHeight: event.height,
            error: undefined,
          };
        } else if (event.type === "fileFailed") {
          next = { ...item, status: "failed", percent: 100, stage: "", error: event.error };
        }
        list[index] = next;
        return { ...state, [runMode]: list };
      });
    };

    const channel = createJobChannel(handleEvent);
    try {
      const jobId = await startJob(built.request, channel);
      setJob((active) => (active ? { ...active, id: jobId } : active));
    } catch (error) {
      setJob(null);
      notify("Could not start the batch.", "error", errorText(error));
    }
  }, [busy, notify, tools]);

  const stop = useCallback(async () => {
    const active = job;
    if (!active) return;
    if (!active.id) {
      notify("The batch is still starting.", "info");
      return;
    }
    setJob((current) => (current ? { ...current, status: "cancelling" } : current));
    try {
      const ok = await cancelJob(active.id);
      if (!ok) notify("That job is no longer running.", "info");
    } catch (error) {
      notify("Could not stop the batch.", "error", errorText(error));
      setJob((current) => (current ? { ...current, status: "running" } : current));
    }
  }, [job, notify]);

  const changeMode = (next: MediaKind) => {
    if (running) return;
    setMode(next);
    setActivePreset(null);
    const first = queues[next][0]?.path ?? null;
    setSelectedPath((current) =>
      current && queues[next].some((item) => item.path === current) ? current : first,
    );
  };

  const removeItem = (path: string) => {
    if (running) return;
    setQueues((current) => {
      const next = current[mode].filter((item) => item.path !== path);
      if (selectedPath === path) setSelectedPath(next[0]?.path ?? null);
      return { ...current, [mode]: next };
    });
  };

  const clearQueue = () => {
    if (running) return;
    setQueues((current) => ({ ...current, [mode]: [] }));
    setSelectedPath(null);
  };

  const updateImage = (patch: Partial<ImageSettings>) => {
    setActivePreset(null);
    setSettings((current) => ({ ...current, image: { ...current.image, ...patch } }));
  };

  const updateVideo = (patch: Partial<VideoSettings>) => {
    setActivePreset(null);
    setSettings((current) => ({ ...current, video: { ...current.video, ...patch } }));
  };

  const updateOutput = (patch: Partial<OutputSettings>) => {
    setSettings((current) => ({ ...current, output: { ...current.output, ...patch } }));
  };

  const applyPreset = (preset: Preset) => {
    if (running) return;
    setSettings((current) => preset.apply(current));
    setActivePreset(preset.id);
  };

  const browseOutput = async () => {
    if (running) return;
    try {
      const folder = await openDialog({
        title: "Choose output folder",
        directory: true,
        multiple: false,
        defaultPath: settings.output.dir || undefined,
      });
      if (typeof folder === "string") {
        updateOutput({ dir: folder });
        notify("Output folder set.", "success");
      }
    } catch (error) {
      notify("Could not open the folder picker.", "error", errorText(error));
    }
  };

  const reveal = async (path: string) => {
    if (!path) return;
    try {
      await revealItemInDir(path);
    } catch (error) {
      notify("Could not reveal the file.", "error", errorText(error));
    }
  };

  const revealOutput = async () => {
    if (!settings.output.dir) return;
    try {
      await openPath(settings.output.dir);
    } catch (error) {
      notify("Could not open the output folder.", "error", errorText(error));
    }
  };

  const ffmpegReady = Boolean(tools?.ffmpeg && tools.ffprobe);
  const canStart =
    !running &&
    !busy &&
    tools !== null &&
    items.length > 0 &&
    settings.output.dir.trim().length > 0 &&
    (mode === "image"
      ? settings.image.format !== "avif" || Boolean(tools.avifenc)
      : ffmpegReady);

  const statusText = useMemo(() => {
    if (!job) return `${mode === "image" ? "Images" : "Video"} ready`;
    if (job.status === "running" || job.status === "cancelling") {
      return `${job.status === "cancelling" ? "Stopping" : "Running"} · ${Math.round(overall)}%`;
    }
    if (job.status === "cancelled") return "Stopped";
    return `Finished · ${job.done} done${job.failed ? ` · ${job.failed} failed` : ""}`;
  }, [job, mode, overall]);

  const statusLine = useMemo(() => {
    if (!job) return `${formatBytes(totals.inputBytes)} queued`;
    if (job.status === "done" || job.status === "cancelled") {
      return `${formatCount(job.done, "file")} done${job.failed ? ` · ${job.failed} failed` : ""} · ${formatDuration(job.elapsedMs)}`;
    }
    return `${job.done + job.failed}/${job.total} files`;
  }, [job, totals.inputBytes]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "o") {
        event.preventDefault();
        void (event.shiftKey ? addFolder() : addFiles());
      } else if (key === "enter") {
        event.preventDefault();
        void start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addFiles, addFolder, start]);

  return (
    <div className="app">
      <TopBar
        mode={mode}
        counts={{ image: queues.image.length, video: queues.video.length }}
        onMode={changeMode}
        running={running}
        cancelling={job?.status === "cancelling"}
        overall={overall}
        onStart={() => void start()}
        onStop={() => void stop()}
        canStart={canStart}
        statusText={statusText}
      />

      {toolsError ? (
        <div className="banner banner-error" role="alert">
          <CircleExclamationPoint size={14} />
          <span>Engine check failed: {toolsError}</span>
        </div>
      ) : null}

      <main className="workspace">
        <Sidebar
          mode={mode}
          presets={presets}
          activePreset={activePreset}
          onApply={applyPreset}
          tools={tools}
          toolsError={toolsError}
        />
        <Queue
          mode={mode}
          items={items}
          selectedPath={selectedPath}
          onSelect={setSelectedPath}
          onRemove={removeItem}
          onClear={clearQueue}
          onAddFiles={() => void addFiles()}
          onAddFolder={() => void addFolder()}
          onReveal={(path) => void reveal(path)}
          running={running}
          busy={busy}
          dragActive={dragActive}
          recursive={settings.output.recursive}
          onRecursive={(recursive) => updateOutput({ recursive })}
        />
        <Inspector
          mode={mode}
          selected={selected}
          settings={settings}
          tools={tools}
          running={running}
          onImage={updateImage}
          onVideo={updateVideo}
          onOutput={updateOutput}
          onBrowseOutput={() => void browseOutput()}
          onRevealOutput={() => void revealOutput()}
          onRevealItem={(path) => void reveal(path)}
        />
      </main>

      <StatusBar
        mode={mode}
        items={items}
        tools={tools}
        running={running}
        elapsedMs={elapsedMs}
        status={statusLine}
      />
      <span className="sr-only" aria-live="polite">
        {selected ? `Selected ${selected.name}` : ""} · {savingsText(totals, items)}
      </span>
    </div>
  );
}

function savingsText(totals: ReturnType<typeof totalsOf>, items: QueueItem[]): string {
  if (totals.outputBytes === 0) return "No finished outputs";
  const done = items.filter((item) => item.status === "done");
  const input = done.reduce((sum, item) => sum + item.size, 0);
  const saving = savingsPercent(input, totals.outputBytes);
  return saving === null
    ? "Output ready"
    : saving >= 0
      ? `${saving}% smaller`
      : `${Math.abs(saving)}% larger`;
}

export default App;
