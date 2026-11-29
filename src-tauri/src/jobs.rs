use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use tauri::ipc::Channel;

use crate::error::AppResult;
use crate::types::{JobEvent, JobRequest};
use crate::{imaging, scan, video};

fn send(channel: &Channel<JobEvent>, event: JobEvent) {
    let _ = channel.send(event);
}

pub fn run(
    job_id: String,
    request: JobRequest,
    cancel: Arc<AtomicBool>,
    channel: Channel<JobEvent>,
) {
    let started = Instant::now();
    let files = scan::scan(&request.inputs, request.recursive, &request.kind);
    let total = files.len();
    send(
        &channel,
        JobEvent::Started {
            job_id: job_id.clone(),
            total,
        },
    );

    let mut done = 0usize;
    let mut failed = 0usize;
    let mut cancelled = false;

    for (index, file) in files.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }
        let input = std::path::Path::new(&file.path);
        send(
            &channel,
            JobEvent::FileStarted {
                job_id: job_id.clone(),
                index,
                input: file.path.clone(),
                name: file.name.clone(),
            },
        );

        if request.kind == "video" {
            let result = video::process(input, &request, &cancel, &|pct| {
                send(
                    &channel,
                    JobEvent::Progress {
                        job_id: job_id.clone(),
                        index,
                        percent: pct,
                        stage: "transcode".to_string(),
                    },
                );
            });
            match result {
                Ok(out) => {
                    done += 1;
                    send(
                        &channel,
                        JobEvent::FileDone {
                            job_id: job_id.clone(),
                            index,
                            input: file.path.clone(),
                            output: out.output.to_string_lossy().to_string(),
                            bytes_in: file.size,
                            bytes_out: out.bytes,
                            width: Some(out.width),
                            height: Some(out.height),
                        },
                    );
                }
                Err(err) => {
                    if err.code == "cancelled" || cancel.load(Ordering::Relaxed) {
                        cancelled = true;
                        break;
                    }
                    failed += 1;
                    send(
                        &channel,
                        JobEvent::FileFailed {
                            job_id: job_id.clone(),
                            index,
                            input: file.path.clone(),
                            error: err.message,
                        },
                    );
                }
            }
        } else {
            let result = imaging::process(input, &request, &|pct, stage| {
                send(
                    &channel,
                    JobEvent::Progress {
                        job_id: job_id.clone(),
                        index,
                        percent: pct,
                        stage: stage.to_string(),
                    },
                );
            });
            match result {
                Ok(out) => {
                    done += 1;
                    send(
                        &channel,
                        JobEvent::FileDone {
                            job_id: job_id.clone(),
                            index,
                            input: file.path.clone(),
                            output: out.output.to_string_lossy().to_string(),
                            bytes_in: file.size,
                            bytes_out: out.bytes,
                            width: Some(out.width),
                            height: Some(out.height),
                        },
                    );
                }
                Err(err) => {
                    failed += 1;
                    send(
                        &channel,
                        JobEvent::FileFailed {
                            job_id: job_id.clone(),
                            index,
                            input: file.path.clone(),
                            error: err.message,
                        },
                    );
                }
            }
        }
    }

    if cancelled || cancel.load(Ordering::Relaxed) {
        send(
            &channel,
            JobEvent::Cancelled {
                job_id,
                done,
                failed,
            },
        );
    } else {
        send(
            &channel,
            JobEvent::Done {
                job_id,
                done,
                failed,
                elapsed_ms: started.elapsed().as_millis() as u64,
            },
        );
    }
}

pub fn validate(request: &JobRequest) -> AppResult<()> {
    if request.kind != "image" && request.kind != "video" {
        return Err(crate::error::AppError::validation(
            "Job kind must be image or video.",
        ));
    }
    if request.inputs.is_empty() {
        return Err(crate::error::AppError::validation("Add at least one file."));
    }
    if !matches!(
        request.resize_mode.as_str(),
        "fit" | "cover" | "exact" | "percent" | "none"
    ) {
        return Err(crate::error::AppError::validation("Unknown resize mode."));
    }
    if request.kind == "image"
        && !matches!(request.format.as_str(), "keep" | "jpeg" | "png" | "webp" | "avif")
    {
        return Err(crate::error::AppError::validation("Unknown image format."));
    }
    if request.kind == "video"
        && !matches!(request.video_format.as_str(), "keep" | "mp4" | "webm" | "mov")
    {
        return Err(crate::error::AppError::validation("Unknown video format."));
    }
    Ok(())
}

pub fn sanitize_suffix(suffix: &str) -> String {
    suffix
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | '\0'))
        .collect::<String>()
        .trim()
        .to_string()
}
