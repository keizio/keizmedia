use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::{AppError, AppResult};
use crate::scan;
use crate::types::{JobRequest, MediaInfo};

#[derive(Debug)]
pub struct VideoOutcome {
    pub output: PathBuf,
    pub bytes: u64,
    pub width: u32,
    pub height: u32,
}

pub fn probe(input: &Path) -> AppResult<MediaInfo> {
    if !scan::tool_status().ffprobe {
        return Err(AppError::new(
            "ffmpeg",
            "ffprobe is not installed (brew install ffmpeg).",
        ));
    }
    let output = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
        ])
        .arg(input)
        .output()?;
    if !output.status.success() {
        return Err(AppError::new(
            "ffmpeg",
            format!("ffprobe failed for {}", input.display()),
        ));
    }
    let json: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| AppError::new("ffmpeg", format!("ffprobe JSON: {e}")))?;
    let stream = json
        .get("streams")
        .and_then(|s| s.get(0))
        .ok_or_else(|| AppError::new("ffmpeg", "No video stream found."))?;
    let width = stream.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let height = stream.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let duration = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);
    Ok(MediaInfo {
        width,
        height,
        duration_secs: duration,
    })
}

fn even(v: u32) -> u32 {
    (v.max(2) / 2) * 2
}

fn target(info: &MediaInfo, req: &JobRequest) -> Option<(u32, u32)> {
    let (w, h) = (info.width.max(1), info.height.max(1));
    match (req.width, req.height) {
        (Some(tw), Some(th)) if tw > 0 && th > 0 => {
            let ratio = (tw as f64 / w as f64).min(th as f64 / h as f64);
            Some((even((w as f64 * ratio) as u32), even((h as f64 * ratio) as u32)))
        }
        (Some(tw), _) if tw > 0 => {
            Some((even(tw), even((h as f64 * tw as f64 / w as f64) as u32)))
        }
        (_, Some(th)) if th > 0 => {
            Some((even((w as f64 * th as f64 / h as f64) as u32), even(th)))
        }
        _ => None,
    }
}

fn preset(req: &JobRequest) -> &'static str {
    match req.preset.as_deref() {
        Some("fast") => "fast",
        Some("slow") => "slow",
        _ => "medium",
    }
}

pub fn process(
    input: &Path,
    req: &JobRequest,
    cancel: &AtomicBool,
    progress: &dyn Fn(f64),
) -> AppResult<VideoOutcome> {
    if !scan::tool_status().ffmpeg {
        return Err(AppError::new(
            "ffmpeg",
            "ffmpeg is not installed (brew install ffmpeg).",
        ));
    }
    let info = probe(input)?;
    let dims = target(&info, req);

    let input_ext = input
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp4")
        .to_lowercase();
    let ext = match req.video_format.as_str() {
        "mp4" => "mp4".to_string(),
        "webm" => "webm".to_string(),
        "mov" => "mov".to_string(),
        _ => match input_ext.as_str() {
            "mp4" | "webm" | "mov" | "mkv" | "m4v" => input_ext.clone(),
            _ => "mp4".to_string(),
        },
    };

    let dir = if req.output_dir.trim().is_empty() {
        input.parent().unwrap_or(Path::new(".")).to_path_buf()
    } else {
        PathBuf::from(req.output_dir.trim())
    };
    std::fs::create_dir_all(&dir)?;
    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "video".to_string());
    let mut output = dir.join(format!("{stem}{}.{ext}", req.suffix));
    if output == input {
        output = dir.join(format!("{stem}{}-out.{ext}", req.suffix));
    }
    if !req.overwrite {
        let mut n = 2;
        while output.exists() {
            output = dir.join(format!("{stem}{}-{n}.{ext}", req.suffix));
            n += 1;
        }
    }

    let mut cmd = Command::new("ffmpeg");
    cmd.arg("-y").arg("-i").arg(input);
    if let Some((w, h)) = dims {
        cmd.arg("-vf").arg(format!("scale={w}:{h}:flags=lanczos"));
    }
    let crf = req.crf.unwrap_or(23).clamp(0, 51);
    match ext.as_str() {
        "webm" => {
            let cpu = match preset(req) {
                "fast" => 5,
                "slow" => 1,
                _ => 3,
            };
            cmd.args([
                "-c:v",
                "libvpx-vp9",
                "-crf",
                &crf.to_string(),
                "-b:v",
                "0",
                "-row-mt",
                "1",
                "-cpu-used",
                &cpu.to_string(),
                "-c:a",
                "libopus",
                "-b:a",
                "128k",
            ]);
        }
        _ => {
            cmd.args([
                "-c:v",
                "libx264",
                "-preset",
                preset(req),
                "-crf",
                &crf.to_string(),
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "160k",
            ]);
            if ext == "mp4" {
                cmd.args(["-movflags", "+faststart"]);
            }
        }
    }
    cmd.arg("-progress")
        .arg("pipe:1")
        .arg("-nostats")
        .arg("-loglevel")
        .arg("error")
        .arg(&output);

    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn()?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::io("ffmpeg stdout unavailable"))?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::io("ffmpeg stderr unavailable"))?;
    let stderr_handle = std::thread::spawn(move || {
        let mut buf = String::new();
        let _ = stderr.read_to_string(&mut buf);
        buf
    });

    let reader = BufReader::new(stdout);
    let mut cancelled = false;
    for line in reader.lines() {
        let Ok(line) = line else { break };
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            let _ = child.kill();
            break;
        }
        if let Some(value) = line.strip_prefix("out_time_us=") {
            if let Ok(us) = value.trim().parse::<f64>() {
                if info.duration_secs > 0.0 {
                    let pct = (us / (info.duration_secs * 1_000_000.0) * 100.0).clamp(0.0, 99.0);
                    progress(pct);
                }
            }
        } else if let Some(value) = line.strip_prefix("out_time_ms=") {
            if let Ok(us) = value.trim().parse::<f64>() {
                if info.duration_secs > 0.0 {
                    let pct = (us / (info.duration_secs * 1_000_000.0) * 100.0).clamp(0.0, 99.0);
                    progress(pct);
                }
            }
        }
    }
    let status = child.wait()?;
    let stderr_text = stderr_handle.join().unwrap_or_default();
    if cancelled || cancel.load(Ordering::Relaxed) {
        let _ = std::fs::remove_file(&output);
        return Err(AppError::new("cancelled", "Cancelled."));
    }
    if !status.success() {
        let tail: String = stderr_text
            .lines()
            .rev()
            .take(4)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join(" ");
        return Err(AppError::new(
            "ffmpeg",
            if tail.is_empty() {
                "ffmpeg failed.".to_string()
            } else {
                tail
            },
        ));
    }
    progress(100.0);
    let bytes = std::fs::metadata(&output)?.len();
    let (width, height) = dims.unwrap_or((info.width, info.height));
    Ok(VideoOutcome {
        output,
        bytes,
        width,
        height,
    })
}
