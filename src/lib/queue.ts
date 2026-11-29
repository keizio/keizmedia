import type { MediaFile } from "./ipc";

export type ItemStatus = "queued" | "running" | "done" | "failed";

export interface QueueItem extends MediaFile {
  status: ItemStatus;
  percent: number;
  stage: string;
  outputPath?: string;
  outputBytes?: number;
  outputWidth?: number | null;
  outputHeight?: number | null;
  error?: string;
}

export function progressOf(items: QueueItem[]): number {
  if (items.length === 0) return 0;
  const completed = items.reduce((sum, item) => {
    if (item.status === "done" || item.status === "failed") return sum + 1;
    if (item.status === "running") return sum + Math.min(100, Math.max(0, item.percent)) / 100;
    return sum;
  }, 0);
  return (completed / items.length) * 100;
}

export function totalsOf(items: QueueItem[]): {
  inputBytes: number;
  outputBytes: number;
  done: number;
  failed: number;
} {
  let inputBytes = 0;
  let outputBytes = 0;
  let done = 0;
  let failed = 0;
  for (const item of items) {
    inputBytes += item.size;
    if (item.status === "done") {
      done += 1;
      outputBytes += item.outputBytes ?? 0;
    } else if (item.status === "failed") {
      failed += 1;
    }
  }
  return { inputBytes, outputBytes, done, failed };
}
