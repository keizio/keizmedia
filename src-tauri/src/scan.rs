use std::collections::HashSet;
use std::path::{Path, PathBuf};

use walkdir::WalkDir;

use crate::types::{MediaFile, ToolStatus};

const IMAGE_EXT: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif",
];
const VIDEO_EXT: &[&str] = &["mp4", "mov", "m4v", "webm", "mkv", "avi"];

pub fn is_image(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => IMAGE_EXT.contains(&ext.to_lowercase().as_str()),
        None => false,
    }
}

pub fn is_video(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => VIDEO_EXT.contains(&ext.to_lowercase().as_str()),
        None => false,
    }
}

fn wanted(path: &Path, kind: &str) -> bool {
    if kind == "video" {
        is_video(path)
    } else {
        is_image(path)
    }
}

pub fn scan(inputs: &[String], recursive: bool, kind: &str) -> Vec<MediaFile> {
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut files: Vec<MediaFile> = Vec::new();

    for raw in inputs {
        let path = PathBuf::from(raw);
        if path.is_file() {
            if wanted(&path, kind) {
                push(&mut files, &mut seen, &path);
            }
            continue;
        }
        if !path.is_dir() {
            continue;
        }
        let depth = if recursive { usize::MAX } else { 1 };
        for entry in WalkDir::new(&path)
            .max_depth(depth)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                !e.file_name()
                    .to_str()
                    .map(|n| n.starts_with('.'))
                    .unwrap_or(false)
            })
            .flatten()
        {
            if entry.file_type().is_file() && wanted(entry.path(), kind) {
                push(&mut files, &mut seen, entry.path());
            }
        }
    }

    files.sort_by(|a, b| a.path.cmp(&b.path));
    files
}

fn push(files: &mut Vec<MediaFile>, seen: &mut HashSet<PathBuf>, path: &Path) {
    let key = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    if !seen.insert(key) {
        return;
    }
    let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    files.push(MediaFile {
        path: path.to_string_lossy().to_string(),
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        size,
        kind: if is_video(path) { "video" } else { "image" }.to_string(),
    });
}

fn has(tool: &str) -> bool {
    std::process::Command::new("sh")
        .arg("-c")
        .arg(format!("command -v {tool} >/dev/null 2>&1"))
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn tool_status() -> ToolStatus {
    ToolStatus {
        ffmpeg: has("ffmpeg"),
        ffprobe: has("ffprobe"),
        cwebp: has("cwebp"),
        avifenc: has("avifenc"),
        sips: has("sips"),
    }
}
