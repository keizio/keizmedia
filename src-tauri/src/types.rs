use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRequest {
    pub kind: String,
    pub inputs: Vec<String>,
    pub recursive: bool,
    pub output_dir: String,
    pub suffix: String,
    pub overwrite: bool,

    pub width: Option<u32>,
    pub height: Option<u32>,
    pub resize_mode: String,
    pub percent: Option<f64>,
    pub format: String,
    pub quality: Option<u8>,
    pub allow_upscale: bool,

    pub video_format: String,
    pub crf: Option<u8>,
    pub preset: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFile {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub ffmpeg: bool,
    pub ffprobe: bool,
    pub cwebp: bool,
    pub avifenc: bool,
    pub sips: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub width: u32,
    pub height: u32,
    pub duration_secs: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum JobEvent {
    Started {
        job_id: String,
        total: usize,
    },
    FileStarted {
        job_id: String,
        index: usize,
        input: String,
        name: String,
    },
    Progress {
        job_id: String,
        index: usize,
        percent: f64,
        stage: String,
    },
    FileDone {
        job_id: String,
        index: usize,
        input: String,
        output: String,
        bytes_in: u64,
        bytes_out: u64,
        width: Option<u32>,
        height: Option<u32>,
    },
    FileFailed {
        job_id: String,
        index: usize,
        input: String,
        error: String,
    },
    Done {
        job_id: String,
        done: usize,
        failed: usize,
        elapsed_ms: u64,
    },
    Cancelled {
        job_id: String,
        done: usize,
        failed: usize,
    },
}
