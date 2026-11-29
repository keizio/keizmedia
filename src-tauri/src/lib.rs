mod error;
mod imaging;
mod jobs;
mod scan;
#[cfg(test)]
mod smoke;
mod types;
mod video;

use std::collections::HashMap;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use tauri::ipc::Channel;
use tauri::{Manager, State};

use crate::error::AppError;
use crate::types::{JobEvent, JobRequest, MediaFile, ToolStatus};

#[derive(Default)]
pub struct AppState {
    jobs: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

#[tauri::command]
fn tool_status() -> ToolStatus {
    scan::tool_status()
}

#[tauri::command]
fn scan_inputs(inputs: Vec<String>, recursive: bool, kind: String) -> Vec<MediaFile> {
    scan::scan(&inputs, recursive, &kind)
}

#[tauri::command]
async fn start_job(
    state: State<'_, AppState>,
    mut request: JobRequest,
    on_event: Channel<JobEvent>,
) -> Result<String, AppError> {
    jobs::validate(&request)?;
    request.suffix = jobs::sanitize_suffix(&request.suffix);

    let job_id = uuid::Uuid::new_v4().to_string();
    let cancel = Arc::new(AtomicBool::new(false));
    state
        .jobs
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(job_id.clone(), cancel.clone());

    let registry = state.jobs.clone();
    let id = job_id.clone();
    tauri::async_runtime::spawn(async move {
        let run_id = id.clone();
        let _ = tokio::task::spawn_blocking(move || {
            jobs::run(run_id, request, cancel, on_event);
        })
        .await;
        registry
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&id);
    });

    Ok(job_id)
}

#[tauri::command]
fn cancel_job(state: State<'_, AppState>, job_id: String) -> bool {
    let jobs = state.jobs.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(flag) = jobs.get(&job_id) {
        flag.store(true, std::sync::atomic::Ordering::Relaxed);
        true
    } else {
        false
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(AppState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tool_status,
            scan_inputs,
            start_job,
            cancel_job,
        ])
        .run(tauri::generate_context!())
        .expect("error while running keizmedia");
}
