use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use serde::Serialize;
use tauri::{webview::DownloadEvent, AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::config::{sanitize_filename, MAIN_WINDOW_LABEL, MAX_BASE64_SAVE_BYTES};

const MAX_RECENT_DOWNLOADS: usize = 50;

#[derive(Default)]
pub struct RecentDownloadsState {
    paths: Mutex<Vec<PathBuf>>,
}

impl RecentDownloadsState {
    pub fn record(&self, path: PathBuf) {
        if let Ok(mut guard) = self.paths.lock() {
            if let Some(pos) = guard.iter().position(|existing| existing == &path) {
                guard.remove(pos);
            }
            guard.push(path);
            if guard.len() > MAX_RECENT_DOWNLOADS {
                let overflow = guard.len() - MAX_RECENT_DOWNLOADS;
                guard.drain(0..overflow);
            }
        }
    }

    pub fn contains(&self, candidate: &Path) -> bool {
        if let Ok(guard) = self.paths.lock() {
            return guard.iter().any(|existing| existing == candidate);
        }
        false
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadToastPayload {
    filename: String,
    path: String,
    success: bool,
}

pub fn resolve_unique_download_path(dir: &Path, filename: &str) -> PathBuf {
    let safe_name = sanitize_filename(filename);
    let candidate = dir.join(&safe_name);
    if !candidate.exists() {
        return candidate;
    }

    let path = Path::new(&safe_name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("mowan-download");
    let ext = path.extension().and_then(|value| value.to_str());

    for index in 1..1000 {
        let next_name = match ext {
            Some(ext) if !ext.is_empty() => format!("{stem} ({index}).{ext}"),
            _ => format!("{stem} ({index})"),
        };
        let next_path = dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
    }

    dir.join(safe_name)
}

fn notify_download_toast(app: &AppHandle, payload: DownloadToastPayload) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return;
    };
    let Ok(serialized) = serde_json::to_string(&payload) else {
        return;
    };
    let script = format!(
        "window.__MOWAN_DESKTOP_UI__ && window.__MOWAN_DESKTOP_UI__.showDownloadToast({serialized});"
    );
    let _ = window.eval(&script);
}

pub fn handle_webview_download(app: &AppHandle, event: DownloadEvent) -> bool {
    match event {
        DownloadEvent::Requested {
            url: _,
            destination,
        } => {
            let suggested_name = destination
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("mowan-download");
            if let Ok(download_dir) = app.path().download_dir() {
                *destination = resolve_unique_download_path(&download_dir, suggested_name);
            }
            true
        }
        DownloadEvent::Finished {
            url: _,
            path,
            success,
        } => {
            if success {
                if let Some(saved_path) = path {
                    let filename = saved_path
                        .file_name()
                        .and_then(|value| value.to_str())
                        .unwrap_or("文件")
                        .to_string();
                    let path_str = saved_path.to_string_lossy().to_string();
                    app.state::<RecentDownloadsState>().record(saved_path);
                    notify_download_toast(
                        app,
                        DownloadToastPayload {
                            filename,
                            path: path_str,
                            success: true,
                        },
                    );
                }
            } else {
                let filename = path
                    .as_deref()
                    .and_then(Path::file_name)
                    .and_then(|value| value.to_str())
                    .unwrap_or("文件")
                    .to_string();
                notify_download_toast(
                    app,
                    DownloadToastPayload {
                        filename,
                        path: String::new(),
                        success: false,
                    },
                );
            }
            true
        }
        _ => true,
    }
}

pub fn reveal_recent_download(app: &AppHandle, raw_path: &str) -> Result<(), String> {
    let path = PathBuf::from(raw_path.trim());
    if !app.state::<RecentDownloadsState>().contains(&path) {
        return Err("仅允许定位当前会话中下载的文件".to_string());
    }
    if !path.exists() {
        return Err("文件已被移动或删除".to_string());
    }
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|err| format!("无法打开所在文件夹：{err}"))
}

pub fn open_recent_download(app: &AppHandle, raw_path: &str) -> Result<(), String> {
    let path = PathBuf::from(raw_path.trim());
    if !app.state::<RecentDownloadsState>().contains(&path) {
        return Err("仅允许打开当前会话中下载的文件".to_string());
    }
    if !path.exists() {
        return Err("文件已被移动或删除".to_string());
    }
    app.opener()
        .open_path(path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|err| format!("无法打开文件：{err}"))
}

pub fn save_base64_file_dialog(
    app: AppHandle,
    filename: String,
    base64_data: String,
) -> Result<bool, String> {
    let payload = base64_data
        .split_once(",")
        .map(|(_, data)| data)
        .unwrap_or(&base64_data);

    let decoded = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|err| format!("文件内容解码失败：{err}"))?;

    if decoded.len() > MAX_BASE64_SAVE_BYTES {
        return Err("导出文件超出桌面端单次保存上限（50 MB）".to_string());
    }

    let safe_name = sanitize_filename(&filename);
    let mut builder = app.dialog().file().set_file_name(&safe_name);
    if let Ok(download_dir) = app.path().download_dir() {
        builder = builder.set_directory(download_dir);
    }

    let Some(file_path) = builder.blocking_save_file() else {
        return Ok(false);
    };

    let target_path = file_path
        .into_path()
        .map_err(|err| format!("目标保存路径无效：{err}"))?;

    std::fs::write(&target_path, decoded).map_err(|err| format!("写入文件失败：{err}"))?;
    app.state::<RecentDownloadsState>().record(target_path);
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_non_conflicting_download_path() {
        let temp_dir = std::env::temp_dir().join(format!(
            "mowan-desktop-dl-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let first = resolve_unique_download_path(&temp_dir, "export.md");
        assert_eq!(first, temp_dir.join("export.md"));
        std::fs::write(&first, b"hello").unwrap();

        let second = resolve_unique_download_path(&temp_dir, "export.md");
        assert_eq!(second, temp_dir.join("export (1).md"));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn tracks_recent_downloads_whitelist() {
        let state = RecentDownloadsState::default();
        let sample = PathBuf::from("C:/Users/demo/Downloads/report.md");
        assert!(!state.contains(&sample));
        state.record(sample.clone());
        assert!(state.contains(&sample));
    }
}
